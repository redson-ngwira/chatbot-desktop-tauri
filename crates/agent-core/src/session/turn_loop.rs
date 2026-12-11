//! turn_loop — one model/tool turn over a [`SessionService`].
//!
//! [`run_turn`] appends the user message, then alternates between
//! model rounds and tool execution: each round the history is
//! rebuilt from the service, the model completes, and either its
//! text finishes the turn (`complete_assistant` +
//! [`TurnOutcome::Completed`]) or its tool calls execute, appending
//! one protocol [`Message::Tool`] per call for the next round.
//!
//! Shell calls pass two gates, in order: the [`Guardian::decide`]
//! verdict (approval authority — `NeedsApproval` ends the turn
//! honestly as [`TurnOutcome::NeedsApproval`] with nothing executed
//! and no auto-approval), then the supplied execpolicy [`Policy`]
//! inside the shell handler itself. Callers are expected to pass
//! the guardian's own policy (`guardian.policy`) as `policy`; the
//! handler re-checks anyway, so a stricter supplied policy cannot
//! be bypassed.
//!
//! Handler failures (registry validation failures, forbidden shell
//! commands, and sandbox-unavailable shell commands — where a
//! requested sandbox could not run the command at all and nothing
//! was executed directly either — included) are appended as tool
//! messages with stat `"error"` and the turn continues — the model
//! sees the error next round. Exhausting `max_steps` model rounds
//! returns [`TurnOutcome::MaxStepsExceeded`] without appending any further
//! message and without a [`TurnEvent::Finished`] event: the outcome
//! is the signal, and the transcript ends at the last tool result.
//!
//! Tool-call dispatch lives in [`dispatch`]; tests in [`tests`].

mod cancel;
mod dispatch;
mod edit_preview;

#[cfg(test)]
mod tests;

pub use cancel::{BeforeEditHook, TurnCancel};

/// Observes activity in execution order without changing the saved transcript.
pub type SteeringHook<'a> = dyn Fn() -> Option<String> + 'a;

pub type ToolObserver<'a> = dyn Fn(&Message) + 'a;

/// Successful fenced text edit, before the row is published to the UI.
pub type EditObserver<'a> = dyn Fn(&str, &std::path::Path, Option<&str>, &str) + 'a;

pub use crate::tools::handlers::fs::MAX_EDIT_SNAPSHOT_BYTES;
use dispatch::{DispatchOutcome, TaskRuntime, dispatch_task_pair, dispatch_tool, tool_message};
use redchats_execpolicy_rules::Policy;
use redchats_protocol::Message;
use redchats_tools::{ToolRegistry, ToolSpec, builtin_specs};

use crate::client::{ModelClient, ModelClientFactory, ToolCallReq};
use crate::guardian::Guardian;
use crate::tools::handlers::ToolHandlers;

use super::convert::protocol_message_to_record;
use super::{SessionService, TurnContext};

/// Maximum characters kept in a tool message's `detail`
/// (canonical definition lives with the handlers that spill).
pub use crate::tools::handlers::MAX_TOOL_DETAIL_CHARS;

/// Deepest `task` nesting: top-level (0) → child (1) → grandchild
/// (2); a `task` call at depth 2 is refused.
pub const MAX_SUBAGENT_DEPTH: u8 = 1;
pub(super) const MAX_SUBAGENTS_PER_TURN: usize = 2;
const INSPECT_PREVIEW: &str = "inspect_browser_preview";
const INTERACT_WITH_PREVIEW: &str = "interact_with_browser_preview";
const START_DEV_SERVER: &str = "start_dev_server";

