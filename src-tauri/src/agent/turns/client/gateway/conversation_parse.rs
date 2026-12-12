//! Conversation reply parsing for the gateway client: defensive
//! parsing of OpenAI chunks, gateway named SSE frames, and plain
//! JSON (moved from `mapping.rs` for the file-size ratchet; the
//! `/api/agent/turn` mapping lives in `mapping.rs`).

use redchats_agent_core::client::{ModelReply, ToolCallReq};
use redchats_model_api::{SseParser, StreamEvent};
use serde_json::Value;

use super::super::{assemble_stream, parse_openai_completion, truncate};
use super::mapping::extract_tool_calls;

fn parse_json_reply(value: &Value, body: &str) -> Result<ModelReply, String> {
    if value.get("choices").is_some() {
        return parse_openai_completion(value)
            .map_err(|error| format!("gateway conversation error: {error}"));
    }
    let tool_calls = extract_tool_calls(value);
    if let Some(content) = value.get("content").and_then(Value::as_str) {
        return Ok(ModelReply { reasoning: String::new(), text: content.to_owned(),
            tool_calls,
        });
    }
    if let Some(message) = value
        .get("message")
        .and_then(|message| message.get("content"))
        .and_then(Value::as_str)
    {
        return Ok(ModelReply { reasoning: String::new(), text: message.to_owned(),
            tool_calls,
        });
    }
    if !tool_calls.is_empty() {
        return Ok(ModelReply { reasoning: String::new(), text: String::new(),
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
    on_reasoning: &mut dyn FnMut(String),
) -> Result<ModelReply, String> {
    let trimmed = body.trim();
    if trimmed.starts_with('{') {
        let value: Value = serde_json::from_str(trimmed)
            .map_err(|error| format!("gateway conversation error: reply is not JSON: {error}"))?;
        let reply = parse_json_reply(&value, body)?;
        if !reply.text.is_empty() {
            on_delta(reply.text.clone());
        }
        if !reply.reasoning.is_empty() {
            on_reasoning(reply.reasoning.clone());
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
                    StreamEvent::Reasoning(piece) => on_reasoning(piece.clone()),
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
            Some("reasoning") => match payload.get("reasoning").and_then(Value::as_str) {
                Some(piece) => {
                    on_reasoning(piece.to_owned());
                    events.push(StreamEvent::Reasoning(piece.to_owned()));
                }
                None => {
                    return Err(
                        "gateway conversation error: malformed reasoning frame: missing reasoning"
                            .to_owned(),
                    );
                }
            },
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
    if reply.text.is_empty()
        && let Some(text) = done_text
    {
        reply.text = text;
    }
    if reply.tool_calls.is_empty() {
        reply.tool_calls = framed_calls;
    }
    Ok(reply)
}
