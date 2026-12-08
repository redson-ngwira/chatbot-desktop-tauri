//! Application state for the agent backend.
//!
//! [`AgentState`] owns the live [`SessionService`] behind an
//! `Arc<Mutex<…>>` (the `Arc` lets the blocking turn runner in
//! `turns` share the one service with the Tauri-managed state without
//! cloning a stale snapshot) plus the optional on-disk thread store.
//! `REDCHATS_AGENT_STORE`, when set to a non-empty value, names that
//! store file; [`AgentState::new`] loads it when it exists and every
//! mutating command calls [`AgentState::persist`] afterwards.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};

use redchats_agent_browser::capture::ChromiumDriver;
use redchats_agent_core::session::SessionService;
use redchats_code_core::policy::{AgentMode, Permissions, Requirement, ToolKind};

/// One begun run (`code_begin_run`), keyed by run id in
/// [`AgentState::lock_runs`]. `seq` is the monotonic begin sequence
/// behind the `run-{n}` id; `code_prepare_tool` (whose port carries
/// no run id) binds to the active run with the highest `seq`.
#[derive(Debug, Clone)]
pub(crate) struct RunRecord {
    /// Account the run was begun for (recorded for provenance;
    /// account scoping of tickets is not enforced in this slice).
    #[allow(dead_code)]
    pub(crate) account: String,
    pub(crate) root: String,
    pub(crate) mode: AgentMode,
    pub(crate) permissions: Permissions,
    pub(crate) seq: u64,
}

/// One prepared single-use ticket (`code_prepare_tool`), keyed by
/// ticket id in [`AgentState::lock_tickets`]. `consumed` flips before
/// execution (consumed-once), except for the shell needs-approval
/// outcome, which deliberately leaves the ticket unconsumed so the
/// same ticket can be retried with an explicit approval (see the
/// `tickets` module docs). `executing` is true only while the
/// synchronous dispatch is in flight.
#[derive(Debug, Clone)]
pub(crate) struct TicketRecord {
    pub(crate) call_id: String,
    pub(crate) tool: String,
    pub(crate) arguments_json: String,
    pub(crate) run_id: String,
    pub(crate) kind: ToolKind,
    pub(crate) requirement: Requirement,
    pub(crate) consumed: bool,
    pub(crate) executing: bool,
    /// Monotonic prepare sequence behind `ticket-{seq}` (kept for
    /// ordering/debugging; the map key carries the same number).
    #[allow(dead_code)]
    pub(crate) seq: u64,
}

/// One persisted Always grant (`tickets` `Decision::Always` on a
/// successful execution). Key-scoped exactly like the wire
/// `GrantKeyDto`: `kind` is `"edit"` (exact `path`) or `"check"`
/// (`program` + `args_prefix`); there is no directory variant.
/// Serialised as a pretty-JSON array in `grants.json`.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub(crate) struct GrantRecord {
    pub(crate) kind: String,
    pub(crate) path: Option<String>,
    pub(crate) program: Option<String>,
    pub(crate) args_prefix: Vec<String>,
}

/// Managed Tauri state root (sessions; runs/checkpoints live in their
/// own modules and are not persisted through this store).
#[derive(Clone)]
pub struct AgentState {
    pub(crate) sessions: Arc<Mutex<SessionService>>,
    /// Live runs by run id (`run-{n}`). In-memory only: like the
    /// sessions' task store, runs do not survive a restart.
    pub(crate) runs: Arc<Mutex<HashMap<String, RunRecord>>>,
    /// Prepared tickets by ticket id (`ticket-{n}`), in-memory only.
    pub(crate) tickets: Arc<Mutex<HashMap<String, TicketRecord>>>,
    /// Persisted Always grants (see [`GrantRecord`]); loaded from
    /// `grants_path` at construction (corrupt/unreadable → empty)
    /// and rewritten best-effort by [`AgentState::record_grant`].
    pub(crate) grants: Arc<Mutex<Vec<GrantRecord>>>,
    /// Shared headless Chromium for the browser pane, lazily
    /// launched on first use (see `browser::browser_inner`).
    /// In-memory only: one driver per process, serialized by this
    /// mutex, and its page state persists across commands.
    pub(crate) browser: Arc<Mutex<Option<ChromiumDriver>>>,
    pub(crate) grants_path: Option<PathBuf>,
    pub(crate) store_path: Option<PathBuf>,
}