/// One observable step of a turn, in emission order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TurnEvent {
    /// The turn started (after the user message was appended).
    Started {
        /// `TurnContext::turn_id` of this turn.
        turn_id: u64,
    },
    /// One piece of visible assistant text streamed from the model
    /// during this round, in the order received and before that
    /// round's tool/finish events. Non-streaming clients surface one
    /// such event carrying the full reply text (see
    /// [`ModelClient::complete_streaming`]); reasoning never appears
    /// here because it never reaches the client's delta callback.
    AssistantDelta {
        /// The streamed text piece.
        text: String,
    },
    /// A tool call is about to be dispatched.
    ToolStarted {
        /// Tool name as requested by the model.
        name: String,
    },
    /// A tool call finished; `stat` is `"done"`, `"error"`, or
    /// `"needs approval"`, matching the appended tool message.
    ToolFinished {
        /// Tool name as requested by the model.
        name: String,
        /// Outcome stat recorded on the tool message.
        stat: String,
    },
    /// A shell call needs approval; the turn ends immediately after
    /// this event (earlier calls in the same reply have already
    /// executed and been recorded, later ones have not run).
    ApprovalRequested {
        /// Tool name (`"shell"`).
        name: String,
        /// The command awaiting approval.
        command: String,
    },
    /// The turn completed with final assistant `text`.
    Finished {
        /// The assistant text that completed the turn.
        text: String,
    },
    /// A cooperative cancellation was observed at a loop seam. No
    /// assistant message is completed for the cancellation itself;
    /// already-recorded tool messages stay in the transcript.
    Cancelled,
}

/// How a turn ended.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TurnOutcome {
    /// The model replied with text and no tool calls.
    Completed {
        /// The final assistant text (also appended to the session).
        text: String,
    },
    /// A shell call needs approval. The turn has ended; nothing was
    /// executed for this call and no approval was granted.
    NeedsApproval {
        /// The tool call awaiting approval.
        call: ToolCallReq,
        /// Persisted transcript row that must receive the decision's result.
        row_id: String,
        /// Exact command parsed by the dispatcher before it requested approval.
        command: String,
    },
    /// `max_steps` model rounds were exhausted. No assistant (or
    /// other) message was appended for the exhaustion itself.
    MaxStepsExceeded,
    /// Cooperative cancellation was observed before the next model
    /// round or tool call. In-flight work is not preempted; the loop
    /// stops at the next deterministic seam.
    Cancelled,
}

/// Failures that abort a turn outright (as opposed to tool errors,
/// which are reported to the model and the turn continues).
#[derive(Debug, thiserror::Error)]
pub enum TurnError {
    /// The turn's thread does not exist in the service.
    #[error("unknown thread: {0}")]
    UnknownThread(String),
    /// The model client returned an error.
    #[error("model error: {0}")]
    Model(String),
}

/// Run one turn. See the module docs for the loop, gating, and
/// exhaustion semantics. `max_steps` bounds model rounds (tool
/// batches the model may request), not individual tool calls.
#[allow(clippy::too_many_arguments)]
/// Run one turn with no sub-agent factory (the `task` tool then
/// refuses honestly). Prefer [`run_turn_ext`] in hosts.
pub fn run_turn(
    service: &mut SessionService,
    ctx: &TurnContext,
    user_text: &str,
    model: &mut dyn ModelClient,
    handlers: &ToolHandlers,
    guardian: &Guardian,
    policy: &Policy,
    max_steps: usize,
    events: &mut Vec<TurnEvent>,
) -> Result<TurnOutcome, TurnError> {
    run_turn_ext(
        service, ctx, user_text, model, handlers, guardian, policy, max_steps, events, None, 0,
    )
}

/// Run one turn at `depth` (0 = top-level). With a factory, the
/// `task` tool spawns child sessions (depth-capped at
/// [`MAX_SUBAGENT_DEPTH`]) whose final replies return as tool
/// results to the parent.
#[allow(clippy::too_many_arguments)]
pub fn run_turn_ext(
    service: &mut SessionService,
    ctx: &TurnContext,
    user_text: &str,
    model: &mut dyn ModelClient,
    handlers: &ToolHandlers,
    guardian: &Guardian,
    policy: &Policy,
    max_steps: usize,
    events: &mut Vec<TurnEvent>,
    factory: Option<&ModelClientFactory>,
    depth: u8,
) -> Result<TurnOutcome, TurnError> {
    run_turn_impl(
        service,
        ctx,
        Some(user_text),
        model,
        handlers,
        guardian,
        policy,
        Some(max_steps),
        events,
        factory,
        depth,
        &TurnCancel::default(),
        None,
        None,
        None,
        None,
    )
}

