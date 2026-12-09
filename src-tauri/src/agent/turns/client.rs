//! Sync [`ModelClient`] transports for the host turn runner.
//!
//! Two clients, chosen by `turns::agent_send_message`:
//!
//! - [`EnvProviderClient`] — direct OpenAI-compatible provider when
//!   `REDCHATS_AGENT_API_KEY` is set. `POST {base}/chat/completions`;
//!   request messages/tools are built with `redchats-model-api`, the
//!   reply is parsed back into a [`ModelReply`] (text plus function
//!   tool calls). `complete` is the non-streaming request;
//!   `complete_streaming` sends `stream: true` and folds the SSE
//!   reply through `redchats-model-api`'s parser (see
//!   [`assemble_stream`]).
//! - [`gateway::GatewayConversationClient`] — the signed-in
//!   Redchats gateway using the Rust-owned session cookie. With
//!   tool specs it posts to the server-owned tool-calling endpoint
//!   `POST {backend}/api/agent/turn` (strict transcript DTO; see
//!   `gateway/agent_turn.rs`); without specs it uses the plain-chat
//!   conversations endpoint (`POST {backend}/api/conversations/{id}/messages`),
//!   which accepts neither client tool specs nor a system prompt.
//!   Only on HTTP 404/405 does it engage [`GatewayEphemeralClient`] —
//!   and then it always errors honestly (tools cannot run there)
//!   instead of completing as chat. Without a session cookie it
//!   fails honestly instead of pretending to be a model.
//!
//! Secrets (provider key, session cookie) are only ever placed in
//! request headers: never logged, never put in error strings.

pub mod gateway;
pub mod parse;

pub(crate) use gateway::{ephemeral_request, parse_ephemeral_response};
pub(crate) use parse::{
    assemble_stream, drain_complete_lines, openai_tools, parse_openai_completion,
    record_stream_events,
};

use std::io::Read as _;
use std::time::Duration;

use redchats_agent_core::client::{ModelClient, ModelReply};
use redchats_model_api::{SseParser, StreamEvent};
use redchats_protocol::Message;
use redchats_tools::ToolSpec;
use serde_json::Value;

/// Which transport a turn uses. Pure decision over the observed env
/// key so the chooser is testable without mutating process env.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClientKind {
    EnvProvider,
    GatewayConversation,
}

/// Env provider wins iff the key observation is present and non-blank.
pub fn client_kind_for_key(key: Option<&str>) -> ClientKind {
    match key {
        Some(key) if !key.trim().is_empty() => ClientKind::EnvProvider,
        _ => ClientKind::GatewayConversation,
    }
}

pub(crate) fn blocking_client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        // No redirects: neither a bearer key nor the session cookie
        // may leak to a redirected host.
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

// --- direct provider ---

/// OpenAI-compatible provider client driven by env configuration.
pub struct EnvProviderClient {
    base_url: String,
    api_key: String,
    model: String,
    system_prompt: String,
    http: reqwest::blocking::Client,
}

impl EnvProviderClient {
    pub fn new(
        base_url: String,
        api_key: String,
        model: String,
        system_prompt: String,
    ) -> Result<Self, String> {
        Ok(Self {
            base_url: base_url.trim_end_matches('/').to_owned(),
            api_key,
            model,
            system_prompt,
            http: blocking_client()?,
        })
    }

    /// Build from `REDCHATS_AGENT_API_KEY` (required, non-blank),
    /// `REDCHATS_AGENT_BASE_URL` (default `https://api.openai.com/v1`,
    /// the documented endpoint for a directly-keyed
    /// OpenAI-compatible provider; env-overridable and only consulted
    /// in this env-provider mode) and `model` (the caller's override,
    /// else `REDCHATS_AGENT_MODEL`). No model is invented: with
    /// neither source set this is an honest `Err`. `None` only when
    /// no key is configured.
    pub fn from_env(
        model: Option<String>,
        system_prompt: String,
    ) -> Option<Result<Self, String>> {
        let key = std::env::var("REDCHATS_AGENT_API_KEY")
            .ok()
            .filter(|value| !value.trim().is_empty())?;
        let base_url = std::env::var("REDCHATS_AGENT_BASE_URL")
            .ok()
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| "https://api.openai.com/v1".to_owned());
        let Some(model) = model
            .filter(|value| !value.trim().is_empty())
            .or_else(|| {
                std::env::var("REDCHATS_AGENT_MODEL")
                    .ok()
                    .filter(|value| !value.trim().is_empty())
            })
        else {
            return Some(Err(
                "No model configured for the env provider: pass a model or set REDCHATS_AGENT_MODEL"
                    .to_owned(),
            ));
        };
        Some(Self::new(base_url, key, model, system_prompt))
    }

    pub fn model(&self) -> &str {
        &self.model
    }
}

