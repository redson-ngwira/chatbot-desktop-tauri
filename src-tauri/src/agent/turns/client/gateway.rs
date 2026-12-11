//! Gateway transports for signed-in turns: the conversation client
//! (primary) and the ephemeral request/reply helpers (fallback-only
//! shape, moved from `client.rs`).
//!
//! Conversation evidence (frontend-owned, read-only here):
//! `POST /api/conversations/{id}/messages` with the 11 fields in
//! `mapping::conversation_request` (`useChat.ts:261`, content gated
//! to 32 KB at `useChat.ts:198`), created via GraphQL
//! `createConversation(model, projectId)` (`operations.graphql:182`).
//! The reply is named SSE frames (`start`, `delta`, `error`, `done`).
//! No frontend request sends `tools`/`messages`/`system`/`stream`/
//! `tool_choice` to that endpoint; the earlier superset body was
//! rejected by the live backend (HTTP 400), as was `tools` alone,
//! and as was folding the system prompt into round-1 `content`
//! (round 2 bare text succeeded). So `content` stays exactly the
//! user's (or new tool-result) text; later rounds send only new
//! tool-result lines (history is server-side per conversation).
//! Parsing is defensive across OpenAI chunks, named frames, and
//! plain JSON.
//!
//! Tool-capable turns are different: when the turn loop supplies
//! tool specs, [`GatewayConversationClient`] posts the
//! server-owned `POST /api/agent/turn` instead (transcript +
//! tool results rebuilt from protocol history, server-owned
//! definitions/system prompt — see `agent_turn.rs`). The
//! conversation path above remains for non-tool turns only
//! (empty specs, e.g. direct callers/tests).
//!
//! The session cookie is only ever a request header: never logged,
//! never in a body, never in an error string.

use std::io::Read as _;
use std::time::Duration;

use redchats_agent_core::client::{ModelClient, ModelReply};
use redchats_agent_core::session::turn_loop::TurnCancel;
use redchats_protocol::Message;
use redchats_tools::ToolSpec;
use serde_json::{Value, json};

use super::{GatewayEphemeralClient, blocking_client, resolve_gateway_model, truncate};
use crate::agent::model_context::ModelInputLimits;

/// The single host-turn system prompt for the gateway client.
/// `cwd` is the resolved workspace root.
pub(crate) fn agent_system_prompt(cwd: Option<&str>) -> String {
    let root = cwd
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("the current workspace folder");
    format!(
        "You are Redchats, the coding agent created by Redson Ngwira, working in the user's desktop workspace.\n\n\
         - Use the provided tools through function calling whenever the task needs \
         files, search, or shell commands. Never print fake tool calls as text, and \
         never claim tool results you did not receive.\n\
         - Workspace root: {root}. Tool paths are relative to this root.\n\
         - Read the relevant code and instructions before changing anything.\n\
         - Make the smallest change that satisfies the request, following existing \
         project conventions.\n\
         - Verify your work with the project's checks where practical, and inspect \
         failures you introduce.\n\
         - Report accurately what you changed, what you verified, and anything you \
         could not verify.\n\
         - Preserve user data and unrelated local work. Ask only when a missing \
         decision genuinely blocks the task."
    )
}

/// Honest error for the ephemeral fallback: the turn must never
/// complete as plain chat pretending tools ran.
pub(crate) fn tools_unavailable_error(status: u16, detail: &str) -> String {
    format!(
        "gateway tools unavailable: the conversation endpoint returned HTTP {status} \
         ({detail}); the ephemeral fallback has no tool-call surface, so no tools can \
         run on this path. Sign in again."
    )
}

const CREATE_CONVERSATION_QUERY: &str = "mutation CreateConversation($model: String!, \
    $projectId: ID) { createConversation(model: $model, projectId: $projectId) { id model } }";

fn retryable(status: reqwest::StatusCode) -> bool {
    matches!(status.as_u16(), 429 | 502 | 503)
}

fn error_detail(value: &Value, body: &str) -> String {
    value
        .get("error")
        .and_then(Value::as_str)
        .map(str::to_owned)
        .unwrap_or_else(|| truncate(body.trim(), 500))
}

