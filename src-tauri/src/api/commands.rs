use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};

use base64::Engine;
use tauri::{Manager, State, ipc::Channel};

use super::events::ApiEvent;
use super::headers;
use super::proxy;
use super::state::{ActiveRequest, AppState, check_origin, check_path};

/// Proxy one website API request to the Go service. The body is streamed back
/// to the webview so SSE generation and downloads keep working.
#[tauri::command]
// Tauri command signature is fixed by the IPC contract (8 injected/passed
// args); bundling them would break the frozen frontend call shape.
#[allow(clippy::too_many_arguments)]
pub async fn api_request(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    request_id: String,
    path: String,
    method: String,
    headers: Vec<(String, String)>,
    body: Option<String>,
    channel: Channel<ApiEvent>,
) -> Result<(), String> {
    let state = state.inner().clone();
    check_origin(&state.backend)?;
    check_path(&path)?;

    // Reserve the id before any await so an early cancel cannot be lost.
    let cancelled = Arc::new(AtomicBool::new(false));
    state
        .active
        .lock()
        .await
        .insert(request_id.clone(), ActiveRequest::new(cancelled.clone()));

    let (jar, cookie_file) = state
        .session
        .get_or_try_init(|| async {
            let directory = app
                .path()
                .app_data_dir()
                .map_err(|error| error.to_string())?;
            let file = directory.join("cookies.json");
            Ok::<_, String>((crate::cookies::load(&file).await, file))
        })
        .await?
        .clone();

    let outgoing = headers::outgoing(headers, &jar, &path).await;
    let method =
        reqwest::Method::from_bytes(method.as_bytes()).map_err(|error| error.to_string())?;
    let url = format!("{}{}", state.backend, path);
    let mut request = state.client.request(method, &url).headers(outgoing);
    if let Some(encoded) = body {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(encoded)
            .map_err(|error| error.to_string())?;
        request = request.body(bytes);
    }

    if cancelled.load(Ordering::Relaxed) {
        return Ok(());
    }
    // Hold the lock while spawning and storing the handle so neither cleanup
    // nor cancel_request can interleave between the two steps.
    let task = tauri::async_runtime::spawn({
        let active = state.active.clone();
        let clean_id = request_id.clone();
        let flag = cancelled.clone();
        async move {
            proxy::stream(request, jar, cookie_file, channel, flag).await;
            active.lock().await.remove(&clean_id);
        }
    });
    {
        let mut active = state.active.lock().await;
        match active.get_mut(&request_id) {
            Some(entry) if !entry.cancelled.load(Ordering::Relaxed) => entry.task = Some(task),
            _ => task.abort(),
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn cancel_request(state: State<'_, AppState>, request_id: String) -> Result<(), String> {
    // Remove first: an aborted task cannot run its own cleanup.
    if let Some(mut entry) = state.active.lock().await.remove(&request_id) {
        entry.cancel();
    }
    Ok(())
}

#[tauri::command]
pub async fn save_file(
    window: tauri::WebviewWindow,
    name: String,
    data: String,
) -> Result<(), String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data)
        .map_err(|error| error.to_string())?;
    if bytes.len() > 256 * 1024 * 1024 {
        return Err("This file is too large to save (256 MiB limit).".into());
    }
    // Parented like the agent host pickers so the portal backend
    // raises/transients the chooser above the app window.
    let path = rfd::AsyncFileDialog::new()
        .set_file_name(&name)
        .set_parent(&window)
        .save_file()
        .await
        .ok_or_else(|| "Save cancelled.".to_string())?;
    path.write(&bytes).await.map_err(|error| error.to_string())
}
