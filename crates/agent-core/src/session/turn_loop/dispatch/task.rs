//! `task` tool dispatch: delegated sub-agent sessions.

use serde_json::Value;

use redchats_execpolicy_rules::Policy;

use crate::client::ModelClientFactory;
use crate::guardian::Guardian;
use crate::session::turn_loop::{
    BeforeEditHook, TurnCancel, TurnEvent, TurnOutcome, run_turn_ext_hooked,
};
use crate::session::{SessionService, TurnContext, TurnMode};
use crate::tools::handlers::{ToolError, ToolHandlers};

use super::{DispatchOutcome, string_field};

/// `task` tool: run a delegated sub-agent in its own session
/// (depth-capped). The child session persists in the same store,
/// so its full transcript stays inspectable; only its final reply
/// returns to the parent as the tool result.
#[allow(clippy::too_many_arguments)]
pub(crate) fn dispatch_task(
    args: &Value,
    service: &mut SessionService,
    ctx: &TurnContext,
    handlers: &ToolHandlers,
    guardian: &Guardian,
    policy: &Policy,
    factory: Option<&ModelClientFactory>,
    depth: u8,
    events: &mut Vec<TurnEvent>,
    cancel: &TurnCancel,
    before_edit: Option<&BeforeEditHook>,
) -> DispatchOutcome {
    let invalid =
        |detail: String| DispatchOutcome::Error(ToolError::InvalidArgs { detail }.to_string());
    let Some(prompt) = string_field(args, "prompt").filter(|p| !p.trim().is_empty()) else {
        return invalid("task requires a string \"prompt\"".to_owned());
    };
    if prompt.chars().count() > 4_000 {
        return invalid("Give the subagent a focused prompt under 4,000 characters.".to_owned());
    }
    if depth >= super::super::MAX_SUBAGENT_DEPTH {
        return DispatchOutcome::Error(format!(
            "subagent depth limit reached (max {}): refusing to spawn another level",
            super::super::MAX_SUBAGENT_DEPTH
        ));
    }
    let Some(factory) = factory else {
        return DispatchOutcome::Error(
            "subagents unavailable: no model client factory configured".to_owned(),
        );
    };
    let mut child_client = match factory() {
        Ok(client) => client,
        Err(source) => return DispatchOutcome::Error(source),
    };
    let title = string_field(args, "description")
        .filter(|d| !d.trim().is_empty())
        .map(|title| title.chars().take(120).collect())
        .unwrap_or_else(|| "Subagent".to_owned());
    let child = service.create(&title, "now", ctx.cwd.to_str());
    let child_ctx = service.begin_turn_with_mode(
        &child.id,
        &ctx.model,
        ctx.approval_mode,
        ctx.cwd.clone(),
        TurnMode::Ask,
    );
    match run_turn_ext_hooked(
        service,
        &child_ctx,
        &prompt,
        &mut *child_client,
        handlers,
        guardian,
        policy,
        4,
        events,
        None,
        depth + 1,
        cancel,
        before_edit,
    ) {
        Ok(TurnOutcome::Completed { text }) => {
            DispatchOutcome::Done(format!("subagent {} completed: {text}", child.id))
        }
        Ok(TurnOutcome::NeedsApproval { call, .. }) => {
            let command = serde_json::from_str::<Value>(&call.args_json)
                .ok()
                .and_then(|v| string_field(&v, "command"))
                .unwrap_or_else(|| call.name.clone());
            DispatchOutcome::Error(format!(
                "subagent {} stopped: needs approval for `{command}`",
                child.id
            ))
        }
        Ok(TurnOutcome::MaxStepsExceeded) => {
            DispatchOutcome::Error(format!("subagent {} exceeded its step limit", child.id))
        }
        Ok(TurnOutcome::Cancelled) => {
            DispatchOutcome::Error(format!("subagent {} stopped: cancelled", child.id))
        }
        Err(source) => DispatchOutcome::Error(format!("subagent {} failed: {source}", child.id)),
    }
}

pub(crate) fn format_executed(stdout: &str, stderr: &str, code: Option<i32>) -> String {
    let mut out = stdout.to_owned();
    for chunk in [stderr, &exit_marker(code)] {
        if chunk.is_empty() {
            continue;
        }
        if !out.is_empty() && !out.ends_with('\n') {
            out.push('\n');
        }
        out.push_str(chunk);
    }
    out
}

fn exit_marker(code: Option<i32>) -> String {
    match code {
        Some(0) => String::new(),
        Some(code) => format!("[exit code: {code}]"),
        None => "[exit code: none (signaled or failed to start)]".to_owned(),
    }
}
