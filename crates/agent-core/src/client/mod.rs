//! client — the model-client seam for the turn loop.
//!
//! [`ModelClient`] is the object-safe trait the turn loop drives: it
//! hands the model the conversation history assembled so far plus the
//! tool specs it may call, and gets back either plain text or a batch
//! of tool calls. Concrete transports (HTTP, in-process, ...) live
//! outside this crate; this module only fixes the seam.
//!
//! [`ScriptedModel`] is a test-only double gated on `cfg(test)`: it
//! replays a fixed queue of replies and records every history it was
//! shown. It is deliberately not shipped in non-test builds.

#[cfg(test)]
use std::collections::VecDeque;

use redchats_protocol::Message;
use redchats_tools::ToolSpec;

/// One tool invocation requested by the model.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ToolCallReq {
    /// Tool name, e.g. `read_file`.
    pub name: String,
    /// JSON-object argument text for the tool.
    pub args_json: String,
    /// Provider/server-supplied call id when the transport carries
    /// one (the signed-in gateway's `/api/agent/turn` echoes server
    /// ids verbatim; env providers may supply theirs too). `None`
    /// when the client supplied none — the turn loop then
    /// synthesises a stable `call-{turn_id}-{seq}` id for storage.
    pub id: Option<String>,
}

/// One model completion: final text and/or tool calls.
///
/// A reply with no tool calls is the model's final answer for the
/// turn; a reply with tool calls asks the turn loop to execute them
/// and then complete again with the tool results in history.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ModelReply {
    /// Assistant text accompanying the reply (may be empty when tool
    /// calls are present).
    pub text: String,
    /// Provider reasoning text for this round (`reasoning_content` /
    /// thinking deltas), concatenated in arrival order. Kept apart
    /// from `text` — never folded into the visible answer — so the
    /// turn loop can persist it as the round's expandable thought
    /// body. Empty for providers/routes that send no reasoning.
    pub reasoning: String,
    /// Tool calls to execute, in order.
    pub tool_calls: Vec<ToolCallReq>,
}

pub struct DevServerResult {
    pub url: String,
    pub detail: String,
}

/// User decision on a model-proposed mode switch (`switch_mode`
/// tool): Switch applies the new mode mid-turn, Skip keeps the
/// current mode and the turn continues building.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ModeSwitchDecision {
    Switch,
    Skip,
}

/// Object-safe model client used by the turn loop.
pub trait ModelClient {
    fn set_turn_mode(&mut self, _mode: crate::session::TurnMode) {}

    fn can_start_dev_server(&self) -> bool {
        false
    }

    fn start_dev_server(
        &self,
        _workspace: &std::path::Path,
        _arguments: &str,
        _cancel: &crate::session::turn_loop::TurnCancel,
    ) -> Result<DevServerResult, String> {
        Err("Development servers are unavailable in this host.".into())
    }

    /// Stop this conversation's dev server (`stop_dev_server` tool).
    /// Default: unavailable in this host, mirroring start.
    fn stop_dev_server(&self) -> Result<String, String> {
        Err("Development servers are unavailable in this host.".into())
    }

    /// Whether this host can fetch a URL for the model (`web_fetch`
    /// tool). Default false; desktop hosts implement it host-side so
    /// fetching never becomes a backend SSRF surface.
    fn can_fetch_web(&self) -> bool {
        false
    }

    /// Fetch `url` and return readable text (HTML stripped), bounded.
    /// Default: unavailable in this host.
    fn fetch_url(&self, _url: &str, _cancel: &crate::session::turn_loop::TurnCancel) -> Result<String, String> {
        Err("Web fetching is unavailable in this host.".into())
    }

    /// Ask the user about a model-proposed mode switch (`switch_mode`
    /// tool), blocking until they decide or the host's prompt times
    /// out (timeout = Skip). Desktop hosts implement this against
    /// the pending-switch registry; default: unavailable.
    fn decide_mode_switch(
        &self,
        _thread_id: &str,
        _reason: &str,
    ) -> Result<ModeSwitchDecision, String> {
        Err("Mode switching is unavailable in this host.".into())
    }

