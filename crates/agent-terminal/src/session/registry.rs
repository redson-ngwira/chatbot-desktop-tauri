use super::types::{SessionId, SessionInfo, Shared};
use super::{MAX_SESSIONS, SessionError};
use crate::process::{PtyProcess, clamp_size, select_shell_from_env, spawn_program};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

pub(super) struct SessionHandle {
    pub(super) id: SessionId,
    pub(super) shell_id: String,
    pub(super) shell_path: PathBuf,
    pub(super) process: PtyProcess,
    pub(super) shared: Mutex<Shared>,
}
impl SessionHandle {
    pub(super) fn info(&self) -> SessionInfo {
        let shared = self.shared.lock().expect("terminal session lock poisoned");
        SessionInfo {
            id: self.id.clone(),
            wire_id: self.id.wire(),
            shell_id: self.shell_id.clone(),
            shell_path: self.shell_path.clone(),
            phase: shared.phase.view(),
            visible: shared.visible,
            cols: shared.cols,
            rows: shared.rows,
            transcript_bytes: shared.transcript.len(),
            dropped_progress_chunks: shared.dropped_progress_chunks,
        }
    }
}

/// Host terminal registry. Interior-shared; wrap in `Arc` (or Tauri
/// `State`) by the registering sibling. All operations are
/// owner-scoped: a foreign `(owner, project)` is always refused.
pub struct TerminalRegistry {
    pub(super) inner: Arc<Mutex<RegistryInner>>,
    pub(super) generation: Arc<AtomicU64>,
}
pub(super) struct RegistryInner {
    pub(super) sessions: HashMap<SessionId, Arc<SessionHandle>>,
    pub(super) shutting_down: bool,
}
impl Default for TerminalRegistry {
    fn default() -> Self {
        Self::new()
    }
}

impl TerminalRegistry {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(RegistryInner {
                sessions: HashMap::new(),
                shutting_down: false,
            })),
            generation: Arc::new(AtomicU64::new(1)),
        }
    }
    pub(super) fn lock_inner(&self) -> std::sync::MutexGuard<'_, RegistryInner> {
        self.inner.lock().expect("terminal registry lock poisoned")
    }
    fn validate_owner(owner: &str) -> Result<(), SessionError> {
        let bad = owner.is_empty()
            || owner.len() > 128
            || owner.chars().any(|c| c.is_control() || c == '\0');
        if bad {
            Err(SessionError::InvalidOwner)
        } else {
            Ok(())
        }
    }
    fn validate_project(project: &Path) -> Result<(), SessionError> {
        if project.is_absolute() && project.is_dir() {
            Ok(())
        } else {
            Err(SessionError::InvalidProject(project.to_path_buf()))
        }
    }
    fn purge_finished(inner: &mut RegistryInner) {
        inner.sessions.retain(|_, h| {
            !h.shared
                .lock()
                .expect("terminal session lock poisoned")
                .phase
                .is_finished()
        });
    }
    /// Resolve a handle, verifying the exact `(owner, project,
    /// generation)` binding. A generation that exists under another
    /// owner/project is `Foreign`, never `NotFound` (eng-11).
    fn resolve(&self, id: &SessionId) -> Result<Arc<SessionHandle>, SessionError> {
        let inner = self.lock_inner();
        if let Some(handle) = inner.sessions.get(id) {
            return Ok(handle.clone());
        }
        if inner
            .sessions
            .values()
            .any(|h| h.id.generation == id.generation)
        {
            return Err(SessionError::Foreign);
        }
        Err(SessionError::NotFound)
    }
    /// Start a user shell at `project` (RP-F9a `terminal_start` core).
    /// Generation is reserved before spawn (rollback = consumed id).
    pub fn start(
        &self,
        owner: &str,
        project: &Path,
        cols: u16,
        rows: u16,
    ) -> Result<SessionId, SessionError> {
        let profile = select_shell_from_env();
        self.start_process(owner, project, cols, rows, profile.id, &profile.path, &profile.args)
    }

    /// Start an approved preview process in a scope separate from the user shell.
    pub fn start_preview_process(
        &self,
        owner: &str,
        project: &Path,
        program: &Path,
        args: &[String],
    ) -> Result<SessionId, SessionError> {
        self.start_process(owner, project, 100, 26, "preview".to_owned(), program, args)
    }

    #[allow(clippy::too_many_arguments)]
    fn start_process(
        &self,
        owner: &str,
        project: &Path,
        cols: u16,
        rows: u16,
        shell_id: String,
        program: &Path,
        args: &[String],
    ) -> Result<SessionId, SessionError> {
        Self::validate_owner(owner)?;
        Self::validate_project(project)?;
        {
            let mut inner = self.lock_inner();
            if inner.shutting_down {
                return Err(SessionError::ShuttingDown);
            }
            Self::purge_finished(&mut inner);
            if inner.sessions.len() >= MAX_SESSIONS {
                return Err(SessionError::CapExceeded);
            }
        }
        let generation = self.generation.fetch_add(1, Ordering::SeqCst);
        let id = SessionId {
            owner: owner.to_owned(),
            project: project.to_path_buf(),
            generation,
        };
        let (process, child, reader) = spawn_program(program, args, project, cols, rows)?;
        let (cols, rows) = clamp_size(cols, rows);
        let handle = Arc::new(SessionHandle {
            id: id.clone(),
            shell_id,
            shell_path: program.to_path_buf(),
            process,
            shared: Mutex::new(Shared::new(cols, rows)),
        });
        {
            let mut inner = self.lock_inner();
            if inner.shutting_down || inner.sessions.len() >= MAX_SESSIONS {
                handle.process.signal_force();
                return Err(if inner.shutting_down {
                    SessionError::ShuttingDown
                } else {
                    SessionError::CapExceeded
                });
            }
            inner.sessions.insert(id.clone(), handle.clone());
        }
        super::threads::spawn_reader_thread(handle.clone(), reader);
        super::threads::spawn_waiter_thread(self.inner.clone(), handle, child);
        Ok(id)
    }
    /// Write user input bytes to the PTY (user terminal only).
    pub fn write(&self, owner: &str, id: &SessionId, data: &[u8]) -> Result<usize, SessionError> {
        let handle = self.resolve_scoped(owner, id)?;
        {
            let shared = handle
                .shared
                .lock()
                .expect("terminal session lock poisoned");
            if shared.phase.is_finished() {
                return Err(SessionError::Exited);
            }
        }
        handle.process.write(data)?;
        Ok(data.len())
    }
    /// Resize (clamped); unknown ids are an error, never silent `Ok`.
    pub fn resize(
        &self,
        owner: &str,
        id: &SessionId,
        cols: u16,
        rows: u16,
    ) -> Result<(), SessionError> {
        let handle = self.resolve_scoped(owner, id)?;
        let (cols, rows) = clamp_size(cols, rows);
        handle.process.resize(cols, rows)?;
        let mut shared = handle
            .shared
            .lock()
            .expect("terminal session lock poisoned");
        shared.cols = cols;
        shared.rows = rows;
        Ok(())
    }
    pub(super) fn resolve_scoped(
        &self,
        owner: &str,
        id: &SessionId,
    ) -> Result<Arc<SessionHandle>, SessionError> {
        if id.owner != owner {
            return Err(SessionError::Foreign);
        }
        self.resolve(id)
    }
}
