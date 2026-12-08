//! Gateway named-frame parser: the Redchats named SSE dialect
//! (`event: delta` + `data: {"text": …}` frames) mirroring the
//! frontend's `readEvents`. Split out of `mod.rs` (file-size
//! ratchet); re-exported as `crate::streaming::{GatewayEvent,
//! GatewayFrameParser}`.

/// One parsed piece of a Redchats gateway named-frame stream.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GatewayEvent {
    /// `event: start` (payload carries the conversation/assistant
    /// envelope; this parser surfaces only that the frame arrived).
    Started,
    /// `event: delta` with `data: {"text": …}` — one visible-text piece.
    Delta(String),
    /// `event: done` (payload is the completed message / status;
    /// surfaced as a bare terminal signal).
    Done,
    /// `event: error`, a malformed-JSON frame, or a wrong-shaped
    /// `delta` payload. Parsing continues with the next frame.
    Error(String),
}

/// Incremental parser for the gateway's named SSE frames, mirroring
/// `readEvents` in `packages/chat-ui/src/shared/lib/api.ts`
/// (gateway grammar evidence):
///
/// - Frames end at a blank line; `\r\n` is normalized line-wise and a
///   `\r`/`\n` pair split across feeds is safe because lines are only
///   cut at `\n` and a trailing `\r` is then stripped
///   (`api.ts` lines 51-56: CRLF → LF, then split at `\n\n`).
/// - A frame is an optional `event: <name>` line (trimmed, `api.ts`
///   line 39) plus one or more `data:` lines; the payload is the data
///   lines joined with `\n` and JSON-parsed (`api.ts` lines 40-43).
///   Data-only frames default to the event name `"message"`
///   (`api.ts` line 36), which is unknown here and ignored — the frame
///   boundary still resets cleanly for the next frame. Frames with no
///   `data:` lines dispatch nothing (`api.ts` lines 42-44).
/// - Mapping (consumer shapes in `features/chat/useChat.ts`):
///   `start` → [`GatewayEvent::Started`] (payload `StreamStart`,
///   lines 312-314), `delta` → [`GatewayEvent::Delta`] from the
///   payload's `text` string (lines 374-375), `done` →
///   [`GatewayEvent::Done`] regardless of payload (lines 383-386; the
///   wire test also sends `{"status":"complete"}`, `api.test.ts`
///   line 7), `error` → [`GatewayEvent::Error`] from the payload's
///   `error` string (lines 378-380: `{error: string, code?}`; a
///   `message` string is accepted as a fallback, else a generic
///   `"gateway error"`).
/// - Unknown event names (e.g. `conversation`, `images`, `activity`,
///   which the frontend handles separately) are **ignored**: no event
///   is emitted for them.
/// - Malformed JSON, or a `delta` payload without a string `text`,
///   yields one [`GatewayEvent::Error`] for that frame; parsing
///   continues with the next frame. Nothing here panics.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct GatewayFrameParser {
    buffer: String,
    event: Option<String>,
    data: Vec<String>,
}

impl GatewayFrameParser {
    /// An empty parser.
    pub fn new() -> Self {
        Self::default()
    }

    /// Feed one text chunk; returns events for frames completed by it.
    pub fn feed(&mut self, chunk: &str) -> Vec<GatewayEvent> {
        self.buffer.push_str(chunk);
        let mut events = Vec::new();
        while let Some(newline) = self.buffer.find('\n') {
            let raw: String = self.buffer.drain(..=newline).collect();
            let without_newline = raw.strip_suffix('\n').unwrap_or(&raw);
            let line = without_newline
                .strip_suffix('\r')
                .unwrap_or(without_newline);
            if let Some(event) = self.process_line(line) {
                events.push(event);
            }
        }
        events
    }

    /// Flush any buffered final line and dispatch a pending frame.
    /// A second call returns an empty vec.
    pub fn finish(&mut self) -> Vec<GatewayEvent> {
        let mut events = Vec::new();
        if !self.buffer.is_empty() {
            let line = std::mem::take(&mut self.buffer);
            let line = line.strip_suffix('\r').unwrap_or(&line);
            if let Some(event) = self.process_line(line) {
                events.push(event);
            }
        }
        if let Some(event) = self.dispatch() {
            events.push(event);
        }
        events
    }

    fn process_line(&mut self, line: &str) -> Option<GatewayEvent> {
        if line.is_empty() {
            return self.dispatch();
        }
        if let Some(name) = line.strip_prefix("event:") {
            self.event = Some(name.trim().to_owned());
        } else if let Some(data) = line.strip_prefix("data:") {
            self.data.push(data.trim_start().to_owned());
        }
        None
    }

