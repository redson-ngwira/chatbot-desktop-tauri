mod process;
mod session;

use serde::Serialize;
use std::{path::PathBuf, sync::Arc};
use tauri::{State, ipc::Channel};

use crate::code::CodeStore;
pub use session::TerminalStore;

#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum TerminalEvent {
    Output { data: String },
    Exit { status: Option<u32> },
    Error { message: String },
}

#[tauri::command]
pub async fn terminal_start(
    terminal: State<'_, TerminalStore>,
    code: State<'_, CodeStore>,
    id: String,
    account_id: String,
    cols: u16,
    rows: u16,
    events: Channel<TerminalEvent>,
) -> Result<(), String> {
    let root: PathBuf = {
        let state = code.lock().await;
        state
            .selected_root(&account_id)
            .ok_or("Open a project in your Code profile before starting a terminal.")?
    };
    let store = Arc::clone(&terminal.inner);
    tauri::async_runtime::spawn_blocking(move || {
        session::open(store, id, &root, cols, rows, events)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn terminal_write(
    terminal: State<'_, TerminalStore>,
    id: String,
    bytes: String,
) -> Result<(), String> {
    let store = Arc::clone(&terminal.inner);
    tauri::async_runtime::spawn_blocking(move || session::write(&store, &id, &bytes))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn terminal_resize(
    terminal: State<'_, TerminalStore>,
    id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    session::resize(&terminal.inner, &id, cols, rows)
}

#[tauri::command]
pub fn terminal_close(terminal: State<'_, TerminalStore>, id: String) -> Result<(), String> {
    session::close(&terminal.inner, &id)
}
