//! Model catalogue mapping from `/api/session` payloads and env.

use serde_json::Value;
use tauri::AppHandle;

use redchats_protocol::ModelInfo;

use super::session_cookie_header;

/// Map a `GET /api/session` payload (frontend `Session` shape) to
/// protocol model rows. `modelCatalog` entries win when present
/// (`configured: false` becomes `unavailable`); otherwise the plain
/// `models` id list is used.
pub(crate) fn models_from_session_value(value: &Value) -> Vec<ModelInfo> {
    let mut out: Vec<ModelInfo> = Vec::new();
    let push = |out: &mut Vec<ModelInfo>, info: ModelInfo| {
        if !info.id.is_empty() && !out.iter().any(|seen| seen.id == info.id) {
            out.push(info);
        }
    };
    if let Some(catalog) = value.get("modelCatalog").and_then(Value::as_array) {
        for entry in catalog {
            let Some(id) = entry.get("id").and_then(Value::as_str) else {
                continue;
            };
            let label = entry
                .get("label")
                .and_then(Value::as_str)
                .filter(|text| !text.is_empty())
                .unwrap_or(id);
            let unavailable = if entry.get("configured") == Some(&Value::Bool(false)) {
                Some(
                    entry
                        .get("unavailableReason")
                        .and_then(Value::as_str)
                        .filter(|text| !text.is_empty())
                        .unwrap_or("not configured")
                        .to_owned(),
                )
            } else {
                None
            };
            push(
                &mut out,
                ModelInfo {
                    id: id.to_owned(),
                    label: label.to_owned(),
                    facts: entry
                        .get("description")
                        .and_then(Value::as_str)
                        .filter(|text| !text.is_empty())
                        .map(str::to_owned),
                    unavailable,
                },
            );
        }
        if !out.is_empty() {
            return out;
        }
    }
    if let Some(models) = value.get("models").and_then(Value::as_array) {
        for entry in models {
            match entry {
                Value::String(id) => push(
                    &mut out,
                    ModelInfo {
                        id: id.clone(),
                        label: id.clone(),
                        facts: None,
                        unavailable: None,
                    },
                ),
                Value::Object(_) => {
                    if let Some(id) = entry.get("id").and_then(Value::as_str) {
                        push(
                            &mut out,
                            ModelInfo {
                                id: id.to_owned(),
                                label: entry
                                    .get("label")
                                    .and_then(Value::as_str)
                                    .filter(|text| !text.is_empty())
                                    .unwrap_or(id)
                                    .to_owned(),
                                facts: entry
                                    .get("description")
                                    .and_then(Value::as_str)
                                    .map(str::to_owned),
                                unavailable: entry
                                    .get("unavailableReason")
                                    .and_then(Value::as_str)
                                    .map(str::to_owned),
                            },
                        );
                    }
                }
                _ => {}
            }
        }
    }
    out
}

/// Parse the `REDCHATS_AGENT_MODELS` fallback list (comma-separated
/// ids, trimmed, de-duplicated, order preserved).
pub(crate) fn models_from_env_list(value: Option<&str>) -> Vec<ModelInfo> {
    let mut out: Vec<ModelInfo> = Vec::new();
    for id in value.unwrap_or_default().split(',') {
        let id = id.trim();
        if id.is_empty() || out.iter().any(|seen| seen.id == id) {
            continue;
        }
        out.push(ModelInfo {
            id: id.to_owned(),
            label: id.to_owned(),
            facts: None,
            unavailable: None,
        });
    }
    out
}

/// One `GET /api/session` attempt with `cookie`; `Some` only for a
/// successful response carrying a non-empty model list. The cookie
/// is sent to the backend only and never logged or returned.
async fn fetch_models_once(
    app_state: &crate::api::AppState,
    cookie: &str,
) -> Option<Vec<ModelInfo>> {
    let header = reqwest::header::HeaderValue::from_str(cookie).ok()?;
    let url = format!("{}/api/session", app_state.backend.trim_end_matches('/'));
    let response = app_state
        .client
        .get(url)
        .header(reqwest::header::COOKIE, header)
        .send()
        .await
        .ok()?;
    if !response.status().is_success() {
        return None;
    }
    let value = response.json::<Value>().await.ok()?;
    app_state.model_context.lock().await.put(cookie, &value);
    let models = models_from_session_value(&value);
    (!models.is_empty()).then_some(models)
}

pub(crate) async fn model_input_limits(
    app_state: &crate::api::AppState,
    app: &AppHandle,
) -> crate::agent::model_context::ModelInputLimits {
    let Some(cookie) = session_cookie_header(app_state, Some(app), "/api/session").await else {
        return crate::agent::model_context::ModelInputLimits::default();
    };
    if let Some(limits) = app_state.model_context.lock().await.get(&cookie) {
        return limits;
    }
    // The picker normally populates the cache; a restored turn may arrive first.
    let _ = tokio::time::timeout(std::time::Duration::from_secs(2), fetch_models_once(app_state, &cookie)).await;
    app_state.model_context.lock().await.get(&cookie).unwrap_or_default()
}

/// Models for the picker: gateway `GET /api/session` with the Rust
/// session cookie, retried once on empty/error (the cookie jar may
/// have just initialised), else the `REDCHATS_AGENT_MODELS` env
/// fallback, else empty — never an error to the picker.
pub(crate) async fn models_inner(
    app_state: &crate::api::AppState,
    app: Option<&AppHandle>,
) -> Vec<ModelInfo> {
    for _ in 0..2 {
        let Some(cookie) = session_cookie_header(app_state, app, "/api/session").await else {
            break;
        };
        if let Some(models) = fetch_models_once(app_state, &cookie).await {
            return models;
        }
    }
    models_from_env_list(std::env::var("REDCHATS_AGENT_MODELS").ok().as_deref())
}
