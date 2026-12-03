use std::cell::Cell;

use reqwest::Url;
use tauri::{
    AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
    ipc::Channel,
    webview::{NewWindowResponse, PageLoadEvent, PermissionResponse},
};

use super::{PreviewEvent, address, viewport};

pub(super) const LABEL_PREFIX: &str = "code-preview-";

pub(super) fn open(
    app: &AppHandle,
    id: &str,
    url: Url,
    preset: viewport::Preset,
    events: Channel<PreviewEvent>,
) -> Result<WebviewWindow, String> {
    let scope = url.origin();
    let label = format!("{LABEL_PREFIX}{id}");
    let parent = app
        .get_webview_window("main")
        .ok_or("The Code window is unavailable.")?;
    let blocked = events.clone();
    let loaded = events.clone();
    let titles = events.clone();
    let size = preset.size();
    let finished = url.origin();
    let title = format!("Project preview — {}", url.origin().ascii_serialization());
    let window = WebviewWindowBuilder::new(app, label, WebviewUrl::External(url))
        .parent(&parent)
        .map_err(|error| error.to_string())?
        .title(title)
        .inner_size(size.width, size.height)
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
        .on_document_title_changed(move |_, title| {
            let text: String = title
                .chars()
                .filter(|character| !character.is_control())
                .take(160)
                .collect();
            let _ = titles.send(PreviewEvent::Title { text });
        })
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_download(|_, _| false)
        .on_permission_request(|_, _| PermissionResponse::Deny)
        .build()
        .map_err(|error| format!("Could not open the project preview. {error}"))?;
    let scale = Cell::new(window.scale_factor().unwrap_or(1.0));
    if let Ok(initial) = window.inner_size() {
        let _ = events.send(viewport::report(initial, scale.get()));
    }
    window.on_window_event(move |event| match event {
        WindowEvent::Destroyed => {
            let _ = events.send(PreviewEvent::Closed);
        }
        WindowEvent::Resized(size) => {
            let _ = events.send(viewport::report(*size, scale.get()));
        }
        WindowEvent::ScaleFactorChanged {
            scale_factor,
            new_inner_size,
            ..
        } => {
            scale.set(*scale_factor);
            let _ = events.send(viewport::report(*new_inner_size, *scale_factor));
        }
        _ => {}
    });
    Ok(window)
}
