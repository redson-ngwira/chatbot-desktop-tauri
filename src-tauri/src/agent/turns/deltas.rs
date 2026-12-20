//! Live delta tap for the turn runner (moved from `turns.rs`).

use redchats_agent_core::client::{DevServerResult, ModeSwitchDecision, ModelClient, ModelReply, ToolCallReq};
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
    /// Top-level Code turn: append explore-then-propose guidance.
    pub(crate) propose_plan: bool,
    pub(crate) requested_task: Option<ToolCallReq>,
    pub(crate) app: Option<tauri::AppHandle>,
    /// Completed model rounds this tap has served; reasoning pieces
    /// are keyed by round so each round's live thought row stays its
    /// own instead of merging into the final message's row.
    pub(crate) reasoning_rounds: u64,
}

impl ModelClient for DeltaTapClient {
    fn set_turn_mode(&mut self, mode: redchats_agent_core::session::TurnMode) {
        // Keep the tap's own plan flag in sync (mid-turn switch_mode
        // flips it): request shaping reads `plan_mode` per round.
        self.plan_mode = mode == redchats_agent_core::session::TurnMode::Plan;
        self.inner.set_turn_mode(mode);
    }

    fn decide_mode_switch(&self, thread_id: &str, _reason: &str) -> Result<ModeSwitchDecision, String> {
        let app = self.app.as_ref().ok_or("Mode switching is unavailable in this host.")?;
        let state = app.state::<crate::agent::state::AgentState>();
        let switched = crate::agent::mode_switch::decide_via_gate(state.inner(), thread_id)?;
        Ok(if switched { ModeSwitchDecision::Switch } else { ModeSwitchDecision::Skip })
    }

    fn apply_plan_todos(&self, plan_id: &str, updates: &[(usize, &str)]) -> Result<(), String> {
        let app = self.app.as_ref().ok_or("Plan to-do tracking is unavailable in this host.")?;
        let state = app.state::<crate::agent::state::AgentState>();
        crate::agent::plans::apply_todos(state.inner(), plan_id, updates)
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

    fn stop_dev_server(&self) -> Result<String, String> {
        let app = self.app.as_ref().ok_or("The desktop host is unavailable.")?;
        crate::preview::dev_server::stop_for_agent(app, &self.session_id)
    }

    fn can_fetch_web(&self) -> bool {
        self.app.is_some()
    }

    fn fetch_url(&self, url: &str, cancel: &redchats_agent_core::session::turn_loop::TurnCancel) -> Result<String, String> {
        let app = self.app.as_ref().ok_or("Page approval is unavailable in this host.")?;
        crate::preview::web_fetch::fetch_url_text(app, &self.session_id, url, cancel)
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
        self.complete_tapped(history, tools, on_delta, &mut |_| {})
    }

    fn complete_streaming_with_reasoning(
        &mut self,
        history: &[Message],
        tools: &[ToolSpec],
        on_delta: &mut dyn FnMut(String),
        on_reasoning: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        self.reasoning_rounds += 1;
        let round_message_id = format!("{}-r{}", self.message_id, self.reasoning_rounds);
        let tx = self.tx.clone();
        let session_id = self.session_id.clone();
        // Reasoning pieces forward live under this round's own id;
        // the caller's collector still receives every piece.
        self.complete_tapped(history, tools, on_delta, &mut |piece| {
            let _ = tx.send(AgentEvent::ReasoningDelta {
                session_id: session_id.clone(),
                message_id: round_message_id.clone(),
                text: piece.clone(),
            });
            on_reasoning(piece);
        })
    }
}

impl DeltaTapClient {
    /// Shared tap path: canvas/plan request shaping, live text
    /// deltas under the reserved message id, draft reset when the
    /// round yields tools, and live reasoning forwarding.
    fn complete_tapped(
        &mut self,
        history: &[Message],
        tools: &[ToolSpec],
        on_delta: &mut dyn FnMut(String),
        on_reasoning: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        if let Some(task) = self.requested_task.take()
            && tools.iter().any(|tool| tool.name == "task")
        {
            return Ok(ModelReply { reasoning: String::new(), text: String::new(), tool_calls: vec![task] });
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
        } else if self.propose_plan {
            Some(super::plan_result::code_request_history(history))
        } else {
            canvas.then(|| history.to_vec())
        };
        if let Some(messages) = request_history.as_mut()
            && canvas && !self.plan_mode
        {
            super::canvas_result::prepare(messages);
        }
        let history = request_history.as_deref().unwrap_or(history);
        let reply = self.inner.complete_streaming_with_reasoning(history, tools, &mut |delta| {
            emitted = true;
            let _ = tx.send(AgentEvent::AssistantDelta {
                session_id: session_id.clone(),
                message_id: message_id.clone(),
                text: delta.clone(),
            });
            on_delta(delta);
        }, on_reasoning);
        if emitted && !reply.as_ref().is_ok_and(|reply| reply.tool_calls.is_empty()) {
            let _ = tx.send(AgentEvent::AssistantDraftReset {
                session_id: session_id.clone(),
                message_id: message_id.clone(),
            });
        }
        reply
    }
}
