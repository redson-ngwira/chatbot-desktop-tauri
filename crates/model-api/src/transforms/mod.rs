//! Wire types, completion-chunk extraction, and request building.
//!
//! Pure functions only: a parsed JSON chunk in, text out; a protocol
//! history in, a [`ChatRequest`] out. No I/O.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Errors from chunk parsing. Provider/JSON detail is carried as text
/// so this type stays `PartialEq`/`Eq`-friendly for callers and tests.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum ModelApiError {
    /// The chunk JSON does not have the expected completion shape
    /// (wrong types for `choices`/`delta`/`content`, …).
    #[error("malformed completion chunk: {detail}")]
    MalformedChunk {
        /// Human-readable detail about the wrong shape.
        detail: String,
    },
    /// The provider sent a top-level `error` object mid-stream.
    #[error("provider error: {message}")]
    Provider {
        /// Provider-supplied error message (or the raw value).
        message: String,
    },
}

/// Convenience result for this crate's fallible pure functions.
pub type Result<T> = std::result::Result<T, ModelApiError>;

fn malformed(detail: impl Into<String>) -> ModelApiError {
    ModelApiError::MalformedChunk {
        detail: detail.into(),
    }
}

/// One chat message in the wire (OpenAI-compatible) shape.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WireMessage {
    /// `system` | `user` | `assistant` | `tool` | …
    pub role: String,
    /// Message text content.
    pub content: String,
}

impl WireMessage {
    /// A message with an explicit role.
    pub fn new(role: impl Into<String>, content: impl Into<String>) -> Self {
        Self {
            role: role.into(),
            content: content.into(),
        }
    }

    /// A `system` message.
    pub fn system(content: impl Into<String>) -> Self {
        Self::new("system", content)
    }

    /// A `user` message.
    pub fn user(content: impl Into<String>) -> Self {
        Self::new("user", content)
    }

    /// An `assistant` message.
    pub fn assistant(content: impl Into<String>) -> Self {
        Self::new("assistant", content)
    }

    /// A `tool` message.
    pub fn tool(content: impl Into<String>) -> Self {
        Self::new("tool", content)
    }
}

/// An OpenAI-compatible chat-completions request body.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ChatRequest {
    /// Model id to request, verbatim.
    pub model: String,
    /// Conversation messages, in order.
    pub messages: Vec<WireMessage>,
    /// Tool schemas as opaque JSON, when the caller supplies any.
    /// Omitted from serialization when `None`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tools: Option<Value>,
    /// Whether the caller wants a streamed response. Serialized
    /// always (both `true` and `false` are meaningful on the wire).
    #[serde(default)]
    pub stream: bool,
}

/// The provider error payload rendered as a message: its `message`
/// field when it is an object, the string itself, else its JSON text.
fn provider_message(error: &Value) -> String {
    if let Some(message) = error.get("message").and_then(Value::as_str) {
        message.to_owned()
    } else if let Some(text) = error.as_str() {
        text.to_owned()
    } else {
        error.to_string()
    }
}

/// Extract `(content, reasoning_content)` from `choices[0].delta`.
///
/// Tolerant of absence: a missing/null `choices`, an empty `choices`
/// array (usage-only trailing chunks), a missing `delta`, or a
/// missing/null `content`/`reasoning_content` all yield `None` for
/// that part. Wrong *types* are loud errors instead: `choices` not an
/// array, `delta` not an object, or `content`/`reasoning_content`
/// present but not a string. (String-only is this wave's documented
/// contract; array-of-parts content is not decoded.) A non-null
/// top-level `error` field is a [`ModelApiError::Provider`] error.
pub(crate) fn extract_delta(json: &Value) -> Result<(Option<String>, Option<String>)> {
    if let Some(error) = json.get("error")
        && !error.is_null()
    {
        return Err(ModelApiError::Provider {
            message: provider_message(error),
        });
    }
    let Some(choices) = json.get("choices") else {
        return Ok((None, None));
    };
    if choices.is_null() {
        return Ok((None, None));
    }
    let Some(first) = choices
        .as_array()
        .ok_or_else(|| malformed("choices must be an array"))?
        .first()
    else {
        return Ok((None, None));
    };
    let Some(delta) = first.get("delta") else {
        return Ok((None, None));
    };
    if delta.is_null() {
        return Ok((None, None));
    }
    if !delta.is_object() {
        return Err(malformed("choices[0].delta must be an object"));
    }
    let content = string_field(delta, "content")?;
    let reasoning = string_field(delta, "reasoning_content")?;
    Ok((content, reasoning))
}

