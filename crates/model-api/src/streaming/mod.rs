//! Incremental SSE parser for OpenAI-style provider streams.
//!
//! Documented contract (this wave):
//! - Input is text chunks of any split; partial lines are buffered
//!   until a `\n` arrives. `\r\n` is handled, including a `\r`/`\n`
//!   pair split across chunks, because lines are only cut at `\n`
//!   and a trailing `\r` is then stripped.
//! - One `data:` line carries one event payload (the OpenAI streaming
//!   shape). Blank lines, `event:`/`id:`/`retry:` lines, and comment
//!   lines starting with `:` are ignored. Lines without a `data:`
//!   prefix carry no event here. (The Redchats gateway's named-event
//!   dialect is parsed separately by [`GatewayFrameParser`] below,
//!   mirroring the frontend's `readEvents`.)
//! - `data: [DONE]` yields [`StreamEvent::Done`].
//! - `data: {json}` extracts `choices[0].delta.content` as
//!   [`StreamEvent::Delta`] and `choices[0].delta.reasoning_content`
//!   as the separate [`StreamEvent::Reasoning`] variant — reasoning
//!   is surfaced distinctly, never folded into content, so a caller
//!   can render or discard it knowingly. When one chunk carries both,
//!   `Reasoning` precedes `Delta`. Empty strings yield no event.
//! - `choices[0].delta.tool_calls[]` fragments extract as
//!   [`StreamEvent::ToolCallDelta`] after any `Reasoning`/`Delta` from
//!   the same chunk, in array order (see the variant's docs).
//! - Malformed JSON, a wrong-shaped chunk, or a provider top-level
//!   `error` yields one [`StreamEvent::Error`] for that line; parsing
//!   continues with the next line. Nothing here panics on bad input.
//! - [`SseParser::finish`] flushes a final unterminated line; calling
//!   it again afterwards yields nothing.

use crate::transforms::extract_delta;

mod gateway;

pub use gateway::{GatewayEvent, GatewayFrameParser};

/// One parsed piece of a provider stream.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StreamEvent {
    /// Visible assistant content (`delta.content`).
    Delta(String),
    /// Reasoning text (`delta.reasoning_content`), kept distinct
    /// from visible content by design (see module docs).
    Reasoning(String),
    /// One `choices[0].delta.tool_calls[]` fragment. Providers stream
    /// tool calls incrementally: `id`/`name` typically arrive on the
    /// first fragment for an `index`, `arguments` arrives as string
    /// pieces to append. A missing/non-numeric `index` falls back to
    /// the fragment's array position; missing/null `arguments` reads
    /// as `""`, a non-string argument value as its JSON text. Callers
    /// accumulate per `index` (see the host's `assemble_stream`).
    ToolCallDelta {
        /// Fragment slot (`tool_calls[].index`, or array position).
        index: usize,
        /// Tool-call id when this fragment carries one.
        id: Option<String>,
        /// Function name when this fragment carries one.
        name: Option<String>,
        /// Argument text piece (append to prior pieces for `index`).
        arguments: String,
    },
    /// The `data: [DONE]` sentinel.
    Done,
    /// A malformed-provider-line error (message only; the stream
    /// itself is not aborted by this parser).
    Error(String),
}

/// Incremental, line-buffering parser. Feed arbitrary text slices;
/// identical input produces identical events regardless of chunking.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct SseParser {
    buffer: String,
}

impl SseParser {
    /// An empty parser.
    pub fn new() -> Self {
        Self::default()
    }

    /// Feed one text chunk; returns events for lines completed by it.
    pub fn feed(&mut self, chunk: &str) -> Vec<StreamEvent> {
        self.buffer.push_str(chunk);
        let mut events = Vec::new();
        while let Some(newline) = self.buffer.find('\n') {
            let raw: String = self.buffer.drain(..=newline).collect();
            let line = raw
                .strip_suffix('\n')
                .unwrap_or(&raw)
                .strip_suffix('\r')
                .unwrap_or(raw.strip_suffix('\n').unwrap_or(&raw));
            events.extend(self.process_line(line));
        }
        events
    }

    /// Flush any buffered final line (no trailing newline needed).
    /// A second call returns an empty vec.
    pub fn finish(&mut self) -> Vec<StreamEvent> {
        if self.buffer.is_empty() {
            return Vec::new();
        }
        let line = std::mem::take(&mut self.buffer);
        let line = line.strip_suffix('\r').unwrap_or(&line);
        self.process_line(line)
    }

