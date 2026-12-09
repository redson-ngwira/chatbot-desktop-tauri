//! Conversation request/response mapping for the gateway client:
//! request bodies and defensive reply parsing (OpenAI chunks,
//! gateway named frames, plain JSON). Split from `gateway.rs`
//! (file-size ratchet).

use redchats_agent_core::client::{ModelReply, ToolCallReq};
use redchats_model_api::StreamEvent;
use redchats_protocol::Message;
use redchats_tools::ToolSpec;
use serde_json::{Value, json};

use redchats_agent_core::session::turn_loop::MAX_TOOL_DETAIL_CHARS;

use super::super::{assemble_stream, parse_openai_completion, truncate};
use redchats_model_api::SseParser;

// --- conversation request/response mapping ---

/// Byte cap for the evidenced `content` string. The frontend gates
/// outgoing text at 32,000 encoded bytes (`useChat.ts:198`), so stay
/// under it with headroom for framing.
pub(crate) const MAX_CONTENT_BYTES: usize = 30_000;

fn cap_content_bytes(text: &str) -> String {
    if text.len() <= MAX_CONTENT_BYTES {
        return text.to_owned();
    }
    let mut end = MAX_CONTENT_BYTES;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}…", &text[..end])
}

/// Tool-result lines appended since the last user turn (`"{target}:
/// {detail}"`, each detail already spill-truncated by the turn loop
/// and re-capped here so unbounded history can never re-enter).
fn tool_lines_since_user(history: &[Message]) -> Vec<String> {
    let mut lines: Vec<String> = Vec::new();
    for message in history {
        match message {
            Message::User { .. } => lines.clear(),
            Message::Tool { target, detail, .. } => {
                lines.push(match detail.as_deref() {
                    Some(detail) if !detail.is_empty() => {
                        format!("{target}: {}", truncate(detail, MAX_TOOL_DETAIL_CHARS))
                    }
                    _ => target.clone(),
                });
            }
            _ => {}
        }
    }
    lines
}

/// Count of tool results since the last user turn — the client's
/// `tools_sent` watermark after a successful round.
pub fn pending_tool_count(history: &[Message]) -> usize {
    let mut count = 0usize;
    for message in history {
        match message {
            Message::User { .. } => count = 0,
            Message::Tool { .. } => count += 1,
            _ => {}
        }
    }
    count
}

/// `content` for one round. The system prompt is NOT folded in:
/// live drives proved a backend 400 on round 1 (preamble + user
/// text, ~1 KB) while round 2 (bare user text) on the same
/// conversation succeeded — the backend's content validation
/// rejects the multi-block preamble shape, so `content` stays
/// exactly the frontend's single user/tool text (`useChat.ts:261`).
/// Agent framing for the gateway path is therefore absent until
/// the backend grows a system/tool surface (backend-repo work);
/// the env-provider path still sends the full system prompt.
/// Later rounds send only tool-result lines appended since the
/// previous round (`tools_sent` watermark): the backend stores
/// history server-side per conversation, so re-sending earlier
/// results would duplicate them.
fn round_content(
    history: &[Message],
    _system_prompt: &str,
    _include_preamble: bool,
    tools_sent: usize,
) -> String {
    let mut user_text = String::new();
    for message in history {
        if let Message::User { text, .. } = message {
            user_text = text.clone();
        }
    }
    let lines = tool_lines_since_user(history);
    let pending: &[String] = if tools_sent <= lines.len() {
        &lines[tools_sent..]
    } else {
        // Watermark ahead of history (client reused across turns):
        // resend rather than silently drop results.
        &lines
    };
    let text = if pending.is_empty() {
        user_text
    } else {
        pending.join("\n")
    };
    cap_content_bytes(&text)
}

