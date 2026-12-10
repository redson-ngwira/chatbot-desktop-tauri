//! Sync [`ModelClient`] transport for the host turn runner.
//!
//! One client: [`gateway::GatewayConversationClient`] — the
//! signed-in Redchats gateway using the Rust-owned session cookie.
//! The signed-in Render backend is the only model provider for
//! agent mode (2026-12-09, UI-SPEC G1); there is no direct-provider
//! / env-key path. With tool specs it posts to the server-owned
//! tool-calling endpoint `POST {backend}/api/agent/turn` (strict
//! transcript DTO; see `gateway/agent_turn.rs`); without specs it
//! uses the plain-chat conversations endpoint
//! (`POST {backend}/api/conversations/{id}/messages`), which
//! accepts neither client tool specs nor a system prompt. Only on
//! HTTP 404/405 does it engage [`GatewayEphemeralClient`] — and
//! then it always errors honestly (tools cannot run there) instead
//! of completing as chat. Without a session cookie it fails
//! honestly instead of pretending to be a model.
//!
//! The session cookie is only ever placed in request headers:
//! never logged, never put in error strings.

pub mod gateway;
pub mod parse;

pub(crate) use gateway::{ephemeral_request, parse_ephemeral_response};
pub(crate) use parse::{assemble_stream, parse_openai_completion};

use std::time::Duration;

use redchats_agent_core::client::{ModelClient, ModelReply};
use redchats_protocol::Message;
use redchats_tools::ToolSpec;
use serde_json::Value;

pub(crate) fn blocking_client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        // No redirects: the session cookie may not leak to a
        // redirected host.
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(180))
        .build()
        .map_err(|error| format!("HTTP client configuration: {error}"))
}

pub(crate) fn truncate(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        return text.to_owned();
    }
    let mut out: String = text.chars().take(max_chars).collect();
    out.push('…');
    out
}

/// First available model from `GET /api/session` (shared by the
/// gateway clients). Best-effort: any failure yields None.
pub(crate) fn resolve_gateway_model(
    http: &reqwest::blocking::Client,
    backend: &str,
    cookie: &reqwest::header::HeaderValue,
) -> Option<String> {
    let response = http
        .get(format!("{backend}/api/session"))
        .header(reqwest::header::COOKIE, cookie.clone())
        .send()
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let value: Value = response.json().ok()?;
    crate::agent::sessions::models_from_session_value(&value)
        .into_iter()
        .find(|m| m.unavailable.is_none())
        .map(|m| m.id)
}

// --- Redchats gateway (ephemeral) ---

/// Gateway ephemeral client. `cookie_header` is the Rust jar's header
/// for `/api/chat/ephemeral`, fetched by the async command before the
/// blocking turn starts; `None` means no signed-in session cookie is
/// available and every completion fails with a not-configured error.
pub struct GatewayEphemeralClient {
    backend: String,
    cookie_header: Option<String>,
    model: Option<String>,
    http: reqwest::blocking::Client,
}

impl GatewayEphemeralClient {
    pub fn new(
        backend: String,
        cookie_header: Option<String>,
        model: Option<String>,
    ) -> Result<Self, String> {
        Ok(Self {
            backend: backend.trim_end_matches('/').to_owned(),
            cookie_header,
            model: model.filter(|value| !value.trim().is_empty()),
            http: blocking_client()?,
        })
    }

    /// First available model from `GET /api/session`. Best-effort:
    /// any failure yields None.
    fn resolve_default_model(&self, cookie: &reqwest::header::HeaderValue) -> Option<String> {
        resolve_gateway_model(&self.http, &self.backend, cookie)
    }
}

