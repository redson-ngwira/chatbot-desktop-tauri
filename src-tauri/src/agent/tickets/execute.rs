//! Ticket execution (`code_execute_tool` inner) and the chat-turn
//! approval resume (`agent_execute_approved_shell` inner). See the
//! parent module docs for the consumed-once and approval-seam rules.

use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};

use serde_json::Value;

use redchats_agent_core::guardian::GuardianDecision;
use redchats_agent_core::session::convert::protocol_message_to_record;
use redchats_agent_core::tools::handlers::{ShellOutcome, ToolHandlers};
use redchats_code_core::policy::{
    ApprovalOutcome, Decision as CoreDecision, Requirement, approval_outcome,
};
use redchats_config::AgentConfig;
use redchats_protocol::{Decision, Message};

use super::dispatch::{dispatch_prepared, format_executed, run_shell, truncate_chars};
use super::shapes::{ApprovedShellResult, ToolResult, ToolTrace};
use super::{check_command, grant_key_for, grant_record_for, guardian_default, string_field};
use crate::agent::state::{AgentState, TicketRecord};

static NEXT_TOOL_MSG_SEQ: AtomicU64 = AtomicU64::new(0);

type CmdResult<T> = Result<T, String>;

fn core_decision(decision: Option<Decision>) -> Option<CoreDecision> {
    decision.map(|decision| match decision {
        Decision::Automatic => CoreDecision::Automatic,
        Decision::Once => CoreDecision::Once,
        Decision::Always => CoreDecision::Always,
        Decision::Decline => CoreDecision::Decline,
    })
}

fn tool_result(
    ticket_id: &str,
    ticket: &TicketRecord,
    ok: bool,
    output: Option<Value>,
    error: Option<String>,
    outcome: ApprovalOutcome,
) -> ToolResult {
    ToolResult {
        call_id: ticket.call_id.clone(),
        tool: ticket.tool.clone(),
        ok,
        output,
        error,
        trace: ToolTrace {
            ticket_id: ticket_id.to_owned(),
            kind: ticket.kind,
            requirement: ticket.requirement,
            outcome,
        },
    }
}

fn decline_text(decline_reason: Option<&str>) -> String {
    decline_reason
        .filter(|reason| !reason.trim().is_empty())
        .unwrap_or("Declined by user.")
        .to_owned()
}

fn update_ticket(
    state: &AgentState,
    ticket_id: &str,
    update: impl FnOnce(&mut TicketRecord),
) -> CmdResult<()> {
    let mut tickets = state.lock_tickets()?;
    match tickets.get_mut(ticket_id) {
        Some(record) => {
            update(record);
            Ok(())
        }
        None => Err(format!("unknown ticket: {ticket_id}")),
    }
}

/// Consume a ticket without dispatching (declined/forbidden/invalid).
fn consume(state: &AgentState, ticket_id: &str) -> CmdResult<()> {
    update_ticket(state, ticket_id, |record| {
        record.consumed = true;
        record.executing = false;
    })
}

/// Trace outcome for a dispatched call: core fail-closed verdict,
/// except guardian-Allow shell under automatic/missing decision,
/// which runs automatically (trace `automatic`).
fn default_outcome(
    ticket: &TicketRecord,
    decision: Option<Decision>,
    shell_verdict: Option<GuardianDecision>,
) -> ApprovalOutcome {
    if matches!(ticket.tool.as_str(), "shell" | "run_project_command")
        && matches!(decision, None | Some(Decision::Automatic))
        && shell_verdict == Some(GuardianDecision::Allow)
    {
        return ApprovalOutcome::Automatic;
    }
    approval_outcome(ticket.requirement, core_decision(decision), false)
}