    fn process_line(&self, line: &str) -> Vec<StreamEvent> {
        let Some(payload) = line.strip_prefix("data:") else {
            // Blank lines, event:/id:/retry: fields, and `:` comment
            // lines carry no completion data in this dialect.
            return Vec::new();
        };
        let payload = payload.trim();
        if payload.is_empty() {
            return Vec::new();
        }
        if payload == "[DONE]" {
            return vec![StreamEvent::Done];
        }
        let json = match serde_json::from_str::<serde_json::Value>(payload) {
            Ok(json) => json,
            Err(error) => {
                return vec![StreamEvent::Error(format!(
                    "malformed stream JSON: {error}"
                ))];
            }
        };
        match extract_delta(&json) {
            Ok((content, reasoning)) => {
                let mut events = Vec::new();
                if let Some(reasoning) = reasoning.filter(|text| !text.is_empty()) {
                    events.push(StreamEvent::Reasoning(reasoning));
                }
                if let Some(content) = content.filter(|text| !text.is_empty()) {
                    events.push(StreamEvent::Delta(content));
                }
                match extract_tool_call_deltas(&json) {
                    Ok(mut fragments) => events.append(&mut fragments),
                    Err(message) => events.push(StreamEvent::Error(message)),
                }
                events
            }
            Err(error) => vec![StreamEvent::Error(error.to_string())],
        }
    }
}