/// Why a conversation round failed before any reply was parsed.
enum RoundFailure {
    /// HTTP 404/405: engage the honest ephemeral fallback.
    Fallback(u16, String),
    /// Anything else: surface the message as the turn error.
    Fatal(String),
}

impl RoundFailure {
    fn from_status(status: reqwest::StatusCode, body: &str, what: &str) -> Self {
        let value: Value = serde_json::from_str(body).unwrap_or(Value::Null);
        let detail = error_detail(&value, body);
        if matches!(status.as_u16(), 404 | 405) {
            Self::Fallback(status.as_u16(), detail)
        } else {
            Self::Fatal(format!(
                "gateway conversation {what} failed: HTTP {status}: {detail}"
            ))
        }
    }
}

pub mod agent_turn;
mod context_notes;
mod turn_stream;
pub mod conversation_parse;
pub mod mapping;
pub(crate) use mapping::{
    conversation_request, ephemeral_request, parse_conversation_body, parse_ephemeral_response,
    pending_tool_count,
};

// --- conversation client ---

/// Signed-in gateway client over `POST /api/conversations/{id}/messages`.
/// The backend conversation is created lazily on the first round and
/// reused for the client's lifetime (one instance per turn, and one
/// per `task` child via the factory). HTTP 404/405 at create/post
/// engages the ephemeral fallback, which always errors honestly
/// (tools cannot run there) instead of completing as chat.
pub struct GatewayConversationClient {
    backend: String,
    cookie_header: Option<String>,
    model: Option<String>,
    system_prompt: String,
    project_context: Option<std::sync::Arc<crate::agent::turns::project_context::ProjectContext>>,
    model_input_limits: ModelInputLimits,
    context_observer: Option<agent_turn::ContextObserver>,
    conversation_id: Option<String>,
    resolved_model: Option<String>,
    /// Round watermark kept for the call site; the preamble itself
    /// is never posted — `mapping::round_content` ignores it (the
    /// backend 400s on it live). See `mapping.rs`.
    preamble_sent: bool,
    /// Tool-result watermark already posted to the backend.
    tools_sent: usize,
    http: reqwest::blocking::Client,
    agent_http: reqwest::Client,
    cancel: TurnCancel,
    mode: redchats_agent_core::session::TurnMode,
}

impl GatewayConversationClient {
    pub fn new(
        backend: String,
        cookie_header: Option<String>,
        model: Option<String>,
        system_prompt: String,
    ) -> Result<Self, String> {
        Ok(Self {
            backend: backend.trim_end_matches('/').to_owned(),
            cookie_header,
            model: model.filter(|value| !value.trim().is_empty()),
            system_prompt,
            project_context: None,
            model_input_limits: ModelInputLimits::default(),
            context_observer: None,
            conversation_id: None,
            resolved_model: None,
            preamble_sent: false,
            tools_sent: 0,
            http: blocking_client()?,
            agent_http: reqwest::Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .connect_timeout(Duration::from_secs(10))
                .timeout(Duration::from_secs(180))
                .build()
                .map_err(|error| format!("Agent HTTP client configuration: {error}"))?,
            cancel: TurnCancel::default(),
            mode: redchats_agent_core::session::TurnMode::default(),
        })
    }

    pub(crate) fn with_project_context(
        mut self,
        context: Option<std::sync::Arc<crate::agent::turns::project_context::ProjectContext>>,
    ) -> Self {
        self.project_context = context;
        self
    }

    pub(crate) fn with_model_input_limits(mut self, limits: ModelInputLimits) -> Self {
        self.model_input_limits = limits;
        self
    }

    pub(crate) fn with_context_observer(mut self, observer: Option<agent_turn::ContextObserver>) -> Self {
        self.context_observer = observer;
        self
    }

    pub(crate) fn with_turn_cancel(mut self, cancel: TurnCancel) -> Self {
        self.cancel = cancel;
        self
    }

