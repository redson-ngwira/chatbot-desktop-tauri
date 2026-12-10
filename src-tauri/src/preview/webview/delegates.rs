use super::state::{PreviewStatusDto, PreviewStore};
use super::window::PaneBounds;
use super::{close_preview, control_preview, inspect_preview, open_preview, status};
use crate::preview::{
    InspectReport, PreviewAction, PreviewCloseDto, PreviewControlDto, PreviewError,
    PreviewOpenedDto, parse_address,
};
use std::path::Path;

fn report<T>(result: Result<T, PreviewError>) -> Result<T, String> {
    result.map_err(|e| e.to_string())
}
/// `code_open_preview(owner, project, id, address, bounds?)` delegate.
/// `bounds` is `(x, y, width, height, visible)` in logical pixels
/// relative to the main window client area; `None` parks hidden.
pub fn code_open_preview(
    app: &tauri::AppHandle,
    store: &PreviewStore,
    owner: &str,
    project: &Path,
    id: &str,
    address: &str,
    bounds: Option<(f64, f64, f64, f64, bool)>,
) -> Result<PreviewOpenedDto, String> {
    let url = report(parse_address(address))?;
    let pane_bounds = bounds.map(|(x, y, width, height, visible)| PaneBounds {
        x,
        y,
        width,
        height,
        visible,
    });
    report(open_preview(app, store, owner, project, id, &url, pane_bounds))
}
/// `code_control_preview(owner, project, action)` delegate.
pub fn code_control_preview(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
    action: &PreviewAction,
) -> Result<PreviewControlDto, String> {
    report(control_preview(store, owner, project, action))
}
/// `code_inspect_preview(owner, project)` delegate.
pub fn code_inspect_preview(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
) -> Result<InspectReport, String> {
    report(inspect_preview(store, owner, project))
}
/// `code_preview_status(owner, project)` delegate: current URL,
/// title, loading and history capability for the pane chrome.
pub fn code_preview_status(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
) -> Result<Option<PreviewStatusDto>, String> {
    report(status(store, owner, project))
}
/// `code_close_preview(owner, project)` delegate.
pub fn code_close_preview(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
) -> Result<PreviewCloseDto, String> {
    let closed = report(close_preview(store, owner, project))?;
    Ok(PreviewCloseDto { closed })
}