    /// Persist plan to-do statuses after a `todo_write` call
    /// (`(index, pending|in-progress|completed)` pairs, indexes into
    /// the plan's to-do list). Desktop hosts rewrite the saved plan
    /// document; default: unavailable.
    fn apply_plan_todos(&self, _plan_id: &str, _updates: &[(usize, &str)]) -> Result<(), String> {
        Err("Plan to-do tracking is unavailable in this host.".into())
    }

    /// Whether the host has permission to inspect a preview for this turn.
    fn can_inspect_preview(&self) -> bool {
        false
    }

    /// Return a read-only snapshot from the host's current preview.
    fn inspect_preview(&self) -> Result<String, String> {
        Err("No browser preview is connected to this conversation.".into())
    }

    /// Request a confirmed, scoped interaction with the desktop preview.
    fn interact_with_preview(
        &self,
        _arguments: &str,
        _cancel: &crate::session::turn_loop::TurnCancel,
    ) -> Result<String, String> {
        Err("No browser preview is connected to this conversation.".into())
    }

    /// Complete one model round over `history`, offering `tools`.
    ///
    /// Errors are plain strings: this seam intentionally does not
    /// prescribe a transport error taxonomy.
    fn complete(&mut self, history: &[Message], tools: &[ToolSpec]) -> Result<ModelReply, String>;

    /// Complete one round, reporting visible-text pieces to `on_delta`
    /// as they are produced, before returning the final reply.
    ///
    /// The default implementation preserves the non-streaming path for
    /// every existing transport: it runs [`complete`](Self::complete)
    /// and, when the reply text is non-empty, reports it as a single
    /// delta. Streaming transports override this to emit each piece as
    /// it arrives. `on_delta` pieces are never reasoning text: only
    /// visible assistant text reaches this seam.
    fn complete_streaming(
        &mut self,
        history: &[Message],
        tools: &[ToolSpec],
        on_delta: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        let reply = self.complete(history, tools)?;
        if !reply.text.is_empty() {
            on_delta(reply.text.clone());
        }
        Ok(reply)
    }

    /// Like [`complete_streaming`](Self::complete_streaming), but also
    /// reports reasoning pieces to `on_reasoning` as they arrive (the
    /// live thought row). The default keeps non-streaming transports
    /// honest: it forwards `complete_streaming` and, when the reply
    /// carries aggregated reasoning, reports it as one piece.
    /// `on_reasoning` pieces are never visible reply text.
    fn complete_streaming_with_reasoning(
        &mut self,
        history: &[Message],
        tools: &[ToolSpec],
        on_delta: &mut dyn FnMut(String),
        on_reasoning: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        let reply = self.complete_streaming(history, tools, on_delta)?;
        if !reply.reasoning.is_empty() {
            on_reasoning(reply.reasoning.clone());
        }
        Ok(reply)
    }
}

/// Test-only scripted model: replays queued replies in order.
///
/// Factory for fresh model clients, used to spawn sub-agents
/// (`task` tool): each call builds an independent client for one
/// child turn for the given model id (empty = the host's captured
/// parent/default model, so explore-subagent model overrides from
/// Settings actually route). Hosts supply this from their provider
/// config; `None` at the call site disables sub-agents honestly.
pub type ModelClientFactory = dyn Fn(&str) -> Result<Box<dyn ModelClient + Send>, String> + Send + Sync;

/// Records every history passed to [`ModelClient::complete`] so tests
/// can assert what the model saw on later rounds (e.g. that a tool
/// result message is present). Exhausting the queue is an error.
#[cfg(test)]
#[derive(Debug, Clone, Default)]
pub struct ScriptedModel {
    replies: VecDeque<ModelReply>,
    histories: Vec<Vec<Message>>,
    /// One delta batch per `complete_streaming` call, consumed in
    /// order; see [`ScriptedModel::with_deltas`].
    deltas: VecDeque<Vec<String>>,
}

#[cfg(test)]
impl ScriptedModel {
    /// A model that will return `replies` in order, one per round.
    pub fn new(replies: Vec<ModelReply>) -> Self {
        Self {
            replies: replies.into(),
            histories: Vec::new(),
            deltas: VecDeque::new(),
        }
    }

