//! Host-side follow-up queue for the agent turn loop (Cursor parity:
//! queued messages while a turn runs — see
//! `docs/implementation/audits/2026-12-09-cursor-parity-checklist.md`).
//!
//! While `agent_send_message` runs a turn, the frontend may queue
//! follow-up texts here instead of sending them as ordinary messages.
//! After a turn settles with a chainable status (`completed`,
//! `max_steps`, `cancelled` — never `error`/`needs_approval`), the
//! send command pops the next queued text and runs it as a subsequent
//! turn in the same invocation ([`advance_after_turn`]); chained
//! iterations are capped at [`MAX_CHAINED_TURNS`], and any remainder
//! stays queued for an explicit frontend flush via
//! [`agent_queued_messages`] + a fresh send.
//!
//! In-memory only, mirroring the cancellations registry in `state`:
//! queued texts are lost on restart and never reach the thread store.
//! This is queue-then-run only — Cursor's interrupt/steer-immediately
//! gesture (`Cmd/Ctrl+Enter`) is not implemented and is not claimed.

use std::collections::{HashMap, VecDeque};
use std::sync::MutexGuard;

use redchats_agent_core::session::TurnMode;
use tauri::State;

#[derive(Debug)]
pub(crate) struct FollowUp {
    pub text: String,
    pub steer: bool,
    pub mode: Option<TurnMode>,
    pub model: Option<String>,
    pub context_files: Vec<super::turns::project_context::FileReference>,
}


use super::state::AgentState;

/// Maximum queued follow-up messages per session. A queue at the cap
/// refuses new texts with an honest error naming the cap.
pub(crate) const MAX_QUEUED_MESSAGES: usize = 16;

/// Maximum follow-up turns one `agent_send_message` invocation may
/// chain after the initial turn. At the cap the command stops and
/// leaves any remainder queued (see the module docs).
pub(crate) const MAX_CHAINED_TURNS: usize = 8;