// No `complete_streaming` override on purpose: the ephemeral gateway
// endpoint is non-streaming (`{content, error}` JSON), so the trait
// default applies — one delta carrying the full reply text after the
// plain `complete` round-trips.
impl ModelClient for GatewayEphemeralClient {
    fn complete(&mut self, history: &[Message], tools: &[ToolSpec]) -> Result<ModelReply, String> {
        let _ = tools; // The ephemeral gateway has no tool-call surface.
        if self.backend.is_empty() {
            return Err(
                "gateway ephemeral client not configured: backend origin unavailable".to_owned(),
            );
        }
        let Some(cookie) = self.cookie_header.as_deref() else {
            return Err(
                "gateway ephemeral client not configured: no Redchats session cookie \
                 (sign in to Redchats)"
                    .to_owned(),
            );
        };
        let header = reqwest::header::HeaderValue::from_str(cookie).map_err(|_| {
            "gateway ephemeral client not configured: invalid session cookie".to_owned()
        })?;
        let url = format!("{}/api/chat/ephemeral", self.backend);
        let resolved_model = match self.model.clone().filter(|m| !m.trim().is_empty()) {
            Some(m) => Some(m),
            None => self.resolve_default_model(&header),
        };
        let body = ephemeral_request(resolved_model.as_deref(), history);
        // One retry on transient gateway failures (502/503/429 and
        // transport errors): the free-tier backend cold-starts and
        // intermittently 502s, which the user sees as a dead agent.
        let mut attempt = 0u32;
        loop {
            attempt += 1;
            let response = match self
                .http
                .post(&url)
                .header(reqwest::header::COOKIE, header.clone())
                .json(&body)
                .send()
            {
                Ok(r) => r,
                Err(error) => {
                    if attempt < 2 {
                        std::thread::sleep(std::time::Duration::from_secs(1));
                        continue;
                    }
                    return Err(format!("gateway ephemeral request failed: {error}"));
                }
            };
            let status = response.status();
            let text = match response.text() {
                Ok(t) => t,
                Err(error) => {
                    if attempt < 2 {
                        std::thread::sleep(std::time::Duration::from_secs(1));
                        continue;
                    }
                    return Err(format!("gateway ephemeral reply read failed: {error}"));
                }
            };
            let value: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
            if !status.is_success() {
                if attempt < 2 && matches!(status.as_u16(), 429 | 502 | 503) {
                    std::thread::sleep(std::time::Duration::from_secs(1));
                    continue;
                }
                let detail = value
                    .get("error")
                    .and_then(Value::as_str)
                    .map(str::to_owned)
                    .unwrap_or_else(|| truncate(text.trim(), 500));
                return Err(format!("gateway ephemeral error: HTTP {status}: {detail}"));
            }
            return parse_ephemeral_response(&value);
        }
    }
}

/// Build the turn's model client: always the gateway conversation
/// client with the session cookie (which itself reports
/// not-configured when there is no cookie). The signed-in backend
/// is the only model provider for agent mode — no env-var
/// direct-provider path exists, so this builder never consults
/// process env. `model` is the caller's override (else the gateway
/// resolves its model from `/api/session`); the system prompt is
/// built from `cwd`.
#[allow(clippy::too_many_arguments)]
pub(crate) fn build_client(
    model: Option<String>,
    backend: String,
    cookie_header: Option<String>,
    cwd: Option<String>,
    project_context: Option<std::sync::Arc<super::project_context::ProjectContext>>,
    model_input_limits: crate::agent::model_context::ModelInputLimits,
    context_observer: Option<gateway::agent_turn::ContextObserver>,
    cancel: redchats_agent_core::session::turn_loop::TurnCancel,
) -> Result<Box<dyn ModelClient + Send>, String> {
    let system_prompt = gateway::agent_system_prompt(cwd.as_deref());
    Ok(Box::new(gateway::GatewayConversationClient::new(
        backend,
        cookie_header,
        model,
        system_prompt,
    )?.with_project_context(project_context)
        .with_model_input_limits(model_input_limits)
        .with_context_observer(context_observer)
        .with_turn_cancel(cancel)))
}

#[cfg(test)]
mod tests;