/// Host-facing turn runner with a cooperative [`TurnCancel`] signal
/// and a pre-edit [`BeforeEditHook`]. The hook is invoked before an
/// edit tool writes; an `Err` detail refuses that edit without
/// touching the file. Cancellation is checked at loop seams only —
/// a blocked syscall or in-flight model request is not preempted.
#[allow(clippy::too_many_arguments)]
pub fn run_turn_ext_hooked(
    service: &mut SessionService,
    ctx: &TurnContext,
    user_text: &str,
    model: &mut dyn ModelClient,
    handlers: &ToolHandlers,
    guardian: &Guardian,
    policy: &Policy,
    max_steps: usize,
    events: &mut Vec<TurnEvent>,
    factory: Option<&ModelClientFactory>,
    depth: u8,
    cancel: &TurnCancel,
    before_edit: Option<&BeforeEditHook>,
) -> Result<TurnOutcome, TurnError> {
    run_turn_observed(
        service, ctx, Some(user_text), model, handlers, guardian, policy, Some(max_steps),
        events, factory, depth, cancel, before_edit, None, None, None,
    )
}

/// Run a turn with a host observer for tool starts and persisted results.
/// Without a round cap, the model, approval, cancellation, or a runtime error ends the turn.
#[allow(clippy::too_many_arguments)]
pub fn run_turn_observed(
    service: &mut SessionService,
    ctx: &TurnContext,
    user_text: Option<&str>,
    model: &mut dyn ModelClient,
    handlers: &ToolHandlers,
    guardian: &Guardian,
    policy: &Policy,
    max_steps: Option<usize>,
    events: &mut Vec<TurnEvent>,
    factory: Option<&ModelClientFactory>,
    depth: u8,
    cancel: &TurnCancel,
    before_edit: Option<&BeforeEditHook>,
    observer: Option<&ToolObserver<'_>>,
    edit_observer: Option<&EditObserver<'_>>,
    steering: Option<&SteeringHook<'_>>,
) -> Result<TurnOutcome, TurnError> {
    run_turn_impl(
        service,
        ctx,
        user_text,
        model,
        handlers,
        guardian,
        policy,
        max_steps,
        events,
        factory,
        depth,
        cancel,
        before_edit,
        observer,
        edit_observer,
        steering,
    )
}

