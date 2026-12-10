//! Undo records for direct Agent text edits, fenced to the original workspace.

use std::{io::Read, path::{Path, PathBuf}};

use redchats_agent_core::session::turn_loop::MAX_EDIT_SNAPSHOT_BYTES;
use redchats_code_core::{atomic_write_if_unchanged, atomic_write_private, paths::sha256_hex, resolve, root_digest, snapshot_bounded};
use redchats_protocol::Message;
use serde::{Deserialize, Serialize};
use tauri::{Emitter, State};

use super::{host::validate_root_dir, state::AgentState};

#[derive(Serialize, Deserialize)]
struct UndoRecord {
    path: PathBuf,
    before: Option<String>,
    after_digest: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditUndoStatus {
    message_id: String,
    state: &'static str,
    created_file: bool,
}

fn digest(value: &str) -> String {
    sha256_hex(value.as_bytes())
}

fn scope(dir: &Path, root: &Path, session_id: &str) -> PathBuf {
    dir.join(root_digest(root)).join(digest(session_id))
}

fn filename(message_id: &str) -> String {
    format!("{}.json", digest(message_id))
}

fn app_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(super::checkpoints::checkpoints_dir_for(&super::files::journal_dir(app)?).join("direct-edits"))
}

pub(super) fn record(
    dir: &Path,
    root: &Path,
    session_id: &str,
    id: &str,
    path: &Path,
    before: Option<&str>,
    after: &str,
) -> Result<(), String> {
    let dir = scope(dir, root, session_id);
    std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let name = filename(id);
    let target = resolve(&dir, Path::new(&name)).map_err(|error| error.to_string())?;
    let record = UndoRecord { path: path.to_path_buf(), before: before.map(str::to_owned), after_digest: digest(after) };
    let text = serde_json::to_string(&record).map_err(|error| error.to_string())?;
    atomic_write_private(&target, &text).map_err(|error| error.to_string())
}

fn load(dir: &Path, root: &Path, session_id: &str, id: &str) -> Result<Option<UndoRecord>, String> {
    // A JSON-escaped control byte takes six bytes, plus metadata.
    const MAX_RECORD_BYTES: u64 = MAX_EDIT_SNAPSHOT_BYTES * 6 + 8 * 1024;
    let dir = scope(dir, root, session_id);
    if !dir.is_dir() { return Ok(None); }
    let name = filename(id);
    let target = resolve(&dir, Path::new(&name)).map_err(|error| error.to_string())?;
    let metadata = match std::fs::symlink_metadata(target.path()) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.to_string()),
    };
    if !metadata.is_file() || metadata.len() > MAX_RECORD_BYTES {
        return Err("The undo record is invalid.".to_owned());
    }
    let mut bytes = Vec::new();
    std::fs::File::open(target.path()).map_err(|error| error.to_string())?
        .take(MAX_RECORD_BYTES + 1).read_to_end(&mut bytes).map_err(|error| error.to_string())?;
    if bytes.len() as u64 > MAX_RECORD_BYTES { return Err("The undo record is too large.".to_owned()); }
    serde_json::from_slice(&bytes).map(Some).map_err(|error| error.to_string())
}

fn matched_path(messages: &[Message], id: &str) -> Option<PathBuf> {
    messages.iter().rev().find_map(|message| {
        let Message::Tool { id: row_id, name: Some(name), stat: Some(stat), args_json: Some(args), .. } = message else { return None };
        if row_id != id || stat != "done" || !matches!(name.as_str(), "write_file" | "edit_file") {
            return None;
        }
        let value: serde_json::Value = serde_json::from_str(args).ok()?;
        Some(PathBuf::from(value.get("path")?.as_str()?))
    })
}

fn inspect(record: &UndoRecord, current: Option<&str>) -> &'static str {
    if current == record.before.as_deref() { return "restored"; }
    if current.is_some_and(|text| digest(text) == record.after_digest) { "available" } else { "changed" }
}

#[tauri::command]
pub async fn agent_edit_undo_status(
    app: tauri::AppHandle,
    state: State<'_, AgentState>,
    session_id: String,
    message_ids: Vec<String>,
) -> Result<Vec<EditUndoStatus>, String> {
    let state = state.inner().clone();
    let dir = app_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let sessions = state.lock_sessions()?;
        let Some(root) = sessions.session_root(&session_id) else { return Ok(Vec::new()) };
        let root = validate_root_dir(Path::new(&root))?;
        let messages = sessions.messages(&session_id);
        let mut statuses = Vec::new();
        for id in message_ids.into_iter().take(64) {
            let Some(path) = matched_path(&messages, &id) else { continue };
            let Some(record) = load(&dir, &root, &session_id, &id)? else { continue };
            if path != record.path { continue; }
            let current = resolve(&root, &path).and_then(|target| snapshot_bounded(&target, MAX_EDIT_SNAPSHOT_BYTES));
            let state = match current {
                Ok(current) => inspect(&record, current.as_deref()),
                Err(_) => "changed",
            };
            statuses.push(EditUndoStatus { message_id: id, state, created_file: record.before.is_none() });
        }
        Ok(statuses)
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn agent_undo_edit(
    app: tauri::AppHandle,
    state: State<'_, AgentState>,
    session_id: String,
    message_id: String,
) -> Result<(), String> {
    let state = state.inner().clone();
    let dir = app_dir(&app)?;
    let path = tauri::async_runtime::spawn_blocking(move || -> Result<PathBuf, String> {
        // Hold the session store through comparison and restore. Model
        // turns use the same lock while performing workspace edits.
        let sessions = state.lock_sessions()?;
        let root = sessions.session_root(&session_id).ok_or("This conversation has no bound workspace.")?;
        let root = validate_root_dir(Path::new(&root))?;
        let path = matched_path(&sessions.messages(&session_id), &message_id).ok_or("This Agent edit was not found.")?;
        let record = load(&dir, &root, &session_id, &message_id)?.ok_or("This edit has no saved undo record.")?;
        if path != record.path { return Err("The undo record does not match the edited file.".to_owned()); }
        let target = resolve(&root, &path).map_err(|error| error.to_string())?;
        let current = snapshot_bounded(&target, MAX_EDIT_SNAPSHOT_BYTES).map_err(|error| error.to_string())?;
        match inspect(&record, current.as_deref()) {
            "restored" => return Ok(path),
            "available" => {}
            _ => return Err("The file changed after this edit. Review the current file before restoring anything.".to_owned()),
        }
        if let Some(before) = record.before.as_deref() {
            let expected = current.as_deref().ok_or("The edited file is missing.")?;
            atomic_write_if_unchanged(&target, Some(expected), before).map_err(|error| error.to_string())?;
        } else {
            let target = target.recheck().map_err(|error| error.to_string())?;
            std::fs::remove_file(target.path()).map_err(|error| error.to_string())?;
        }
        Ok(path)
    }).await.map_err(|error| error.to_string())??;
    let path = path.to_string_lossy().replace('\\', "/");
    let _ = app.emit(super::protocol::FILES_CHANGED_EVENT, serde_json::json!({ "paths": [path] }));
    Ok(())
}
