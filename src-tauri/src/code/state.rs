//! Host `CodeState` store (RP-F7/G-24). Fields are exactly the spec
//! enumeration: active run (minimal ticket registry), journal handles
//! scoped by account+root, generation counter plus the
//! `Arc<AtomicBool>` cancel registry keyed by generation, and
//! project/account lock state. Crates never reference this type; the
//! host owns it and Tauri manages exactly one instance.
//!
//! The account argument on project commands is validated non-empty
//! but projects/current-root are single-surface state (the desktop
//! app has one main webview and one signed-in account at a time);
//! journal scoping always uses the explicit account argument.

use super::execution::registry::RunRegistry;
use super::execution::tools::{CheckSandbox, UnavailableCheckSandbox};
use super::extensions::mcp::McpSupervisor;
use redchats_code_core::policy::{AgentMode, GrantKey, Permissions, Requirement, ToolKind};
use redchats_code_review::{JournalHandle, Phase, reconcile};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex};

pub mod slots;

pub use slots::{AgentPtyDispatch, McpSlot};

/// One single-use prepare->decide->execute ticket (RP-H1/H5).
#[derive(Debug, Clone)]
pub struct Ticket {
    pub id: String,
    pub run_id: String,
    pub call_id: String,
    pub tool: String,
    pub kind: ToolKind,
    pub requirement: Requirement,
    pub grant_key: Option<GrantKey>,
    pub canonical_args: String,
}

/// The single active run (RP-G6). `stopping` holds the run open while
/// an execute is in flight so `code_end_run` never clears under it
/// (settled-before-release, RP-G5).
#[derive(Debug, Clone)]
pub struct ActiveRun {
    pub run_id: String,
    pub account: String,
    pub root: PathBuf,
    pub mode: AgentMode,
    pub permissions: Permissions,
    pub seen_call_ids: HashSet<String>,
    pub identical_counts: HashMap<(String, String), usize>,
    pub pending: HashMap<String, Ticket>,
    pub executing_ticket: Option<String>,
    pub stopping: bool,
}

struct SearchInner {
    generation: AtomicU64,
    cancels: Mutex<HashMap<u64, Arc<AtomicBool>>>,
}

impl Default for SearchInner {
    fn default() -> Self {
        Self {
            generation: AtomicU64::new(0),
            cancels: Mutex::new(HashMap::new()),
        }
    }
}

/// Managed host state for all `code_*` commands.
pub struct CodeState {
    journals: Mutex<HashMap<(String, PathBuf), JournalHandle>>,
    projects: Mutex<Vec<PathBuf>>,
    current_root: Mutex<Option<PathBuf>>,
    search: SearchInner,
    run: Mutex<Option<ActiveRun>>,
    registry: Mutex<RunRegistry>,
    grants: Mutex<Vec<GrantKey>>,
    sandbox: Arc<dyn CheckSandbox>,
    mcp: McpSlot,
    agent_pty: Mutex<AgentPtyDispatch>,
    journal_dir: Mutex<Option<PathBuf>>,
    run_counter: AtomicU64,
    ticket_counter: AtomicU64,
    /// Ticket-keyed in-flight map (RP-H7 consumption, F19 wiring):
    /// ticket id -> barrier flag (`true` = Edit/Check/unknown barrier,
    /// `false` = admitted Read). `executing_cv` signals every settle
    /// so barrier/cap waiters re-check admission; the legacy
    /// `ActiveRun::executing_ticket` slot stays as the `runs.rs`
    /// `was_executing` witness and is refreshed from this map.
    pub(crate) executing_tickets: Mutex<HashMap<String, bool>>,
    pub(crate) executing_cv: Condvar,
    /// Live file-watcher handle for the current root (host/watcher;
    /// replaced on root change by the project command wrappers).
    file_watcher: Mutex<Option<super::host::watcher::WatchHandle>>,
}

impl Default for CodeState {
    fn default() -> Self {
        Self::new()
    }
}

