//! Pure Ollama wire layer: request shapes, URL builders, and NDJSON
//! stream parsing. There is deliberately no HTTP execution here (no
//! `reqwest`): the host performs the request to [`OllamaConfig::chat_url`]
//! / [`OllamaConfig::tags_url`] and feeds response lines to
//! [`collect_stream`] / [`parse_tags`].

use serde::{Deserialize, Serialize};

/// Default Ollama base URL (local daemon).
pub const DEFAULT_BASE_URL: &str = "http://localhost:11434";

/// Maximum number of characters of a malformed line kept in
/// [`ParseError::Malformed`].
const MAX_LINE_IN_ERROR: usize = 120;

/// Long enough to identify a bad line without dumping a whole payload
/// into logs/errors.
fn truncate_line(line: &str) -> String {
    let mut out: String = line.chars().take(MAX_LINE_IN_ERROR).collect();
    if line.chars().count() > MAX_LINE_IN_ERROR {
        out.push('…');
    }
    out
}

fn normalize_base_url(raw: &str) -> String {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        DEFAULT_BASE_URL.to_owned()
    } else {
        trimmed.to_owned()
    }
}

/// Ollama endpoint configuration. `base_url` is stored normalized
/// (no trailing slash) when built via [`OllamaConfig::new`]; the URL
/// builders re-normalize, so a struct-literal value with a trailing
/// slash still produces single-slash URLs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OllamaConfig {
    pub base_url: String,
}

impl Default for OllamaConfig {
    fn default() -> Self {
        Self {
            base_url: DEFAULT_BASE_URL.to_owned(),
        }
    }
}

impl OllamaConfig {
    /// Build from a base URL, stripping any trailing slashes. An empty
    /// (after trimming) value falls back to [`DEFAULT_BASE_URL`].
    pub fn new(base_url: impl Into<String>) -> Self {
        Self {
            base_url: normalize_base_url(&base_url.into()),
        }
    }

    /// Base URL with trailing slashes removed.
    pub fn normalized_base_url(&self) -> String {
        normalize_base_url(&self.base_url)
    }

    /// `POST <base>/api/chat` endpoint.
    pub fn chat_url(&self) -> String {
        format!("{}/api/chat", self.normalized_base_url())
    }

    /// `GET <base>/api/tags` endpoint.
    pub fn tags_url(&self) -> String {
        format!("{}/api/tags", self.normalized_base_url())
    }
}

/// One chat message on the Ollama wire (`{"role":..,"content":..}`).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct WireMsg {
    pub role: String,
    pub content: String,
}

impl WireMsg {
    pub fn new(role: impl Into<String>, content: impl Into<String>) -> Self {
        Self {
            role: role.into(),
            content: content.into(),
        }
    }
}

/// Body of `POST /api/chat`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChatRequestOllama {
    pub model: String,
    pub messages: Vec<WireMsg>,
    pub stream: bool,
}

impl ChatRequestOllama {
    pub fn new(model: impl Into<String>, messages: Vec<WireMsg>, stream: bool) -> Self {
        Self {
            model: model.into(),
            messages,
            stream,
        }
    }

    /// Set whether the response streams as NDJSON.
    pub fn with_stream(mut self, stream: bool) -> Self {
        self.stream = stream;
        self
    }
}

/// Build a chat request from `(role, content)` pairs.
///
/// `stream` defaults to `true` because the primary consuming flow is
/// [`collect_stream`]; chain [`ChatRequestOllama::with_stream`] for a
/// one-shot response. Deliberately accepts plain pairs rather than a
/// protocol-crate message type, keeping this crate dependency-light.
pub fn build_chat_request(
    model: impl Into<String>,
    messages: &[(String, String)],
) -> ChatRequestOllama {
    ChatRequestOllama {
        model: model.into(),
        messages: messages
            .iter()
            .map(|(role, content)| WireMsg::new(role.clone(), content.clone()))
            .collect(),
        stream: true,
    }
}