impl AgentState {
    /// Lock the follow-up queue (same poison policy as
    /// [`AgentState::lock_sessions`]).
    fn lock_queue(
        &self,
    ) -> Result<MutexGuard<'_, HashMap<String, VecDeque<FollowUp>>>, String> {
        self.follow_up_queue
            .lock()
            .map_err(|error| format!("agent follow-up queue lock poisoned: {error}"))
    }

    /// Append `text` to the session's follow-up queue and return the
    /// new queue length. Refuses blank text and a full queue
    /// ([`MAX_QUEUED_MESSAGES`]) with an honest error; the existing
    /// queue is left unchanged in both cases.
    #[cfg(test)]
    pub(crate) fn queue_message(&self, session_id: &str, text: &str) -> Result<usize, String> {
        self.push_follow_up(session_id, FollowUp { text: text.to_owned(), steer: false, mode: None, model: None, context_files: Vec::new() })
    }

    fn push_follow_up(&self, session_id: &str, follow_up: FollowUp) -> Result<usize, String> {
        if follow_up.text.trim().is_empty() {
            return Err("queued message text must not be empty".to_owned());
        }
        let mut queues = self.lock_queue()?;
        let queue = queues.entry(session_id.to_owned()).or_default();
        if queue.len() >= MAX_QUEUED_MESSAGES {
            return Err(format!(
                "follow-up queue is full ({MAX_QUEUED_MESSAGES} messages max); \
                 send or clear queued messages first"
            ));
        }
        if follow_up.steer {
            let position = queue.iter().position(|item| !item.steer).unwrap_or(queue.len());
            queue.insert(position, follow_up);
        } else {
            queue.push_back(follow_up);
        }
        Ok(queue.len())
    }

    /// Number of messages currently queued for the session (0 when
    /// nothing is queued). Registry surface for the frontend
    /// flush/clear flow; exercised by the unit tests below.
    #[allow(dead_code)]
    pub(crate) fn queued_count(&self, session_id: &str) -> Result<usize, String> {
        Ok(self
            .lock_queue()?
            .get(session_id)
            .map_or(0, VecDeque::len))
    }

    /// A copy of the session's queued texts in FIFO order, without
    /// removing them (peek for the frontend queue display/flush).
    pub(crate) fn peek_queue(&self, session_id: &str) -> Result<Vec<String>, String> {
        Ok(self
            .lock_queue()?
            .get(session_id)
            .map(|queue| queue.iter().map(|item| item.text.clone()).collect())
            .unwrap_or_default())
    }

    /// Pop the oldest queued text for the session, if any. Empty
    /// per-session entries are dropped so the registry does not grow
    /// one husk per session ever queued.
    #[cfg(test)]
    pub(crate) fn next_queued_text(&self, session_id: &str) -> Result<Option<String>, String> {
        Ok(self.pop_follow_up(session_id)?.map(|item| item.text))
    }

    pub(super) fn take_steering(&self, session_id: &str) -> Option<String> {
        let mut queues = self.lock_queue().ok()?;
        let queue = queues.get_mut(session_id)?;
        let next = queue.front().is_some_and(|item| item.steer)
            .then(|| queue.pop_front().map(|item| item.text)).flatten();
        if queue.is_empty() { queues.remove(session_id); }
        next
    }

    fn pop_follow_up(&self, session_id: &str) -> Result<Option<FollowUp>, String> {
        let mut queues = self.lock_queue()?;
        let Some(queue) = queues.get_mut(session_id) else {
            return Ok(None);
        };
        let next = queue.pop_front();
        if queue.is_empty() {
            queues.remove(session_id);
        }
        Ok(next)
    }

    /// Remove and return every queued text for the session in FIFO
    /// order (empty when nothing was queued). Registry surface for
    /// explicit frontend flushes; exercised by the unit tests below.
    #[allow(dead_code)]
    pub(crate) fn drain_queue(&self, session_id: &str) -> Result<Vec<String>, String> {
        Ok(self
            .lock_queue()?
            .remove(session_id)
            .map(|queue| queue.into_iter().map(|item| item.text).collect())
            .unwrap_or_default())
    }

    /// Remove the queued text at `index` (0-based FIFO position),
    /// returning the remaining queue. Out-of-range indexes are an
    /// honest error (the queue may have drained concurrently);
    /// nothing is removed.
    pub(crate) fn remove_queued_at(&self, session_id: &str, index: usize) -> Result<Vec<String>, String> {
        let mut queues = self.lock_queue()?;
        let Some(queue) = queues.get_mut(session_id) else {
            return Err(format!("no queued message at index {index}"));
        };
        if index >= queue.len() {
            return Err(format!("no queued message at index {index}"));
        }
        queue.remove(index);
        if queue.is_empty() {
            queues.remove(session_id);
            return Ok(Vec::new());
        }
        Ok(queue.iter().map(|item| item.text.clone()).collect())
    }

    /// Drop every queued text for the session without running them.
    /// Registry surface for explicit frontend clears; exercised by
    /// the unit tests below.
    #[allow(dead_code)]
    pub(crate) fn clear_queue(&self, session_id: &str) -> Result<(), String> {
        self.lock_queue()?.remove(session_id);
        Ok(())
    }
}

/// Whether a settled turn may be followed by a queued turn in the
/// same `agent_send_message` invocation. `error` and
/// `needs_approval` never chain: the queue stays put for the
/// frontend to flush (or discard) once the failure/approval is
/// resolved, rather than spending follow-ups on a broken turn.
pub(crate) fn should_chain(status: &str) -> bool {
    matches!(status, "completed" | "max_steps" | "cancelled")
}

/// The chain decision after one turn: `Some(text)` pops the next
/// queued follow-up to run as a subsequent turn, `None` stops the
/// chain in this invocation. Stops (without consuming the queue)
/// when the status is not chainable or when `chained_so_far`
/// follow-up turns have already run ([`MAX_CHAINED_TURNS`]).
#[cfg(test)]
pub(crate) fn advance_after_turn(
    state: &AgentState,
    session_id: &str,
    status: &str,
    chained_so_far: usize,
) -> Result<Option<String>, String> {
    Ok(advance_follow_up(state, session_id, status, chained_so_far)?.map(|item| item.text))
}

