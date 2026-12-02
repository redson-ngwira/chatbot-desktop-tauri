use std::{
    fs,
    path::{Path, PathBuf},
};

use tauri::{AppHandle, Manager, State};

use super::journal::JournalPath;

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
    let mut state = state.lock().await;
    if state.active_check.is_some() {
        return Err("Stop the current project check before switching folders.".into());
    }
    if state.root.as_ref() != Some(&root) || state.account_id != account_id {
        let journal = JournalPath::new(&data, &account_id, &root)?;
        drop(journal.open(&root)?);
        state.root = Some(root.clone());
        state.account_id = account_id;
        state.journal = Some(journal);
    }
    Ok(Some(root.to_string_lossy().into_owned()))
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
    let directory = if path.is_empty() {
        root.to_path_buf()
    } else {
        resolve(root, &path)?
    };
    let mut entries = Vec::new();
    for entry in fs::read_dir(&directory).map_err(|error| error.to_string())? {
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
    let state = state.lock().await;
    let root = root_of(&state)?;
    let start = start_line.unwrap_or(1);
    let count = line_count.unwrap_or(200);
    if start == 0 || !(1..=400).contains(&count) {
        return Err("Choose a valid line range.".into());
    }
    let bytes =
        snapshot(&resolve(root, &path)?)?.ok_or_else(|| "The file does not exist.".to_string())?;
    let source = text(&bytes)?;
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
        let start = if path.is_empty() {
            root.clone()
        } else {
            resolve(&root, &path)?
        };
        (root, start)
    };
    tauri::async_runtime::spawn_blocking(move || search_source(&root, &start, &query))
        .await
        .map_err(|error| error.to_string())?
}

fn search_source(root: &Path, start: &Path, query: &str) -> Result<String, String> {
    const ENTRY_LIMIT: usize = 12_000;
    const FILE_LIMIT: usize = 160;
    let mut visited = 0;
    let mut files = 0;
    let mut stack = vec![start.to_path_buf()];
    let mut output = String::new();
    let mut limited = false;
    'walk: while let Some(directory) = stack.pop() {
        let Ok(entries) = fs::read_dir(&directory) else {
            if directory == start {
                return Err("Could not search that directory.".into());
            }
            continue;
        };
        for entry in entries.flatten() {
            visited += 1;
            if visited > ENTRY_LIMIT || files >= FILE_LIMIT {
                limited = true;
                break 'walk;
            }
            let name = entry.file_name();
            if excluded(&name.to_string_lossy()) {
                continue;
            }
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            let file = entry.path();
            if kind.is_dir() {
                if file
                    .strip_prefix(root)
                    .is_ok_and(|path| path.components().count() < 16)
                {
                    stack.push(file);
                } else {
                    limited = true;
                }
                continue;
            }
            if !kind.is_file() {
                continue;
            }
            files += 1;
            let Ok(Some(bytes)) = snapshot(&file) else {
                continue;
            };
            let Ok(source) = std::str::from_utf8(&bytes) else {
                continue;
            };
            if source.contains('\0') {
                continue;
            }
            let relative = file.strip_prefix(root).unwrap_or(&file).to_string_lossy();
            for (index, line) in source.lines().enumerate() {
                if line.contains(query) {
                    let matched: String = line.trim().chars().take(300).collect();
                    output.push_str(&format!("{}:{}: {}\n", relative, index + 1, matched));
                    if output.len() >= 11_900 {
                        limited = true;
                        break 'walk;
                    }
                }
            }
        }
    }
    if output.is_empty() {
        output.push_str("No matches found.\n");
    }
    if limited {
        output.push_str("Search was limited. Use a narrower directory to continue.");
    }
    Ok(output)
}
