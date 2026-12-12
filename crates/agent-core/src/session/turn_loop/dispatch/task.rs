//! `task` tool dispatch: delegated sub-agent sessions.

use serde_json::Value;

use redchats_execpolicy_rules::Policy;

use crate::client::{ModelClient, ModelClientFactory};
use crate::guardian::Guardian;
use crate::session::turn_loop::{
    TurnCancel, TurnEvent, TurnOutcome, run_turn_observed,
};
use crate::session::{SessionService, TurnContext, TurnMode};
use crate::tools::handlers::{ToolError, ToolHandlers, WorkerWorkspace};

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
    workspace: Option<WorkerWorkspace>,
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
    let workspace = match args.get("mode").and_then(Value::as_str) {
        None | Some("explore") => None,
        Some("implement") if ctx.mode == TurnMode::Multitask => Some(
            runtime.handlers.allocate_worker_workspace(&ctx.thread_id).map_err(DispatchOutcome::Error)?,
        ),
        Some("implement") => return Err(DispatchOutcome::Error(
            "Switch to Multitask to delegate file edits to a separate worktree.".into(),
        )),
        Some(_) => return Err(invalid("Choose explore or implement for the subagent mode.".into())),
    };
    let agent = string_field(args, "agent");
    let prompt = if let Some(agent) = agent.as_deref() {
        let instructions = runtime.handlers.agent_profile(agent)
            .ok_or_else(|| invalid(format!("No available subagent profile named {agent:?}.")))?;
        format!("Task from the parent Agent: {prompt}\n\nSubagent profile {agent}. Apply this guidance within your assigned task and tool permissions:\n{instructions}")
    } else {
        prompt.to_owned()
    };
    // Explore-subagent model override (Settings > Models): a
    // concrete model id wins, "Disable" refuses, anything else
    // (Default / Inherit from parent / unset) inherits the parent.
    let child_model = match (agent.as_deref(), ctx.subagent_model.as_deref()) {
        (Some("explore"), Some("Disable")) => {
            return Err(invalid(
                "The explore subagent is disabled in Settings > Models (Explore Subagent Model).".to_owned(),
            ));
        }
        (Some("explore"), Some(model)) if !model.is_empty() && model != "Default" && model != "Inherit from parent" => {
            model.to_owned()
        }
        _ => ctx.model.clone(),
    };
    let client = factory(&child_model).map_err(DispatchOutcome::Error)?;
    let title = string_field(args, "description").or(agent)
        .filter(|d| !d.trim().is_empty())
        .map(|title| title.chars().take(120).collect())
        .unwrap_or_else(|| "Subagent".to_owned());
    let cwd = workspace.as_ref().map_or(&ctx.cwd, |worker| &worker.root);
    let child = service.create(&title, "now", cwd.to_str());
    let mut context = service.begin_turn_with_mode(
        &child.id,
        &child_model,
        ctx.approval_mode,
        cwd.clone(),
        if workspace.is_some() { TurnMode::WorktreeWorker } else { TurnMode::Ask },
    );
    context.subagent_model = ctx.subagent_model.clone();
    Ok(PreparedTask { context, prompt, client, workspace })
}

fn run_task(
    mut task: PreparedTask,
    service: &mut SessionService,
    runtime: &TaskRuntime<'_>,
    events: &mut Vec<TurnEvent>,
) -> DispatchOutcome {
    let id = &task.context.thread_id;
    let worker_handlers = match &task.workspace {
        Some(worker) => match ToolHandlers::new(worker.root.clone()) {
            Ok(handlers) => Some(handlers),
            Err(error) => return DispatchOutcome::Error(format!("subagent {id} failed: {error}")),
        },
        None => None,
    };
    let review = task.workspace.as_ref().map_or(String::new(), |worker| {
        format!(" worktree {}. Review and apply its changes from the conversation.", worker.review_id)
    });
    let completion = if review.is_empty() { ": ".to_owned() } else { format!("{review}\n") };
    match run_turn_observed(
        service,
        &task.context,
        Some(&task.prompt),
        &mut *task.client,
        worker_handlers.as_ref().unwrap_or(runtime.handlers),
        runtime.guardian,
        runtime.policy,
        // Same hard round cap as top-level turns: a looping subagent
        // must end paused, not grow its thread forever.
        Some(100),
        events,
        None,
        runtime.depth + 1,
        runtime.cancel,
        None,
        None,
        None,
        None,
    ) {
        Ok(TurnOutcome::Completed { text }) => {
            DispatchOutcome::Done(format!("subagent {id} completed{completion}{text}"))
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
            DispatchOutcome::Error(format!("subagent {id} exceeded its step limit{review}"))
        }
        Ok(TurnOutcome::Cancelled) => {
            DispatchOutcome::Error(format!("subagent {id} stopped: cancelled{review}"))
        }
        Err(source) => DispatchOutcome::Error(format!("subagent {id} failed{review}\n{source}")),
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
