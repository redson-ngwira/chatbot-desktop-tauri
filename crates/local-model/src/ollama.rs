use reqwest::{Client, RequestBuilder, redirect::Policy};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::time::Duration;

use crate::{Call, Turn, conversation::messages};

const ORIGIN: &str = "http://127.0.0.1:11434";
const MAX_RESPONSE: usize = 2 * 1024 * 1024;
const MAX_REQUEST: usize = 224 * 1024;

pub struct Ollama(Client);

#[derive(Deserialize)]
struct Tags {
    models: Vec<Tag>,
}

#[derive(Deserialize)]
struct Tag {
    name: String,
}

#[derive(Deserialize)]
struct ModelDetails {
    #[serde(default)]
    capabilities: Vec<String>,
    remote_host: Option<String>,
    remote_model: Option<String>,
}

#[derive(Deserialize)]
struct Reply {
    done: bool,
    done_reason: Option<String>,
    message: Message,
}

#[derive(Deserialize)]
struct Message {
    role: String,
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

impl Ollama {
    pub fn new() -> Result<Self, String> {
        Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .connect_timeout(Duration::from_secs(2))
            .timeout(Duration::from_secs(180))
            .build()
            .map(Self)
            .map_err(|_| "Could not initialize the on-device model connection.".into())
    }

    async fn read<T: DeserializeOwned>(request: RequestBuilder) -> Result<T, String> {
        let mut response = request.send().await.map_err(|error| {
            if error.is_timeout() {
                "Ollama took too long to respond."
            } else {
                "Could not reach Ollama on this machine. Start Ollama and retry."
            }
        })?;
        if !response.status().is_success() {
            return Err(format!(
                "Ollama returned HTTP {}.",
                response.status().as_u16()
            ));
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| "Ollama stopped responding before the result arrived.")?
        {
            if bytes.len() + chunk.len() > MAX_RESPONSE {
                return Err("Ollama returned a response larger than the local limit.".into());
            }
            bytes.extend_from_slice(&chunk);
        }
        serde_json::from_slice(&bytes).map_err(|_| "Ollama returned an unexpected response.".into())
    }

    async fn details(&self, model: &str) -> Result<ModelDetails, String> {
        Self::read(
            self.0
                .post(format!("{ORIGIN}/api/show"))
                .timeout(Duration::from_secs(4))
                .json(&json!({ "model": model })),
        )
        .await
    }

    fn valid_name(name: &str) -> bool {
        !name.is_empty()
            && name.len() <= 160
            && name
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || b"-_.:/".contains(&byte))
            && !name.to_ascii_lowercase().ends_with("-cloud")
            && !name.to_ascii_lowercase().ends_with(":cloud")
    }

    fn supports_tools(details: &ModelDetails) -> bool {
        details
            .remote_host
            .as_deref()
            .unwrap_or_default()
            .is_empty()
            && details
                .remote_model
                .as_deref()
                .unwrap_or_default()
                .is_empty()
            && details
                .capabilities
                .iter()
                .any(|capability| capability == "tools")
    }

    pub async fn models(&self) -> Result<Vec<String>, String> {
        let tags: Tags = Self::read(
            self.0
                .get(format!("{ORIGIN}/api/tags"))
                .timeout(Duration::from_secs(4)),
        )
        .await?;
        let mut models: Vec<_> = tags
            .models
            .into_iter()
            .map(|tag| tag.name)
            .filter(|name| Self::valid_name(name))
            .collect();
        models.sort();
        models.dedup();
        models.truncate(64);

        let mut supported = vec![];
        for model in models {
            if self
                .details(&model)
                .await
                .is_ok_and(|details| Self::supports_tools(&details))
            {
                supported.push(model);
            }
        }
        Ok(supported)
    }

    pub async fn turn(
        &self,
        model: &str,
        history: &[Turn],
        system: &str,
        tools: Vec<Value>,
        request_id: &str,
    ) -> Result<Turn, String> {
        if !Self::valid_name(model) || !Self::supports_tools(&self.details(model).await?) {
            return Err("Choose an installed Ollama model with tool support.".into());
        }
        let body = serde_json::to_vec(&json!({
            "model": model,
            "messages": messages(system, history)?,
            "stream": false,
            "tools": tools,
        }))
        .map_err(|_| "Could not prepare the local model request.")?;
        if body.len() > MAX_REQUEST {
            return Err("This request exceeds the local context limit. Shorten the task or remove attachments.".into());
        }
        let reply: Reply = Self::read(
            self.0
                .post(format!("{ORIGIN}/api/chat"))
                .header(reqwest::header::CONTENT_TYPE, "application/json")
                .body(body),
        )
        .await?;
        if !reply.done || reply.message.role != "assistant" || reply.message.tool_calls.len() > 12 {
            return Err("Ollama returned an incomplete or invalid coding step.".into());
        }
        if reply.done_reason.as_deref() == Some("length") {
            return Err(
                "The local model reached its generation limit before finishing the step.".into(),
            );
        }
        let mut calls = vec![];
        for (index, call) in reply.message.tool_calls.into_iter().enumerate() {
            if !call.function.arguments.is_object() {
                return Err("The local model returned invalid tool arguments.".into());
            }
            calls.push(Call {
                id: format!("{request_id}-{index}"),
                name: call.function.name,
                arguments: call.function.arguments.to_string(),
            });
        }
        if calls.is_empty() && reply.message.content.trim().is_empty() {
            return Err("The local model returned an empty coding step.".into());
        }
        Ok(Turn {
            role: reply.message.role,
            content: reply.message.content,
            calls,
            tool_id: String::new(),
            failed: false,
        })
    }
}
