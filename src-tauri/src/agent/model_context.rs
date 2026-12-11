//! Selected-model input budgets from the signed-in session catalogue.

use std::{collections::HashMap, time::{Duration, Instant}};

use serde_json::Value;

const CACHE_AGE: Duration = Duration::from_secs(600);
const BYTES_PER_TOKEN: u64 = 3;
const FRAMING_BYTES: u64 = 3_200;

#[derive(Default)]
pub(crate) struct ModelContextCache {
    current: Option<Catalogue>,
}

struct Catalogue {
    session_key: String,
    checked_at: Instant,
    limits: ModelInputLimits,
}

#[derive(Clone, Default)]
pub(crate) struct ModelInputLimits(HashMap<String, u64>);

impl ModelInputLimits {
    /// Known input-token budget for one model (None = unknown here).
    pub(crate) fn input_tokens_for(&self, model: &str) -> Option<u64> {
        self.0.get(model).copied()
    }

    pub(crate) fn from_session(value: &Value) -> Self {
        let Some(entries) = value["modelCatalog"].as_array() else { return Self::default() };
        let limits = entries.iter().filter_map(|entry| {
            if entry["configured"].as_bool() == Some(false) {
                return None;
            }
            let id = entry["id"].as_str()?;
            let positive = |field: &str| entry[field].as_u64().filter(|number| *number > 0);
            let input = match positive("codingInputTokens") {
                Some(input) => input,
                None => {
                    let window = positive("maxContextWindow").or_else(|| positive("contextWindow"))?;
                    let reserve = positive("maxOutputTokens")
                        .unwrap_or_else(|| (window / 4).clamp(256, 8_192));
                    (window.saturating_mul(95) / 100).saturating_sub(reserve)
                }
            };
            Some((id.to_owned(), input))
        }).collect();
        Self(limits)
    }

    pub(crate) fn transcript_budget(&self, model: &str, project_bytes: usize) -> Option<usize> {
        let input = self.0.get(model).copied()?;
        let available = input.saturating_mul(BYTES_PER_TOKEN)
            .saturating_sub(FRAMING_BYTES)
            .saturating_sub(project_bytes as u64);
        Some(usize::try_from(available).unwrap_or(usize::MAX))
    }
}

impl ModelContextCache {
    pub(crate) fn put(&mut self, cookie: &str, value: &Value) {
        self.current = Some(Catalogue {
            session_key: redchats_code_core::paths::sha256_hex(cookie.as_bytes()),
            checked_at: Instant::now(),
            limits: ModelInputLimits::from_session(value),
        });
    }

    pub(crate) fn get(&self, cookie: &str) -> Option<ModelInputLimits> {
        let current = self.current.as_ref()?;
        if current.checked_at.elapsed() >= CACHE_AGE
            || current.session_key != redchats_code_core::paths::sha256_hex(cookie.as_bytes())
        {
            return None;
        }
        Some(current.limits.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn uses_coding_budget_and_reserves_workspace_context() {
        let session = json!({"modelCatalog": [
            {"id": "coding", "codingInputTokens": 8_000, "contextWindow": 40_000},
            {"id": "general", "contextWindow": 10_000, "maxOutputTokens": 2_000},
            {"id": "unknown"},
        ]});
        let mut cache = ModelContextCache::default();
        cache.put("fixture-session", &session);
        let limits = cache.get("fixture-session").unwrap();
        assert_eq!(limits.transcript_budget("coding", 1_000), Some(19_800));
        assert_eq!(limits.transcript_budget("general", 1_000), Some(18_300));
        assert_eq!(limits.transcript_budget("unknown", 1_000), None);
        assert!(cache.get("different-session").is_none());
    }
}