impl AgentState {
    /// In-memory service, backed by the store named by
    /// `REDCHATS_AGENT_STORE` when that variable is set (loaded when
    /// the file exists). A store that fails to load (bad JSON or an
    /// unsupported version) falls back to an empty service: this
    /// constructor is infallible because `lib.rs` startup calls it
    /// directly, so there is no channel to surface the error on.
    /// The path is still kept, so the next persist overwrites the
    /// unreadable file — treat a corrupt store as lost, not hidden.
    pub fn new() -> Self {
        let store_path = std::env::var("REDCHATS_AGENT_STORE")
            .ok()
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty())
            .map(PathBuf::from);
        // Grants persistence is opt-in here: only
        // `REDCHATS_AGENT_GRANTS` names a grants file; otherwise
        // grants are in-memory for this process's lifetime.
        let grants_path = std::env::var("REDCHATS_AGENT_GRANTS")
            .ok()
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty())
            .map(PathBuf::from);
        Self::from_store_path(store_path, grants_path)
    }

    /// State backed by `path` (loaded when it exists). For tests and
    /// for callers that resolved the store path themselves. The
    /// grants file is derived as `grants.json` beside `path`
    /// (parent dir of the store), so a fresh state over the same
    /// store reloads the same grants.
    pub fn with_store_path(path: PathBuf) -> Self {
        let grants_path = path.parent().map(|dir| dir.join("grants.json"));
        Self::from_store_path(Some(path), grants_path)
    }

    fn from_store_path(store_path: Option<PathBuf>, grants_path: Option<PathBuf>) -> Self {
        let sessions = store_path
            .as_deref()
            .filter(|path| path.exists())
            .and_then(|path| redchats_thread_store::load(path).ok())
            .map(SessionService::from_thread_store)
            .unwrap_or_default();
        let grants = grants_path
            .as_deref()
            .and_then(|path| std::fs::read_to_string(path).ok())
            .and_then(|text| serde_json::from_str::<Vec<GrantRecord>>(&text).ok())
            .unwrap_or_default();
        Self {
            sessions: Arc::new(Mutex::new(sessions)),
            runs: Arc::new(Mutex::new(HashMap::new())),
            tickets: Arc::new(Mutex::new(HashMap::new())),
            grants: Arc::new(Mutex::new(grants)),
            browser: Arc::new(Mutex::new(None)),
            grants_path,
            store_path,
        }
    }

    /// Lock the session service. A poisoned mutex (a holder panicked)
    /// is reported as a command error string rather than panicking
    /// the webview thread.
    pub fn lock_sessions(&self) -> Result<MutexGuard<'_, SessionService>, String> {
        self.sessions
            .lock()
            .map_err(|error| format!("agent session lock poisoned: {error}"))
    }

    /// Lock the run registry (same poison policy as
    /// [`AgentState::lock_sessions`]).
    pub(crate) fn lock_runs(&self) -> Result<MutexGuard<'_, HashMap<String, RunRecord>>, String> {
        self.runs
            .lock()
            .map_err(|error| format!("agent runs lock poisoned: {error}"))
    }

    /// Lock the ticket registry (same poison policy as
    /// [`AgentState::lock_sessions`]).
    pub(crate) fn lock_tickets(
        &self,
    ) -> Result<MutexGuard<'_, HashMap<String, TicketRecord>>, String> {
        self.tickets
            .lock()
            .map_err(|error| format!("agent tickets lock poisoned: {error}"))
    }

    /// Lock the Always-grant list (same poison policy as
    /// [`AgentState::lock_sessions`]).
    pub(crate) fn lock_grants(&self) -> Result<MutexGuard<'_, Vec<GrantRecord>>, String> {
        self.grants
            .lock()
            .map_err(|error| format!("agent grants lock poisoned: {error}"))
    }

    /// Record one Always grant: deduped in memory, then persisted
    /// best-effort. Persistence failures (no grants path, parent
    /// creation, serialisation or write) are swallowed silently —
    /// a grant that only lives in memory is still honoured for this
    /// process, and the ticket execution that earned it has already
    /// succeeded; surfacing a storage error there would misreport
    /// the tool result.
    pub(crate) fn record_grant(&self, grant: GrantRecord) {
        let snapshot = {
            let Ok(mut grants) = self.grants.lock() else {
                return;
            };
            if !grants.contains(&grant) {
                grants.push(grant);
            }
            grants.clone()
        };
        self.persist_grants(&snapshot);
    }

    /// Write the grants snapshot as pretty JSON to `grants_path`
    /// (creating the parent dir), when one is configured. All
    /// failures are ignored (see [`AgentState::record_grant`]).
    fn persist_grants(&self, grants: &[GrantRecord]) {
        let Some(path) = self.grants_path.as_deref() else {
            return;
        };
        if let Some(parent) = path.parent()
            && !parent.as_os_str().is_empty()
        {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Ok(text) = serde_json::to_string_pretty(grants) {
            let _ = std::fs::write(path, text);
        }
    }

    /// The configured grants path, when persistence is enabled.
    #[allow(dead_code)]
    pub(crate) fn grants_path(&self) -> Option<&Path> {
        self.grants_path.as_deref()
    }

    /// The configured store path, when persistence is enabled.
    pub fn store_path(&self) -> Option<&std::path::Path> {
        self.store_path.as_deref()
    }

    /// Persist the current threads to the store file, when one is
    /// configured (a no-op otherwise). Callers invoke this after a
    /// mutation has been applied and its lock released, so the
    /// snapshot taken here is the post-mutation state.
    pub fn persist(&self) -> Result<(), String> {
        let Some(path) = self.store_path.as_deref() else {
            return Ok(());
        };
        let file = self.lock_sessions()?.to_thread_store_file();
        redchats_thread_store::save(path, &file).map_err(|error| error.to_string())
    }
}

