use reqwest::{Client, RequestBuilder, redirect::Policy};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::{collections::HashMap, time::Duration};

use crate::{
    LocalModel, Turn,
    context_window::{self, Running},
    conversation::messages,
    stream,
};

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
    #[serde(default)]
    parameters: String,
    #[serde(default)]
    model_info: HashMap<String, Value>,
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

    async fn response(request: RequestBuilder) -> Result<reqwest::Response, String> {
        let response = request.send().await.map_err(|error| {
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
        Ok(response)
    }

    async fn read<T: DeserializeOwned>(request: RequestBuilder) -> Result<T, String> {
        let mut response = Self::response(request).await?;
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

    pub async fn models(&self) -> Result<Vec<LocalModel>, String> {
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

        let running = Self::read::<Running>(
            self.0
                .get(format!("{ORIGIN}/api/ps"))
                .timeout(Duration::from_secs(2)),
        )
        .await
        .unwrap_or_default()
        .windows();
        let mut supported = Vec::new();
        for model in models {
            if let Ok(details) = self.details(&model).await
                && Self::supports_tools(&details)
            {
                let input_tokens = context_window::input_tokens(
                    &details.model_info,
                    &details.parameters,
                    running.get(&model).copied(),
                );
                supported.push(LocalModel {
                    id: model,
                    input_tokens,
                });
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
        on_text: impl FnMut(&str),
    ) -> Result<Turn, String> {
        if !Self::valid_name(model) || !Self::supports_tools(&self.details(model).await?) {
            return Err("Choose an installed Ollama model with tool support.".into());
        }
        let body = serde_json::to_vec(&json!({
            "model": model,
            "messages": messages(system, history)?,
            "stream": true,
            "tools": tools,
        }))
        .map_err(|_| "Could not prepare the local model request.")?;
        if body.len() > MAX_REQUEST {
            return Err("This request exceeds the local context limit. Shorten the task or remove attachments.".into());
        }
        let response = Self::response(
            self.0
                .post(format!("{ORIGIN}/api/chat"))
                .header(reqwest::header::CONTENT_TYPE, "application/json")
                .body(body),
        )
        .await?;
        stream::read(response, request_id, on_text).await
    }
}