#[allow(clippy::too_many_arguments)]
#[expect(
    clippy::too_many_lines,
    reason = "one loop: splitting the batch dispatch would scatter cancel/sequence state"
)]
fn run_turn_impl(
    service: &mut SessionService,
    ctx: &TurnContext,
    user_text: Option<&str>,
    model: &mut dyn ModelClient,
    handlers: &ToolHandlers,
    guardian: &Guardian,
    policy: &Policy,
    max_steps: Option<usize>,
    events: &mut Vec<TurnEvent>,
    factory: Option<&ModelClientFactory>,
    depth: u8,
    cancel: &TurnCancel,
    before_edit: Option<&BeforeEditHook>,
    observer: Option<&ToolObserver<'_>>,
    edit_observer: Option<&EditObserver<'_>>,
    steering: Option<&SteeringHook<'_>>,
) -> Result<TurnOutcome, TurnError> {
    if let Some(text) = user_text {
        if !service.append_user_with_mode(&ctx.thread_id, text, "now", ctx.mode.user_label().map(str::to_owned)) {
            return Err(TurnError::UnknownThread(ctx.thread_id.clone()));
        }
        if let Some(observe) = observer
            && let Some(message) = service.messages(&ctx.thread_id).last()
        {
            observe(message);
        }
    } else if service.engine().get(&ctx.thread_id).is_none() {
        return Err(TurnError::UnknownThread(ctx.thread_id.clone()));
    }
    events.push(TurnEvent::Started {
        turn_id: ctx.turn_id,
    });
    model.set_turn_mode(ctx.mode);
    if cancel.is_cancelled() {
        return cancelled(events);
    }

    let mut registry = ToolRegistry::new();
    for spec in builtin_specs() {
        // Built-in specs are unique by construction.
        let _ = registry.register(spec);
    }
    let mut specs = registry.list();
    specs.retain(|spec| dispatch::mode_policy::permits(ctx.mode, &spec.name));

    let mut tool_seq: u64 = 0;
    let mut subagents = if user_text.is_some() {
        0
    } else {
        service.messages(&ctx.thread_id).iter().rev()
            .take_while(|message| !matches!(message, Message::User { .. }))
            .filter(|message| matches!(message, Message::Tool { name: Some(name), .. } if name == "task"))
            .count()
    };
    if subagents >= MAX_SUBAGENTS_PER_TURN {
        specs.retain(|spec| spec.name != "task");
    }
    let mut next_steering = None;
    let mut round = 0;
    loop {
        round += 1;
        if max_steps.is_some_and(|limit| round > limit) {
            return Ok(TurnOutcome::MaxStepsExceeded);
        }
        // Deterministic seams only: in-flight work is not preempted.
        if cancel.is_cancelled() {
            return cancelled(events);
        }
        if let Some(text) = next_steering.take().or_else(|| steering.and_then(|take| take())) {
            let message = Message::User {
                id: format!("steer-{}-{round}", ctx.turn_id),
                text,
                mode: ctx.mode.user_label().map(str::to_owned),
            };
            append_tool_message(service, ctx, observer, message)?;
        }
        let history = service.messages(&ctx.thread_id);
        let mut round_specs = specs.clone();
        if ctx.mode.permits_mutations() && model.can_start_dev_server() {
            round_specs.push(ToolSpec {
                name: START_DEV_SERVER.into(),
                description: "Start the project's development server on an explicit local port and open Browser after it responds.".into(),
                input_schema_json: r#"{"type":"object","properties":{"program":{"type":"string"},"args":{"type":"array","items":{"type":"string"}},"port":{"type":"integer","minimum":1024,"maximum":65535},"directory":{"type":"string"}},"required":["program","port"],"additionalProperties":false}"#.into(),
            });
        }
        if model.can_inspect_preview() {
            round_specs.push(ToolSpec {
                name: INSPECT_PREVIEW.to_owned(),
                description: "Inspect the local browser page the user shared with this conversation.".to_owned(),
                input_schema_json: r#"{"type":"object","properties":{},"additionalProperties":false}"#.to_owned(),
            });
            if ctx.mode.permits_mutations() {
                round_specs.push(ToolSpec {
                    name: INTERACT_WITH_PREVIEW.to_owned(),
                    description: "Request an approved local route, reload, click, or text input in the connected browser.".to_owned(),
                    input_schema_json: r#"{"type":"object","properties":{"action":{"type":"string","enum":["click","type","navigate","reload"]},"snapshot":{"type":"integer"},"element":{"type":"integer"},"text":{"type":"string","maxLength":200},"path":{"type":"string","maxLength":512}},"required":["action","snapshot"],"additionalProperties":false}"#.to_owned(),
                });
            }
        }
        // Streaming seam: each reported piece becomes an
        // AssistantDelta immediately, before this round's finish.
        let reply = {
            let mut on_delta = |text: String| {
                events.push(TurnEvent::AssistantDelta { text });
            };
            model
                .complete_streaming(&history, &round_specs, &mut on_delta)
        };
        // Cancel during the round stops before dispatching its tools.
        if cancel.is_cancelled() {
            return cancelled(events);
        }
        let reply = reply.map_err(TurnError::Model)?;
        if reply.tool_calls.is_empty() {
            next_steering = steering.and_then(|take| take());
            if next_steering.is_some() { continue; }
            let text = reply.text;
            if !service.complete_assistant(&ctx.thread_id, &text, None, "now") {
                return Err(TurnError::UnknownThread(ctx.thread_id.clone()));
            }
            events.push(TurnEvent::Finished { text: text.clone() });
            return Ok(TurnOutcome::Completed { text });
        }
        let mut pending_parallel = None;
        for (index, call) in reply.tool_calls.iter().enumerate() {
            if pending_parallel.is_none() && cancel.is_cancelled() {
                return cancelled(events);
            }
            tool_seq += 1;
            let ((id, call_id), prepared) = match pending_parallel.take() {
                Some((keys, outcome)) => (keys, Some(outcome)),
                None => (start_tool(call, ctx, round, tool_seq, observer, events), None),
            };
            let mut applied_edit = None;
            let mut browser_url = None;
            let next_task = reply.tool_calls.get(index + 1).filter(|next| next.name == "task");
            let outcome = if let Some(outcome) = prepared {
                outcome
            } else if ctx.mode.permits_mutations()
                && depth == 0
                && factory.is_some()
                && call.name == "task"
                && subagents + 2 <= MAX_SUBAGENTS_PER_TURN
                && let Some(next) = next_task
            {
                let next_keys = start_tool(next, ctx, round, tool_seq + 1, observer, events);
                let runtime = TaskRuntime { handlers, guardian, policy, factory, depth, cancel };
                let [first, second] = dispatch_task_pair([call, next], service, ctx, &runtime);
                pending_parallel = Some((next_keys, second));
                subagents += 2;
                specs.retain(|spec| spec.name != "task");
                first
            } else if call.name == INSPECT_PREVIEW {
                let empty_object = serde_json::from_str::<serde_json::Value>(&call.args_json)
                    .is_ok_and(|value| value.as_object().is_some_and(|object| object.is_empty()));
                if !empty_object {
                    DispatchOutcome::Error("Browser inspection takes an empty argument object.".into())
                } else if !round_specs.iter().any(|spec| spec.name == INSPECT_PREVIEW) {
                    DispatchOutcome::Error("No browser preview was shared for this request.".into())
                } else {
                    match model.inspect_preview() {
                        Ok(output) => DispatchOutcome::Done(output),
                        Err(error) => DispatchOutcome::Error(error),
                    }
                }
            } else if call.name == START_DEV_SERVER {
                if !round_specs.iter().any(|spec| spec.name == START_DEV_SERVER) {
                    DispatchOutcome::Error("This turn cannot start a development server.".into())
                } else {
                    match model.start_dev_server(&ctx.cwd, &call.args_json, cancel) {
                        Ok(result) => {
                            browser_url = Some(result.url);
                            DispatchOutcome::Done(result.detail)
                        }
                        Err(error) => DispatchOutcome::Error(error),
                    }
                }
            } else if call.name == INTERACT_WITH_PREVIEW {
                if !round_specs.iter().any(|spec| spec.name == INTERACT_WITH_PREVIEW) {
                    DispatchOutcome::Error("Preview interaction is unavailable in this turn.".into())
                } else {
                    match model.interact_with_preview(&call.args_json, cancel) {
                        Ok(output) => DispatchOutcome::Done(output),
                        Err(error) => DispatchOutcome::Error(error),
                    }
                }
            } else if call.name == "task" && subagents >= MAX_SUBAGENTS_PER_TURN {
                DispatchOutcome::Error("This turn has reached its subagent limit.".to_owned())
            } else {
                if call.name == "task" {
                    subagents += 1;
                    if subagents == MAX_SUBAGENTS_PER_TURN {
                        specs.retain(|spec| spec.name != "task");
                    }
                }
                dispatch_tool(
                    call,
                    handlers,
                    guardian,
                    policy,
                    &registry,
                    service,
                    ctx,
                    factory,
                    depth,
                    events,
                    cancel,
                    before_edit,
                    &mut applied_edit,
                )
            };
            match outcome {
                DispatchOutcome::Done(output) => {
                    let mut message = tool_message(
                        &id, &call_id, call, "done", handlers.spill_or_truncate(&output),
                    );
                    if let Some(edit) = applied_edit {
                        edit_preview::attach(&edit, &mut message, edit_observer);
                    }
                    append_tool_message(service, ctx, observer, message)?;
                    if let Some(url) = browser_url {
                        append_tool_message(service, ctx, observer, Message::BrowserArtifact {
                            id: format!("{id}-preview"),
                            title: "Development preview".into(),
                            url,
                        })?;
                    }
                    events.push(TurnEvent::ToolFinished {
                        name: call.name.clone(),
                        stat: "done".to_owned(),
                    });
                }
                DispatchOutcome::Error(detail) => {
                    append_tool_message(
                        service,
                        ctx,
                        observer,
                        tool_message(
                            &id,
                            &call_id,
                            call,
                            "error",
                            handlers.spill_or_truncate(&detail),
                        ),
                    )?;
                    events.push(TurnEvent::ToolFinished {
                        name: call.name.clone(),
                        stat: "error".to_owned(),
                    });
                }
                DispatchOutcome::Forbidden { reason } => {
                    let detail = handlers.spill_or_truncate(&format!("forbidden: {reason}"));
                    append_tool_message(
                        service,
                        ctx,
                        observer,
                        tool_message(&id, &call_id, call, "error", detail),
                    )?;
                    events.push(TurnEvent::ToolFinished {
                        name: call.name.clone(),
                        stat: "error".to_owned(),
                    });
                }
                DispatchOutcome::NeedsApproval { command, reason } => {
                    append_tool_message(
                        service,
                        ctx,
                        observer,
                        tool_message(
                            &id,
                            &call_id,
                            call,
                            "needs approval",
                            handlers.spill_or_truncate(&reason),
                        ),
                    )?;
                    events.push(TurnEvent::ToolFinished {
                        name: call.name.clone(),
                        stat: "needs approval".to_owned(),
                    });
                    events.push(TurnEvent::ApprovalRequested {
                        name: call.name.clone(),
                        command: command.clone(),
                    });
                    return Ok(TurnOutcome::NeedsApproval { call: call.clone(), row_id: id, command });
                }
            }
        }
        if cancel.is_cancelled() {
            return cancelled(events);
        }
    }
}