fn string_field(obj: &Value, field: &str) -> Result<Option<String>> {
    match obj.get(field) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(text)) => Ok(Some(text.clone())),
        Some(_) => Err(malformed(format!(
            "choices[0].delta.{field} must be a string"
        ))),
    }
}

/// Extract `choices[0].delta.content` from one parsed completion chunk.
///
/// Returns `Ok(None)` when the chunk carries no content yet (role-only
/// first chunk, usage-only trailing chunk, …). Reasoning text is
/// deliberately *not* folded in here; see [`parse_reasoning_chunk`]
/// and the streaming parser's separate `Reasoning` event.
pub fn parse_completion_chunk(json: &Value) -> Result<Option<String>> {
    Ok(extract_delta(json)?.0)
}

/// Extract `choices[0].delta.reasoning_content` from one chunk, with
/// the same tolerance/error rules as [`parse_completion_chunk`].
pub fn parse_reasoning_chunk(json: &Value) -> Result<Option<String>> {
    Ok(extract_delta(json)?.1)
}

/// Build a streaming [`ChatRequest`] from protocol history.
///
/// Mapping (documented projection, not a migration):
/// - `system: Some(_)` becomes one leading `system` message,
///   inserted verbatim even when empty;
/// - `Message::User` → role `user`, content = its text;
/// - `Message::Assistant` → role `assistant`, content = its text
///   (thought/worked annotations are not prepended);
/// - `Message::Tool` → role `tool`, content = its target, plus
///   `": {detail}"` when a non-empty detail is present;
/// - every other variant (`Plan`, `FilesChanged`, `CanvasArtifact`,
///   `BrowserArtifact`) is skipped — those are thread artifacts, not
///   chat turns a provider can consume.
///
/// The result has `tools: None` and `stream: true`; use
/// [`build_chat_request_with`] to override either.
pub fn build_chat_request(
    model: &str,
    history: &[redchats_protocol::Message],
    system: Option<&str>,
) -> ChatRequest {
    build_chat_request_with(model, history, system, None, true)
}

