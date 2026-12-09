//! OpenAI-compatible completion/SSE parsing (moved from `client.rs`).

use std::collections::BTreeMap;

use redchats_agent_core::client::{ModelReply, ToolCallReq};
use redchats_model_api::{SseParser, StreamEvent};
use redchats_tools::ToolSpec;
use serde_json::{Value, json};

/// Tool specs as OpenAI `tools` entries. The parsed input schema is
/// passed through; an unparseable schema degrades to a bare object.
pub(crate) fn openai_tools(tools: &[ToolSpec]) -> Value {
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
                id: call
                    .get("id")
                    .and_then(Value::as_str)
                    .filter(|value| !value.trim().is_empty())
                    .map(str::to_owned),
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
///   (latest fragment carrying one) is preserved on the assembled
///   [`ToolCallReq::id`] so the turn loop can store the call identity.
/// - [`StreamEvent::Done`] and [`StreamEvent::Error`] contribute no
///   reply content here. `complete_streaming` turns the first `Error`
///   into its `Err` before assembling, so an error makes the partial
///   reply lost rather than silently truncated.
pub fn assemble_stream(events: &[StreamEvent]) -> ModelReply {
    #[derive(Default)]
    struct Fragment {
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
            Some(ToolCallReq {
                name,
                args_json,
                id: fragment.id.filter(|value| !value.trim().is_empty()),
            })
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
pub(crate) fn drain_complete_lines(
    bytes: &mut Vec<u8>,
    parser: &mut SseParser,
) -> Vec<StreamEvent> {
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
pub(crate) fn record_stream_events(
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
