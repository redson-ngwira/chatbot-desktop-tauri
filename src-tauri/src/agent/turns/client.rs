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
//! - [`GatewayEphemeralClient`] — the Redchats gateway
//!   (`POST {backend}/api/chat/ephemeral`, the frontend temporary-chat
//!   shape `{mode, model, messages}` → `{content, error}`) using the
//!   Rust-owned session cookie. It can only produce plain text (the
//!   gateway has no tool-call surface), which the turn loop treats
//!   as a completed turn. Without a session cookie it fails honestly
//!   instead of pretending to be a model.
//!
//! Secrets (provider key, session cookie) are only ever placed in
//! request headers: never logged, never put in error strings.

use std::collections::BTreeMap;
use std::io::Read as _;
use std::time::Duration;

use redchats_agent_core::client::{ModelClient, ModelReply, ToolCallReq};
use redchats_model_api::{SseParser, StreamEvent};
use redchats_protocol::Message;
use redchats_tools::ToolSpec;
use serde_json::{Value, json};

/// Which transport a turn uses. Pure decision over the observed env
/// key so the chooser is testable without mutating process env.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClientKind {
    EnvProvider,
    GatewayEphemeral,
}

/// Env provider wins iff the key observation is present and non-blank.
pub fn client_kind_for_key(key: Option<&str>) -> ClientKind {
    match key {
        Some(key) if !key.trim().is_empty() => ClientKind::EnvProvider,
        _ => ClientKind::GatewayEphemeral,
    }
}

fn blocking_client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        // No redirects: neither a bearer key nor the session cookie
        // may leak to a redirected host.
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(180))
        .build()
        .map_err(|error| format!("HTTP client configuration: {error}"))
}

fn truncate(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        return text.to_owned();
    }
    let mut out: String = text.chars().take(max_chars).collect();
    out.push('…');
    out
}

// --- direct provider ---

/// OpenAI-compatible provider client driven by env configuration.
pub struct EnvProviderClient {
    base_url: String,
    api_key: String,
    model: String,
    http: reqwest::blocking::Client,
}

impl EnvProviderClient {
    pub fn new(base_url: String, api_key: String, model: String) -> Result<Self, String> {
        Ok(Self {
            base_url: base_url.trim_end_matches('/').to_owned(),
            api_key,
            model,
            http: blocking_client()?,
        })
    }

    /// Build from `REDCHATS_AGENT_API_KEY` (required, non-blank),
    /// `REDCHATS_AGENT_BASE_URL` (default `https://api.openai.com/v1`)
    /// and `model` (the caller's override, else
    /// `REDCHATS_AGENT_MODEL`, else `gpt-4o-mini`). `None` when no key
    /// is configured.
    pub fn from_env(model: Option<String>) -> Option<Result<Self, String>> {
        let key = std::env::var("REDCHATS_AGENT_API_KEY")
            .ok()
            .filter(|value| !value.trim().is_empty())?;
        let base_url = std::env::var("REDCHATS_AGENT_BASE_URL")
            .ok()
            .map(|value| value.trim().to_owned())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| "https://api.openai.com/v1".to_owned());
        let model = model
            .filter(|value| !value.trim().is_empty())
            .or_else(|| {
                std::env::var("REDCHATS_AGENT_MODEL")
                    .ok()
                    .filter(|value| !value.trim().is_empty())
            })
            .unwrap_or_else(|| "gpt-4o-mini".to_owned());
        Some(Self::new(base_url, key, model))
    }

    pub fn model(&self) -> &str {
        &self.model
    }
}

/// Tool specs as OpenAI `tools` entries. The parsed input schema is
/// passed through; an unparseable schema degrades to a bare object.
fn openai_tools(tools: &[ToolSpec]) -> Value {
    Value::Array(
        tools
            .iter()
            .map(|tool| {
                let parameters = serde_json::from_str(&tool.input_schema_json)
                    .unwrap_or_else(|_| json!({"type": "object"}));
                json!({
                    "type": "function",
                    "function": {
                        "name": tool.name,
                        "description": tool.description,
                        "parameters": parameters,
                    },
                })
            })
            .collect(),
    )
}

/// Parse a non-streaming chat-completions response body:
/// `choices[0].message.content` plus `tool_calls[].function`
/// (`{name, arguments}` where arguments is usually a JSON string).
pub fn parse_openai_completion(value: &Value) -> Result<ModelReply, String> {
    if let Some(error) = value.get("error") {
        let message = error
            .get("message")
            .and_then(Value::as_str)
            .or_else(|| error.as_str())
            .unwrap_or("provider error");
        return Err(format!("provider error: {message}"));
    }
    let message = value
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|choices| choices.first())
        .and_then(|choice| choice.get("message"))
        .ok_or_else(|| "malformed provider reply: missing choices[0].message".to_owned())?;
    let text = message
        .get("content")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_owned();
    let mut tool_calls = Vec::new();
    if let Some(calls) = message.get("tool_calls").and_then(Value::as_array) {
        for call in calls {
            let Some(function) = call.get("function") else {
                continue;
            };
            let Some(name) = function.get("name").and_then(Value::as_str) else {
                continue;
            };
            let args_json = match function.get("arguments") {
                Some(Value::String(text)) => text.clone(),
                Some(other) => other.to_string(),
                None => "{}".to_owned(),
            };
            tool_calls.push(ToolCallReq {
                name: name.to_owned(),
                args_json,
            });
        }
    }
    Ok(ModelReply { text, tool_calls })
}