/// [`build_chat_request`] with explicit tools/stream overrides.
pub fn build_chat_request_with(
    model: &str,
    history: &[redchats_protocol::Message],
    system: Option<&str>,
    tools: Option<Value>,
    stream: bool,
) -> ChatRequest {
    let mut messages = Vec::with_capacity(history.len() + 1);
    if let Some(system) = system {
        messages.push(WireMessage::system(system));
    }
    for message in history {
        match message {
            redchats_protocol::Message::User { text, .. } => {
                messages.push(WireMessage::user(text.clone()));
            }
            redchats_protocol::Message::Assistant { text, .. } => {
                messages.push(WireMessage::assistant(text.clone()));
            }
            redchats_protocol::Message::Tool { target, detail, .. } => {
                let content = match detail.as_deref() {
                    Some(detail) if !detail.is_empty() => format!("{target}: {detail}"),
                    _ => target.clone(),
                };
                messages.push(WireMessage::tool(content));
            }
            // Thread artifacts, not provider chat turns (see fn docs).
            redchats_protocol::Message::Plan { .. }
            | redchats_protocol::Message::ModeSwitch { .. }
            | redchats_protocol::Message::Build { .. }
            | redchats_protocol::Message::FilesChanged { .. }
            | redchats_protocol::Message::CanvasArtifact { .. }
            | redchats_protocol::Message::BrowserArtifact { .. } => {}
        }
    }
    ChatRequest {
        model: model.to_owned(),
        messages,
        tools,
        stream,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn extracts_delta_content() {
        let chunk = json!({"choices": [{"delta": {"content": "Hel"}}]});
        assert_eq!(parse_completion_chunk(&chunk).unwrap(), Some("Hel".into()));
        assert_eq!(parse_reasoning_chunk(&chunk).unwrap(), None);
    }

    #[test]
    fn reasoning_is_separate_from_content() {
        let chunk = json!({"choices": [{"delta": {
            "reasoning_content": "thinking…", "content": "answer"
        }}]});
        assert_eq!(
            parse_completion_chunk(&chunk).unwrap(),
            Some("answer".into())
        );
        assert_eq!(
            parse_reasoning_chunk(&chunk).unwrap(),
            Some("thinking…".into())
        );
    }

    #[test]
    fn absent_shapes_are_none_not_errors() {
        for chunk in [
            json!({}),
            json!({"choices": null}),
            json!({"choices": []}),
            json!({"choices": [{"delta": {"role": "assistant"}}]}),
            json!({"choices": [{"delta": {"content": null}}]}),
            json!({"choices": [{"finish_reason": "stop"}]}),
            json!({"usage": {"total_tokens": 3}}),
        ] {
            assert_eq!(parse_completion_chunk(&chunk).unwrap(), None, "{chunk}");
        }
    }

    #[test]
    fn wrong_types_are_errors_not_panics() {
        let chunk = json!({"choices": {"delta": {}}});
        assert!(matches!(
            parse_completion_chunk(&chunk),
            Err(ModelApiError::MalformedChunk { .. })
        ));
        let chunk = json!({"choices": [{"delta": {"content": 42}}]});
        assert!(matches!(
            parse_completion_chunk(&chunk),
            Err(ModelApiError::MalformedChunk { .. })
        ));
        let chunk = json!({"choices": [{"delta": "nope"}]});
        assert!(matches!(
            parse_completion_chunk(&chunk),
            Err(ModelApiError::MalformedChunk { .. })
        ));
    }

    #[test]
    fn top_level_error_is_a_provider_error() {
        let chunk = json!({"error": {"message": "rate limited"}});
        assert_eq!(
            parse_completion_chunk(&chunk),
            Err(ModelApiError::Provider {
                message: "rate limited".into()
            })
        );
        // A null error field is not an error.
        let chunk = json!({"error": null, "choices": [{"delta": {"content": "x"}}]});
        assert_eq!(parse_completion_chunk(&chunk).unwrap(), Some("x".into()));
    }

    #[test]
    fn builds_chat_request_from_protocol_history() {
        use redchats_protocol::{ChangedFile, Message};
        let history = vec![
            Message::User {
                mode: None,
                id: "u1".into(),
                text: "hi".into(),
            },
            Message::Assistant {
                id: "a1".into(),
                text: "hello".into(),
                thought_label: Some("Thought".into()),
                thought_body: Some("hidden".into()),
                worked_label: None,
            },
            Message::Tool {
                id: "t1".into(),
                verb: "Read".into(),
                target: "src/lib.rs".into(),
                stat: None,
                detail: Some("42 lines".into()),
                diff: None,
                files: None,
                call_id: None,
                name: None,
                args_json: None,
            },
            Message::Plan {
                id: "p1".into(),
                title: "Plan".into(),
                summary: "steps".into(),
            },
            Message::FilesChanged {
                id: "f1".into(),
                files: vec![ChangedFile {
                    path: "src/lib.rs".into(),
                    stat: None,
                }],
            },
        ];
        let req = build_chat_request("some-model", &history, Some("be brief"));
        assert_eq!(req.model, "some-model");
        assert!(req.stream);
        assert_eq!(req.tools, None);
        assert_eq!(
            req.messages,
            [
                WireMessage::system("be brief"),
                WireMessage::user("hi"),
                WireMessage::assistant("hello"),
                // Tool content is target + ": detail"; thought text
                // and plan/files artifacts do not leak into the wire.
                WireMessage::tool("src/lib.rs: 42 lines"),
            ]
        );
    }

    #[test]
    fn tool_without_detail_uses_bare_target_and_no_system_by_default() {
        use redchats_protocol::Message;
        let history = vec![Message::Tool {
            id: "t1".into(),
            verb: "Ran".into(),
            target: "cargo test".into(),
            stat: Some("ok".into()),
            detail: None,
            diff: None,
            files: None,
            call_id: None,
            name: None,
            args_json: None,
        }];
        let req = build_chat_request("m", &history, None);
        assert_eq!(req.messages, [WireMessage::tool("cargo test")]);
    }

    #[test]
    fn request_serializes_openai_shape_and_roundtrips() {
        let req = ChatRequest {
            model: "m".into(),
            messages: vec![WireMessage::user("hi")],
            tools: None,
            stream: true,
        };
        let text = serde_json::to_string(&req).unwrap();
        assert_eq!(
            text,
            r#"{"model":"m","messages":[{"role":"user","content":"hi"}],"stream":true}"#
        );
        assert_eq!(serde_json::from_str::<ChatRequest>(&text).unwrap(), req);

        let with_tools =
            build_chat_request_with("m", &[], None, Some(json!([{"type": "function"}])), false);
        let text = serde_json::to_string(&with_tools).unwrap();
        assert!(text.contains(r#""tools":[{"type":"function"}]"#), "{text}");
        assert!(text.contains(r#""stream":false"#), "{text}");
    }
}
