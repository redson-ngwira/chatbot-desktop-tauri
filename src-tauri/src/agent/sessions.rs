//! Session CRUD commands over the shared [`AgentState`].
//!
//! Thin `#[tauri::command]` wrappers over `*_inner` helpers taking
//! `&AgentState` (unit-testable without Tauri). Wire types are the
//! `redchats-protocol` ones, byte-identical to the host DTOs; every
//! mutation persists through [`AgentState::persist`] before returning.

use tauri::{AppHandle, Manager, State};

use redchats_protocol::{Message, ModelInfo, SessionItem};

use super::state::AgentState;

mod models;

pub(crate) use models::{model_input_limits, models_from_session_value, models_inner};
#[cfg(test)]
pub(crate) use models::models_from_env_list;

type CmdResult<T> = Result<T, String>;

fn not_found() -> String {
    "session not found".to_owned()
}

// --- inner helpers (testable without Tauri) ---

pub(crate) fn list_inner(state: &AgentState) -> CmdResult<Vec<SessionItem>> {
    Ok(state.lock_sessions()?.list())
}

/// Validate an optional create `root` and return its canonical form.
/// Blank means rootless (`None`); a non-blank root that is not an
/// existing directory is an honest error — never silently dropped
/// to the process cwd, which would file the session under the wrong
/// repo in the sidebar.
fn validated_create_root(root: Option<String>) -> CmdResult<Option<String>> {
    let Some(root) = root else {
        return Ok(None);
    };
    if root.trim().is_empty() {
        return Ok(None);
    }
    let canonical = super::host::validate_root_dir(std::path::Path::new(root.trim()))?;
    Ok(Some(canonical.to_string_lossy().into_owned()))
}

pub(crate) fn create_inner(
    state: &AgentState,
    title: Option<String>,
    root: Option<String>,
) -> CmdResult<SessionItem> {
    let root = validated_create_root(root)?;
    let item = {
        let mut sessions = state.lock_sessions()?;
        sessions.create(
            title.as_deref().unwrap_or("New chat"),
            "now",
            root.as_deref(),
        )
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
    let active_error = "Stop this conversation's active turn before deleting it.";
    if state.has_live_turn(session_id)? {
        return Err(active_error.to_owned());
    }
    let mut sessions = state.lock_sessions()?;
    let active = state.turn_requests.lock().map_err(|error| error.to_string())?;
    if active.contains(session_id) {
        return Err(active_error.to_owned());
    }
    if sessions.engine().get(session_id).is_none() {
        return Ok(false);
    }
    let mut store = sessions.to_thread_store_file();
    store.threads.retain(|thread| thread.id != session_id);
    state.persist_threads(&store)?;
    let changed = sessions.archive(session_id);
    if let Ok(mut permissions) = state.session_permissions.lock() {
        permissions.remove(session_id);
    }
    if let Ok(mut approvals) = state.lock_pending_approvals() {
        approvals.remove(session_id);
    }
    state.persist_pending_approvals();
    let _ = state.clear_queue(session_id);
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

// --- Tauri commands ---

#[tauri::command]
pub fn agent_list_sessions(state: State<'_, AgentState>) -> CmdResult<Vec<SessionItem>> {
    list_inner(state.inner())
}

#[tauri::command]
pub fn agent_create_session(
    state: State<'_, AgentState>,
    title: Option<String>,
    root: Option<String>,
) -> CmdResult<SessionItem> {
    create_inner(state.inner(), title, root)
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
    expected_title: Option<String>,
) -> CmdResult<bool> {
    let Some(expected_title) = expected_title else {
        return rename_inner(state.inner(), &session_id, &title);
    };
    let changed = {
        let mut sessions = state.lock_sessions()?;
        if !sessions.engine().get(&session_id).is_some_and(|session| session.title == expected_title) {
            return Ok(false);
        }
        sessions.engine_mut().rename(&session_id, &title)
    };
    if changed {
        state.persist()?;
    }
    Ok(changed)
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
pub async fn agent_archive_session(state: State<'_, AgentState>, session_id: String) -> CmdResult<bool> {
    delete_session(state.inner().clone(), session_id).await
}

#[tauri::command]
pub async fn agent_delete_session(state: State<'_, AgentState>, session_id: String) -> CmdResult<bool> {
    delete_session(state.inner().clone(), session_id).await
}

async fn delete_session(state: AgentState, session_id: String) -> CmdResult<bool> {
    tauri::async_runtime::spawn_blocking(move || archive_inner(&state, &session_id))
        .await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn agent_models(
    app: AppHandle,
    app_state: State<'_, crate::api::AppState>,
) -> CmdResult<Vec<ModelInfo>> {
    Ok(models_inner(app_state.inner(), Some(&app)).await)
}
#[cfg(test)]
mod tests;


#[tauri::command]
pub fn agent_clear_session_permissions(
    webview: tauri::Webview,
    state: State<'_, AgentState>,
    session_id: String,
) -> CmdResult<()> {
    if webview.label() != "main" {
        return Err("Session permissions are only available in the main window.".to_owned());
    }
    state.session_permissions.lock().map_err(|error| error.to_string())?.remove(&session_id);
    Ok(())
}