/// Failures parsing Ollama wire payloads.
#[derive(Debug, thiserror::Error)]
pub enum ParseError {
    #[error("malformed ollama line `{line}`: {source}")]
    Malformed {
        /// Offending line, truncated to [`MAX_LINE_IN_ERROR`] chars.
        line: String,
        #[source]
        source: serde_json::Error,
    },
    #[error("ollama stream ended before a `done:true` chunk arrived")]
    MissingDone,
    #[error("ollama error response: {0}")]
    Api(String),
}

pub type Result<T> = std::result::Result<T, ParseError>;

/// One streamed `/api/chat` chunk.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct OllamaChunk {
    pub message: WireMsg,
    pub done: bool,
}

#[derive(Debug, Default, Deserialize)]
struct ChunkWire {
    #[serde(default)]
    message: WireMsg,
    #[serde(default)]
    done: bool,
    #[serde(default)]
    error: Option<String>,
}

/// Parse one NDJSON line from a streaming `/api/chat` response.
///
/// Unknown fields (`model`, durations, …) are ignored. A payload with
/// a non-empty `error` field (Ollama's error shape) is
/// [`ParseError::Api`], not an empty chunk.
pub fn parse_chat_line(line: &str) -> Result<OllamaChunk> {
    let wire: ChunkWire =
        serde_json::from_str(line.trim()).map_err(|source| ParseError::Malformed {
            line: truncate_line(line),
            source,
        })?;
    if let Some(error) = wire.error.filter(|error| !error.is_empty()) {
        return Err(ParseError::Api(error));
    }
    Ok(OllamaChunk {
        message: wire.message,
        done: wire.done,
    })
}

/// Concatenate streamed chunk contents until `done:true`.
///
/// Lines after the done chunk are ignored (not even parsed). Blank
/// lines are skipped. Reaching the end of the iterator without a done
/// chunk is [`ParseError::MissingDone`].
pub fn collect_stream(lines: impl Iterator<Item = String>) -> Result<String> {
    let mut out = String::new();
    for line in lines {
        if line.trim().is_empty() {
            continue;
        }
        let chunk = parse_chat_line(&line)?;
        out.push_str(&chunk.message.content);
        if chunk.done {
            return Ok(out);
        }
    }
    Err(ParseError::MissingDone)
}

/// One entry of the `/api/tags` response.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ModelTag {
    pub name: String,
}

#[derive(Debug, Default, Deserialize)]
struct TagsWire {
    #[serde(default)]
    models: Vec<ModelTag>,
}

