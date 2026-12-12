//! `AgentState` lock accessors and turn-cancellation registry.

use std::collections::{HashMap, HashSet};
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, MutexGuard};

use super::{AgentState, GrantRecord, PendingApprovalRecord, RunRecord, TicketRecord};
use redchats_agent_core::session::SessionService;

impl AgentState {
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
    ) -> Result<MutexGuard<'_, HashMap<String, crate::agent::plans::PlanDto>>, String> {
        self.plans
            .lock()
            .map_err(|error| format!("agent plans lock poisoned: {error}"))
    }

    /// Lock live mode-switch proposal senders (see `mode_switch`).
    pub(crate) fn lock_mode_switch_pending(
        &self,
    ) -> Result<MutexGuard<'_, HashMap<String, std::sync::mpsc::Sender<bool>>>, String> {
        self.mode_switch_pending
            .lock()
            .map_err(|error| format!("agent mode-switch lock poisoned: {error}"))
    }

    /// Lock ask-once consumption (see `mode_switch`).
    pub(crate) fn lock_mode_switch_asked(
        &self,
    ) -> Result<MutexGuard<'_, HashSet<String>>, String> {
        self.mode_switch_asked
            .lock()
            .map_err(|error| format!("agent mode-switch lock poisoned: {error}"))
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

}
