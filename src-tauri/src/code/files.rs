use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};

use std::sync::{Arc, atomic::AtomicBool};

use tauri::{AppHandle, Manager, State};

use super::paths::{excluded, resolve, root_of, snapshot, text};
use super::state::{CodeStore, FileEntry};

#[tauri::command]
pub async fn code_open_folder(
    app: AppHandle,
    state: State<'_, CodeStore>,
    account_id: String,
) -> Result<Option<String>, String> {
    if account_id.is_empty() {
        return Err("Choose a Code profile before opening a folder.".into());
    }
    let Some(folder) = rfd::AsyncFileDialog::new()
        .set_title("Choose a Code project folder")
        .pick_folder()
        .await
    else {
        return Ok(None);
    };
    let root = folder
        .path()
        .canonicalize()
        .map_err(|error| error.to_string())?;
    let home = std::env::var_os("HOME").map(PathBuf::from);
    if home.as_deref() == Some(root.as_path()) {
        return Err("Choose a project folder, not your home directory.".into());
    }
    let data = app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    state
        .lock()
        .await
        .select_project(&data, account_id, root)
        .map(Some)
}

#[tauri::command]
pub async fn code_root(
    state: State<'_, CodeStore>,
    account_id: String,
) -> Result<Option<String>, String> {
    let state = state.lock().await;
    if account_id.is_empty() || state.account_id != account_id {
        return Ok(None);
    }
    Ok(state
        .root
        .as_ref()
        .map(|path| path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub async fn code_list_files(
    state: State<'_, CodeStore>,
    path: String,
) -> Result<Vec<FileEntry>, String> {
    let state = state.lock().await;
    let root = root_of(&state)?;
    list_entries(root, &path, &BTreeMap::new())
}

pub(super) async fn list_for_task(
    state: &CodeStore,
    task_id: &str,
    path: &str,
) -> Result<Vec<FileEntry>, String> {
    let state = state.lock().await;
    let root = root_of(&state)?;
    let overlay = super::changes::task_overlay(&state, task_id)?;
    list_entries(root, path, &overlay)
}

fn list_entries(
    root: &Path,
    path: &str,
    overlay: &BTreeMap<PathBuf, String>,
) -> Result<Vec<FileEntry>, String> {
    let path = if path == "." { "" } else { path };
    let directory = if path.is_empty() {
        root.to_path_buf()
    } else {
        resolve(root, path)?
    };
    let mut entries = Vec::new();
    for (file, content) in overlay {
        let Ok(relative) = file.strip_prefix(&directory) else {
            continue;
        };
        let mut parts = relative.components();
        let Some(first) = parts.next() else {
            continue;
        };
        let name = first.as_os_str().to_string_lossy();
        let child = if path.is_empty() {
            name.to_string()
        } else {
            format!("{path}/{name}")
        };
        if !entries.iter().any(|item: &FileEntry| item.path == child) {
            let dir = parts.next().is_some();
            entries.push(FileEntry {
                path: child,
                directory: dir,
                size: if dir { 0 } else { content.len() as u64 },
            });
        }
    }
    let disk = fs::read_dir(&directory);
    match disk {
        Err(error) if entries.is_empty() || error.kind() != std::io::ErrorKind::NotFound => {
            return Err(error.to_string());
        }
        _ => {}
    }
    for entry in disk.into_iter().flatten() {
        let entry = entry.map_err(|error| error.to_string())?;
        let name = entry.file_name().to_string_lossy().to_string();
        if excluded(&name) {
            continue;
        }
        let meta = fs::symlink_metadata(entry.path()).map_err(|error| error.to_string())?;
        if !meta.is_dir() && !meta.is_file() {
            continue;
        }
        let child = if path.is_empty() {
            name.clone()
        } else {
            format!("{path}/{name}")
        };
        if entries.iter().any(|item| item.path == child) {
            continue;
        }
        entries.push(FileEntry {
            path: child,
            directory: meta.is_dir(),
            size: if meta.is_file() { meta.len() } else { 0 },
        });
        if entries.len() >= 160 {
            break;
        }
    }
    entries.sort_by(|a, b| {
        a.directory
            .cmp(&b.directory)
            .reverse()
            .then(a.path.cmp(&b.path))
    });
    Ok(entries)
}

#[tauri::command]
pub async fn code_read_file(
    state: State<'_, CodeStore>,
    path: String,
    start_line: Option<usize>,
    line_count: Option<usize>,
) -> Result<String, String> {
    let (root, file) = {
        let state = state.lock().await;
        let root = root_of(&state)?.to_path_buf();
        let file = resolve(&root, &path)?;
        (root, file)
    };
    tauri::async_runtime::spawn_blocking(move || super::search::read_range(&root, &file, start_line, line_count))
        .await
        .map_err(|error| error.to_string())?
}

pub(super) fn read_lines(
    source: &str,
    start_line: Option<usize>,
    line_count: Option<usize>,
) -> Result<String, String> {
    let start = start_line.unwrap_or(1);
    let count = line_count.unwrap_or(200);
    if start == 0 || !(1..=400).contains(&count) {
        return Err("Choose a valid line range.".into());
    }
    let mut output = String::new();
    for (index, line) in source.lines().enumerate().skip(start - 1).take(count) {
        if output.len() + line.len() > 10_000 {
            output.push_str("\nSection truncated. Read a smaller range.");
            break;
        }
        output.push_str(&format!("{}: {line}\n", index + 1));
    }
    if output.is_empty() {
        output.push_str("No lines in the requested range.");
    }
    Ok(output)
}

#[tauri::command]
pub async fn code_read_document(
    state: State<'_, CodeStore>,
    path: String,
) -> Result<String, String> {
    let state = state.lock().await;
    let root = root_of(&state)?;
    let bytes =
        snapshot(&resolve(root, &path)?)?.ok_or_else(|| "The file does not exist.".to_string())?;
    let source = text(&bytes)?;
    if source.contains('\0') {
        return Err("This file is not editable text.".into());
    }
    Ok(source)
}

#[tauri::command]
pub async fn code_search_files(
    state: State<'_, CodeStore>,
    path: String,
    query: String,
) -> Result<String, String> {
    if query.trim().is_empty() || query.len() > 200 {
        return Err("Enter a short search phrase.".into());
    }
    let (root, start) = {
        let state = state.lock().await;
        let root = root_of(&state)?.to_path_buf();
        let start = if path.is_empty() || path == "." {
            root.clone()
        } else {
            resolve(&root, &path)?
        };
        (root, start)
    };
    tauri::async_runtime::spawn_blocking(move || {
        super::search::source(
            &root,
            &start,
            &query,
            &BTreeMap::new(),
            &AtomicBool::new(false),
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

pub(super) async fn search_for_task(
    state: &CodeStore,
    task_id: &str,
    path: &str,
    query: String,
    cancel: Arc<AtomicBool>,
) -> Result<String, String> {
    if query.trim().is_empty() || query.len() > 200 {
        return Err("Enter a short search phrase.".into());
    }
    let (root, start, overlay) = {
        let state = state.lock().await;
        let root = root_of(&state)?.to_path_buf();
        let start = if path.is_empty() {
            root.clone()
        } else {
            resolve(&root, path)?
        };
        let overlay = super::changes::task_overlay(&state, task_id)?;
        (root, start, overlay)
    };
    tauri::async_runtime::spawn_blocking(move || {
        super::search::source(&root, &start, &query, &overlay, &cancel)
    })
    .await
    .map_err(|error| error.to_string())?
}