    fn cookie_value(&self) -> Result<reqwest::header::HeaderValue, String> {
        let Some(cookie) = self.cookie_header.as_deref() else {
            return Err(
                "gateway conversation client not configured: no Redchats session cookie \
                 (sign in to Redchats)"
                    .to_owned(),
            );
        };
        reqwest::header::HeaderValue::from_str(cookie).map_err(|_| {
            "gateway conversation client not configured: invalid session cookie".to_owned()
        })
    }

    fn resolve_model(&mut self, cookie: &reqwest::header::HeaderValue) -> Option<String> {
        if let Some(model) = self.model.clone().filter(|value| !value.trim().is_empty()) {
            return Some(model);
        }
        if self.resolved_model.is_none() {
            self.resolved_model = resolve_gateway_model(&self.http, &self.backend, cookie);
        }
        self.resolved_model.clone()
    }

    /// Engage the ephemeral fallback and always return the honest
    /// tools-unavailable error (its text reply is discarded).
    fn ephemeral_fallback(&self, history: &[Message], status: u16, detail: String) -> String {
        let message = tools_unavailable_error(status, &detail);
        match GatewayEphemeralClient::new(
            self.backend.clone(),
            self.cookie_header.clone(),
            self.model.clone(),
        ) {
            Ok(mut ephemeral) => match ephemeral.complete(history, &[]) {
                Ok(_) => message,
                Err(error) => format!("{message} Ephemeral fallback also failed: {error}"),
            },
            Err(error) => format!("{message} Ephemeral fallback unavailable: {error}"),
        }
    }

    fn ensure_conversation(
        &mut self,
        cookie: &reqwest::header::HeaderValue,
        model: &str,
    ) -> Result<String, RoundFailure> {
        if let Some(id) = &self.conversation_id {
            return Ok(id.clone());
        }
        let url = format!("{}/api/graphql", self.backend);
        let body = json!({
            "query": CREATE_CONVERSATION_QUERY,
            "variables": {"model": model, "projectId": null},
        });
        let mut attempt = 0u32;
        let id = loop {
            attempt += 1;
            let response = match self
                .http
                .post(&url)
                .header(reqwest::header::COOKIE, cookie.clone())
                .json(&body)
                .send()
            {
                Ok(response) => response,
                Err(error) => {
                    if attempt < 2 {
                        std::thread::sleep(Duration::from_secs(1));
                        continue;
                    }
                    return Err(RoundFailure::Fatal(format!(
                        "gateway conversation create request failed: {error}"
                    )));
                }
            };
            let status = response.status();
            let text = match response.text() {
                Ok(text) => text,
                Err(error) => {
                    if attempt < 2 {
                        std::thread::sleep(Duration::from_secs(1));
                        continue;
                    }
                    return Err(RoundFailure::Fatal(format!(
                        "gateway conversation create reply read failed: {error}"
                    )));
                }
            };
            if !status.is_success() {
                if attempt < 2 && retryable(status) {
                    std::thread::sleep(Duration::from_secs(1));
                    continue;
                }
                return Err(RoundFailure::from_status(status, &text, "create"));
            }
            let value: Value = serde_json::from_str(&text).map_err(|error| {
                RoundFailure::Fatal(format!(
                    "gateway conversation create reply is not JSON: {error}"
                ))
            })?;
            let Some(id) = value
                .get("data")
                .and_then(|data| data.get("createConversation"))
                .and_then(|created| created.get("id"))
                .and_then(Value::as_str)
                .filter(|id| !id.is_empty())
            else {
                let detail = value
                    .get("data")
                    .and_then(|data| data.get("createConversation"))
                    .and_then(|created| created.get("error"))
                    .and_then(Value::as_str)
                    .map(str::to_owned)
                    .unwrap_or_else(|| truncate(text.trim(), 300));
                return Err(RoundFailure::Fatal(format!(
                    "gateway conversation create failed: {detail}"
                )));
            };
            break id.to_owned();
        };
        self.conversation_id = Some(id.clone());
        Ok(id)
    }