fn start_tool(
    call: &ToolCallReq,
    ctx: &TurnContext,
    round: usize,
    sequence: u64,
    observer: Option<&ToolObserver<'_>>,
    events: &mut Vec<TurnEvent>,
) -> (String, String) {
    events.push(TurnEvent::ToolStarted { name: call.name.clone() });
    let id = format!("tool-{}-{sequence}-r{round}", ctx.turn_id);
    let call_id = call.id.clone().filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| format!("call-{}-{sequence}", ctx.turn_id));
    if let Some(observe) = observer {
        let mut row = tool_message(&id, &call_id, call, "running", String::new());
        if let Message::Tool { args_json, .. } = &mut row {
            *args_json = None;
        }
        observe(&row);
    }
    (id, call_id)
}

/// Finish a cancelled turn at a loop seam. No assistant completion
/// is appended (the model never produced a final answer); tool rows
/// already recorded earlier in the turn remain in the transcript.
fn cancelled(events: &mut Vec<TurnEvent>) -> Result<TurnOutcome, TurnError> {
    events.push(TurnEvent::Cancelled);
    Ok(TurnOutcome::Cancelled)
}

/// Append one protocol tool message through the engine (the
/// protocol<->record conversion stays in `session::convert`).
fn append_tool_message(
    service: &mut SessionService,
    ctx: &TurnContext,
    observer: Option<&ToolObserver<'_>>,
    message: Message,
) -> Result<(), TurnError> {
    let record = protocol_message_to_record(message.clone());
    if service
        .engine_mut()
        .append_message(&ctx.thread_id, record, "now")
    {
        if let Some(observe) = observer {
            observe(&message);
        }
        Ok(())
    } else {
        Err(TurnError::UnknownThread(ctx.thread_id.clone()))
    }
}
