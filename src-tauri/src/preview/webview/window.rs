use super::console::console_init_script;
use super::state::{PreviewEvent, PreviewPhase, PreviewSession, PreviewState, PreviewStore};
use crate::preview::{
    PreviewAction, PreviewControlDto, PreviewError, PreviewOpenedDto, clamp_viewport,
    classify_navigation, origin_of, parse_address, valid_preview_id,
};
use std::path::Path;
use std::sync::{Arc, Mutex};
use tauri::webview::{NewWindowResponse, PageLoadEvent, PermissionResponse};
use tauri::{LogicalSize, Manager, WebviewUrl};

pub(super) fn window_error(error: tauri::Error) -> PreviewError {
    PreviewError::Window(error.to_string())
}
pub(super) fn sanitize_title(title: &str) -> String {
    title
        .chars()
        .filter(|c| !c.is_control())
        .take(160)
        .collect()
}

/// Open the preview window for `(owner, project)` at `url`, replacing
/// any existing preview. Origin-locked at navigation time.
pub fn open_preview(
    app: &tauri::AppHandle,
    store: &PreviewStore,
    owner: &str,
    project: &Path,
    id: &str,
    url: &url::Url,
) -> Result<PreviewOpenedDto, PreviewError> {
    if owner.is_empty() || owner.chars().any(|c| c.is_control()) {
        return Err(PreviewError::InvalidScope("owner is invalid"));
    }
    if !project.is_absolute() {
        return Err(PreviewError::InvalidScope("project must be absolute"));
    }
    if !valid_preview_id(id) {
        return Err(PreviewError::InvalidId);
    }
    let origin = origin_of(url);
    let state = Arc::new(Mutex::new(PreviewState::new()));
    if let Some(old) = store.take() {
        let _ = old.window.close();
    }
    let nav_state = state.clone();
    let nav_origin = origin.clone();
    let load_state = state.clone();
    let load_origin = origin.clone();
    let title_state = state.clone();
    let label = format!("code-preview-{id}");
    let mut builder =
        tauri::WebviewWindowBuilder::new(app, label, WebviewUrl::External(url.clone()))
            .title(format!("Project preview — {origin}"))
            .inner_size(1200.0, 800.0)
            .incognito(true)
            .devtools(false)
            .disable_drag_drop_handler()
            .initialization_script(console_init_script(&origin))
            .on_navigation(move |target: &url::Url| {
                match classify_navigation(&nav_origin, target) {
                    Ok(()) => true,
                    Err(reason) => {
                        nav_state
                            .lock()
                            .expect("preview state lock poisoned")
                            .blocked(reason);
                        false
                    }
                }
            })
            .on_page_load(move |_webview, payload| {
                let mut guard = load_state.lock().expect("preview state lock poisoned");
                match payload.event() {
                    PageLoadEvent::Started => {
                        guard.phase = PreviewPhase::Loading;
                        guard.blocked_reason = None;
                    }
                    PageLoadEvent::Finished => {
                        if classify_navigation(&load_origin, payload.url()).is_ok() {
                            guard.phase = PreviewPhase::Loaded;
                            let address = payload.url().to_string();
                            guard.address = Some(address.clone());
                            guard.push(PreviewEvent::Loaded { address });
                        }
                    }
                }
            })
            .on_document_title_changed(move |_webview, title| {
                let title = sanitize_title(&title);
                if !title.is_empty() {
                    let mut guard = title_state.lock().expect("preview state lock poisoned");
                    guard.title = Some(title.clone());
                    guard.push(PreviewEvent::Title { title });
                }
            })
            .on_new_window(|_url, _features| NewWindowResponse::Deny)
            .on_download(|_webview, _event| false)
            .on_permission_request(|_webview, _kind| PermissionResponse::Deny);
    if let Some(main) = app.get_webview_window("main") {
        builder = builder.parent(&main).map_err(window_error)?;
    }
    let window = builder.build().map_err(window_error)?;
    let session = Arc::new(PreviewSession {
        id: id.to_owned(),
        owner: owner.to_owned(),
        project: project.to_path_buf(),
        origin: origin.clone(),
        window,
        state,
    });
    *store.session.lock().expect("preview store lock poisoned") = Some(session);
    Ok(PreviewOpenedDto {
        id: id.to_owned(),
        origin,
        address: url.to_string(),
    })
}
/// Closed-action control (eng-12a right 2). Scope re-verified.
pub fn control_preview(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
    action: &PreviewAction,
) -> Result<PreviewControlDto, PreviewError> {
    let session = store.session_for(owner, project)?;
    match action {
        PreviewAction::Navigate { address } => {
            let url = parse_address(address)?;
            classify_navigation(&session.origin, &url).map_err(PreviewError::Blocked)?;
            {
                let mut g = session.state.lock().expect("preview state lock poisoned");
                g.phase = PreviewPhase::Loading;
                g.blocked_reason = None;
            }
            session.window.navigate(url).map_err(window_error)?;
        }
        PreviewAction::Back => session
            .window
            .eval("window.history.back()")
            .map_err(window_error)?,
        PreviewAction::Forward => session
            .window
            .eval("window.history.forward()")
            .map_err(window_error)?,
        PreviewAction::Reload => session.window.reload().map_err(window_error)?,
        PreviewAction::Focus => {
            let _ = session.window.set_focus();
        }
        PreviewAction::Viewport { width, height } => {
            let (width, height) = clamp_viewport(*width, *height)?;
            if session.window.is_maximized().unwrap_or(false) {
                let _ = session.window.unmaximize();
            }
            session
                .window
                .set_size(LogicalSize::new(f64::from(width), f64::from(height)))
                .map_err(window_error)?;
        }
    }
    Ok(PreviewControlDto {
        action: action.wire_name(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn title_sanitization_bounds_and_strips_controls() {
        assert_eq!(sanitize_title("Hello\r\nWorld\x07"), "HelloWorld");
        let long = "x".repeat(500);
        assert_eq!(sanitize_title(&long).chars().count(), 160);
        assert_eq!(sanitize_title("\x01\x02"), "");
    }
}
