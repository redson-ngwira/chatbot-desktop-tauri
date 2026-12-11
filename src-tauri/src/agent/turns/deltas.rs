//! Live delta tap for the turn runner (moved from `turns.rs`).

use redchats_agent_core::client::{DevServerResult, ModelClient, ModelReply, ToolCallReq};
use redchats_protocol::Message;
use redchats_tools::ToolSpec;
use tauri::Manager;

use crate::agent::protocol::AgentEvent;

/// Forward visible deltas in the same ordered stream as tool activity.
pub(crate) struct DeltaTapClient {
    pub(crate) inner: Box<dyn ModelClient + Send>,
    pub(crate) tx: std::sync::mpsc::Sender<AgentEvent>,
    pub(crate) session_id: String,
    pub(crate) message_id: String,
    pub(crate) plan_mode: bool,
    pub(crate) requested_task: Option<ToolCallReq>,
    pub(crate) app: Option<tauri::AppHandle>,
}

impl ModelClient for DeltaTapClient {
    fn set_turn_mode(&mut self, mode: redchats_agent_core::session::TurnMode) {
        self.inner.set_turn_mode(mode);
    }

    fn can_start_dev_server(&self) -> bool {
        self.app.is_some()
    }

    fn start_dev_server(
        &self,
        workspace: &std::path::Path,
        arguments: &str,
        cancel: &redchats_agent_core::session::turn_loop::TurnCancel,
    ) -> Result<DevServerResult, String> {
        let app = self.app.as_ref().ok_or("The desktop host is unavailable.")?;
        crate::preview::dev_server::start_for_agent(app, &self.session_id, workspace, arguments, cancel)
    }

    fn can_inspect_preview(&self) -> bool {
        self.app.as_ref().is_some_and(|app| {
            let store = app.state::<crate::preview::PreviewStore>();
            crate::preview::webview::inspection_available(&store, &self.session_id)
        })
    }

    fn inspect_preview(&self) -> Result<String, String> {
        let app = self.app.as_ref().ok_or("No browser preview is connected.")?;
        let store = app.state::<crate::preview::PreviewStore>();
        crate::preview::webview::inspect_for_agent(&store, &self.session_id)
    }

    fn interact_with_preview(
        &self,
        arguments: &str,
        cancel: &redchats_agent_core::session::turn_loop::TurnCancel,
    ) -> Result<String, String> {
        let app = self.app.as_ref().ok_or("No browser preview is connected.")?;
        crate::preview::webview::act_on_preview(app, &self.session_id, arguments, cancel)
    }

    fn complete(&mut self, history: &[Message], tools: &[ToolSpec]) -> Result<ModelReply, String> {
        self.inner.complete(history, tools)
    }

    fn complete_streaming(
        &mut self,
        history: &[Message],
        tools: &[ToolSpec],
        on_delta: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        if let Some(task) = self.requested_task.take()
            && tools.iter().any(|tool| tool.name == "task")
        {
            return Ok(ModelReply { text: String::new(), tool_calls: vec![task] });
        }
        let tx = &self.tx;
        let session_id = &self.session_id;
        let message_id = &self.message_id;
        let mut emitted = false;
        let canvas = history.iter().rev().find_map(|message| match message {
            Message::User { text, .. } => Some(text.starts_with("/canvas ")),
            _ => None,
        }).unwrap_or(false);
        let mut request_history = if self.plan_mode {
            Some(super::plan_result::request_history(history))
        } else {
            canvas.then(|| history.to_vec())
        };
        if let Some(messages) = request_history.as_mut()
            && canvas && !self.plan_mode
        {
            super::canvas_result::prepare(messages);
        }
        let history = request_history.as_deref().unwrap_or(history);
        let reply = self.inner.complete_streaming(history, tools, &mut |delta| {
            emitted = true;
            let _ = tx.send(AgentEvent::AssistantDelta {
                session_id: session_id.clone(),
                message_id: message_id.clone(),
                text: delta.clone(),
            });
            on_delta(delta);
        });
        if emitted && !reply.as_ref().is_ok_and(|reply| reply.tool_calls.is_empty()) {
            let _ = tx.send(AgentEvent::AssistantDraftReset {
                session_id: session_id.clone(),
                message_id: message_id.clone(),
            });
        }
        reply
    }
}