pub(super) fn execute_tool_inner(
    state: &AgentState,
    ticket_id: &str,
    decision: Option<Decision>,
    decline_reason: Option<String>,
    journal_dir: Option<PathBuf>,
) -> CmdResult<ToolResult> {
    let ticket = {
        let tickets = state.lock_tickets()?;
        tickets
            .get(ticket_id)
            .cloned()
            .ok_or_else(|| format!("unknown ticket: {ticket_id}"))?
    };
    if ticket.consumed {
        return Err(format!("ticket already consumed: {ticket_id}"));
    }
    let run = {
        let runs = state.lock_runs()?;
        runs.get(&ticket.run_id)
            .cloned()
            .ok_or_else(|| format!("run not active for ticket: {ticket_id}"))?
    };
    let args: Value = serde_json::from_str(&ticket.arguments_json).unwrap_or(Value::Null);

    if decision == Some(Decision::Decline) {
        consume(state, ticket_id)?;
        return Ok(tool_result(
            ticket_id,
            &ticket,
            false,
            None,
            Some(decline_text(decline_reason.as_deref())),
            ApprovalOutcome::Declined,
        ));
    }
    if ticket.requirement == Requirement::Forbidden {
        consume(state, ticket_id)?;
        return Ok(tool_result(
            ticket_id,
            &ticket,
            false,
            None,
            Some("forbidden: this tool call is not permitted for the active run".to_owned()),
            ApprovalOutcome::Forbidden,
        ));
    }

    let mut shell_verdict = None;
    if matches!(ticket.tool.as_str(), "shell" | "run_project_command") {
        let command_opt = if ticket.tool == "shell" {
            string_field(&args, "command")
        } else {
            check_command(&args)
        };
        let Some(command) = command_opt else {
            consume(state, ticket_id)?;
            let detail = if ticket.tool == "shell" {
                "shell requires a string \"command\"".to_owned()
            } else {
                "run_project_command requires a string \"command\" or a string \"program\" with an optional string-array \"args\"".to_owned()
            };
            return Ok(tool_result(
                ticket_id,
                &ticket,
                false,
                None,
                Some(
                    redchats_agent_core::tools::handlers::ToolError::InvalidArgs { detail }
                        .to_string(),
                ),
                default_outcome(&ticket, decision, None),
            ));
        };
        let verdict = guardian_default().decide(&command);
        shell_verdict = Some(verdict);
        if verdict == GuardianDecision::Forbidden {
            consume(state, ticket_id)?;
            return Ok(tool_result(
                ticket_id,
                &ticket,
                false,
                None,
                Some("forbidden: guardian forbids this command".to_owned()),
                ApprovalOutcome::Forbidden,
            ));
        }
        if matches!(decision, None | Some(Decision::Automatic))
            && verdict == GuardianDecision::NeedsApproval
            // A persisted Always grant stored `automatic` at prepare
            // time; it satisfies this seam (guardian Forbidden above
            // still refuses outright).
            && ticket.requirement == Requirement::NeedsApproval
        {
            // Approval-resume seam: NOT consumed (see module docs).
            return Ok(tool_result(
                ticket_id,
                &ticket,
                false,
                None,
                Some(
                    "needs approval: guardian requires approval for this command; not executed"
                        .to_owned(),
                ),
                ApprovalOutcome::Declined,
            ));
        }
    }

    let shell_allow = matches!(ticket.tool.as_str(), "shell" | "run_project_command")
        && shell_verdict == Some(GuardianDecision::Allow);
    if ticket.requirement == Requirement::NeedsApproval
        && matches!(decision, None | Some(Decision::Automatic))
        && !shell_allow
    {
        consume(state, ticket_id)?;
        return Ok(tool_result(
            ticket_id,
            &ticket,
            false,
            None,
            Some(decline_text(decline_reason.as_deref())),
            ApprovalOutcome::Declined,
        ));
    }

    // Folder hooks gate (fail-closed): a deny consumes the ticket
    // without dispatching. Runs after approval/guardian checks so
    // declined/forbidden calls never invoke hook commands.
    {
        let home = crate::agent::hooks_gate::env_home();
        let command = match ticket.tool.as_str() {
            "shell" => string_field(&args, "command"),
            "run_project_command" => check_command(&args),
            _ => None,
        };
        match crate::agent::hooks_gate::pre_tool_gate(
            PathBuf::from(&run.root).as_path(),
            home.as_deref(),
            &ticket.tool,
            &ticket.arguments_json,
            command.as_deref(),
        ) {
            crate::agent::hooks_gate::GateDecision::Deny { reason } => {
                consume(state, ticket_id)?;
                return Ok(tool_result(
                    ticket_id,
                    &ticket,
                    false,
                    None,
                    Some(format!("{reason} (tool not executed)")),
                    ApprovalOutcome::Declined,
                ));
            }
            crate::agent::hooks_gate::GateDecision::Allow { .. } => {}
        }
    }

    update_ticket(state, ticket_id, |record| {
        record.consumed = true;
        record.executing = true;
    })?;
    let journal = journal_dir.map(|dir| (run.account.clone(), dir));
    let mut dispatched = dispatch_prepared(&ticket, &args, &run.root, decision, journal.as_ref());
    // Post-tool hooks: messages only, appended to string output.
    let post_messages = {
        let home = crate::agent::hooks_gate::env_home();
        crate::agent::hooks_gate::post_tool_messages(
            PathBuf::from(&run.root).as_path(),
            home.as_deref(),
            &ticket.tool,
            &ticket.arguments_json,
            dispatched.ok,
        )
    };
    let _ = update_ticket(state, ticket_id, |record| record.executing = false);
    // Persisted Always grant: only an explicit `always` decision on
    // a successful dispatch records (decline/`once` never do, a
    // failed dispatch never does). The key is recomputed from the
    // ticket kind + arguments, exactly as at prepare time.
    if decision == Some(Decision::Always)
        && dispatched.ok
        && let Some(key) = grant_key_for(ticket.kind, &args)
    {
        state.record_grant(grant_record_for(&key));
    }
    if !post_messages.is_empty() {
        let note = post_messages.join("\n");
        match &mut dispatched.output {
            Some(Value::String(text)) => text.push_str(&format!("\n[hook] {note}")),
            Some(other) => *other = serde_json::json!({ "result": other.clone(), "hookMessages": post_messages }),
            None => dispatched.output = Some(Value::String(format!("[hook] {note}"))),
        }
        if !dispatched.ok
            && let Some(error) = &mut dispatched.error
        {
            error.push_str(&format!(" [hook] {note}"));
        }
    }
    let outcome = dispatched
        .outcome
        .unwrap_or_else(|| default_outcome(&ticket, decision, shell_verdict));
    Ok(tool_result(
        ticket_id,
        &ticket,
        dispatched.ok,
        dispatched.output,
        dispatched.error,
        outcome,
    ))
}

