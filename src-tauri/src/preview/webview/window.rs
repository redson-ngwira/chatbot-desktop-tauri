use super::console::{
    RULERS_OFF_SCRIPT, RULERS_ON_SCRIPT, XRAY_OFF_SCRIPT, XRAY_ON_SCRIPT, console_init_script,
};
use super::state::{PreviewEvent, PreviewPhase, PreviewSession, PreviewState, PreviewStore};
use crate::preview::{
    PreviewAction, PreviewControlDto, PreviewError, PreviewOpenedDto, clamp_viewport,
    classify_manual_navigation, origin_of, parse_address, sanitize_bounds, valid_preview_id,
};
use std::path::Path;
use std::sync::{Arc, Mutex};
use tauri::webview::{NewWindowResponse, PageLoadEvent, PermissionResponse};
use tauri::{LogicalPosition, LogicalSize, Manager, WebviewUrl};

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

/// Logical pane bounds (x, y, width, height, visible) handed to
/// `open_preview` by the command layer; `None` parks the child
/// hidden at a default rect until the pane emits real bounds.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PaneBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub visible: bool,
}

fn rect_for(x: f64, y: f64, width: f64, height: f64) -> tauri::Rect {
    tauri::Rect {
        position: tauri::Position::Logical(LogicalPosition::new(x, y)),
        size: tauri::Size::Logical(LogicalSize::new(width, height)),
    }
}

#[cfg(target_os = "linux")]
fn diag_snapshot(tag: &str, geom: &str, alloc: String, chain: String, flags: String) {
    eprintln!("[preview-diag] tag={tag} rect={geom} alloc={alloc} chain={chain} flags={flags}");
}

/// Env-gated (`REDCHATS_PREVIEW_DIAG`) GTK geometry probe for the
/// Linux child-webview blank-pane diagnosis: reads the widget
/// allocation + parent chain on the GTK thread (via `with_webview`)
/// about 400 ms after a bounds call so a layout pass has run.
/// Off by default; pure read, no mutation.
#[cfg(target_os = "linux")]
fn diag_bounds(webview: &tauri::Webview, tag: &str, geom: &str) {
    if std::env::var_os("REDCHATS_PREVIEW_DIAG").is_none() {
        return;
    }
    let tag = tag.to_owned();
    let geom = geom.to_owned();
    let _ = webview.with_webview(move |platform| {
        use gtk::prelude::*;
        let inner = platform.inner();
        let inner2 = inner.clone();
        let (tag2, geom2) = (tag.clone(), geom.clone());
        gtk::glib::timeout_add_local_once(std::time::Duration::from_millis(400), move || {
            let alloc = inner2.allocation();
            let mut chain = String::new();
            let mut cur = inner2.parent();
            while let Some(w) = cur {
                let a = w.allocation();
                chain.push_str(&format!(
                    "{}[{},{},{},{}] > ",
                    w.type_().name(),
                    a.x(), a.y(), a.width(), a.height()
                ));
                cur = w.parent();
            }
            let req = inner2.size_request();
            let flags = format!(
                "mapped={} realized={} visible={} req={}x{}",
                inner2.is_mapped(),
                inner2.is_realized(),
                inner2.is_visible(),
                req.0,
                req.1
            );
            diag_snapshot(
                &tag2,
                &geom2,
                format!(
                    "{},{},{},{}",
                    alloc.x(), alloc.y(), alloc.width(), alloc.height()
                ),
                chain,
                flags,
            );
        });
    });
}

#[cfg(not(target_os = "linux"))]
fn diag_bounds(_webview: &tauri::Webview, _tag: &str, _geom: &str) {}

