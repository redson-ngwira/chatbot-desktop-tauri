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
    /// Tool calls to execute, in order.
    pub tool_calls: Vec<ToolCallReq>,
}

/// Object-safe model client used by the turn loop.
pub trait ModelClient {
    /// Complete one model round over `history`, offering `tools`.
    ///
    /// Errors are plain strings: this seam intentionally does not
    /// prescribe a transport error taxonomy.
    fn complete(&mut self, history: &[Message], tools: &[ToolSpec]) -> Result<ModelReply, String>;
}

/// Test-only scripted model: replays queued replies in order.
///
/// Records every history passed to [`ModelClient::complete`] so tests
/// can assert what the model saw on later rounds (e.g. that a tool
/// result message is present). Exhausting the queue is an error.
#[cfg(test)]
#[derive(Debug, Clone, Default)]
pub struct ScriptedModel {
    replies: VecDeque<ModelReply>,
    histories: Vec<Vec<Message>>,
}

#[cfg(test)]
impl ScriptedModel {
    /// A model that will return `replies` in order, one per round.
    pub fn new(replies: Vec<ModelReply>) -> Self {
        Self {
            replies: replies.into(),
            histories: Vec::new(),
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
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reply(text: &str) -> ModelReply {
        ModelReply {
            text: text.to_owned(),
            tool_calls: Vec::new(),
        }
    }

    #[test]
    fn scripted_model_replays_in_order_and_records_histories() {
        let model = ScriptedModel::new(vec![reply("one"), reply("two")]);
        let history = vec![Message::User {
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
    fn scripted_model_records_each_history_it_saw() {
        let mut model = ScriptedModel::new(vec![reply("x")]);
        let history = vec![Message::User {
            id: "user-1".into(),
            text: "hi".into(),
        }];
        let _ = model.complete(&history, &[]).unwrap();
        assert_eq!(model.calls(), 1);
        assert_eq!(model.seen_histories(), &[history]);
    }
}
