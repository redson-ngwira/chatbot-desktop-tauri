//! Live delta tap for the turn runner (moved from `turns.rs`).

use redchats_agent_core::client::{ModelClient, ModelReply};
use redchats_protocol::Message;
use redchats_tools::ToolSpec;

/// Tap wrapper around the chosen model client: every delta the inner
/// client reports during `complete_streaming` is forwarded both to
/// the turn loop's own callback (which records it as a
/// [`TurnEvent::AssistantDelta`]) and onto a channel a drain thread
/// emits live as [`AgentEvent::AssistantDelta`]s during the turn.
///
/// The assistant id is minted before streaming starts
/// (`SessionService::reserve_assistant_id` in `agent_send_message`)
/// and `complete_assistant` consumes that exact reservation, so the
/// live deltas and the final assistant `Message` event upsert the
/// same row with no duplicates. The tap carries its stream identity
/// (`session_id`/`message_id`) for correlation; the drain thread
/// holds its own clones of the same ids because it outlives the
/// channel the tap forwards text on (hence `dead_code` allowance —
/// the tap itself only forwards delta text).
#[allow(dead_code)]
pub(crate) struct DeltaTapClient {
    pub(crate) inner: Box<dyn ModelClient + Send>,
    pub(crate) tx: std::sync::mpsc::Sender<String>,
    pub(crate) session_id: String,
    pub(crate) message_id: String,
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
        let tx = self.tx.clone();
        self.inner.complete_streaming(history, tools, &mut |delta| {
            let _ = tx.send(delta.clone());
            on_delta(delta);
        })
    }
}
