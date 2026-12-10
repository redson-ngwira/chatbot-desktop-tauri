//! Model catalog parsing.
//!
//! Pure decoding of an OpenAI-style model-list payload,
//! `{"object":"list","data":[{"id":…,"object":"model","owned_by":…}, …]}`,
//! into [`ModelEntry`]s. Server order is preserved (no re-sorting);
//! unrelated fields are ignored. An entry without a string `id`, a
//! non-array `data`, or a missing `data` is a loud
//! [`ProviderError::MalformedCatalog`] rather than a silently
//! skipped row — a truncated catalog should look broken, not empty.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::registry::ProviderError;

/// One model in a provider catalog.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ModelEntry {
    /// Model id, verbatim (e.g. `gpt-4o-mini`).
    pub id: String,
    /// Owning organization when the payload carries one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub owned_by: Option<String>,
}

fn malformed(detail: impl Into<String>) -> ProviderError {
    ProviderError::MalformedCatalog {
        detail: detail.into(),
    }
}

/// Parse an OpenAI-style model-list payload from a JSON value.
pub fn parse_models_response(json: &Value) -> Result<Vec<ModelEntry>, ProviderError> {
    let Some(data) = json.get("data") else {
        return Err(malformed("missing \"data\" array"));
    };
    let Some(items) = data.as_array() else {
        return Err(malformed("\"data\" must be an array"));
    };
    let mut entries = Vec::with_capacity(items.len());
    for (index, item) in items.iter().enumerate() {
        let Some(id) = item.get("id").and_then(Value::as_str) else {
            return Err(malformed(format!(
                "data[{index}] must be an object with a string \"id\""
            )));
        };
        let owned_by = match item.get("owned_by") {
            None | Some(Value::Null) => None,
            Some(Value::String(owner)) => Some(owner.clone()),
            Some(_) => {
                return Err(malformed(format!(
                    "data[{index}].owned_by must be a string"
                )));
            }
        };
        entries.push(ModelEntry {
            id: id.to_owned(),
            owned_by,
        });
    }
    Ok(entries)
}

/// Parse an OpenAI-style model-list payload from JSON text.
pub fn parse_models_response_str(text: &str) -> Result<Vec<ModelEntry>, ProviderError> {
    let json: Value = serde_json::from_str(text).map_err(|error| ProviderError::InvalidJson {
        detail: error.to_string(),
    })?;
    parse_models_response(&json)
}

#[cfg(test)]
mod tests {
    use super::*;

    // Realistic OpenAI-style listing fixture (fields beyond
    // id/owned_by are present on purpose and must be ignored).
    const FIXTURE: &str = r#"{
        "object": "list",
        "data": [
            {"id": "gpt-4o-mini", "object": "model", "created": 1715367046, "owned_by": "openai"},
            {"id": "gpt-4o", "object": "model", "created": 1710000000, "owned_by": "openai"},
            {"id": "llama3.1", "object": "model", "owned_by": "library"}
        ]
    }"#;

    #[test]
    fn parses_openai_style_listing_preserving_order() {
        let entries = parse_models_response_str(FIXTURE).unwrap();
        assert_eq!(
            entries,
            [
                ModelEntry {
                    id: "gpt-4o-mini".into(),
                    owned_by: Some("openai".into()),
                },
                ModelEntry {
                    id: "gpt-4o".into(),
                    owned_by: Some("openai".into()),
                },
                ModelEntry {
                    id: "llama3.1".into(),
                    owned_by: Some("library".into()),
                },
            ]
        );
    }

    #[test]
    fn missing_owned_by_is_none_and_missing_id_is_an_error() {
        let json = serde_json::json!({"data": [{"id": "m1"}]});
        assert_eq!(
            parse_models_response(&json).unwrap(),
            [ModelEntry {
                id: "m1".into(),
                owned_by: None
            }]
        );

        let json = serde_json::json!({"data": [{"object": "model"}]});
        assert!(matches!(
            parse_models_response(&json),
            Err(ProviderError::MalformedCatalog { .. })
        ));

        let json = serde_json::json!({"data": [{"id": 7}]});
        assert!(matches!(
            parse_models_response(&json),
            Err(ProviderError::MalformedCatalog { .. })
        ));
    }

    #[test]
    fn missing_or_non_array_data_is_an_error() {
        for json in [
            serde_json::json!({}),
            serde_json::json!({"data": {"id": "m1"}}),
            serde_json::json!([]),
        ] {
            assert!(matches!(
                parse_models_response(&json),
                Err(ProviderError::MalformedCatalog { .. })
            ));
        }
        // An empty listing is valid, not an error.
        let json = serde_json::json!({"data": []});
        assert_eq!(
            parse_models_response(&json).unwrap(),
            Vec::<ModelEntry>::new()
        );
    }

    #[test]
    fn invalid_json_text_is_an_invalid_json_error() {
        assert!(matches!(
            parse_models_response_str("{nope"),
            Err(ProviderError::InvalidJson { .. })
        ));
    }
}
