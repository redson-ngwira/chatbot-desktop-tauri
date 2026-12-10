//! Native gateway stream framing. Only a complete result can dispatch tools.

use std::io::{BufRead, BufReader, Read};

use redchats_agent_core::client::ModelReply;
use serde_json::Value;

use super::{agent_turn::AGENT_TURN_MAX_CONTENT_BYTES, mapping::parse_agent_turn_response};

pub(super) const MEDIA_TYPE: &str = "application/x-ndjson";
// Allows eight maximum-size tool argument strings after JSON escaping.
pub(super) const MAX_FRAME_BYTES: usize = 4 * 1024 * 1024;

pub(super) fn read_turn_stream(
    input: impl Read,
    on_delta: &mut dyn FnMut(String),
) -> Result<ModelReply, String> {
    let mut reader = BufReader::new(input);
    let mut frame = Vec::new();
    let mut streamed = String::new();
    let mut ready = false;
    loop {
        frame.clear();
        let bytes = (&mut reader).take((MAX_FRAME_BYTES + 1) as u64)
            .read_until(b'\n', &mut frame)
            .map_err(|error| format!("Agent stream read failed: {error}"))?;
        if bytes == 0 {
            return Err("The Agent stream ended before a complete response arrived.".to_owned());
        }
        if bytes > MAX_FRAME_BYTES {
            return Err("The Agent response exceeded the frame size limit.".to_owned());
        }
        if frame.iter().all(u8::is_ascii_whitespace) {
            continue;
        }
        let event: Value = serde_json::from_slice(&frame)
            .map_err(|error| format!("Invalid Agent stream frame: {error}"))?;
        match event.get("type").and_then(Value::as_str) {
            Some("ready") if !ready => ready = true,
            Some("delta") if ready => {
                let delta = event.get("delta").and_then(Value::as_str)
                    .ok_or("The Agent stream returned an invalid text delta.")?;
                if streamed.len() + delta.len() > AGENT_TURN_MAX_CONTENT_BYTES {
                    return Err("The Agent response exceeded the text size limit.".to_owned());
                }
                streamed.push_str(delta);
                on_delta(delta.to_owned());
            }
            Some("complete") if ready => {
                let result = event.get("result").ok_or("The Agent stream returned no final response.")?;
                let reply = parse_agent_turn_response(result)?;
                if reply.text.len() > AGENT_TURN_MAX_CONTENT_BYTES {
                    return Err("The Agent response exceeded the text size limit.".to_owned());
                }
                let rest = reply.text.strip_prefix(streamed.as_str())
                    .ok_or("The final Agent response diverged from the streamed text.")?;
                if !rest.is_empty() {
                    on_delta(rest.to_owned());
                }
                return Ok(reply);
            }
            Some("error") => {
                let message = event.get("error").and_then(Value::as_str)
                    .unwrap_or("The Agent request failed.");
                return Err(message.to_owned());
            }
            _ => return Err("The Agent stream returned an unexpected event.".to_owned()),
        }
    }
}
