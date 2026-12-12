//! Native gateway stream framing. Only a complete result can dispatch tools.

use redchats_agent_core::client::ModelReply;
use serde_json::Value;

use super::{agent_turn::AGENT_TURN_MAX_CONTENT_BYTES, mapping::parse_agent_turn_response};

pub(super) const MEDIA_TYPE: &str = "application/x-ndjson";
// Allows eight maximum-size tool argument strings after JSON escaping.
pub(super) const MAX_FRAME_BYTES: usize = 4 * 1024 * 1024;

pub(super) async fn read_turn_stream(
    mut input: reqwest::Response,
    on_delta: &mut dyn FnMut(String),
    on_reasoning: &mut dyn FnMut(String),
) -> Result<ModelReply, String> {
    let mut frame = Vec::new();
    let mut stream = TurnStream::default();
    while let Some(chunk) = input.chunk().await.map_err(|error| format!("Agent stream read failed: {error}"))? {
        for part in chunk.split_inclusive(|byte| *byte == b'\n') {
            if part.len() > MAX_FRAME_BYTES - frame.len() {
                return Err("The Agent response exceeded the frame size limit.".to_owned());
            }
            frame.extend_from_slice(part);
            if part.last() == Some(&b'\n') {
                if let Some(reply) = stream.read_frame(&frame, on_delta, on_reasoning)? {
                    return Ok(reply);
                }
                frame.clear();
            }
        }
    }
    if !frame.is_empty()
        && let Some(reply) = stream.read_frame(&frame, on_delta, on_reasoning)?
    {
        return Ok(reply);
    }
    Err("The Agent stream ended before a complete response arrived.".to_owned())
}

/// Cap on accumulated reasoning kept for the persisted thought body
/// (the backend stream cap is 512 KB; the transcript stores less).
const MAX_REASONING_BYTES: usize = 256 * 1024;

#[derive(Default)]
struct TurnStream {
    streamed: String,
    streamed_reasoning: String,
    ready: bool,
}

impl TurnStream {
    fn read_frame(
        &mut self,
        frame: &[u8],
        on_delta: &mut dyn FnMut(String),
        on_reasoning: &mut dyn FnMut(String),
    ) -> Result<Option<ModelReply>, String> {
        if frame.iter().all(u8::is_ascii_whitespace) {
            return Ok(None);
        }
        let event: Value = serde_json::from_slice(frame)
            .map_err(|error| format!("Invalid Agent stream frame: {error}"))?;
        match event.get("type").and_then(Value::as_str) {
            Some("ready") if !self.ready => self.ready = true,
            Some("delta") if self.ready => {
                let delta = event.get("delta").and_then(Value::as_str)
                    .ok_or("The Agent stream returned an invalid text delta.")?;
                if self.streamed.len() + delta.len() > AGENT_TURN_MAX_CONTENT_BYTES {
                    return Err("The Agent response exceeded the text size limit.".to_owned());
                }
                self.streamed.push_str(delta);
                on_delta(delta.to_owned());
            }
            Some("reasoning") if self.ready => {
                let piece = event.get("reasoning").and_then(Value::as_str)
                    .ok_or("The Agent stream returned an invalid reasoning delta.")?;
                if self.streamed_reasoning.len() + piece.len() <= MAX_REASONING_BYTES {
                    self.streamed_reasoning.push_str(piece);
                    on_reasoning(piece.to_owned());
                }
            }
            Some("complete") if self.ready => {
                let result = event.get("result").ok_or("The Agent stream returned no final response.")?;
                let mut reply = parse_agent_turn_response(result)?;
                if reply.reasoning.is_empty() {
                    reply.reasoning = self.streamed_reasoning.clone();
                }
                if reply.text.len() > AGENT_TURN_MAX_CONTENT_BYTES {
                    return Err("The Agent response exceeded the text size limit.".to_owned());
                }
                let rest = reply.text.strip_prefix(self.streamed.as_str())
                    .ok_or("The final Agent response diverged from the streamed text.")?;
                if !rest.is_empty() {
                    on_delta(rest.to_owned());
                }
                return Ok(Some(reply));
            }
            Some("error") => {
                let message = event.get("error").and_then(Value::as_str)
                    .unwrap_or("The Agent request failed.");
                return Err(message.to_owned());
            }
            _ => return Err("The Agent stream returned an unexpected event.".to_owned()),
        }
        Ok(None)
    }
}
