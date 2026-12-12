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
mod labels;
mod plan_tools;
mod run_impl;
use plan_tools::{append_tool_message, cancelled, handle_switch_mode, handle_todo_write, start_tool};

use run_impl::run_turn_impl;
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
use dispatch::{DispatchOutcome, TaskRuntime, attach_files, dispatch_task_pair, dispatch_tool, tool_message};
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
const STOP_DEV_SERVER: &str = "stop_dev_server";
const WEB_FETCH: &str = "web_fetch";
const WEB_SEARCH: &str = "web_search";
const SWITCH_MODE: &str = "switch_mode";
const TODO_WRITE: &str = "todo_write";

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
