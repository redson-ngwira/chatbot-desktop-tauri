//! Application state for the agent backend.
//!
//! [`AgentState`] owns the live [`SessionService`] behind an
//! `Arc<Mutex<…>>` (the `Arc` lets the blocking turn runner in
//! `turns` share the one service with the Tauri-managed state without
//! cloning a stale snapshot) plus the optional on-disk thread store.
//! `REDCHATS_AGENT_STORE`, when set to a non-empty value, names that
//! store file; [`AgentState::new`] loads it when it exists and every
//! mutating command calls [`AgentState::persist`] afterwards.

use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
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

/// One needs-approval call a finished turn left pending, keyed by
/// session id (single recoverable pending approval per session).
/// In-memory only: the host mints `call_id`. The continuation
/// points at the original tool row and stores its execution mode. Checkpoints
/// are not state: they live in the `checkpoints` module store.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct PendingApprovalRecord {
    pub(crate) session_id: String,
    pub(crate) call_id: String,
    pub(crate) tool: String,
    /// Tool-kind wire spelling (`read` | `edit` | `check`).
    pub(crate) kind: String,
    pub(crate) args_json: String,
    /// Extracted command for shell-shaped calls, when present.
    pub(crate) command: Option<String>,
    pub(crate) continuation: Option<PendingContinuation>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct PendingContinuation {
    pub(crate) row_id: String,
    pub(crate) model: String,
    pub(crate) mode: redchats_agent_core::session::TurnMode,
    pub(crate) context_files: Vec<super::turns::project_context::FileReference>,
}

