use super::INSPECT_SCRIPT;
use super::state::{PreviewEvent, PreviewStatusDto, PreviewStore};
use super::window::window_error;
use crate::preview::{
    BlockedReason, InspectReport, MAX_REPORT_BYTES, PreviewError, RawPageReport,
    classify_navigation, enrich_with_host_size, path_pin, validate_report,
};
use std::path::Path;
use std::sync::Arc;
use std::sync::mpsc;
use std::time::Duration;
use tauri::WindowEvent;

const INSPECT_TIMEOUT: Duration = Duration::from_secs(4);

fn host_logical_size(window: &tauri::WebviewWindow) -> (Option<f64>, Option<f64>) {
    let physical = window.inner_size().ok();
    let scale = window.scale_factor().ok().filter(|s| *s > 0.0);
    match (physical, scale) {
        (Some(size), Some(scale)) => (
            Some(f64::from(size.width) / scale),
            Some(f64::from(size.height) / scale),
        ),
        _ => (None, None),
    }
}
/// Pull-based inspection (eng-12a layer 5): pin URL → fixed probe
/// with 4 s timeout → 16 KiB cap → strict decode → semantic
/// validation → re-pin URL + session identity → host size check.
pub fn inspect_preview(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
) -> Result<InspectReport, PreviewError> {
    let session = store.session_for(owner, project)?;
    let pinned_url = session.window.url().map_err(window_error)?;
    if classify_navigation(&session.origin, &pinned_url).is_err() {
        return Err(PreviewError::Blocked(BlockedReason::OffOrigin));
    }
    let pinned_path = path_pin(&pinned_url);
    let (sender, receiver) = mpsc::channel::<String>();
    session
        .window
        .eval_with_callback(INSPECT_SCRIPT, move |result| {
            let _ = sender.send(result);
        })
        .map_err(window_error)?;
    let result = receiver
        .recv_timeout(INSPECT_TIMEOUT)
        .map_err(|_| PreviewError::InspectTimeout)?;
    if result.len() > MAX_REPORT_BYTES {
        return Err(PreviewError::Oversize(result.len()));
    }
    let raw: RawPageReport = serde_json::from_str(&result)
        .map_err(|_| PreviewError::InvalidReport("report is unparseable"))?;
    let page = validate_report(&raw, &session.origin, &pinned_path)?;
    let repinned = session.window.url().map_err(window_error)?;
    if repinned != pinned_url {
        return Err(PreviewError::InvalidReport(
            "page changed during inspection; inspect again",
        ));
    }
    // Session identity re-check after the await (eng-12a ordering).
    let current = store.session_for(owner, project)?;
    if !Arc::ptr_eq(&current, &session) {
        return Err(PreviewError::InvalidReport(
            "preview changed during inspection",
        ));
    }
    let (host_width, host_height) = host_logical_size(&session.window);
    Ok(enrich_with_host_size(
        &session.origin,
        &pinned_path,
        page,
        host_width,
        host_height,
    ))
}
/// Close the caller's preview. Foreign sessions are refused, never
/// closed. Returns whether a preview was open.
pub fn close_preview(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
) -> Result<bool, PreviewError> {
    let session = match store.session_for(owner, project) {
        Ok(session) => session,
        Err(PreviewError::NoSession) => return Ok(false),
        Err(error) => return Err(error),
    };
    let _ = store.take();
    {
        let mut guard = session.state.lock().expect("preview state lock poisoned");
        guard.push(PreviewEvent::Closed);
    }
    session.window.close().map_err(window_error)?;
    Ok(true)
}
/// RP-F10 host seam (sibling wires `on_window_event` Destroyed):
/// destroys any open preview when the main window goes away.
pub fn close_when_main_closes(store: &PreviewStore) -> bool {
    match store.take() {
        Some(session) => {
            let _ = session.window.close();
            true
        }
        None => false,
    }
}
/// Pane status poll (phase/address/title/blocked reason/host size).
pub fn status(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
) -> Result<Option<PreviewStatusDto>, PreviewError> {
    let session = match store.session_for(owner, project) {
        Ok(session) => session,
        Err(PreviewError::NoSession) => return Ok(None),
        Err(error) => return Err(error),
    };
    let (host_width, host_height) = host_logical_size(&session.window);
    let guard = session.state.lock().expect("preview state lock poisoned");
    Ok(Some(PreviewStatusDto {
        id: session.id.clone(),
        phase: guard.phase.clone(),
        origin: session.origin.clone(),
        address: guard.address.clone(),
        title: guard.title.clone(),
        blocked_reason: guard.blocked_reason,
        host_width,
        host_height,
    }))
}
/// Drain queued pane events (bounded 128, drop-oldest).
pub fn drain_events(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
) -> Result<Vec<PreviewEvent>, PreviewError> {
    let session = store.session_for(owner, project)?;
    let mut guard = session.state.lock().expect("preview state lock poisoned");
    Ok(guard.events.drain(..).collect())
}
/// Window-event helper for the sibling's RP-F10 wiring: returns
/// `true` when `event` is the main window being destroyed.
pub fn is_main_destroyed(label: &str, event: &WindowEvent) -> bool {
    label == "main" && matches!(event, WindowEvent::Destroyed)
}