impl CodeState {
    /// Production state: fail-closed sandbox, journal dir resolved
    /// lazily from the app handle on first journal command.
    pub fn new() -> Self {
        Self::with_parts(Arc::new(UnavailableCheckSandbox), None)
    }

    /// Explicit parts (coordinator wires the sibling sandbox here;
    /// tests pin a temp journal dir).
    pub fn with_parts(sandbox: Arc<dyn CheckSandbox>, journal_dir: Option<PathBuf>) -> Self {
        Self {
            journals: Mutex::new(HashMap::new()),
            projects: Mutex::new(Vec::new()),
            current_root: Mutex::new(None),
            search: SearchInner::default(),
            run: Mutex::new(None),
            registry: Mutex::new(RunRegistry::new()),
            grants: Mutex::new(Vec::new()),
            sandbox,
            mcp: McpSlot(Mutex::new(McpSupervisor::new())),
            agent_pty: Mutex::new(AgentPtyDispatch::new()),
            journal_dir: Mutex::new(journal_dir),
            run_counter: AtomicU64::new(0),
            ticket_counter: AtomicU64::new(0),
            executing_tickets: Mutex::new(HashMap::new()),
            executing_cv: Condvar::new(),
            file_watcher: Mutex::new(None),
        }
    }

    /// Sandbox seam accessor (capabilities + check dispatch).
    pub fn sandbox(&self) -> Arc<dyn CheckSandbox> {
        self.sandbox.clone()
    }

    /// MCP supervisor access (F17 wiring): one closure under the
    /// supervisor lock, so generation lookup + pinned call stay
    /// atomic. Default state is empty (no servers configured);
    /// `mcp__*` dispatch refuses named "not configured" until a
    /// server is registered here — config loading stays with the
    /// host composition that registers servers.
    pub fn with_mcp<R>(
        &self,
        f: impl FnOnce(&mut McpSupervisor) -> Result<R, String>,
    ) -> Result<R, String> {
        let mut slot = self.mcp.0.lock().map_err(|_| "state lock poisoned")?;
        f(&mut slot)
    }

    /// Agent-PTY store access (F20): serialised through the slot
    /// mutex; dispatch only (user terminal registry is separate).
    pub fn with_agent_pty<R>(
        &self,
        f: impl FnOnce(&mut AgentPtyDispatch) -> Result<R, String>,
    ) -> Result<R, String> {
        let mut slot = self
            .agent_pty
            .lock()
            .map_err(|_| "state lock poisoned".to_owned())?;
        f(&mut slot)
    }

