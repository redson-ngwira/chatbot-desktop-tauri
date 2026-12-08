//! Session CRUD commands over the shared [`AgentState`].
//!
//! Thin `#[tauri::command]` wrappers over `*_inner` helpers taking
//! `&AgentState` (unit-testable without Tauri). Wire types are the
//! `redchats-protocol` ones, byte-identical to the host DTOs; every
//! mutation persists through [`AgentState::persist`] before returning.

use serde_json::Value;
use tauri::{AppHandle, Manager, State};

use redchats_protocol::{Message, ModelInfo, SessionItem};

use super::state::AgentState;

type CmdResult<T> = Result<T, String>;

fn not_found() -> String {
    "session not found".to_owned()
}

// --- inner helpers (testable without Tauri) ---

pub(crate) fn list_inner(state: &AgentState) -> CmdResult<Vec<SessionItem>> {
    Ok(state.lock_sessions()?.list())
}

pub(crate) fn create_inner(state: &AgentState, title: Option<String>) -> CmdResult<SessionItem> {
    let item = {
        let mut sessions = state.lock_sessions()?;
        sessions.create(title.as_deref().unwrap_or("New chat"), "now")
    };
    state.persist()?;
    Ok(item)
}

pub(crate) fn messages_inner(state: &AgentState, session_id: &str) -> CmdResult<Vec<Message>> {
    let sessions = state.lock_sessions()?;
    let engine: &redchats_state::EngineState = sessions.engine();
    if engine.get(session_id).is_none() {
        return Err(not_found());
    }
    Ok(sessions.messages(session_id))
}

pub(crate) fn rename_inner(state: &AgentState, session_id: &str, title: &str) -> CmdResult<bool> {
    let changed = state
        .lock_sessions()?
        .engine_mut()
        .rename(session_id, title);
    if changed {
        state.persist()?;
    }
    Ok(changed)
}

pub(crate) fn set_pinned_inner(
    state: &AgentState,
    session_id: &str,
    pinned: bool,
) -> CmdResult<bool> {
    let changed = state
        .lock_sessions()?
        .engine_mut()
        .set_pinned(session_id, pinned);
    if changed {
        state.persist()?;
    }
    Ok(changed)
}

pub(crate) fn set_unread_inner(
    state: &AgentState,
    session_id: &str,
    unread: bool,
) -> CmdResult<bool> {
    let changed = state
        .lock_sessions()?
        .engine_mut()
        .set_unread(session_id, unread);
    if changed {
        state.persist()?;
    }
    Ok(changed)
}

pub(crate) fn fork_inner(state: &AgentState, session_id: &str) -> CmdResult<Option<SessionItem>> {
    let forked = state.lock_sessions()?.fork(session_id);
    if forked.is_some() {
        state.persist()?;
    }
    Ok(forked)
}

pub(crate) fn archive_inner(state: &AgentState, session_id: &str) -> CmdResult<bool> {
    let changed = state.lock_sessions()?.archive(session_id);
    if changed {
        state.persist()?;
    }
    Ok(changed)
}

// --- gateway models ---

/// Cookie header for a backend path, or `None`. Reuses the `api`
/// jar like `api_request`: reads the session cell in place when
/// initialized, else (with an `AppHandle`) initializes it from
/// app-data `cookies.json` first. The header is a secret: backend
/// request only, never log or return it to the webview.
pub(crate) async fn session_cookie_header(
    app_state: &crate::api::AppState,
    app: Option<&AppHandle>,
    path: &str,
) -> Option<String> {
    if let Some((jar, _file)) = app_state.session.get() {
        return crate::cookies::header(jar, path).await;
    }
    let app = app?;
    let directory = app.path().app_data_dir().ok()?;
    let file = directory.join("cookies.json");
    let (jar, _file) = app_state
        .session
        .get_or_try_init(|| async { Ok::<_, String>((crate::cookies::load(&file).await, file)) })
        .await
        .ok()?;
    crate::cookies::header(jar, path).await
}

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

/// Models for the picker: gateway `GET /api/session` with the Rust
/// session cookie when the API session is initialized, else the
/// `REDCHATS_AGENT_MODELS` env fallback, else empty. Gateway and
/// parse failures fall through to the env list rather than erroring
/// the picker; the cookie is never logged or returned.
pub(crate) async fn models_inner(app_state: &crate::api::AppState) -> Vec<ModelInfo> {
    if let Some(cookie) = session_cookie_header(app_state, None, "/api/session").await
        && let Ok(header) = reqwest::header::HeaderValue::from_str(&cookie)
    {
        let backend = app_state.backend.trim_end_matches('/');
        let fetched = app_state
            .client
            .get(format!("{backend}/api/session"))
            .header(reqwest::header::COOKIE, header)
            .send()
            .await;
        if let Ok(response) = fetched
            && response.status().is_success()
            && let Ok(value) = response.json::<Value>().await
        {
            let models = models_from_session_value(&value);
            if !models.is_empty() {
                return models;
            }
        }
    }
    models_from_env_list(std::env::var("REDCHATS_AGENT_MODELS").ok().as_deref())
}

// --- Tauri commands ---

#[tauri::command]
pub fn agent_list_sessions(state: State<'_, AgentState>) -> CmdResult<Vec<SessionItem>> {
    list_inner(state.inner())
}

