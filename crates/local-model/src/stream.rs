use serde::Deserialize;
use serde_json::Value;

use crate::{Call, Turn};

const MAX_BODY: usize = 2 * 1024 * 1024;
const MAX_TEXT: usize = 64_000;
const MAX_CALLS: usize = 12;
const MAX_ARGUMENTS: usize = 132_000;

#[derive(Deserialize)]
struct Record {
    #[serde(default)]
    done: bool,
    done_reason: Option<String>,
    message: Option<Message>,
    error: Option<String>,
}

#[derive(Deserialize)]
struct Message {
    role: String,
    #[serde(default)]
    content: String,
    #[serde(default)]
    tool_calls: Vec<FunctionCall>,
}

#[derive(Deserialize)]
struct FunctionCall {
    function: Function,
}

#[derive(Deserialize)]
struct Function {
    name: String,
    arguments: Value,
}

#[derive(Default)]
struct Reply {
    text: String,
    calls: Vec<Call>,
    done: bool,
}

impl Reply {
    fn accept(
        &mut self,
        line: &[u8],
        request_id: &str,
        on_text: &mut impl FnMut(&str),
    ) -> Result<(), String> {
        let line = line.trim_ascii();
        if line.is_empty() {
            return Ok(());
        }
        if self.done {
            return Err("Ollama sent an extra message after completing the step.".into());
        }
        let record: Record = serde_json::from_slice(line)
            .map_err(|_| "Ollama returned an invalid streaming message.")?;
        if record.error.is_some() {
            return Err("Ollama reported an error while generating the coding step.".into());
        }
        if let Some(message) = record.message {
            if message.role != "assistant"
                || self.calls.len() + message.tool_calls.len() > MAX_CALLS
                || self.text.len() + message.content.len() > MAX_TEXT
            {
                return Err("Ollama returned an oversized or invalid coding step.".into());
            }
            for call in message.tool_calls {
                let arguments = call.function.arguments.to_string();
                if !call.function.arguments.is_object()
                    || arguments.len() > MAX_ARGUMENTS
                    || call.function.name.is_empty()
                    || call.function.name.len() > 100
                {
                    return Err("The local model returned invalid tool arguments.".into());
                }
                self.calls.push(Call {
                    id: format!("{request_id}-{}", self.calls.len()),
                    name: call.function.name,
                    arguments,
                });
            }
            if !message.content.is_empty() {
                self.text.push_str(&message.content);
                on_text(&message.content);
            }
        }
        if record.done && record.done_reason.as_deref() == Some("length") {
            return Err(
                "The local model reached its generation limit before finishing the step.".into(),
            );
        }
        self.done = record.done;
        Ok(())
    }

    fn finish(self) -> Result<Turn, String> {
        if !self.done {
            return Err("Ollama disconnected before finishing the coding step.".into());
        }
        if self.calls.is_empty() && self.text.trim().is_empty() {
            return Err("The local model returned an empty coding step.".into());
        }
        Ok(Turn {
            role: "assistant".into(),
            content: self.text,
            calls: self.calls,
            tool_id: String::new(),
            failed: false,
        })
    }
}

pub(super) async fn read(
    mut response: reqwest::Response,
    request_id: &str,
    mut on_text: impl FnMut(&str),
) -> Result<Turn, String> {
    let mut pending = Vec::new();
    let mut total = 0;
    let mut reply = Reply::default();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "Ollama stopped responding before the result arrived.")?
    {
        total += chunk.len();
        if total > MAX_BODY {
            return Err("Ollama returned a response larger than the local limit.".into());
        }
        // Parse whole byte-delimited records. HTTP chunks can split both a JSON
        // record and a multibyte UTF-8 character.
        for part in chunk.split_inclusive(|byte| *byte == b'\n') {
            if part.last() == Some(&b'\n') {
                if pending.is_empty() {
                    reply.accept(part, request_id, &mut on_text)?;
                } else {
                    pending.extend_from_slice(part);
                    reply.accept(&pending, request_id, &mut on_text)?;
                    pending.clear();
                }
            } else {
                pending.extend_from_slice(part);
            }
        }
        if reply.done && pending.is_empty() {
            return reply.finish();
        }
    }
    reply.accept(&pending, request_id, &mut on_text)?;
    reply.finish()
}