/// Parse a `/api/tags` response body. A missing `models` field yields
/// an empty list rather than an error.
pub fn parse_tags(body: &str) -> Result<Vec<ModelTag>> {
    let wire: TagsWire =
        serde_json::from_str(body.trim()).map_err(|source| ParseError::Malformed {
            line: truncate_line(body),
            source,
        })?;
    Ok(wire.models)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_base_url_and_urls() {
        let config = OllamaConfig::default();
        assert_eq!(config.base_url, "http://localhost:11434");
        assert_eq!(config.chat_url(), "http://localhost:11434/api/chat");
        assert_eq!(config.tags_url(), "http://localhost:11434/api/tags");
    }

    #[test]
    fn base_url_trailing_slashes_normalized() {
        for raw in [
            "http://localhost:11434/",
            "http://localhost:11434///",
            "  http://localhost:11434/  ",
        ] {
            let config = OllamaConfig::new(raw);
            assert_eq!(config.base_url, "http://localhost:11434", "{raw:?}");
            assert_eq!(config.chat_url(), "http://localhost:11434/api/chat");
            assert_eq!(config.tags_url(), "http://localhost:11434/api/tags");
        }
        // Struct-literal values are re-normalized by the builders.
        let literal = OllamaConfig {
            base_url: "http://example.test:9999/".to_owned(),
        };
        assert_eq!(literal.chat_url(), "http://example.test:9999/api/chat");
        // Empty falls back to the default.
        assert_eq!(OllamaConfig::new("").base_url, "http://localhost:11434");
    }

    #[test]
    fn build_chat_request_maps_pairs_and_serializes() {
        let request = build_chat_request(
            "llama3.1:8b",
            &[
                ("user".to_owned(), "hello".to_owned()),
                ("assistant".to_owned(), "hi there".to_owned()),
            ],
        );
        assert_eq!(request.model, "llama3.1:8b");
        assert!(request.stream);
        assert_eq!(
            request.messages,
            vec![
                WireMsg::new("user", "hello"),
                WireMsg::new("assistant", "hi there"),
            ]
        );
        let json = serde_json::to_value(request.with_stream(false)).unwrap();
        assert_eq!(json["stream"], false);
        assert_eq!(json["messages"][0]["role"], "user");
        assert_eq!(json["messages"][1]["content"], "hi there");
    }

    #[test]
    fn parse_chat_line_reads_fixture_and_ignores_extras() {
        let chunk = parse_chat_line(
            r#"{"model":"llama3.1:8b","message":{"role":"assistant","content":"Hel"},"done":false,"total_duration":123}"#,
        )
        .unwrap();
        assert_eq!(chunk.message.role, "assistant");
        assert_eq!(chunk.message.content, "Hel");
        assert!(!chunk.done);
    }

    #[test]
    fn collect_stream_concatenates_split_content() {
        let lines = vec![
            r#"{"message":{"role":"assistant","content":"Hel"},"done":false}"#.to_owned(),
            r#"{"message":{"role":"assistant","content":"lo, "},"done":false}"#.to_owned(),
            r#"{"message":{"role":"assistant","content":"world"},"done":true}"#.to_owned(),
            // After done: ignored, even though malformed.
            "not json".to_owned(),
        ];
        assert_eq!(collect_stream(lines.into_iter()).unwrap(), "Hello, world");
    }

    #[test]
    fn collect_stream_requires_done() {
        let lines =
            vec![r#"{"message":{"role":"assistant","content":"Hel"},"done":false}"#.to_owned()];
        assert!(matches!(
            collect_stream(lines.into_iter()),
            Err(ParseError::MissingDone)
        ));
        assert!(matches!(
            collect_stream(Vec::<String>::new().into_iter()),
            Err(ParseError::MissingDone)
        ));
    }

    #[test]
    fn malformed_lines_are_typed_and_truncated() {
        let err = parse_chat_line("not json at all").unwrap_err();
        assert!(matches!(err, ParseError::Malformed { .. }), "{err:?}");

        let long = "x".repeat(500);
        let err = parse_chat_line(&long).unwrap_err();
        match err {
            ParseError::Malformed { line, .. } => {
                assert!(line.chars().count() <= MAX_LINE_IN_ERROR + 1, "{line:?}");
            }
            other => panic!("unexpected error: {other:?}"),
        }

        // Malformed mid-stream propagates instead of a partial result.
        let lines = vec!["{broken".to_owned()];
        assert!(matches!(
            collect_stream(lines.into_iter()),
            Err(ParseError::Malformed { .. })
        ));
    }

    #[test]
    fn error_payload_is_api_error() {
        let err = parse_chat_line(r#"{"error":"model 'x' not found"}"#).unwrap_err();
        assert!(
            matches!(err, ParseError::Api(ref msg) if msg.contains("not found")),
            "{err:?}"
        );
    }

    #[test]
    fn parse_tags_fixture() {
        let tags =
            parse_tags(r#"{"models":[{"name":"llama3.1:8b"},{"name":"qwen2.5:7b","size":1}]}"#)
                .unwrap();
        assert_eq!(
            tags,
            vec![
                ModelTag {
                    name: "llama3.1:8b".to_owned()
                },
                ModelTag {
                    name: "qwen2.5:7b".to_owned()
                },
            ]
        );
        assert!(parse_tags("{}").unwrap().is_empty());
        assert!(matches!(
            parse_tags("{nope"),
            Err(ParseError::Malformed { .. })
        ));
    }
}
