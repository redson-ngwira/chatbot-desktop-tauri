//! Catalog response parsing.
//!
//! [`parse_models`] reuses the model-provider crate's OpenAI-style
//! parser (single home for that shape) and adapts its error into
//! this crate's [`BackendError`]. [`parse_session_model_ids`] covers
//! the *other*, evidenced Redchats shape: the `/api/session` payload
//! whose `models` field is a plain string array (see the crate-level
//! evidence note). The two shapes are deliberately not merged.

use serde_json::Value;

use crate::BackendError;

/// Parse an OpenAI-style model-list payload (`{"data":[{id, …}]}`).
///
/// Delegates to `redchats-model-provider`'s parser; its errors
/// surface as [`BackendError::MalformedCatalog`].
pub fn parse_models(
    json: &Value,
) -> Result<Vec<redchats_model_provider::ModelEntry>, BackendError> {
    redchats_model_provider::parse_models_response(json).map_err(|error| {
        BackendError::MalformedCatalog {
            detail: error.to_string(),
        }
    })
}

/// Extract model ids from a Redchats `/api/session`-style payload:
/// its top-level `models` string array. Tolerant by design for a
/// capability snapshot: a missing/non-array `models`, or non-string
/// entries inside it, contribute nothing instead of failing the
/// whole session read. (The richer `modelCatalog` objects in the
/// same payload are the frontend's concern this wave.)
#[must_use]
pub fn parse_session_model_ids(json: &Value) -> Vec<String> {
    let Some(models) = json.get("models").and_then(Value::as_array) else {
        return Vec::new();
    };
    models
        .iter()
        .filter_map(|model| model.as_str().map(ToOwned::to_owned))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_model_provider::ModelEntry;
    use serde_json::json;

    #[test]
    fn parse_models_delegates_to_model_provider_shape() {
        let json = json!({
            "object": "list",
            "data": [
                {"id": "m1", "object": "model", "owned_by": "openai"},
                {"id": "m2", "object": "model"}
            ]
        });
        assert_eq!(
            parse_models(&json).unwrap(),
            [
                ModelEntry {
                    id: "m1".into(),
                    owned_by: Some("openai".into()),
                },
                ModelEntry {
                    id: "m2".into(),
                    owned_by: None,
                },
            ]
        );
    }

    #[test]
    fn parse_models_surfaces_malformed_payloads() {
        let json = json!({"data": [{"object": "model"}]});
        assert!(matches!(
            parse_models(&json),
            Err(BackendError::MalformedCatalog { .. })
        ));
    }

    #[test]
    fn parse_session_model_ids_reads_the_evidenced_shape_tolerantly() {
        // The shape packages/chat-ui actually consumes from
        // GET /api/session (Session.models: string[]).
        let json = json!({
            "user": null,
            "configured": true,
            "models": ["nvidia-nemotron-super-vl", "some-other-model"],
            "modelCatalog": [{"id": "ignored-here"}]
        });
        assert_eq!(
            parse_session_model_ids(&json),
            ["nvidia-nemotron-super-vl", "some-other-model"]
        );

        // Tolerance: missing/non-array/non-string pieces yield
        // fewer (or no) ids, never a panic or error.
        assert_eq!(parse_session_model_ids(&json!({})), Vec::<String>::new());
        assert_eq!(
            parse_session_model_ids(&json!({"models": "nope"})),
            Vec::<String>::new()
        );
        assert_eq!(
            parse_session_model_ids(&json!({"models": ["ok", 7, null, "also-ok"]})),
            ["ok", "also-ok"]
        );
    }
}
