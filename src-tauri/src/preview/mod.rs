mod address;
mod inspection;
mod viewport;
mod window;

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State, Window, WindowEvent, ipc::Channel};
use tokio::sync::Mutex;

use crate::code::CodeStore;

#[derive(Serialize, Clone)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum PreviewEvent {
    Loading,
    Loaded { address: String },
    Title { text: String },
    Viewport { width: u32, height: u32 },
    Blocked,
    Closed,
}

#[derive(Default)]
pub struct PreviewStore(Mutex<Option<Session>>);

#[derive(Clone)]
struct Session {
    id: String,
    account: String,
    project: PathBuf,
    origin: String,
    window: tauri::WebviewWindow,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenPreview {
    id: String,
    account_id: String,
    project_root: String,
    address: String,
    viewport: viewport::Preset,
}

#[tauri::command]
pub async fn code_open_preview(
    app: AppHandle,
    store: State<'_, PreviewStore>,
    code: State<'_, CodeStore>,
    request: OpenPreview,
    events: Channel<PreviewEvent>,
) -> Result<(), String> {
    let url = address::parse(&request.address)?;
    if request.id.len() != 36
        || !request
            .id
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit() || byte == b'-')
    {
        return Err("Invalid preview identifier.".into());
    }
    let mut active = store.0.lock().await;
    let state = code.lock().await;
    let root = state
        .selected_root(&request.account_id)
        .filter(|root| root.to_str() == Some(&request.project_root))
        .ok_or("Open the current project folder before opening a preview.")?;
    if let Some(previous) = active.take()
        && app.get_webview_window(previous.window.label()).is_some()
        && let Err(error) = previous.window.destroy()
    {
        *active = Some(previous);
        return Err(error.to_string());
    }
    let origin = url.origin().ascii_serialization();
    let window = window::open(&app, &request.id, url, request.viewport, events)?;
    *active = Some(Session {
        id: request.id,
        account: request.account_id,
        project: root,
        origin,
        window,
    });
    Ok(())
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum PreviewAction {
    Navigate { address: String },
    Reload,
    Back,
    Forward,
    Viewport { preset: viewport::Preset },
    Focus,
}

#[tauri::command]
pub async fn code_control_preview(
    store: State<'_, PreviewStore>,
    code: State<'_, CodeStore>,
    id: String,
    action: PreviewAction,
) -> Result<(), String> {
    let active = store.0.lock().await;
    let preview = active
        .as_ref()
        .filter(|item| item.id == id)
        .ok_or("Open a project preview first.")?;
    if code.lock().await.selected_root(&preview.account).as_ref() != Some(&preview.project) {
        return Err("The preview belongs to a different project.".into());
    }
    let result = match action {
        PreviewAction::Navigate { address } => {
            let url = address::parse(&address)?;
            if url.origin().ascii_serialization() != preview.origin {
                return Err("Open a new preview to switch to another local site.".into());
            }
            preview.window.navigate(url)
        }
        PreviewAction::Reload => preview.window.reload(),
        // Only fixed, user-operated navigation reaches the preview page.
        PreviewAction::Back => preview.window.eval("window.history.back()"),
        PreviewAction::Forward => preview.window.eval("window.history.forward()"),
        PreviewAction::Viewport { preset } => preset.apply(&preview.window),
        PreviewAction::Focus => preview.window.set_focus(),
    };
    result.map_err(|_| "The preview window is unavailable. Open it again.".into())
}

#[tauri::command]
pub async fn code_close_preview(
    app: AppHandle,
    store: State<'_, PreviewStore>,
    id: String,
) -> Result<(), String> {
    let mut active = store.0.lock().await;
    if let Some(preview) = active.as_ref().filter(|item| item.id == id) {
        if app.get_webview_window(preview.window.label()).is_some() {
            preview
                .window
                .destroy()
                .map_err(|error| error.to_string())?;
        }
        *active = None;
    }
    Ok(())
}

#[tauri::command]
pub async fn code_inspect_preview(
    store: State<'_, PreviewStore>,
    code: State<'_, CodeStore>,
    id: String,
) -> Result<inspection::PageReport, String> {
    let preview = store
        .0
        .lock()
        .await
        .as_ref()
        .filter(|item| item.id == id)
        .cloned()
        .ok_or("Open a project preview first.")?;
    if code.lock().await.selected_root(&preview.account).as_ref() != Some(&preview.project) {
        return Err("The preview belongs to a different project.".into());
    }
    let report = inspection::capture(&preview.window, &preview.origin).await?;
    let active = store.0.lock().await;
    if !active.as_ref().is_some_and(|item| item.id == id)
        || code.lock().await.selected_root(&preview.account).as_ref() != Some(&preview.project)
    {
        return Err("The preview changed during inspection.".into());
    }
    Ok(report)
}

pub(crate) fn close_when_main_closes(main: &Window, event: &WindowEvent) {
    if main.label() == "main" && matches!(event, WindowEvent::Destroyed) {
        for (label, window) in main.webview_windows() {
            if label.starts_with(window::LABEL_PREFIX) {
                let _ = window.destroy();
            }
        }
    }
}