impl Default for AgentState {
    fn default() -> Self {
        Self::new()
    }
}

/// Run id of the currently executing agent run, if any (window-close seam).
///
/// Seam preserved for `lib.rs` window-close draining. Run tracking
/// itself is a later wave; until then this honestly reports no run.
pub fn active_run_id() -> Result<Option<String>, String> {
    Ok(None)
}

/// End the run with this id (window-close drain seam).
pub fn end_run(_run_id: &str) -> Result<(), String> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_store(tag: &str) -> PathBuf {
        static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        std::env::temp_dir().join(format!(
            "redchats-agent-state-{tag}-{}-{n}.json",
            std::process::id()
        ))
    }

    #[test]
    fn persist_roundtrip_reloads_sessions() {
        let path = temp_store("roundtrip");
        let _ = std::fs::remove_file(&path);

        let created_id = {
            let state = AgentState::with_store_path(path.clone());
            let session = {
                let mut sessions = state.lock_sessions().unwrap();
                sessions.create("Roundtrip chat", "now")
            };
            state.persist().unwrap();
            session.id
        };

        let reloaded = AgentState::with_store_path(path.clone());
        let listed = reloaded.lock_sessions().unwrap().list();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].id, created_id);
        assert_eq!(listed[0].title, "Roundtrip chat");

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn with_store_path_missing_file_starts_empty_and_persist_creates_it() {
        let path = temp_store("missing");
        let _ = std::fs::remove_file(&path);

        let state = AgentState::with_store_path(path.clone());
        assert!(state.lock_sessions().unwrap().list().is_empty());
        state.persist().unwrap();
        assert!(path.exists());

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn grants_persist_dedupe_and_corrupt_file_loads_empty() {
        // Isolated subdir so the derived grants.json stays test-local.
        static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-agent-grants-{}-{}",
            std::process::id(),
            N.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("mkdir");
        let store = dir.join("store.json");
        let grants_path = dir.join("grants.json");
        std::fs::write(&grants_path, "{corrupt").expect("write corrupt grants");

        let state = AgentState::with_store_path(store.clone());
        assert!(state.lock_grants().unwrap().is_empty(), "corrupt -> empty");
        let grant = GrantRecord {
            kind: "edit".to_owned(),
            path: Some("src/a.ts".to_owned()),
            program: None,
            args_prefix: Vec::new(),
        };
        state.record_grant(grant.clone());
        state.record_grant(grant);
        assert_eq!(state.lock_grants().unwrap().len(), 1, "deduped");
        let text = std::fs::read_to_string(&grants_path).expect("grants written");
        assert!(text.contains("src/a.ts"), "{text}");

        let reloaded = AgentState::with_store_path(store);
        assert_eq!(reloaded.lock_grants().unwrap().len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn with_store_path_exposes_the_path() {
        // `new()` reads REDCHATS_AGENT_STORE, but mutating the
        // process env here would race other tests; the env-backed
        // path is the same `from_store_path` constructor the
        // `with_store_path` tests above cover.
        let state = AgentState::with_store_path(temp_store("unused"));
        assert!(state.store_path().is_some());
    }
}
