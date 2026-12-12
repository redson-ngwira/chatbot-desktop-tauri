//! OpenAI-compatible completion/SSE parsing for the gateway client
//! (its defensive conversation-reply parsing; moved from
//! `client.rs`). The env-only streaming helpers (`openai_tools`,
//! `drain_complete_lines`, `record_stream_events`) were deleted
//! with the direct-provider client on 2026-12-09 (backend-only,
//! UI-SPEC G1); only the helpers the gateway still uses remain.

use std::collections::BTreeMap;

use redchats_agent_core::client::{ModelReply, ToolCallReq};
use redchats_model_api::StreamEvent;
use serde_json::Value;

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
    let reasoning = message
        .get("reasoning_content")
        .or_else(|| message.get("reasoning"))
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
    Ok(ModelReply { reasoning, text, tool_calls })
}

/// Assemble a streamed reply from parsed [`StreamEvent`]s. Pure —
/// no HTTP — so the fold is unit-testable on its own.
///
/// - Visible text is the concatenation of [`StreamEvent::Delta`]
///   pieces in arrival order.
/// - [`StreamEvent::Reasoning`] pieces concatenate into
///   [`ModelReply::reasoning`] in arrival order: kept apart from the
///   visible text so the turn loop can persist them as the round's
///   thought body, and never reported as visible deltas.
/// - [`StreamEvent::ToolCallDelta`] fragments accumulate per `index`
///   in a [`BTreeMap`] (id/name take the latest fragment that carries
///   one, arguments append), then emit sorted by `index`. An entry
///   whose name never arrives (missing or empty) is skipped — it
///   cannot be dispatched — and empty accumulated arguments read as
///   `"{}"`, matching [`parse_openai_completion`]. The fragment `id`
///   (latest fragment carrying one) is preserved on the assembled
///   [`ToolCallReq::id`] so the turn loop can store the call identity.
/// - [`StreamEvent::Done`] and [`StreamEvent::Error`] contribute no
///   reply content here. Callers turn the first `Error` into an
///   `Err` before assembling, so an error makes the partial reply
///   lost rather than silently truncated.
pub fn assemble_stream(events: &[StreamEvent]) -> ModelReply {
    #[derive(Default)]
    struct Fragment {
        id: Option<String>,
        name: Option<String>,
        arguments: String,
    }

    let mut text = String::new();
    let mut reasoning = String::new();
    let mut fragments: BTreeMap<usize, Fragment> = BTreeMap::new();
    for event in events {
        match event {
            StreamEvent::Delta(piece) => text.push_str(piece),
            StreamEvent::Reasoning(piece) => reasoning.push_str(piece),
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
            StreamEvent::Done | StreamEvent::Error(_) => {}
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
    ModelReply { reasoning, text, tool_calls }
}