/// Execute one user-approved shell command for a chat session and
/// append its tool row. Continues nothing: the model sees the row
/// when the UI next calls `agent_send_message` with the session
/// history. `decision` must be `once`, and a pending approval for
/// this session whose command exactly matches `command` must exist
/// (checked before anything executes; the record is cleared only
/// after the command has executed and its tool row is appended).
/// The working directory is the session's bound root when it has
/// one (`turns::cwd::resolve_send_cwd`), never a guessed cwd.
pub(super) fn execute_approved_shell_inner(
    state: &AgentState,
    session_id: &str,
    command: &str,
    cwd: &str,
    decision: Option<Decision>,
) -> CmdResult<ApprovedShellResult> {
    if decision != Some(Decision::Once) {
        return Err("agent_execute_approved_shell requires decision \"once\"".to_owned());
    }
    if command.trim().is_empty() {
        return Err("command must not be empty".to_owned());
    }
    // Session-root resolution first: unknown session and invalid
    // roots are honest errors here ("session not found" included).
    let (cwd_path, _) = crate::agent::turns::cwd::resolve_send_cwd(state, session_id, cwd)?;
    {
        let pending = state.lock_pending_approvals()?;
        let matched = pending
            .get(session_id)
            .filter(|record| record.continuation.is_none())
            .and_then(|record| record.command.as_deref())
            == Some(command);
        if !matched {
            return Err("no pending approval matches this command for this session".to_owned());
        }
    }
    let handlers = ToolHandlers::try_sandboxed_from_config(cwd_path, &AgentConfig::default(), &[])
        .map_err(|error| error.to_string())?;
    let guardian = guardian_default();
    if guardian.decide(command) == GuardianDecision::Forbidden {
        return Err("guardian forbids this command".to_owned());
    }
    let (stdout, stderr, code) = match run_shell(&handlers, command, &guardian, true) {
        ShellOutcome::Executed {
            stdout,
            stderr,
            code,
        } => (stdout, stderr, code),
        ShellOutcome::NeedsApproval { reason, .. } => {
            return Err(format!("needs approval: {reason}"));
        }
        ShellOutcome::Forbidden { reason, .. } => return Err(reason),
        ShellOutcome::SandboxUnavailable { reason } => {
            return Err(format!("sandbox unavailable: {reason}"));
        }
    };
    let flattened = format_executed(&stdout, &stderr, code);
    let stat = if code == Some(0) { "done" } else { "error" };
    let seq = NEXT_TOOL_MSG_SEQ.fetch_add(1, Ordering::Relaxed) + 1;
    let message = Message::Tool {
        id: format!("tool-approved-{seq}"),
        verb: "Ran".to_owned(),
        target: command.to_owned(),
        stat: Some(stat.to_owned()),
        detail: Some(truncate_chars(&flattened)),
        diff: None,
        files: None,
        call_id: None,
        name: None,
        args_json: None,
    };
    {
        let mut sessions = state.lock_sessions()?;
        let record = protocol_message_to_record(message);
        if !sessions
            .engine_mut()
            .append_message(session_id, record, "now")
        {
            return Err("session not found".to_owned());
        }
    }
    state.persist()?;
    // Only now — command executed, tool row appended and persisted —
    // does the pending approval resolve. Every refusal above (no
    // exact pending match, guardian-forbidden, sandbox unavailable,
    // needs-approval) returns earlier and leaves the record intact.
    if let Ok(mut pending) = state.lock_pending_approvals()
        && pending.get(session_id).and_then(|r| r.command.as_deref()) == Some(command)
    {
        pending.remove(session_id);
    }
    state.persist_pending_approvals();
    Ok(ApprovedShellResult {
        status: stat.to_owned(),
        output: flattened,
    })
}

#[cfg(test)]
mod tests;
