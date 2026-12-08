//! Application state for the agent backend.
//! Stub: the sessions/state agent replaces this file fully.

/// Managed Tauri state root (sessions, runs, checkpoints live here).
pub struct AgentState;

impl AgentState {
    pub fn new() -> Self {
        Self
    }
}

impl Default for AgentState {
    fn default() -> Self {
        Self::new()
    }
}

/// Run id of the currently executing agent run, if any (window-close seam).
pub fn active_run_id() -> Result<Option<String>, String> {
    Ok(None)
}

/// End the run with this id (window-close drain seam).
pub fn end_run(_run_id: &str) -> Result<(), String> {
    Ok(())
}
