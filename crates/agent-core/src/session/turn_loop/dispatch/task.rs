//! `task` tool dispatch: delegated sub-agent sessions.

use serde_json::Value;

use redchats_execpolicy_rules::Policy;

use crate::client::{ModelClient, ModelClientFactory};
use crate::guardian::Guardian;
use crate::session::turn_loop::{
    TurnCancel, TurnEvent, TurnOutcome, run_turn_ext_hooked,
};
use crate::session::{SessionService, TurnContext, TurnMode};
use crate::tools::handlers::{ToolError, ToolHandlers};

use super::{DispatchOutcome, string_field};

mod parallel;
pub(in crate::session::turn_loop) use parallel::dispatch_task_pair;

pub(in crate::session::turn_loop) struct TaskRuntime<'a> {
    pub handlers: &'a ToolHandlers,
    pub guardian: &'a Guardian,
    pub policy: &'a Policy,
    pub factory: Option<&'a ModelClientFactory>,
    pub depth: u8,
    pub cancel: &'a TurnCancel,
}

struct PreparedTask {
    context: TurnContext,
    prompt: String,
    client: Box<dyn ModelClient + Send>,
}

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
) -> DispatchOutcome {
    let runtime = TaskRuntime { handlers, guardian, policy, factory, depth, cancel };
    match prepare_task(args, service, ctx, &runtime) {
        Ok(task) => run_task(task, service, &runtime, events),
        Err(error) => error,
    }
}

fn prepare_task(
    args: &Value,
    service: &mut SessionService,
    ctx: &TurnContext,
    runtime: &TaskRuntime<'_>,
) -> Result<PreparedTask, DispatchOutcome> {
    let invalid =
        |detail: String| DispatchOutcome::Error(ToolError::InvalidArgs { detail }.to_string());
    let Some(prompt) = string_field(args, "prompt").filter(|p| !p.trim().is_empty()) else {
        return Err(invalid("task requires a string \"prompt\"".to_owned()));
    };
    if prompt.chars().count() > 4_000 {
        return Err(invalid("Give the subagent a focused prompt under 4,000 characters.".to_owned()));
    }
    if runtime.depth >= super::super::MAX_SUBAGENT_DEPTH {
        return Err(DispatchOutcome::Error(format!(
            "subagent depth limit reached (max {}): refusing to spawn another level",
            super::super::MAX_SUBAGENT_DEPTH
        )));
    }
    let Some(factory) = runtime.factory else {
        return Err(DispatchOutcome::Error(
            "subagents unavailable: no model client factory configured".to_owned(),
        ));
    };
    let client = factory().map_err(DispatchOutcome::Error)?;
    let title = string_field(args, "description")
        .filter(|d| !d.trim().is_empty())
        .map(|title| title.chars().take(120).collect())
        .unwrap_or_else(|| "Subagent".to_owned());
    let child = service.create(&title, "now", ctx.cwd.to_str());
    let context = service.begin_turn_with_mode(
        &child.id,
        &ctx.model,
        ctx.approval_mode,
        ctx.cwd.clone(),
        TurnMode::Ask,
    );
    Ok(PreparedTask { context, prompt, client })
}

fn run_task(
    mut task: PreparedTask,
    service: &mut SessionService,
    runtime: &TaskRuntime<'_>,
    events: &mut Vec<TurnEvent>,
) -> DispatchOutcome {
    let id = &task.context.thread_id;
    match run_turn_ext_hooked(
        service,
        &task.context,
        &task.prompt,
        &mut *task.client,
        runtime.handlers,
        runtime.guardian,
        runtime.policy,
        4,
        events,
        None,
        runtime.depth + 1,
        runtime.cancel,
        None,
    ) {
        Ok(TurnOutcome::Completed { text }) => {
            DispatchOutcome::Done(format!("subagent {id} completed: {text}"))
        }
        Ok(TurnOutcome::NeedsApproval { call, .. }) => {
            let command = serde_json::from_str::<Value>(&call.args_json)
                .ok()
                .and_then(|v| string_field(&v, "command"))
                .unwrap_or_else(|| call.name.clone());
            DispatchOutcome::Error(format!(
                "subagent {id} stopped: needs approval for `{command}`"
            ))
        }
        Ok(TurnOutcome::MaxStepsExceeded) => {
            DispatchOutcome::Error(format!("subagent {id} exceeded its step limit"))
        }
        Ok(TurnOutcome::Cancelled) => {
            DispatchOutcome::Error(format!("subagent {id} stopped: cancelled"))
        }
        Err(source) => DispatchOutcome::Error(format!("subagent {id} failed: {source}")),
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