    /// A model like [`new`](Self::new) whose `complete_streaming`
    /// calls first emit one batch of scripted deltas each: batch *i*
    /// is emitted (in order) before reply *i* is returned. Calls
    /// beyond the queued batches fall back to the trait default (one
    /// delta with the full reply text), and plain `complete` calls
    /// never consume delta batches.
    pub fn with_deltas(replies: Vec<ModelReply>, deltas: Vec<Vec<String>>) -> Self {
        Self {
            replies: replies.into(),
            histories: Vec::new(),
            deltas: deltas.into(),
        }
    }

    /// Histories shown to the model, one entry per `complete` call.
    pub fn seen_histories(&self) -> &[Vec<Message>] {
        &self.histories
    }

    /// How many times `complete` has been called.
    pub fn calls(&self) -> usize {
        self.histories.len()
    }
}

#[cfg(test)]
impl ModelClient for ScriptedModel {
    fn complete(&mut self, history: &[Message], tools: &[ToolSpec]) -> Result<ModelReply, String> {
        let _ = tools;
        self.histories.push(history.to_vec());
        self.replies
            .pop_front()
            .ok_or_else(|| "scripted model exhausted: no queued reply".to_owned())
    }

    fn complete_streaming(
        &mut self,
        history: &[Message],
        tools: &[ToolSpec],
        on_delta: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        if let Some(batch) = self.deltas.pop_front() {
            let reply = self.complete(history, tools)?;
            for delta in batch {
                on_delta(delta);
            }
            Ok(reply)
        } else {
            // No scripted batch for this call: the trait default
            // (one delta carrying the full reply text, if non-empty).
            let reply = self.complete(history, tools)?;
            if !reply.text.is_empty() {
                on_delta(reply.text.clone());
            }
            Ok(reply)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reply(text: &str) -> ModelReply {
        ModelReply {
            reasoning: String::new(),
            text: text.to_owned(),
            tool_calls: Vec::new(),
        }
    }

    #[test]
    fn scripted_model_replays_in_order_and_records_histories() {
        let model = ScriptedModel::new(vec![reply("one"), reply("two")]);
        let history = vec![Message::User {
            mode: None,
            id: "user-1".into(),
            text: "hi".into(),
        }];

        // Exercise the trait through a trait object (object safety).
        let mut boxed: Box<dyn ModelClient> = Box::new(model);
        assert_eq!(boxed.complete(&history, &[]).unwrap().text, "one");
        assert_eq!(boxed.complete(&history, &[]).unwrap().text, "two");
        assert_eq!(
            boxed.complete(&history, &[]),
            Err("scripted model exhausted: no queued reply".to_owned())
        );
    }

    #[test]
    fn scripted_deltas_emit_per_call_then_fall_back_to_one_full_delta() {
        let mut model = ScriptedModel::with_deltas(
            vec![reply("Hello"), reply("again")],
            vec![vec!["Hel".to_owned(), "lo".to_owned()]],
        );
        let history = vec![Message::User {
            mode: None,
            id: "user-1".into(),
            text: "hi".into(),
        }];
        let mut seen: Vec<String> = Vec::new();
        let first = model
            .complete_streaming(&history, &[], &mut |delta| seen.push(delta))
            .unwrap();
        assert_eq!(first.text, "Hello");
        assert_eq!(seen, ["Hel", "lo"]);
        // Batches exhausted: the default emits the full text once.
        let second = model
            .complete_streaming(&history, &[], &mut |delta| seen.push(delta))
            .unwrap();
        assert_eq!(second.text, "again");
        assert_eq!(seen, ["Hel", "lo", "again"]);
    }

    #[test]
    fn default_streaming_emits_no_delta_for_empty_text() {
        let mut model = ScriptedModel::new(vec![reply("")]);
        let mut seen: Vec<String> = Vec::new();
        let reply = model
            .complete_streaming(&[], &[], &mut |delta| seen.push(delta))
            .unwrap();
        assert_eq!(reply.text, "");
        assert!(seen.is_empty());
    }

    #[test]
    fn scripted_model_records_each_history_it_saw() {
        let mut model = ScriptedModel::new(vec![reply("x")]);
        let history = vec![Message::User {
            mode: None,
            id: "user-1".into(),
            text: "hi".into(),
        }];
        let _ = model.complete(&history, &[]).unwrap();
        assert_eq!(model.calls(), 1);
        assert_eq!(model.seen_histories(), &[history]);
    }
}
