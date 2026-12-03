use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalModel {
    pub id: String,
    pub input_tokens: usize,
}

#[derive(Deserialize, Default)]
pub(super) struct Running {
    #[serde(default)]
    models: Vec<Process>,
}

#[derive(Deserialize)]
struct Process {
    name: String,
    #[serde(default)]
    context_length: usize,
}

impl Running {
    pub(super) fn windows(self) -> HashMap<String, usize> {
        self.models
            .into_iter()
            .filter(|model| model.context_length > 0)
            .map(|model| (model.name, model.context_length))
            .collect()
    }
}

/// The allocated runner length is better evidence than a model's maximum.
/// Until the model is loaded, fall back to its model parameters or Ollama's
/// low-memory default. A request does not override the user's server settings.
pub(super) fn input_tokens(
    metadata: &HashMap<String, Value>,
    parameters: &str,
    running: Option<usize>,
) -> usize {
    let maximum = metadata
        .iter()
        .filter(|(name, _)| name.ends_with(".context_length"))
        .filter_map(|(_, value)| {
            value
                .as_u64()
                .and_then(|tokens| usize::try_from(tokens).ok())
        })
        .filter(|&tokens| tokens > 0)
        .max()
        .unwrap_or(usize::MAX);
    let configured = parameters
        .lines()
        .find_map(|line| {
            let mut fields = line.split_whitespace();
            (fields.next() == Some("num_ctx"))
                .then(|| fields.next()?.parse::<usize>().ok())
                .flatten()
        })
        .filter(|&tokens| tokens > 0);
    let window = running.or(configured).unwrap_or(4096).min(maximum);
    let reserve = (window / 4).clamp(256, 8192);
    window.saturating_sub(reserve).max(1)
}
