use std::{fs, path::PathBuf};

use tauri::State;

use super::paths::{MAX_FILE_BYTES, excluded, resolve, root_of, snapshot, text};
use super::state::{CodeStore, FileEntry};

#[tauri::command]
pub async fn code_open_folder(
    state: State<'_, CodeStore>,
    account_id: String,
) -> Result<Option<String>, String> {
    if account_id.is_empty() {
        return Err("Sign in before opening a Code folder.".into());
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
    let mut state = state.lock().await;
    if state.root.as_ref() != Some(&root) || state.account_id != account_id {
        if state.changes.values().any(|change| !change.applied) {
            return Err("Review or discard staged edits before switching folders.".into());
        }
        state.root = Some(root.clone());
        state.account_id = account_id;
        state.changes.clear();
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
    let directory = resolve(root, &path)?;
    let mut entries = Vec::new();
    for entry in fs::read_dir(&directory).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        let name = entry.file_name().to_string_lossy().to_string();
        if excluded(&name) {
            continue;
        }
        let meta = entry.metadata().map_err(|error| error.to_string())?;
        if meta.file_type().is_symlink() {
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
pub async fn code_search_files(
    state: State<'_, CodeStore>,
    path: String,
    query: String,
) -> Result<String, String> {
    if query.trim().is_empty() || query.len() > 200 {
        return Err("Enter a short search phrase.".into());
    }
    let state = state.lock().await;
    let root = root_of(&state)?;
    let start = resolve(root, &path)?;
    let mut files = Vec::new();
    let mut stack = vec![start];
    while let Some(directory) = stack.pop() {
        for entry in fs::read_dir(&directory).map_err(|error| error.to_string())? {
            let entry = entry.map_err(|error| error.to_string())?;
            let name = entry.file_name().to_string_lossy().to_string();
            if excluded(&name) {
                continue;
            }
            let meta = entry.metadata().map_err(|error| error.to_string())?;
            if meta.is_dir() {
                stack.push(entry.path());
            } else if meta.is_file() && files.len() < 40 {
                files.push(entry.path());
            }
        }
    }
    let mut output = String::new();
    for file in files {
        let Ok(bytes) = fs::read(&file) else { continue };
        if bytes.len() > MAX_FILE_BYTES {
            continue;
        }
        let Ok(source) = std::str::from_utf8(&bytes) else {
            continue;
        };
        let relative = file.strip_prefix(root).unwrap_or(&file).to_string_lossy();
        for (index, line) in source.lines().enumerate() {
            if line.contains(&query) {
                output.push_str(&format!("{}:{}: {}\n", relative, index + 1, line.trim()));
                if output.len() > 11_900 {
                    return Ok(format!("{output}\nSearch truncated."));
                }
            }
        }
    }
    if output.is_empty() {
        output.push_str("No matches found.");
    }
    Ok(output)
}