/// Assemble a streamed reply from parsed [`StreamEvent`]s. Pure —
/// no HTTP — so the fold is unit-testable on its own.
///
/// - Visible text is the concatenation of [`StreamEvent::Delta`]
///   pieces in arrival order.
/// - [`StreamEvent::Reasoning`] is ignored for text: it is never
///   folded into the reply and never reported as a delta (the parser
///   keeps it distinct precisely so callers can discard it knowingly).
/// - [`StreamEvent::ToolCallDelta`] fragments accumulate per `index`
///   in a [`BTreeMap`] (id/name take the latest fragment that carries
///   one, arguments append), then emit sorted by `index`. An entry
///   whose name never arrives (missing or empty) is skipped — it
///   cannot be dispatched — and empty accumulated arguments read as
///   `"{}"`, matching [`parse_openai_completion`]. The fragment `id`
///   is accumulated but dropped at assembly: [`ToolCallReq`] carries
///   only name + arguments.
/// - [`StreamEvent::Done`] and [`StreamEvent::Error`] contribute no
///   reply content here. `complete_streaming` turns the first `Error`
///   into its `Err` before assembling, so an error makes the partial
///   reply lost rather than silently truncated.
pub fn assemble_stream(events: &[StreamEvent]) -> ModelReply {
    #[derive(Default)]
    struct Fragment {
        #[allow(dead_code)] // Accumulated per spec; ToolCallReq has no id.
        id: Option<String>,
        name: Option<String>,
        arguments: String,
    }

    let mut text = String::new();
    let mut fragments: BTreeMap<usize, Fragment> = BTreeMap::new();
    for event in events {
        match event {
            StreamEvent::Delta(piece) => text.push_str(piece),
            StreamEvent::ToolCallDelta {
                index,
                id,
                name,
                arguments,
            } => {
                let fragment = fragments.entry(*index).or_default();
                if let Some(id) = id {
                    fragment.id = Some(id.clone());
                }
                if let Some(name) = name {
                    fragment.name = Some(name.clone());
                }
                fragment.arguments.push_str(arguments);
            }
            StreamEvent::Reasoning(_) | StreamEvent::Done | StreamEvent::Error(_) => {}
        }
    }
    let tool_calls = fragments
        .into_values()
        .filter_map(|fragment| {
            let name = fragment.name.filter(|name| !name.is_empty())?;
            let args_json = if fragment.arguments.is_empty() {
                "{}".to_owned()
            } else {
                fragment.arguments
            };
            Some(ToolCallReq { name, args_json })
        })
        .collect();
    ModelReply { text, tool_calls }
}

/// Feed every complete (`\n`-terminated) line prefix of `bytes` to
/// `parser`, keeping any partial tail buffered for the next read.
///
/// Splitting at the last `\n` byte is UTF-8-safe for well-formed
/// streams: ASCII `\n` never occurs inside a multi-byte sequence, so
/// the drained prefix ends on a char boundary even when a read split
/// a character. (Per-chunk `from_utf8_lossy` would corrupt exactly
/// that case, which is why bytes accumulate first.) `from_utf8_lossy`
/// still guards provider garbage bytes outside that guarantee.
fn drain_complete_lines(bytes: &mut Vec<u8>, parser: &mut SseParser) -> Vec<StreamEvent> {
    let Some(newline) = bytes.iter().rposition(|byte| *byte == b'\n') else {
        return Vec::new();
    };
    let complete: Vec<u8> = bytes.drain(..=newline).collect();
    parser.feed(&String::from_utf8_lossy(&complete))
}

/// Record one parsed batch: `Delta` pieces fire `on_delta` live (in
/// order); the first `Error` aborts with its message (pieces already
/// reported through `on_delta` stay reported, but the caller discards
/// the partial reply — see [`assemble_stream`]).
fn record_stream_events(
    batch: Vec<StreamEvent>,
    events: &mut Vec<StreamEvent>,
    on_delta: &mut dyn FnMut(String),
) -> Result<(), String> {
    for event in batch {
        match &event {
            StreamEvent::Error(message) => return Err(message.clone()),
            StreamEvent::Delta(text) => on_delta(text.clone()),
            _ => {}
        }
        events.push(event);
    }
    Ok(())
}

