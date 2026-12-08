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

mod dispatch;

#[cfg(test)]
mod tests;

use dispatch::{DispatchOutcome, dispatch_tool, string_field};
use redchats_execpolicy_rules::Policy;
use redchats_protocol::Message;
use redchats_tools::{ToolRegistry, builtin_specs};
use serde_json::Value;

use crate::client::{ModelClient, ToolCallReq};
use crate::guardian::Guardian;
use crate::tools::handlers::ToolHandlers;

use super::convert::protocol_message_to_record;
use super::{SessionService, TurnContext};

/// Maximum characters kept in a tool message's `detail`.
pub const MAX_TOOL_DETAIL_CHARS: usize = 2_000;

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
    },
    /// `max_steps` model rounds were exhausted. No assistant (or
    /// other) message was appended for the exhaustion itself.
    MaxStepsExceeded,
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
    if !service.append_user(&ctx.thread_id, user_text, "now") {
        return Err(TurnError::UnknownThread(ctx.thread_id.clone()));
    }
    events.push(TurnEvent::Started {
        turn_id: ctx.turn_id,
    });

    let mut registry = ToolRegistry::new();
    for spec in builtin_specs() {
        // Built-in specs are unique by construction.
        let _ = registry.register(spec);
    }
    let specs = registry.list();

    let mut tool_seq: u64 = 0;
    for _round in 0..max_steps {
        let history = service.messages(&ctx.thread_id);
        // Streaming seam: each piece the client reports becomes an
        // AssistantDelta immediately (hence before this round's tool
        // or finish events). Clients using the trait default report
        // the full reply text once, exactly as `complete` did before.
        let reply = {
            let mut on_delta = |text: String| {
                events.push(TurnEvent::AssistantDelta { text });
            };
            model
                .complete_streaming(&history, &specs, &mut on_delta)
                .map_err(TurnError::Model)?
        };
        if reply.tool_calls.is_empty() {
            let text = reply.text;
            if !service.complete_assistant(&ctx.thread_id, &text, None, "now") {
                return Err(TurnError::UnknownThread(ctx.thread_id.clone()));
            }
            events.push(TurnEvent::Finished { text: text.clone() });
            return Ok(TurnOutcome::Completed { text });
        }
        for call in &reply.tool_calls {
            tool_seq += 1;
            events.push(TurnEvent::ToolStarted {
                name: call.name.clone(),
            });
            let id = format!("tool-{}-{tool_seq}", ctx.turn_id);
            match dispatch_tool(call, handlers, guardian, policy, &registry) {
                DispatchOutcome::Done(output) => {
                    append_tool_message(
                        service,
                        ctx,
                        tool_message(&id, call, "done", truncate_chars(&output)),
                    )?;
                    events.push(TurnEvent::ToolFinished {
                        name: call.name.clone(),
                        stat: "done".to_owned(),
                    });
                }
                DispatchOutcome::Error(detail) => {
                    append_tool_message(
                        service,
                        ctx,
                        tool_message(&id, call, "error", truncate_chars(&detail)),
                    )?;
                    events.push(TurnEvent::ToolFinished {
                        name: call.name.clone(),
                        stat: "error".to_owned(),
                    });
                }
                DispatchOutcome::Forbidden { reason } => {
                    let detail = truncate_chars(&format!("forbidden: {reason}"));
                    append_tool_message(service, ctx, tool_message(&id, call, "error", detail))?;
                    events.push(TurnEvent::ToolFinished {
                        name: call.name.clone(),
                        stat: "error".to_owned(),
                    });
                }
                DispatchOutcome::NeedsApproval { command, reason } => {
                    append_tool_message(
                        service,
                        ctx,
                        tool_message(&id, call, "needs approval", truncate_chars(&reason)),
                    )?;
                    events.push(TurnEvent::ToolFinished {
                        name: call.name.clone(),
                        stat: "needs approval".to_owned(),
                    });
                    events.push(TurnEvent::ApprovalRequested {
                        name: call.name.clone(),
                        command,
                    });
                    return Ok(TurnOutcome::NeedsApproval { call: call.clone() });
                }
            }
        }
    }
    Ok(TurnOutcome::MaxStepsExceeded)
}

/// Append one protocol tool message through the engine (the
/// protocol<->record conversion stays in `session::convert`).
fn append_tool_message(
    service: &mut SessionService,
    ctx: &TurnContext,
    message: Message,
) -> Result<(), TurnError> {
    let record = protocol_message_to_record(message);
    if service
        .engine_mut()
        .append_message(&ctx.thread_id, record, "now")
    {
        Ok(())
    } else {
        Err(TurnError::UnknownThread(ctx.thread_id.clone()))
    }
}

/// Build the protocol tool message for `call`: display verb from the
/// tool name, target from its arguments (best-effort), `stat` and
/// pre-truncated `detail` from the outcome.
fn tool_message(id: &str, call: &ToolCallReq, stat: &str, detail: String) -> Message {
    Message::Tool {
        id: id.to_owned(),
        verb: verb_for(&call.name).to_owned(),
        target: target_for(call),
        stat: Some(stat.to_owned()),
        detail: Some(detail),
        diff: None,
        files: None,
    }
}

fn verb_for(name: &str) -> &str {
    match name {
        "read_file" => "Read",
        "write_file" => "Wrote",
        "edit_file" => "Edited",
        "grep" => "Searched",
        "glob" => "Listed",
        "shell" => "Ran",
        other => other,
    }
}

/// Best-effort display target: the call's path/command/pattern
/// argument, or the tool name when none is recoverable.
fn target_for(call: &ToolCallReq) -> String {
    let Ok(args) = serde_json::from_str::<Value>(&call.args_json) else {
        return call.name.clone();
    };
    for field in ["path", "command", "pattern", "query"] {
        if let Some(value) = string_field(&args, field) {
            return value;
        }
    }
    call.name.clone()
}

/// Truncate to [`MAX_TOOL_DETAIL_CHARS`] characters; an over-long
/// detail keeps its first `MAX_TOOL_DETAIL_CHARS - 1` characters
/// plus an ellipsis, so the result is exactly the cap in chars.
fn truncate_chars(text: &str) -> String {
    if text.chars().count() <= MAX_TOOL_DETAIL_CHARS {
        return text.to_owned();
    }
    let mut out: String = text.chars().take(MAX_TOOL_DETAIL_CHARS - 1).collect();
    out.push('…');
    out
}