    fn dispatch(&mut self) -> Option<GatewayEvent> {
        let event = self.event.take().unwrap_or_else(|| "message".to_owned());
        let data_lines = std::mem::take(&mut self.data);
        if data_lines.is_empty() {
            return None;
        }
        let payload = match serde_json::from_str::<serde_json::Value>(&data_lines.join("\n")) {
            Ok(json) => json,
            Err(error) => {
                return Some(GatewayEvent::Error(format!(
                    "malformed gateway frame JSON: {error}"
                )));
            }
        };
        match event.as_str() {
            "start" => Some(GatewayEvent::Started),
            "delta" => match payload.get("text").and_then(serde_json::Value::as_str) {
                Some(text) => Some(GatewayEvent::Delta(text.to_owned())),
                None => Some(GatewayEvent::Error(
                    "malformed gateway delta frame: missing text".to_owned(),
                )),
            },
            "done" => Some(GatewayEvent::Done),
            "error" => Some(GatewayEvent::Error(
                payload
                    .get("error")
                    .and_then(serde_json::Value::as_str)
                    .map(str::to_owned)
                    .or_else(|| {
                        payload
                            .get("message")
                            .and_then(serde_json::Value::as_str)
                            .map(str::to_owned)
                    })
                    .unwrap_or_else(|| "gateway error".to_owned()),
            )),
            // Unknown names (incl. the data-only default "message")
            // are ignored by design (see the type docs).
            _ => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const GATEWAY_SAMPLE: &str = concat!(
        "event: start\ndata: {\"assistant\":{\"id\":\"a1\"}}\n\n",
        "event: delta\ndata: {\"text\":\"Hel\"}\n\n",
        "event: conversation\ndata: {\"id\":\"c1\"}\n\n",
        "event: delta\ndata: {\"text\":\"lo 🌍\"}\n\n",
        "event: done\ndata: {\"status\":\"complete\"}\n\n",
    );

    fn expected_gateway() -> Vec<GatewayEvent> {
        vec![
            GatewayEvent::Started,
            GatewayEvent::Delta("Hel".into()),
            GatewayEvent::Delta("lo 🌍".into()),
            GatewayEvent::Done,
        ]
    }

    #[test]
    fn gateway_named_frames_parse_in_sequence_unknown_ignored() {
        let mut parser = GatewayFrameParser::new();
        let mut events = parser.feed(GATEWAY_SAMPLE);
        events.extend(parser.finish());
        assert_eq!(events, expected_gateway());
    }

    #[test]
    fn gateway_byte_split_and_crlf_match_whole_feed() {
        let crlf = GATEWAY_SAMPLE.replace('\n', "\r\n");
        let mut whole = GatewayFrameParser::new();
        let mut expected = whole.feed(&crlf);
        expected.extend(whole.finish());
        assert_eq!(expected, expected_gateway());

        // One char at a time, splitting inside `event:`/`data:`
        // prefixes, JSON strings, and CRLF pairs.
        let mut parser = GatewayFrameParser::new();
        let mut events = Vec::new();
        for ch in crlf.chars() {
            let mut buf = [0u8; 4];
            events.extend(parser.feed(ch.encode_utf8(&mut buf)));
        }
        events.extend(parser.finish());
        assert_eq!(events, expected_gateway());
        assert_eq!(parser.finish(), Vec::<GatewayEvent>::new());
    }

    #[test]
    fn gateway_malformed_frames_error_and_parsing_continues() {
        let mut parser = GatewayFrameParser::new();
        let events = parser.feed(concat!(
            "event: delta\ndata: {not json}\n\n",
            "event: delta\ndata: {\"nope\":1}\n\n",
            "event: error\ndata: {\"error\":\"boom\",\"code\":\"x\"}\n\n",
            "event: delta\ndata: {\"text\":\"after\"}\n\n",
            // Data-only frame: default event name "message" -> ignored.
            "data: {\"text\":\"orphan\"}\n\n",
            "event: done\ndata: {\"status\":\"complete\"}\n\n",
        ));
        assert_eq!(events.len(), 5, "{events:?}");
        assert!(matches!(events[0], GatewayEvent::Error(_)), "{events:?}");
        assert_eq!(
            events[1],
            GatewayEvent::Error("malformed gateway delta frame: missing text".into())
        );
        assert_eq!(events[2], GatewayEvent::Error("boom".into()));
        assert_eq!(events[3], GatewayEvent::Delta("after".into()));
        assert_eq!(events[4], GatewayEvent::Done);
    }

    #[test]
    fn gateway_finish_flushes_unterminated_frame_once_and_joins_data_lines() {
        let mut parser = GatewayFrameParser::new();
        assert_eq!(
            parser.feed("event: delta\ndata: {\"text\":\ndata: \"tail\"}"),
            Vec::<GatewayEvent>::new()
        );
        assert_eq!(parser.finish(), vec![GatewayEvent::Delta("tail".into())]);
        assert_eq!(parser.finish(), Vec::<GatewayEvent>::new());
    }
}