impl ModelClient for EnvProviderClient {
    fn complete(&mut self, history: &[Message], tools: &[ToolSpec]) -> Result<ModelReply, String> {
        let mut request = redchats_model_api::build_chat_request(&self.model, history, None);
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
            None,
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

    /// First available model from `GET /api/session` (the gateway
    /// rejects ephemeral requests without a model). Best-effort:
    /// any failure yields None and the request goes out model-less.
    fn resolve_default_model(&self, cookie: &reqwest::header::HeaderValue) -> Option<String> {
        let response = self
            .http
            .get(format!("{}/api/session", self.backend))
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
}

/// Build the ephemeral request body from protocol history. Mapping
/// mirrors the frontend temporary chat (`{role, content}` turns):
/// user/assistant pass through; tool rows become one assistant turn
/// (`"{target}: {detail}"`, the same projection `build_chat_request`
/// makes) because the gateway only accepts user/assistant roles;
/// plan/file/canvas/browser artifacts are skipped.
pub fn ephemeral_request(model: Option<&str>, history: &[Message]) -> Value {
    let mut messages: Vec<Value> = Vec::new();
    // The gateway rejects consecutive same-role turns ("Send one
    // message at a time"): coalesce runs into one message, and skip
    // our own persisted error rows so they never enter model context.
    let mut push = |role: &str, content: &str| {
        if let Some(last) = messages.last_mut().filter(|m| m.get("role").and_then(Value::as_str) == Some(role)) {
            let joined = format!("{}\n{}", last.get("content").and_then(Value::as_str).unwrap_or_default(), content);
            last["content"] = json!(joined);
        } else {
            messages.push(json!({"role": role, "content": content}));
        }
    };
    for message in history {
        match message {
            Message::User { text, .. } => push("user", text),
            Message::Assistant { text, .. } => {
                if !text.starts_with("Something went wrong:") {
                    push("assistant", text);
                }
            }
            Message::Tool { target, detail, .. } => {
                let content = match detail.as_deref() {
                    Some(detail) if !detail.is_empty() => format!("{target}: {detail}"),
                    _ => target.clone(),
                };
                push("assistant", &content);
            }
            Message::Plan { .. }
            | Message::FilesChanged { .. }
            | Message::CanvasArtifact { .. }
            | Message::BrowserArtifact { .. } => {}
        }
    }
    let mut body = json!({"mode": "temporary", "messages": messages});
    if let Some(model) = model.filter(|value| !value.trim().is_empty()) {
        body["model"] = json!(model);
    }
    body
}

/// Parse an ephemeral reply (`{content, error}` per the frontend).
pub fn parse_ephemeral_response(value: &Value) -> Result<ModelReply, String> {
    match value.get("content").and_then(Value::as_str) {
        Some(content) if !content.is_empty() => Ok(ModelReply {
            text: content.to_owned(),
            tool_calls: Vec::new(),
        }),
        _ => {
            let detail = value
                .get("error")
                .and_then(Value::as_str)
                .unwrap_or("gateway reply missing content");
            Err(format!("gateway ephemeral error: {detail}"))
        }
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
        let response = self
            .http
            .post(&url)
            .header(reqwest::header::COOKIE, header)
            .json(&body)
            .send()
            .map_err(|error| format!("gateway ephemeral request failed: {error}"))?;
        let status = response.status();
        let text = response
            .text()
            .map_err(|error| format!("gateway ephemeral reply read failed: {error}"))?;
        let value: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
        if !status.is_success() {
            let detail = value
                .get("error")
                .and_then(Value::as_str)
                .map(str::to_owned)
                .unwrap_or_else(|| truncate(text.trim(), 500));
            return Err(format!("gateway ephemeral error: HTTP {status}: {detail}"));
        }
        parse_ephemeral_response(&value)
    }
}

/// Choose and build the turn's model client: env provider when a
/// provider key is configured, otherwise the gateway ephemeral
/// client (which itself reports not-configured when there is no
/// session cookie).
pub fn build_client(
    model: Option<String>,
    backend: String,
    cookie_header: Option<String>,
) -> Result<Box<dyn ModelClient + Send>, String> {
    let key = std::env::var("REDCHATS_AGENT_API_KEY").ok();
    match client_kind_for_key(key.as_deref()) {
        ClientKind::EnvProvider => match EnvProviderClient::from_env(model) {
            Some(Ok(client)) => Ok(Box::new(client)),
            Some(Err(error)) => Err(error),
            // The kind check just saw a key; a racing env change must
            // not silently downgrade transports.
            None => {
                Err("REDCHATS_AGENT_API_KEY vanished while building the provider client".to_owned())
            }
        },
        ClientKind::GatewayEphemeral => Ok(Box::new(GatewayEphemeralClient::new(
            backend,
            cookie_header,
            model,
        )?)),
    }
}

#[cfg(test)]
mod tests;