fn apply_bounds(
    webview: &tauri::Webview,
    bounds: PaneBounds,
) -> Result<(f64, f64, f64, f64), PreviewError> {
    let (x, y, width, height) = sanitize_bounds(bounds.x, bounds.y, bounds.width, bounds.height);
    if !bounds.visible || width < 1.0 || height < 1.0 {
        let _ = webview.hide();
        diag_bounds(webview, "hide", &format!("{x},{y},{width}x{height}"));
    } else {
        webview
            .set_bounds(rect_for(x, y, width, height))
            .map_err(window_error)?;
        let _ = webview.show();
        diag_bounds(webview, "show", &format!("{x},{y},{width}x{height}"));
    }
    Ok((x, y, width, height))
}

/// Open the embedded browser child webview inside the main window
/// for `(owner, project)` at `url`, replacing any existing preview.
/// Manual browsing is unrestricted (http/https anywhere); the child
/// label is never `"main"`, so it gets no IPC by the host gate.
/// Creation must run off the main thread (async command) — Tauri
/// docs warn `add_child` deadlocks in sync commands on Windows.
pub fn open_preview(
    app: &tauri::AppHandle,
    store: &PreviewStore,
    owner: &str,
    project: &Path,
    id: &str,
    url: &url::Url,
    bounds: Option<PaneBounds>,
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
    let main_window = app
        .get_webview_window("main")
        .ok_or_else(|| PreviewError::Window("main window not found".into()))?;
    let main_webview: &tauri::Webview = main_window.as_ref();
    diag_bounds(main_webview, "main", "window");
    let main_handle = main_webview.window();
    let origin = origin_of(url);
    let state = Arc::new(Mutex::new(PreviewState::new()));
    {
        let mut guard = state.lock().expect("preview state lock poisoned");
        guard.current_url = Some(url.to_string());
        guard.current_origin = Some(origin.clone());
    }
    if let Some(old) = store.take() {
        let _ = old.webview.close();
    }
    let label = format!("code-preview-{id}");
    let (pos_x, pos_y, width, height, visible) = match bounds {
        Some(b) => (b.x, b.y, b.width, b.height, b.visible),
        None => (0.0, 0.0, 800.0, 600.0, false),
    };
    let (x, y, width, height) = sanitize_bounds(pos_x, pos_y, width.max(1.0), height.max(1.0));
    let nav_state = state.clone();
    let load_state = state.clone();
    let title_state = state.clone();
    let new_window_app = app.clone();
    let new_window_label = label.clone();
    let mut builder = tauri::WebviewBuilder::new(&label, WebviewUrl::External(url.clone()))
        .devtools(false)
        .disable_drag_drop_handler()
        .incognito(false)
        .initialization_script(console_init_script(&origin))
        .on_navigation(move |target: &url::Url| {
            let mut guard = nav_state.lock().expect("preview state lock poisoned");
            guard.agent_inspection = None;
            if guard.agent_navigation.as_ref().is_some_and(|pending| !pending.matches(target)) {
                guard.agent_navigation = None;
            }
            match classify_manual_navigation(target) {
                Ok(()) => true,
                Err(reason) => {
                    guard.blocked(reason);
                    false
                }
            }
        })
        .on_page_load(move |_webview, payload| {
            let mut guard = load_state.lock().expect("preview state lock poisoned");
            match payload.event() {
                PageLoadEvent::Started => {
                    guard.agent_inspection = None;
                    guard.phase = PreviewPhase::Loading;
                    guard.blocked_reason = None;
                }
                PageLoadEvent::Finished => {
                    if classify_manual_navigation(payload.url()).is_ok() {
                        guard.phase = PreviewPhase::Loaded;
                        let address = payload.url().to_string();
                        guard.current_origin = Some(origin_of(payload.url()));
                        guard.current_url = Some(address.clone());
                        guard.address = Some(address.clone());
                        guard.push(PreviewEvent::Loaded { address });
                        if let Some(navigation) = guard.agent_navigation.take()
                            && guard.visible && navigation.matches(payload.url())
                        {
                            guard.agent_inspection = Some(navigation.grant);
                        }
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
        .on_new_window(move |target: url::Url, _features| {
            // Load popup targets in-place in this same webview and
            // deny the new window itself.
            if classify_manual_navigation(&target).is_ok()
                && let Some(child) = new_window_app.get_webview(&new_window_label)
            {
                let _ = child.navigate(target);
            }
            NewWindowResponse::Deny
        })
        .on_download(|_webview, _event| false)
        .on_permission_request(|_webview, _kind| PermissionResponse::Deny);
    // Dedicated persistent data dir: cookies/cache survive pane
    // remounts like a normal browser, and `clear_all_browsing_data`
    // stays scoped to this webview's store.
    if let Ok(dir) = app.path().app_data_dir() {
        builder = builder.data_directory(dir.join("browser-pane"));
    }
    let webview = main_handle
        .add_child(
            builder,
            LogicalPosition::new(x, y),
            LogicalSize::new(width, height),
        )
        .map_err(window_error)?;
    let applied = apply_bounds(
        &webview,
        PaneBounds {
            x,
            y,
            width,
            height,
            visible,
        },
    )?;
    {
        let mut guard = state.lock().expect("preview state lock poisoned");
        guard.last_bounds = Some(applied);
        guard.visible = visible && applied.2 >= 1.0 && applied.3 >= 1.0;
    }
    let session = Arc::new(PreviewSession {
        id: id.to_owned(),
        owner: owner.to_owned(),
        project: project.to_path_buf(),
        origin: origin.clone(),
        webview,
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
    let webview = &session.webview;
    match action {
        PreviewAction::Navigate { address } => {
            let url = parse_address(address)?;
            {
                let mut g = session.state.lock().expect("preview state lock poisoned");
                g.phase = PreviewPhase::Loading;
                g.blocked_reason = None;
            }
            webview.navigate(url).map_err(window_error)?;
        }
        PreviewAction::Back => webview
            .eval("window.history.back()")
            .map_err(window_error)?,
        PreviewAction::Forward => webview
            .eval("window.history.forward()")
            .map_err(window_error)?,
        PreviewAction::Reload => webview.reload().map_err(window_error)?,
        PreviewAction::Focus => {
            let _ = webview.set_focus();
        }
        PreviewAction::Viewport { width, height } => {
            let (width, height) = clamp_viewport(*width, *height)?;
            let (x, y) = {
                let guard = session.state.lock().expect("preview state lock poisoned");
                guard.last_bounds.map_or((0.0, 0.0), |(x, y, _, _)| (x, y))
            };
            let applied = apply_bounds(
                webview,
                PaneBounds {
                    x,
                    y,
                    width: f64::from(width),
                    height: f64::from(height),
                    visible: true,
                },
            )?;
            let mut guard = session.state.lock().expect("preview state lock poisoned");
            guard.last_bounds = Some(applied);
            guard.visible = true;
        }
        PreviewAction::SetBounds {
            x,
            y,
            width,
            height,
            visible,
        } => {
            let applied = apply_bounds(
                webview,
                PaneBounds {
                    x: *x,
                    y: *y,
                    width: *width,
                    height: *height,
                    visible: *visible,
                },
            )?;
            let mut guard = session.state.lock().expect("preview state lock poisoned");
            guard.last_bounds = Some(applied);
            guard.visible = *visible && applied.2 >= 1.0 && applied.3 >= 1.0;
            if !guard.visible {
                guard.agent_inspection = None;
                guard.agent_navigation = None;
            }
        }
        PreviewAction::ClearData => webview
            .clear_all_browsing_data()
            .map_err(window_error)?,
        PreviewAction::Xray { on } => webview
            .eval(if *on { XRAY_ON_SCRIPT } else { XRAY_OFF_SCRIPT })
            .map_err(window_error)?,
        PreviewAction::Rulers { on } => webview
            .eval(if *on { RULERS_ON_SCRIPT } else { RULERS_OFF_SCRIPT })
            .map_err(window_error)?,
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
