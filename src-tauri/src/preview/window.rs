use reqwest::Url;
use tauri::{
    AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
    ipc::Channel,
    webview::{NewWindowResponse, PageLoadEvent, PermissionResponse},
};

use super::{PreviewEvent, address};

pub(super) const LABEL_PREFIX: &str = "code-preview-";

pub(super) fn open(
    app: &AppHandle,
    id: &str,
    url: Url,
    events: Channel<PreviewEvent>,
) -> Result<WebviewWindow, String> {
    let scope = url.origin();
    let label = format!("{LABEL_PREFIX}{id}");
    let parent = app
        .get_webview_window("main")
        .ok_or("The Code window is unavailable.")?;
    let blocked = events.clone();
    let loaded = events.clone();
    let finished = url.origin();
    let title = format!("Project preview — {}", url.origin().ascii_serialization());
    let window = WebviewWindowBuilder::new(app, label, WebviewUrl::External(url))
        .parent(&parent)
        .map_err(|error| error.to_string())?
        .title(title)
        .inner_size(1000.0, 740.0)
        .min_inner_size(360.0, 300.0)
        .incognito(true)
        .devtools(false)
        .disable_drag_drop_handler()
        .on_navigation(move |target| {
            if address::local(target) && target.origin() == scope {
                true
            } else {
                let _ = blocked.send(PreviewEvent::Blocked);
                false
            }
        })
        .on_page_load(move |_, page| {
            if page.url().origin() != finished {
                return;
            }
            let event = match page.event() {
                PageLoadEvent::Started => PreviewEvent::Loading,
                PageLoadEvent::Finished => PreviewEvent::Loaded {
                    address: page.url().to_string(),
                },
            };
            let _ = loaded.send(event);
        })
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_download(|_, _| false)
        .on_permission_request(|_, _| PermissionResponse::Deny)
        .build()
        .map_err(|error| format!("Could not open the project preview. {error}"))?;
    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            let _ = events.send(PreviewEvent::Closed);
        }
    });
    Ok(window)
}