/// Extract `choices[0].delta.tool_calls[]` fragments (see
/// [`StreamEvent::ToolCallDelta`]). Absent/null `tool_calls` yields no
/// fragments; a non-array `tool_calls` or non-object entry is an error
/// string for the caller to surface as [`StreamEvent::Error`].
fn extract_tool_call_deltas(json: &serde_json::Value) -> Result<Vec<StreamEvent>, String> {
    let Some(first) = json
        .get("choices")
        .and_then(serde_json::Value::as_array)
        .and_then(|choices| choices.first())
    else {
        return Ok(Vec::new());
    };
    let Some(delta) = first.get("delta").filter(|delta| !delta.is_null()) else {
        return Ok(Vec::new());
    };
    let Some(calls) = delta.get("tool_calls").filter(|calls| !calls.is_null()) else {
        return Ok(Vec::new());
    };
    let Some(calls) = calls.as_array() else {
        return Err("choices[0].delta.tool_calls must be an array".to_owned());
    };
    let mut events = Vec::with_capacity(calls.len());
    for (position, call) in calls.iter().enumerate() {
        if !call.is_object() {
            return Err("choices[0].delta.tool_calls[] must be an object".to_owned());
        }
        let index = call
            .get("index")
            .and_then(serde_json::Value::as_u64)
            .map_or(position, |value| value as usize);
        let function = call.get("function");
        let arguments = match function.and_then(|function| function.get("arguments")) {
            Some(serde_json::Value::String(text)) => text.clone(),
            Some(other) if !other.is_null() => other.to_string(),
            _ => String::new(),
        };
        events.push(StreamEvent::ToolCallDelta {
            index,
            id: call
                .get("id")
                .and_then(serde_json::Value::as_str)
                .map(str::to_owned),
            name: function
                .and_then(|function| function.get("name"))
                .and_then(serde_json::Value::as_str)
                .map(str::to_owned),
            arguments,
        });
    }
    Ok(events)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = concat!(
        ": keep-alive comment\n",
        "event: message\n",
        "data: {\"choices\":[{\"delta\":{\"role\":\"assistant\",\"content\":\"\"}}]}\n",
        "\n",
        "data: {\"choices\":[{\"delta\":{\"content\":\"Hel\"}}]}\n",
        "\n",
        "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"hmm\",\"content\":\"lo\"}}]}\n",
        "\n",
        "data: {\"choices\":[{\"delta\":{},\"finish_reason\":\"stop\"}]}\n",
        "\n",
        "data: [DONE]\n",
        "\n",
    );

    fn expected_sample() -> Vec<StreamEvent> {
        vec![
            StreamEvent::Delta("Hel".into()),
            StreamEvent::Reasoning("hmm".into()),
            StreamEvent::Delta("lo".into()),
            StreamEvent::Done,
        ]
    }

    #[test]
    fn whole_feed_parses_deltas_reasoning_and_done() {
        let mut parser = SseParser::new();
        let mut events = parser.feed(SAMPLE);
        events.extend(parser.finish());
        assert_eq!(events, expected_sample());
    }

    #[test]
    fn byte_by_byte_feed_matches_whole_feed() {
        // `feed` takes &str, so feed one char at a time: every split
        // point of `data:` prefixes, JSON strings, and line endings
        // is exercised exactly as a long-lived buffer would see it.
        let mut parser = SseParser::new();
        let mut events = Vec::new();
        for ch in SAMPLE.chars() {
            let mut buf = [0u8; 4];
            events.extend(parser.feed(ch.encode_utf8(&mut buf)));
        }
        events.extend(parser.finish());
        assert_eq!(events, expected_sample());
    }

    #[test]
    fn crlf_and_split_crlf_are_handled() {
        let crlf = SAMPLE.replace('\n', "\r\n");
        let mut parser = SseParser::new();
        let mut events = Vec::new();
        // Split inside one CRLF pair and inside a data: prefix.
        for chunk in [
            "data: {\"choices\":[{\"delta\":{\"content\":\"a\"}}]}\r",
            "\n\r\ndata: [DONE]\r",
            "\n",
        ] {
            events.extend(parser.feed(chunk));
        }
        events.extend(parser.finish());
        assert_eq!(
            events,
            vec![StreamEvent::Delta("a".into()), StreamEvent::Done]
        );

        let mut parser = SseParser::new();
        assert_eq!(parser.feed(&crlf), expected_sample());
        assert_eq!(parser.finish(), Vec::<StreamEvent>::new());
    }

    #[test]
    fn done_sentinel_without_space_and_with_trailing_spaces() {
        let mut parser = SseParser::new();
        assert_eq!(parser.feed("data:[DONE]  \n"), vec![StreamEvent::Done]);
    }

    #[test]
    fn malformed_json_is_an_error_event_not_a_panic_and_parsing_continues() {
        let mut parser = SseParser::new();
        let events = parser.feed(concat!(
            "data: {not json}\n",
            "data: {\"choices\":[{\"delta\":{\"content\":7}}]}\n",
            "data: {\"error\":{\"message\":\"boom\"}}\n",
            "data: {\"choices\":[{\"delta\":{\"content\":\"after\"}}]}\n",
        ));
        assert_eq!(events.len(), 4, "{events:?}");
        assert!(matches!(events[0], StreamEvent::Error(_)), "{events:?}");
        assert!(matches!(events[1], StreamEvent::Error(_)), "{events:?}");
        assert_eq!(events[2], StreamEvent::Error("provider error: boom".into()));
        assert_eq!(events[3], StreamEvent::Delta("after".into()));
    }

    #[test]
    fn finish_flushes_unterminated_final_line_once() {
        let mut parser = SseParser::new();
        assert_eq!(
            parser.feed("data: {\"choices\":[{\"delta\":{\"content\":\"tail\"}}]}"),
            Vec::<StreamEvent>::new()
        );
        assert_eq!(parser.finish(), vec![StreamEvent::Delta("tail".into())]);
        assert_eq!(parser.finish(), Vec::<StreamEvent>::new());
    }

    #[test]
    fn non_data_lines_and_empty_data_are_ignored() {
        let mut parser = SseParser::new();
        let events = parser.feed(concat!(
            "\n",
            "event: delta\n",
            ": ping\n",
            "retry: 1000\n",
            "data:\n",
            "data:   \n",
            "{\"choices\":[{\"delta\":{\"content\":\"no-prefix\"}}]}\n",
        ));
        assert_eq!(events, Vec::<StreamEvent>::new());
        assert_eq!(parser.finish(), Vec::<StreamEvent>::new());
    }

    #[test]
    fn unicode_content_survives_char_split_feeding() {
        let mut parser = SseParser::new();
        let mut events = Vec::new();
        for ch in "data: {\"choices\":[{\"delta\":{\"content\":\"héllo 🌍\"}}]}\n".chars() {
            let mut buf = [0u8; 4];
            events.extend(parser.feed(ch.encode_utf8(&mut buf)));
        }
        assert_eq!(events, vec![StreamEvent::Delta("héllo 🌍".into())]);
    }

    #[test]
    fn tool_call_fragments_extract_in_order_after_text() {
        let mut parser = SseParser::new();
        let events = parser.feed(concat!(
            "data: {\"choices\":[{\"delta\":{\"content\":\"checking\",\"tool_calls\":[",
            "{\"index\":0,\"id\":\"call_1\",\"function\":{\"name\":\"read_file\",\"arguments\":\"{\\\"path\\\":\"}}",
            "]}}]}\n",
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[",
            "{\"index\":0,\"function\":{\"arguments\":\"\\\"a.rs\\\"}\"}}",
            "]}}]}\n",
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":[",
            "{\"id\":\"call_2\",\"function\":{\"name\":\"shell\",\"arguments\":\"ls\"}}",
            "]}}]}\n",
            "data: [DONE]\n",
        ));
        assert_eq!(
            events,
            vec![
                StreamEvent::Delta("checking".into()),
                StreamEvent::ToolCallDelta {
                    index: 0,
                    id: Some("call_1".into()),
                    name: Some("read_file".into()),
                    arguments: "{\"path\":".into(),
                },
                StreamEvent::ToolCallDelta {
                    index: 0,
                    id: None,
                    name: None,
                    arguments: "\"a.rs\"}".into(),
                },
                // No `index` field: the array position (0) is used.
                StreamEvent::ToolCallDelta {
                    index: 0,
                    id: Some("call_2".into()),
                    name: Some("shell".into()),
                    arguments: "ls".into(),
                },
                StreamEvent::Done,
            ]
        );
    }

    #[test]
    fn malformed_tool_calls_shape_is_an_error_and_parsing_continues() {
        let mut parser = SseParser::new();
        let events = parser.feed(concat!(
            "data: {\"choices\":[{\"delta\":{\"tool_calls\":7}}]}\n",
            "data: {\"choices\":[{\"delta\":{\"content\":\"after\"}}]}\n",
        ));
        assert_eq!(events.len(), 2, "{events:?}");
        assert!(matches!(events[0], StreamEvent::Error(_)), "{events:?}");
        assert_eq!(events[1], StreamEvent::Delta("after".into()));
    }
}