/// Conversation-endpoint request body: the frontend-evidenced fields
/// only (`useChat.ts:261`) — `content`, `model`, `attachments`,
/// `mode`, `retry`, `voice`, `disableMemory`, `searchHistory`,
/// `skillIds`, `webSearch`, `renderUI` — at frontend plain-chat
/// values. The previous superset body (`messages`/`system`/
/// `stream`/`tool_choice` on top) was rejected wholesale by the
/// live backend (HTTP 400, signed-in GUI drive). A follow-up live
/// drive with ONLY `tools` added on top of this exact shape also
/// 400'd ("Invalid request or request too large"), proving the
/// backend validates strictly and refuses the unknown `tools`
/// field: tool forwarding is backend-repo work. This body therefore
/// sends NO `tools` (parameter kept for call-site compatibility and
/// the parser: if a future backend returns `tool_calls` anyway,
/// they are honoured). Agent framing rides in `content` round 1.
#[allow(unused_variables)]
pub fn conversation_request(
    model: &str,
    history: &[Message],
    tools: &[ToolSpec],
    system_prompt: &str,
    include_preamble: bool,
    tools_sent: usize,
) -> Value {
    json!({
        "content": round_content(history, system_prompt, include_preamble, tools_sent),
        "model": model,
        "mode": "chat",
        "retry": false,
        "voice": false,
        "attachments": [],
        "disableMemory": true,
        "searchHistory": false,
        "webSearch": false,
        "renderUI": false,
        "skillIds": [],
    })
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

fn one_tool_call(call: &Value) -> Option<ToolCallReq> {
    let function = call.get("function").filter(|value| value.is_object());
    let name = function
        .and_then(|value| value.get("name"))
        .and_then(Value::as_str)
        .or_else(|| call.get("name").and_then(Value::as_str))?;
    let args = function
        .and_then(|value| value.get("arguments"))
        .or_else(|| call.get("arguments"))
        .or_else(|| call.get("args"));
    let args_json = match args {
        Some(Value::String(text)) => text.clone(),
        Some(other) => other.to_string(),
        None => "{}".to_owned(),
    };
    Some(ToolCallReq {
        name: name.to_owned(),
        args_json,
    })
}

/// Defensive tool-call extraction from any evidenced envelope:
/// top-level `tool_calls`/`calls`, `message.tool_calls`, or
/// `choices[0].message.tool_calls`. Unnamed entries are skipped.
pub fn extract_tool_calls(value: &Value) -> Vec<ToolCallReq> {
    let lists: [Option<&Vec<Value>>; 4] = [
        value.get("tool_calls").and_then(Value::as_array),
        value.get("calls").and_then(Value::as_array),
        value
            .get("message")
            .and_then(|message| message.get("tool_calls"))
            .and_then(Value::as_array),
        value
            .get("choices")
            .and_then(Value::as_array)
            .and_then(|choices| choices.first())
            .and_then(|choice| choice.get("message"))
            .and_then(|message| message.get("tool_calls"))
            .and_then(Value::as_array),
    ];
    let mut out = Vec::new();
    for list in lists.into_iter().flatten() {
        out.extend(list.iter().filter_map(one_tool_call));
    }
    out
}

fn parse_json_reply(value: &Value, body: &str) -> Result<ModelReply, String> {
    if value.get("choices").is_some() {
        return parse_openai_completion(value)
            .map_err(|error| format!("gateway conversation error: {error}"));
    }
    let tool_calls = extract_tool_calls(value);
    if let Some(content) = value.get("content").and_then(Value::as_str) {
        return Ok(ModelReply {
            text: content.to_owned(),
            tool_calls,
        });
    }
    if let Some(message) = value
        .get("message")
        .and_then(|message| message.get("content"))
        .and_then(Value::as_str)
    {
        return Ok(ModelReply {
            text: message.to_owned(),
            tool_calls,
        });
    }
    if !tool_calls.is_empty() {
        return Ok(ModelReply {
            text: String::new(),
            tool_calls,
        });
    }
    match value.get("error").and_then(Value::as_str) {
        Some(detail) => Err(format!("gateway conversation error: {detail}")),
        None => Err(format!(
            "gateway conversation error: malformed reply: {}",
            truncate(body.trim(), 200)
        )),
    }
}

/// Parse a conversation reply body: a whole JSON value, or an SSE
/// stream in either dialect (OpenAI `choices` chunks and/or the
/// gateway named frames). Visible text pieces fire `on_delta` in
/// arrival order; tool fragments fold through [`assemble_stream`].
pub fn parse_conversation_body(
    body: &str,
    on_delta: &mut dyn FnMut(String),
) -> Result<ModelReply, String> {
    let trimmed = body.trim();
    if trimmed.starts_with('{') {
        let value: Value = serde_json::from_str(trimmed).map_err(|error| {
            format!("gateway conversation error: reply is not JSON: {error}")
        })?;
        let reply = parse_json_reply(&value, body)?;
        if !reply.text.is_empty() {
            on_delta(reply.text.clone());
        }
        return Ok(reply);
    }
    let normalized = body.replace("\r\n", "\n");
    let mut parser = SseParser::new();
    let mut events: Vec<StreamEvent> = Vec::new();
    let mut framed_calls: Vec<ToolCallReq> = Vec::new();
    let mut done_text: Option<String> = None;
    for frame in normalized.split("\n\n") {
        if frame.trim().is_empty() {
            continue;
        }
        let mut event_name: Option<String> = None;
        let mut data_lines: Vec<&str> = Vec::new();
        for line in frame.lines() {
            if let Some(name) = line.strip_prefix("event:") {
                event_name = Some(name.trim().to_owned());
            } else if let Some(data) = line.strip_prefix("data:") {
                data_lines.push(data.trim_start());
            }
        }
        if data_lines.is_empty() {
            continue;
        }
        let data = data_lines.join("\n");
        if data.trim() == "[DONE]" {
            continue;
        }
        let payload: Value = serde_json::from_str(&data).map_err(|error| {
            format!("gateway conversation error: malformed frame JSON: {error}")
        })?;
        if payload.get("choices").is_some() {
            framed_calls.extend(extract_tool_calls(&payload));
            for event in parser.feed(&format!("data: {data}\n")) {
                match &event {
                    StreamEvent::Error(message) => {
                        return Err(format!("gateway conversation error: {message}"));
                    }
                    StreamEvent::Delta(text) => on_delta(text.clone()),
                    _ => {}
                }
                events.push(event);
            }
            continue;
        }
        framed_calls.extend(extract_tool_calls(&payload));
        match event_name.as_deref() {
            Some("error") => {
                let detail = payload
                    .get("error")
                    .and_then(Value::as_str)
                    .or_else(|| payload.get("message").and_then(Value::as_str))
                    .unwrap_or("gateway error");
                return Err(format!("gateway conversation error: {detail}"));
            }
            Some("done") => {
                if done_text.is_none() {
                    done_text = payload
                        .get("content")
                        .and_then(Value::as_str)
                        .or_else(|| {
                            payload
                                .get("message")
                                .and_then(|message| message.get("content"))
                                .and_then(Value::as_str)
                        })
                        .map(str::to_owned);
                }
            }
            Some("start" | "conversation" | "images" | "image_generation" | "activity") => {}
            Some("delta") => match payload.get("text").and_then(Value::as_str) {
                Some(text) => {
                    on_delta(text.to_owned());
                    events.push(StreamEvent::Delta(text.to_owned()));
                }
                None => {
                    return Err(
                        "gateway conversation error: malformed delta frame: missing text"
                            .to_owned(),
                    );
                }
            },
            // Unknown/data-only frames: only carry reply content when
            // the payload plainly has it (`text`); tool calls were
            // already harvested defensively above.
            _ => {
                if let Some(text) = payload.get("text").and_then(Value::as_str) {
                    on_delta(text.to_owned());
                    events.push(StreamEvent::Delta(text.to_owned()));
                }
            }
        }
    }
    let mut reply = assemble_stream(&events);
    if reply.text.is_empty() && let Some(text) = done_text {
        reply.text = text;
    }
    if reply.tool_calls.is_empty() {
        reply.tool_calls = framed_calls;
    }
    Ok(reply)
}