    fn post_round(
        &mut self,
        cookie: &reqwest::header::HeaderValue,
        body: &Value,
    ) -> Result<String, RoundFailure> {
        let Some(id) = self.conversation_id.clone() else {
            return Err(RoundFailure::Fatal(
                "gateway conversation error: no conversation created".to_owned(),
            ));
        };
        let url = format!("{}/api/conversations/{id}/messages", self.backend);
        let mut attempt = 0u32;
        loop {
            attempt += 1;
            let response = match self
                .http
                .post(&url)
                .header(reqwest::header::COOKIE, cookie.clone())
                .header(reqwest::header::ACCEPT, "text/event-stream")
                .json(body)
                .send()
            {
                Ok(response) => response,
                Err(error) => {
                    if attempt < 2 {
                        std::thread::sleep(Duration::from_secs(1));
                        continue;
                    }
                    return Err(RoundFailure::Fatal(format!(
                        "gateway conversation request failed: {error}"
                    )));
                }
            };
            let status = response.status();
            let mut response = response;
            let mut text = String::new();
            if let Err(error) = response.read_to_string(&mut text) {
                // No retry after a partial stream: deltas may already
                // have been consumed by the caller on later rounds.
                return Err(RoundFailure::Fatal(format!(
                    "gateway conversation reply read failed: {error}"
                )));
            }
            if !status.is_success() {
                if attempt < 2 && retryable(status) {
                    std::thread::sleep(Duration::from_secs(1));
                    continue;
                }
                return Err(RoundFailure::from_status(status, &text, "messages"));
            }
            return Ok(text);
        }
    }

    fn round(
        &mut self,
        history: &[Message],
        tools: &[ToolSpec],
        on_delta: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        if self.backend.is_empty() {
            return Err(
                "gateway conversation client not configured: backend origin unavailable".to_owned(),
            );
        }
        let cookie = self.cookie_value()?;
        if !tools.is_empty() {
            let cancel = self.cancel.clone();
            return tauri::async_runtime::block_on(async {
                tokio::select! {
                    biased;
                    () = wait_for_stop(&cancel) => Err("Agent turn stopped.".to_owned()),
                    result = self.agent_turn_round(history, tools, &cookie, on_delta) => result,
                }
            });
        }
        let Some(model) = self.resolve_model(&cookie) else {
            return Err(
                "gateway conversation client not configured: no model available \
                 (sign in or choose a model)"
                    .to_owned(),
            );
        };
        if let Err(failure) = self.ensure_conversation(&cookie, &model) {
            return Err(match failure {
                RoundFailure::Fallback(status, detail) => {
                    self.ephemeral_fallback(history, status, detail)
                }
                RoundFailure::Fatal(message) => message,
            });
        }
        let body = conversation_request(
            &model,
            history,
            tools,
            &self.system_prompt,
            !self.preamble_sent,
            self.tools_sent,
        );
        let text = match self.post_round(&cookie, &body) {
            Ok(text) => text,
            Err(RoundFailure::Fallback(status, detail)) => {
                return Err(self.ephemeral_fallback(history, status, detail));
            }
            Err(RoundFailure::Fatal(message)) => return Err(message),
        };
        // The backend stored this round: advance the watermarks so
        // the next round sends only what is new, preamble included.
        self.preamble_sent = true;
        self.tools_sent = pending_tool_count(history);
        parse_conversation_body(&text, on_delta)
    }
}

async fn wait_for_stop(cancel: &TurnCancel) {
    while !cancel.is_cancelled() {
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
}

impl ModelClient for GatewayConversationClient {
    fn set_turn_mode(&mut self, mode: redchats_agent_core::session::TurnMode) {
        self.mode = mode;
    }

    fn complete(&mut self, history: &[Message], tools: &[ToolSpec]) -> Result<ModelReply, String> {
        self.round(history, tools, &mut |_| {})
    }

    fn complete_streaming(
        &mut self,
        history: &[Message],
        tools: &[ToolSpec],
        on_delta: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        self.round(history, tools, on_delta)
    }
}

#[cfg(test)]
mod agent_turn_tests;
#[cfg(test)]
mod tests;