#[tauri::command]
pub fn agent_create_session(
    state: State<'_, AgentState>,
    title: Option<String>,
) -> CmdResult<SessionItem> {
    create_inner(state.inner(), title)
}

#[tauri::command]
pub fn agent_session_messages(
    state: State<'_, AgentState>,
    session_id: String,
) -> CmdResult<Vec<Message>> {
    messages_inner(state.inner(), &session_id)
}

#[tauri::command]
pub fn agent_rename_session(
    state: State<'_, AgentState>,
    session_id: String,
    title: String,
) -> CmdResult<bool> {
    rename_inner(state.inner(), &session_id, &title)
}

#[tauri::command]
pub fn agent_set_session_pinned(
    state: State<'_, AgentState>,
    session_id: String,
    pinned: bool,
) -> CmdResult<bool> {
    set_pinned_inner(state.inner(), &session_id, pinned)
}

#[tauri::command]
pub fn agent_set_session_unread(
    state: State<'_, AgentState>,
    session_id: String,
    unread: bool,
) -> CmdResult<bool> {
    set_unread_inner(state.inner(), &session_id, unread)
}

#[tauri::command]
pub fn agent_fork_session(
    state: State<'_, AgentState>,
    session_id: String,
) -> CmdResult<Option<SessionItem>> {
    fork_inner(state.inner(), &session_id)
}

#[tauri::command]
pub fn agent_archive_session(state: State<'_, AgentState>, session_id: String) -> CmdResult<bool> {
    archive_inner(state.inner(), &session_id)
}

#[tauri::command]
pub async fn agent_models(app_state: State<'_, crate::api::AppState>) -> CmdResult<Vec<ModelInfo>> {
    Ok(models_inner(app_state.inner()).await)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn test_state(tag: &str) -> (AgentState, std::path::PathBuf) {
        static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "redchats-agent-sessions-{tag}-{}-{n}.json",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&path);
        (AgentState::with_store_path(path.clone()), path)
    }

    #[test]
    fn create_list_messages_and_unknown_session() {
        let (state, path) = test_state("crud");
        assert_eq!(
            messages_inner(&state, "missing"),
            Err("session not found".into())
        );

        let created = create_inner(&state, None).unwrap();
        assert_eq!(created.title, "New chat");
        let named = create_inner(&state, Some("  Alpha  ".into())).unwrap();
        assert_eq!(named.title, "Alpha");

        let listed = list_inner(&state).unwrap();
        assert_eq!(
            listed.iter().map(|s| s.title.as_str()).collect::<Vec<_>>(),
            ["Alpha", "New chat"]
        );
        assert!(messages_inner(&state, &created.id).unwrap().is_empty());

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn rename_pin_unread_fork_archive_roundtrip_and_persist() {
        let (state, path) = test_state("mutations");
        let created = create_inner(&state, Some("Doc".into())).unwrap();

        assert!(rename_inner(&state, &created.id, "  Final  ").unwrap());
        assert!(!rename_inner(&state, &created.id, "   ").unwrap());
        assert!(!rename_inner(&state, "missing", "Nope").unwrap());
        assert!(set_pinned_inner(&state, &created.id, true).unwrap());
        assert!(set_unread_inner(&state, &created.id, true).unwrap());

        let forked = fork_inner(&state, &created.id).unwrap().expect("fork");
        assert_eq!(forked.title, "Copy of Final");
        assert!(!forked.pinned && !forked.unread);
        assert!(fork_inner(&state, "missing").unwrap().is_none());

        // Mutations reached disk.
        let reloaded = AgentState::with_store_path(path.clone());
        let listed = list_inner(&reloaded).unwrap();
        assert_eq!(listed[0].title, "Copy of Final");
        assert_eq!(listed[1].title, "Final");
        assert!(listed[1].pinned && listed[1].unread);

        assert!(archive_inner(&state, &created.id).unwrap());
        assert!(!archive_inner(&state, &created.id).unwrap());
        assert_eq!(list_inner(&state).unwrap().len(), 1);

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn models_from_session_value_prefers_catalog() {
        let value = json!({
            "models": ["plain-id"],
            "modelCatalog": [
                {"id": "m1", "label": "Model One", "configured": true, "description": "fast"},
                {"id": "m2", "label": "Model Two", "configured": false, "unavailableReason": "no key"},
                {"id": "m1", "label": "Duplicate"}
            ]
        });
        let models = models_from_session_value(&value);
        assert_eq!(models.len(), 2);
        assert_eq!(models[0].label, "Model One");
        assert_eq!(models[0].facts.as_deref(), Some("fast"));
        assert_eq!(models[0].unavailable, None);
        assert_eq!(models[1].unavailable.as_deref(), Some("no key"));
    }

    #[test]
    fn models_from_session_value_falls_back_to_id_list() {
        let value = json!({"models": ["a", "b", "a", 42]});
        let models = models_from_session_value(&value);
        assert_eq!(
            models.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(),
            ["a", "b"]
        );
        assert!(models.iter().all(|m| m.label == m.id));
    }

    #[test]
    fn models_from_env_list_trims_and_dedupes() {
        let models = models_from_env_list(Some(" gpt-x , , gpt-y,gpt-x "));
        assert_eq!(
            models.iter().map(|m| m.id.as_str()).collect::<Vec<_>>(),
            ["gpt-x", "gpt-y"]
        );
        assert!(models_from_env_list(None).is_empty());
        assert!(models_from_env_list(Some("")).is_empty());
    }
}
