use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashMap;

#[derive(Deserialize, Serialize)]
pub struct Call {
    pub id: String,
    pub name: String,
    pub arguments: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Turn {
    pub role: String,
    pub content: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub calls: Vec<Call>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub tool_id: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub failed: bool,
}

/// Ollama pairs results with function names. Redchats uses call IDs so it can
/// distinguish two calls to the same function in a single assistant response.
pub fn messages(system: &str, history: &[Turn]) -> Result<Vec<Value>, String> {
    if history.is_empty() || history.len() > 80 {
        return Err("The local model requires a bounded task history.".into());
    }
    let mut messages = vec![json!({ "role": "system", "content": system })];
    let mut pending = HashMap::new();
    for turn in history {
        let message = match turn.role.as_str() {
            "user" if pending.is_empty() => json!({ "role": "user", "content": turn.content }),
            "assistant" if pending.is_empty() => {
                let mut message = json!({ "role": "assistant", "content": turn.content });
                if !turn.calls.is_empty() {
                    let mut calls = vec![];
                    for call in &turn.calls {
                        if pending
                            .insert(call.id.as_str(), call.name.as_str())
                            .is_some()
                        {
                            return Err("A local model tool call ID was repeated.".into());
                        }
                        let arguments: Value = serde_json::from_str(&call.arguments)
                            .map_err(|_| "The task contains invalid tool arguments.")?;
                        if !arguments.is_object() {
                            return Err("The task contains invalid tool arguments.".into());
                        }
                        calls.push(json!({
                            "function": { "name": call.name, "arguments": arguments }
                        }));
                    }
                    message["tool_calls"] = Value::Array(calls);
                }
                message
            }
            "tool" => {
                let name = pending
                    .remove(turn.tool_id.as_str())
                    .ok_or("The task contains an unmatched tool result.")?;
                let text = if turn.failed {
                    format!("Tool failed: {}", turn.content)
                } else {
                    turn.content.clone()
                };
                json!({ "role": "tool", "content": text, "tool_name": name })
            }
            _ => return Err("The task contains an invalid or interrupted conversation.".into()),
        };
        messages.push(message);
    }
    if !pending.is_empty() {
        return Err("The task still has pending tool results.".into());
    }
    Ok(messages)
}
