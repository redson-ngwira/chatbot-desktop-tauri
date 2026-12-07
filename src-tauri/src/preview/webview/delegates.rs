use super::state::PreviewStore;
use super::{close_preview, control_preview, inspect_preview, open_preview};
use crate::preview::{
    InspectReport, PreviewAction, PreviewCloseDto, PreviewControlDto, PreviewError,
    PreviewOpenedDto, parse_address,
};
use std::path::Path;

fn report<T>(result: Result<T, PreviewError>) -> Result<T, String> {
    result.map_err(|e| e.to_string())
}
/// `code_open_preview(owner, project, id, address)` delegate.
pub fn code_open_preview(
    app: &tauri::AppHandle,
    store: &PreviewStore,
    owner: &str,
    project: &Path,
    id: &str,
    address: &str,
) -> Result<PreviewOpenedDto, String> {
    let url = report(parse_address(address))?;
    report(open_preview(app, store, owner, project, id, &url))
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
/// `code_close_preview(owner, project)` delegate.
pub fn code_close_preview(
    store: &PreviewStore,
    owner: &str,
    project: &Path,
) -> Result<PreviewCloseDto, String> {
    let closed = report(close_preview(store, owner, project))?;
    Ok(PreviewCloseDto { closed })
}