/// Managed Tauri state root (sessions, remembered projects and
/// grants are persisted; runs/tickets/pending approvals are
/// in-memory — see the fields below).
#[derive(Clone)]
pub struct AgentState {
    pub(crate) workspace_writer: Arc<Mutex<()>>,
    pub(crate) session_permissions: Arc<Mutex<HashMap<String, super::session_permissions::SessionPermissions>>>,
    pub(crate) turn_requests: Arc<Mutex<HashSet<String>>>,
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
    /// Remembered project roots, most-recent-first (see `host`).
    /// Persisted best-effort to `projects_path` on change.
    pub(crate) projects: Arc<Mutex<Vec<super::host::ProjectInfo>>>,
    /// Pending needs-approval calls by session id, in-memory only.
    pub(crate) pending_approvals: Arc<Mutex<HashMap<String, PendingApprovalRecord>>>,
    /// Live cooperative cancel flags by session id, in-memory only.
    /// One turn per session holds a flag; `agent_cancel_turn` flips
    /// it and the turn loop reads it at deterministic seams. The
    /// flag is removed when the turn settles, so a stale cancel
    /// cannot leak into a later turn.
    pub(crate) cancellations: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
    /// Queued follow-up messages by session id (FIFO; see `queue`).
    /// In-memory only: like cancellations, queued texts are lost on
    /// restart and are never persisted to the thread store.
    pub(crate) follow_up_queue: Arc<Mutex<HashMap<String, VecDeque<super::queue::FollowUp>>>>,
    /// Saved plan documents by session id (see `plans`); loaded from
    /// `plans_path` at construction (corrupt/unreadable → empty) and
    /// rewritten best-effort on save.
    pub(crate) plans: Arc<Mutex<HashMap<String, super::plans::PlanDto>>>,
    pub(crate) grants_path: Option<PathBuf>,
    pub(crate) projects_path: Option<PathBuf>,
    pub(crate) plans_path: Option<PathBuf>,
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
        // Projects and plans ride beside the store when one is
        // named; no store path -> in-memory only (like grants above).
        let projects_path = store_path
            .as_deref()
            .and_then(|path| path.parent())
            .map(|dir| dir.join("projects.json"));
        let plans_path = store_path
            .as_deref()
            .and_then(|path| path.parent())
            .map(|dir| dir.join("plans.json"));
        Self::from_store_path(store_path, grants_path, projects_path, plans_path)
    }

    /// State backed by the app-data directory with durable defaults:
    /// `agent/threads.json` for sessions, `agent/grants.json` for
    /// Always grants, `agent/projects.json` for remembered project
    /// roots and `agent/plans.json` for saved plan documents. The
    /// `REDCHATS_AGENT_STORE` /
    /// `REDCHATS_AGENT_GRANTS` env vars override either path when set
    /// to a non-empty value (see [`AgentState::new`]).
    pub fn with_data_dir(data_dir: PathBuf) -> Self {
        let env_path = |name: &str| {
            std::env::var(name)
                .ok()
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty())
                .map(PathBuf::from)
        };
        let agent_dir = data_dir.join("agent");
        let store_path =
            env_path("REDCHATS_AGENT_STORE").unwrap_or_else(|| agent_dir.join("threads.json"));
        let grants_path =
            env_path("REDCHATS_AGENT_GRANTS").unwrap_or_else(|| agent_dir.join("grants.json"));
        let projects_path = agent_dir.join("projects.json");
        let plans_path = agent_dir.join("plans.json");
        Self::from_store_path(
            Some(store_path),
            Some(grants_path),
            Some(projects_path),
            Some(plans_path),
        )
    }

    /// State backed by `path` (loaded when it exists). For tests and
    /// for callers that resolved the store path themselves. The
    /// grants file is derived as `grants.json` beside `path`
    /// (parent dir of the store), so a fresh state over the same
    /// store reloads the same grants.
    pub fn with_store_path(path: PathBuf) -> Self {
        let grants_path = path.parent().map(|dir| dir.join("grants.json"));
        let projects_path = path.parent().map(|dir| dir.join("projects.json"));
        let plans_path = path.parent().map(|dir| dir.join("plans.json"));
        Self::from_store_path(Some(path), grants_path, projects_path, plans_path)
    }

    fn from_store_path(
        store_path: Option<PathBuf>,
        grants_path: Option<PathBuf>,
        projects_path: Option<PathBuf>,
        plans_path: Option<PathBuf>,
    ) -> Self {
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
        let projects = projects_path
            .as_deref()
            .and_then(|path| std::fs::read_to_string(path).ok())
            .and_then(|text| {
                serde_json::from_str::<Vec<super::host::ProjectInfo>>(&text).ok()
            })
            .unwrap_or_default();
        let plans = plans_path
            .as_deref()
            .and_then(|path| std::fs::read_to_string(path).ok())
            .and_then(|text| {
                serde_json::from_str::<HashMap<String, super::plans::PlanDto>>(&text).ok()
            })
            .unwrap_or_default();
        Self {
            workspace_writer: Arc::new(Mutex::new(())),
            session_permissions: Arc::new(Mutex::new(HashMap::new())),
            sessions: Arc::new(Mutex::new(sessions)),
            runs: Arc::new(Mutex::new(HashMap::new())),
            tickets: Arc::new(Mutex::new(HashMap::new())),
            grants: Arc::new(Mutex::new(grants)),
            browser: Arc::new(Mutex::new(None)),
            projects: Arc::new(Mutex::new(projects)),
            pending_approvals: Arc::new(Mutex::new(HashMap::new())),
            cancellations: Arc::new(Mutex::new(HashMap::new())),
            turn_requests: Arc::new(Mutex::new(HashSet::new())),
            follow_up_queue: Arc::new(Mutex::new(HashMap::new())),
            plans: Arc::new(Mutex::new(plans)),
            grants_path,
            projects_path,
            plans_path,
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

    /// Lock pending approvals (same poison policy as
    /// [`AgentState::lock_sessions`]).
    pub(crate) fn lock_pending_approvals(
        &self,
    ) -> Result<MutexGuard<'_, HashMap<String, PendingApprovalRecord>>, String> {
        self.pending_approvals
            .lock()
            .map_err(|error| format!("agent pending approvals lock poisoned: {error}"))
    }

    /// Lock saved plan documents (same poison policy as
    /// [`AgentState::lock_sessions`]).
    pub(crate) fn lock_plans(
        &self,
    ) -> Result<MutexGuard<'_, HashMap<String, super::plans::PlanDto>>, String> {
        self.plans
            .lock()
            .map_err(|error| format!("agent plans lock poisoned: {error}"))
    }

    /// Install a fresh cancel flag for `session_id`, replacing any
    /// flag left by a previous, already-settled turn. The returned
    /// handle is cloned into the blocking turn; the registry keeps
    /// another clone for `cancel_turn`.
    pub(crate) fn begin_cancellation(&self, session_id: &str) -> Result<Arc<AtomicBool>, String> {
        let flag = Arc::new(AtomicBool::new(false));
        self.lock_cancellations()?.insert(session_id.to_owned(), Arc::clone(&flag));
        Ok(flag)
    }

    /// Request cancellation for a live session turn. Returns
    /// `true` only when a turn was actually in flight; a repeated
    /// or late cancel is a harmless no-op (`false`), so the command
    /// is safe to retry.
    pub(crate) fn cancel_turn(&self, session_id: &str) -> Result<bool, String> {
        let Some(flag) = self.lock_cancellations()?.get(session_id).cloned() else {
            return Ok(false);
        };
        flag.store(true, std::sync::atomic::Ordering::SeqCst);
        Ok(true)
    }

    /// Drop the cancellation registry entry once the turn settles.
    pub(crate) fn end_cancellation(&self, session_id: &str) {
        if let Ok(mut flags) = self.lock_cancellations() {
            flags.remove(session_id);
        }
    }

    pub(crate) fn has_live_turn(&self, session_id: &str) -> Result<bool, String> {
        Ok(self.lock_cancellations()?.contains_key(session_id))
    }

    /// Lock the cancel registry (same poison policy as sessions).
    fn lock_cancellations(
        &self,
    ) -> Result<MutexGuard<'_, HashMap<String, Arc<AtomicBool>>>, String> {
        self.cancellations
            .lock()
            .map_err(|error| format!("agent cancellations lock poisoned: {error}"))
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
        let sessions = self.lock_sessions()?;
        self.persist_threads(&sessions.to_thread_store_file())
    }

    pub(crate) fn persist_threads(&self, file: &redchats_thread_store::ThreadStoreFile) -> Result<(), String> {
        let Some(path) = self.store_path.as_deref() else {
            return Ok(());
        };
        redchats_thread_store::save(path, file).map_err(|error| error.to_string())
    }
}

impl Default for AgentState {
    fn default() -> Self {
        Self::new()
    }
}

/// Run id of the currently executing agent run, if any (window-close seam).
///
/// Reads the live run registry: the run with the highest begin
/// sequence wins (the same "latest run" rule `code_prepare_tool`
/// binds tickets by). `None` when no run is active.
pub fn active_run_id(state: &AgentState) -> Result<Option<String>, String> {
    let runs = state.lock_runs()?;
    Ok(runs
        .iter()
        .max_by_key(|(_, run)| run.seq)
        .map(|(id, _)| id.clone()))
}

/// End the run with this id (window-close drain seam): drops the run
/// and its prepared tickets, mirroring `code_end_run`'s cleanup.
pub fn end_run(state: &AgentState, run_id: &str) -> Result<(), String> {
    state.lock_runs()?.remove(run_id);
    state
        .lock_tickets()?
        .retain(|_, ticket| ticket.run_id != run_id);
    Ok(())
}
#[cfg(test)]
mod tests;
