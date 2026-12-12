//! Resolve an Agent tool approval at its original transcript position.

use redchats_agent_core::{
    guardian::{Guardian, GuardianDecision},
    session::convert::protocol_message_to_record,
    tools::handlers::{ShellOutcome, ToolHandlers},
};
use redchats_execpolicy_rules::Decision as ExecDecision;
use redchats_protocol::Message;

use super::super::state::{AgentState, PendingApprovalRecord};

/// Serialize send and approval requests for a session, including the gap
/// between an approved command and the next model round.
pub(super) struct TurnRequest {
    state: AgentState,
    session_id: String,
    cancel: redchats_agent_core::session::turn_loop::TurnCancel,
}

impl TurnRequest {
    pub(super) fn acquire(state: &AgentState, session_id: &str) -> Result<Self, String> {
        let mut active = state.turn_requests.lock().map_err(|error| error.to_string())?;
        if !active.insert(session_id.to_owned()) {
            return Err("An Agent turn is already running for this conversation.".to_owned());
        }
        let flag = match state.begin_cancellation(session_id) {
            Ok(flag) => flag,
            Err(error) => {
                active.remove(session_id);
                return Err(error);
            }
        };
        Ok(Self {
            state: state.clone(),
            session_id: session_id.to_owned(),
            cancel: redchats_agent_core::session::turn_loop::TurnCancel::from_flag(flag),
        })
    }

    pub(super) fn cancellation(&self) -> redchats_agent_core::session::turn_loop::TurnCancel {
        self.cancel.clone()
    }
}

impl Drop for TurnRequest {
    fn drop(&mut self) {
        if let Ok(mut active) = self.state.turn_requests.lock() {
            self.state.end_cancellation(&self.session_id);
            active.remove(&self.session_id);
        }
    }
}

pub(super) fn pending_record(
    state: &AgentState,
    session_id: &str,
    approval_id: &str,
) -> Result<PendingApprovalRecord, String> {
    state.lock_pending_approvals()?.get(session_id)
        .filter(|record| record.call_id == approval_id && record.continuation.is_some())
        .cloned()
        .ok_or_else(|| "This command approval is no longer pending.".to_owned())
}

pub(super) fn resolve_approval(
    state: &AgentState,
    record: PendingApprovalRecord,
    approved: bool,
    handlers: &ToolHandlers,
    guardian: &Guardian,
) -> Result<Message, String> {
    let continuation = record.continuation.as_ref().ok_or("Approval has no associated turn.")?;
    let command = record.command.as_deref().ok_or("Approval has no command.")?;
    if !continuation.mode.permits_mutations() {
        return Err("This turn does not allow commands.".to_owned());
    }
    let mut row = state.lock_sessions()?.messages(&record.session_id).pop()
        .filter(|message| matches!(message, Message::Tool { id, stat: Some(stat), .. }
            if id == &continuation.row_id && stat == "needs approval"))
        .ok_or("The pending command no longer matches the latest transcript entry.")?;

    // Consume the approval before running anything. An IPC retry cannot
    // execute the same command twice, even if saving or inference fails.
    let mut pending = state.lock_pending_approvals()?;
    if pending.get(&record.session_id) != Some(&record) {
        return Err("This command approval is no longer pending.".to_owned());
    }
    pending.remove(&record.session_id);
    drop(pending);
    state.persist_pending_approvals();
    let (status, output) = if approved {
        run_approved_command(handlers, guardian, command)
    } else {
        ("error", "The user rejected the command. It was not executed.".to_owned())
    };
    if let Message::Tool { verb, stat, detail, .. } = &mut row {
        if !approved {
            *verb = "Declined".to_owned();
        }
        *stat = Some(status.to_owned());
        *detail = Some(handlers.spill_or_truncate(&output));
    }
    if !state.lock_sessions()?.engine_mut().replace_message(&record.session_id, protocol_message_to_record(row.clone())) {
        return Err("The pending command row disappeared.".to_owned());
    }
    Ok(row)
}

fn run_approved_command(handlers: &ToolHandlers, guardian: &Guardian, command: &str) -> (&'static str, String) {
    if guardian.decide(command) == GuardianDecision::Forbidden {
        return ("error", "Execution policy forbids this command.".to_owned());
    }
    match handlers.shell_tool(command, &guardian.policy, |_| ExecDecision::Allow) {
        ShellOutcome::Executed { stdout, stderr, code } => {
            let output = format!("{stdout}\n{stderr}");
            if code == Some(0) {
                ("done", output)
            } else {
                ("error", format!("{output}\nExit status: {code:?}"))
            }
        }
        ShellOutcome::NeedsApproval { reason, .. }
        | ShellOutcome::Forbidden { reason, .. }
        | ShellOutcome::SandboxUnavailable { reason } => ("error", reason),
    }
}