impl ModelClient for EnvProviderClient {
    fn complete(&mut self, history: &[Message], tools: &[ToolSpec]) -> Result<ModelReply, String> {
        let mut request = redchats_model_api::build_chat_request(
            &self.model,
            history,
            Some(&self.system_prompt),
        );
        request.stream = false;
        request.tools = Some(openai_tools(tools));
        let url = format!("{}/chat/completions", self.base_url);
        let response = self
            .http
            .post(&url)
            .bearer_auth(&self.api_key)
            .json(&request)
            .send()
            .map_err(|error| format!("provider request failed: {error}"))?;
        let status = response.status();
        let body = response
            .text()
            .map_err(|error| format!("provider reply read failed: {error}"))?;
        if !status.is_success() {
            return Err(format!(
                "provider error: HTTP {status}: {}",
                truncate(body.trim(), 500)
            ));
        }
        let value: Value = serde_json::from_str(&body)
            .map_err(|error| format!("provider reply is not JSON: {error}"))?;
        parse_openai_completion(&value)
    }

    fn complete_streaming(
        &mut self,
        history: &[Message],
        tools: &[ToolSpec],
        on_delta: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        // `build_chat_request` already defaults `stream: true`
        // (transforms docs/tests); set it explicitly through `_with`
        // so this path's streaming intent is not implicit.
        let request = redchats_model_api::build_chat_request_with(
            &self.model,
            history,
            Some(&self.system_prompt),
            Some(openai_tools(tools)),
            true,
        );
        debug_assert!(request.stream);
        let url = format!("{}/chat/completions", self.base_url);
        let mut response = self
            .http
            .post(&url)
            .bearer_auth(&self.api_key)
            .json(&request)
            .send()
            .map_err(|error| format!("provider stream request failed: {error}"))?;
        let status = response.status();
        if !status.is_success() {
            // Status is known before any streaming starts: surface the
            // (truncated) error body instead of feeding it to the SSE
            // parser. Secrets are only in the auth header, never here.
            let body = response
                .text()
                .map_err(|error| format!("provider stream reply read failed: {error}"))?;
            return Err(format!(
                "provider error: HTTP {status}: {}",
                truncate(body.trim(), 500)
            ));
        }
        let mut parser = SseParser::new();
        let mut bytes: Vec<u8> = Vec::new();
        let mut events: Vec<StreamEvent> = Vec::new();
        let mut chunk = [0u8; 8192];
        loop {
            let read = response
                .read(&mut chunk)
                .map_err(|error| format!("provider stream read failed: {error}"))?;
            if read == 0 {
                break;
            }
            bytes.extend_from_slice(&chunk[..read]);
            record_stream_events(
                drain_complete_lines(&mut bytes, &mut parser),
                &mut events,
                on_delta,
            )?;
        }
        if !bytes.is_empty() {
            // No `\n` remains (drain took through the last one), so
            // this tail is the final line prefix; `finish` flushes it.
            let tail = parser.feed(&String::from_utf8_lossy(&bytes));
            record_stream_events(tail, &mut events, on_delta)?;
        }
        record_stream_events(parser.finish(), &mut events, on_delta)?;
        // An EOF with no `[DONE]` still assembles what arrived; only
        // a parsed `Error` (handled above) discards the partial reply.
        Ok(assemble_stream(&events))
    }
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
                 (sign in, or set REDCHATS_AGENT_API_KEY for a direct provider)"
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

/// Choose and build the turn's model client: env provider when a
/// provider key is configured, otherwise the gateway conversation
/// client with the session cookie (which itself reports
/// not-configured when there is no cookie). Both transports share
/// the single system prompt built from `cwd`.
pub fn build_client(
    model: Option<String>,
    backend: String,
    cookie_header: Option<String>,
    cwd: Option<String>,
) -> Result<Box<dyn ModelClient + Send>, String> {
    let system_prompt = gateway::agent_system_prompt(cwd.as_deref());
    let key = std::env::var("REDCHATS_AGENT_API_KEY").ok();
    match client_kind_for_key(key.as_deref()) {
        ClientKind::EnvProvider => match EnvProviderClient::from_env(model, system_prompt) {
            Some(Ok(client)) => Ok(Box::new(client)),
            Some(Err(error)) => Err(error),
            // The kind check just saw a key; a racing env change must
            // not silently downgrade transports.
            None => {
                Err("REDCHATS_AGENT_API_KEY vanished while building the provider client".to_owned())
            }
        },
        ClientKind::GatewayConversation => Ok(Box::new(
            gateway::GatewayConversationClient::new(
                backend,
                cookie_header,
                model,
                system_prompt,
            )?,
        )),
    }
}

#[cfg(test)]
mod tests;