pub(crate) fn advance_follow_up(
    state: &AgentState,
    session_id: &str,
    status: &str,
    chained_so_far: usize,
) -> Result<Option<FollowUp>, String> {
    if !should_chain(status) || chained_so_far >= MAX_CHAINED_TURNS {
        return Ok(None);
    }
    state.pop_follow_up(session_id)
}

fn ensure_session_exists(state: &AgentState, session_id: &str) -> Result<(), String> {
    // A running turn already validated the session and holds the store
    // lock across model rounds. Queue IPC must stay responsive meanwhile.
    if state.has_live_turn(session_id)? {
        return Ok(());
    }
    let sessions = state.lock_sessions()?;
    if sessions.engine().get(session_id).is_none() {
        return Err("session not found".to_owned());
    }
    Ok(())
}

/// Queue one follow-up message for a session (command-level inner:
/// the session must exist). Returns the new queue length.
#[cfg(test)]
pub(crate) fn queue_message_inner(
    state: &AgentState,
    session_id: &str,
    text: &str,
) -> Result<usize, String> {
    ensure_session_exists(state, session_id)?;
    state.queue_message(session_id, text)
}

/// Peek a session's queued follow-ups in FIFO order (command-level
/// inner: the session must exist). Nothing is removed.
pub(crate) fn queued_messages_inner(
    state: &AgentState,
    session_id: &str,
) -> Result<Vec<String>, String> {
    ensure_session_exists(state, session_id)?;
    state.peek_queue(session_id)
}

/// Queue a follow-up message to run after the session's current (or
/// next) turn settles. Returns the new queue length. The queue is
/// in-memory only and is lost on restart.
#[tauri::command]
pub fn agent_queue_message(
    agent_state: State<'_, AgentState>,
    session_id: String,
    text: String,
    steer: Option<bool>,
    mode: Option<String>,
    model: Option<String>,
    context_files: Option<Vec<super::turns::project_context::FileReference>>,
) -> Result<usize, String> {
    let mode = mode.as_deref().map(super::turns::parse_mode).transpose()?;
    ensure_session_exists(agent_state.inner(), &session_id)?;
    let context_files = super::turns::bounded_refs(context_files);
    let steer = steer.unwrap_or(false) && context_files.is_empty();
    if text.len() > 64_000 {
        return Err("Follow-up text must be at most 64 KB.".to_owned());
    }
    agent_state.push_follow_up(&session_id, FollowUp { text, steer, mode, model, context_files })
}

/// Peek the session's queued follow-up messages in FIFO order.
/// Nothing is removed; the frontend flushes by sending a queued text
/// through `agent_send_message` once chaining has stopped.
#[tauri::command]
pub fn agent_queued_messages(
    agent_state: State<'_, AgentState>,
    session_id: String,
) -> Result<Vec<String>, String> {
    queued_messages_inner(agent_state.inner(), &session_id)
}

/// Remove one queued follow-up by FIFO index (command-level inner:
/// the session must exist). Returns the remaining queue texts.
pub(crate) fn dequeue_queued_inner(
    state: &AgentState,
    session_id: &str,
    index: usize,
) -> Result<Vec<String>, String> {
    ensure_session_exists(state, session_id)?;
    state.remove_queued_at(session_id, index)
}

/// Remove one queued follow-up message by FIFO index (the composer's
/// queue-chip ×). Returns the remaining queue in FIFO order.
#[tauri::command]
pub fn agent_dequeue_queued(
    agent_state: State<'_, AgentState>,
    session_id: String,
    index: usize,
) -> Result<Vec<String>, String> {
    dequeue_queued_inner(agent_state.inner(), &session_id, index)
}

#[cfg(test)]
mod tests;
