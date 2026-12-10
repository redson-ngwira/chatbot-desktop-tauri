//! Live delta tap for the turn runner (moved from `turns.rs`).

use redchats_agent_core::client::{ModelClient, ModelReply};
use redchats_protocol::Message;
use redchats_tools::ToolSpec;

use crate::agent::protocol::AgentEvent;

/// Forward visible deltas in the same ordered stream as tool activity.
pub(crate) struct DeltaTapClient {
    pub(crate) inner: Box<dyn ModelClient + Send>,
    pub(crate) tx: std::sync::mpsc::Sender<AgentEvent>,
    pub(crate) session_id: String,
    pub(crate) message_id: String,
    pub(crate) plan_mode: bool,
}

impl ModelClient for DeltaTapClient {
    fn complete(&mut self, history: &[Message], tools: &[ToolSpec]) -> Result<ModelReply, String> {
        self.inner.complete(history, tools)
    }

    fn complete_streaming(
        &mut self,
        history: &[Message],
        tools: &[ToolSpec],
        on_delta: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        let tx = &self.tx;
        let session_id = &self.session_id;
        let message_id = &self.message_id;
        let mut emitted = false;
        let plan_history = self.plan_mode.then(|| super::plan_result::request_history(history));
        let history = plan_history.as_deref().unwrap_or(history);
        let reply = self.inner.complete_streaming(history, tools, &mut |delta| {
            emitted = true;
            let _ = tx.send(AgentEvent::AssistantDelta {
                session_id: session_id.clone(),
                message_id: message_id.clone(),
                text: delta.clone(),
            });
            on_delta(delta);
        });
        if emitted && reply.as_ref().is_ok_and(|reply| !reply.tool_calls.is_empty()) {
            let _ = tx.send(AgentEvent::AssistantDraftReset {
                session_id: session_id.clone(),
                message_id: message_id.clone(),
            });
        }
        reply
    }
}