    /// Journal directory: explicit value wins; otherwise resolved
    /// once from `<app-data>/code-journals` via the command's handle.
    pub fn journal_dir(&self, app: &tauri::AppHandle) -> Result<PathBuf, String> {
        use tauri::Manager;
        let mut slot = self.journal_dir.lock().map_err(|_| "state lock poisoned")?;
        if let Some(dir) = slot.as_ref() {
            return Ok(dir.clone());
        }
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("app data dir unavailable: {e}"))?
            .join("code-journals");
        *slot = Some(dir.clone());
        Ok(dir)
    }

    /// Configured journal dir without an app handle (F18 wiring):
    /// `None` until `journal_dir` resolves or tests pin one. Lets
    /// delegated begins write the parent-link sidecar when a dir is
    /// honestly configured; never invents a path.
    pub fn configured_journal_dir(&self) -> Option<PathBuf> {
        self.journal_dir.lock().ok().and_then(|d| d.clone())
    }

    pub fn next_run_id(&self) -> String {
        let n = self.run_counter.fetch_add(1, Ordering::Relaxed) + 1;
        format!("run-{n}")
    }

    pub fn next_ticket_id(&self, call_id: &str) -> String {
        let n = self.ticket_counter.fetch_add(1, Ordering::Relaxed) + 1;
        format!("ticket-{n}-{call_id}")
    }

    // --- Lock-scoped run access (execution logic lives in execution/) ---

    /// Run one closure under the run lock. Bodies must be short and
    /// never call back into `CodeState` (lock is not reentrant).
    pub fn with_run<R>(
        &self,
        f: impl FnOnce(&mut Option<ActiveRun>) -> Result<R, String>,
    ) -> Result<R, String> {
        let mut slot = self.run.lock().map_err(|_| "state lock poisoned")?;
        f(&mut slot)
    }

    pub fn has_active_run(&self) -> bool {
        self.with_run(|run| Ok(run.is_some())).unwrap_or(false)
    }

    /// Delegation run registry (RP-U5/F18; additive beside the single
    /// active run): bodies must be short and never call back in.
    pub fn with_registry<R>(
        &self,
        f: impl FnOnce(&mut RunRegistry) -> Result<R, String>,
    ) -> Result<R, String> {
        let mut slot = self.registry.lock().map_err(|_| "state lock poisoned")?;
        f(&mut slot)
    }

    /// Registered delegation runs (roster length; 0 = honest empty).
    pub fn registry_len(&self) -> usize {
        self.registry.lock().map(|r| r.len()).unwrap_or(0)
    }

    /// Standing Always grants snapshot (RP-H3).
    pub fn grants(&self) -> Vec<GrantKey> {
        self.grants.lock().map(|g| g.clone()).unwrap_or_default()
    }

    /// Record a key-scoped Always grant (deduplicated).
    pub fn remember_grant(&self, key: GrantKey) {
        if let Ok(mut grants) = self.grants.lock()
            && !grants.contains(&key)
        {
            grants.push(key);
        }
    }

    // --- Projects (single main surface; see module docs) ---

    pub fn remember_project(&self, path: &Path) {
        if let Ok(mut projects) = self.projects.lock()
            && !projects.iter().any(|p| p == path)
        {
            projects.push(path.to_path_buf());
        }
        if let Ok(mut current) = self.current_root.lock() {
            *current = Some(path.to_path_buf());
        }
    }

    pub fn projects(&self) -> Vec<PathBuf> {
        self.projects.lock().map(|p| p.clone()).unwrap_or_default()
    }

    pub fn current_root(&self) -> Option<PathBuf> {
        self.current_root.lock().ok().and_then(|c| c.clone())
    }

    pub fn set_current_root(&self, path: &Path) {
        self.remember_project(path);
    }

    /// File-watcher slot (host/watcher `attach`): the slot mutex is
    /// the only synchronisation; `attach` checks/replaces under it.
    pub fn file_watcher_slot(&self) -> &Mutex<Option<super::host::watcher::WatchHandle>> {
        &self.file_watcher
    }

    // --- Search generations + cancellation registry (RP-F7) ---

    /// Mint the next generation, cancel every older one, and prune
    /// their registry entries (in-flight searches hold their own
    /// `Arc` clone, so pruning cannot resurrect them).
    pub fn begin_search(&self) -> (u64, Arc<AtomicBool>) {
        let generation = self.search.generation.fetch_add(1, Ordering::Relaxed) + 1;
        let flag = Arc::new(AtomicBool::new(false));
        if let Ok(mut cancels) = self.search.cancels.lock() {
            for old in cancels.values() {
                old.store(true, Ordering::Relaxed);
            }
            cancels.clear();
            cancels.insert(generation, flag.clone());
        }
        (generation, flag)
    }

    /// Drop a finished generation's registry entry.
    pub fn finish_search(&self, generation: u64) {
        if let Ok(mut cancels) = self.search.cancels.lock() {
            cancels.remove(&generation);
        }
    }

    // --- Journals (scoped by account+root) ---

    /// Open (once per scope, reconciling on first open) and run `f`
    /// under the journal lock. The handle's file lock is held for
    /// the handle's life, so same-scope commands serialise (RP-F7).
    pub fn with_journal<R>(
        &self,
        account: &str,
        root: &Path,
        dir: &Path,
        f: impl FnOnce(&mut JournalHandle) -> Result<R, String>,
    ) -> Result<R, String> {
        let mut journals = self.journals.lock().map_err(|_| "state lock poisoned")?;
        let key = (account.to_owned(), root.to_path_buf());
        if !journals.contains_key(&key) {
            let mut handle = JournalHandle::open(dir, account, root).map_err(|e| e.to_string())?;
            reconcile(root, &mut handle).map_err(|e| e.to_string())?;
            journals.insert(key.clone(), handle);
        }
        let handle = journals.get_mut(&key).expect("journal inserted above");
        f(handle)
    }

    /// Real proposed overlay for search (RP-F7/S4): pending proposals
    /// only, read under the journal lock when a handle is already
    /// open. No handle = empty overlay (disk-only, honestly labelled
    /// by the absence of proposed hits). Deletions shadow as empty
    /// content so the disk copy is not searched either.
    pub fn overlay_for(&self, account: &str, root: &Path) -> BTreeMap<PathBuf, String> {
        let mut overlay = BTreeMap::new();
        let Ok(journals) = self.journals.lock() else {
            return overlay;
        };
        let Some(handle) = journals.get(&(account.to_owned(), root.to_path_buf())) else {
            return overlay;
        };
        for edit in handle.edits() {
            if edit.phase == Phase::Proposed {
                overlay.insert(
                    PathBuf::from(&edit.path),
                    edit.after.clone().unwrap_or_default(),
                );
            }
        }
        overlay
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn temp(tag: &str) -> PathBuf {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-code-state-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn search_generation_cancels_previous_and_prunes() {
        let state = CodeState::new();
        let (g1, f1) = state.begin_search();
        let (g2, f2) = state.begin_search();
        assert!(g2 > g1);
        assert!(f1.load(Ordering::Relaxed), "older generation cancelled");
        assert!(!f2.load(Ordering::Relaxed));
        state.finish_search(g2);
        assert_eq!(state.search.generation.load(Ordering::Relaxed), g2);
    }

    #[test]
    fn projects_remember_once_and_track_current() {
        let state = CodeState::new();
        let a = PathBuf::from("/tmp/project-a");
        state.remember_project(&a);
        state.remember_project(&a);
        assert_eq!(state.projects(), vec![a.clone()]);
        assert_eq!(state.current_root(), Some(a));
    }

    #[test]
    fn overlay_comes_only_from_real_pending_proposals() {
        let root = temp("root");
        let jdir = temp("journals");
        fs::write(root.join("a.txt"), "disk\n").unwrap();
        let state = CodeState::with_parts(Arc::new(UnavailableCheckSandbox), Some(jdir.clone()));
        assert!(
            state.overlay_for("acct", &root).is_empty(),
            "no handle, no pretence"
        );
        state
            .with_journal("acct", &root, &jdir, |handle| {
                redchats_code_review::stage_document(
                    &root,
                    handle,
                    "e1",
                    "a.txt",
                    Some("proposed\n".into()),
                )
                .map_err(|e| e.to_string())?;
                redchats_code_review::stage_document(&root, handle, "e2", "gone.txt", None)
                    .map_err(|e| e.to_string())?;
                Ok(())
            })
            .unwrap();
        let overlay = state.overlay_for("acct", &root);
        assert_eq!(
            overlay.get(Path::new("a.txt")).map(String::as_str),
            Some("proposed\n")
        );
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&jdir);
    }

    #[test]
    fn mcp_supervisor_defaults_empty_and_stdio_transport_is_send() {
        fn assert_send<T: Send>() {}
        assert_send::<super::super::extensions::mcp::StdioMcpTransport>();
        let state = CodeState::new();
        let count = state.with_mcp(|sup| Ok(sup.catalogue().len())).unwrap();
        assert_eq!(count, 0, "no MCP servers configured by default");
    }

    #[test]
    fn busy_refusal_literal_is_the_pin() {
        assert_eq!(
            super::super::protocol::RUN_BUSY_REFUSAL,
            "Wait for the current coding run to stop."
        );
    }
}
