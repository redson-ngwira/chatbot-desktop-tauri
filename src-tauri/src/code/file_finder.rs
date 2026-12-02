use serde::Serialize;
use std::{collections::VecDeque, fs, path::Path};
use tauri::State;

use super::{
    paths::{excluded, root_of},
    state::CodeStore,
};

const MAX_ENTRIES: usize = 12_000;
const MAX_RESULTS: usize = 80;
const MAX_LEVELS: usize = 16;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMatches {
    paths: Vec<String>,
    limited: bool,
}

fn find_paths(root: &Path, query: &str) -> FileMatches {
    let mut queue = VecDeque::from([(root.to_path_buf(), 0)]);
    let mut paths = Vec::new();
    let mut visited = 0;
    let mut limited = false;
    while let Some((directory, depth)) = queue.pop_front() {
        let Ok(entries) = fs::read_dir(directory) else {
            continue;
        };
        for entry in entries.flatten() {
            visited += 1;
            if visited > MAX_ENTRIES {
                limited = true;
                break;
            }
            let name = entry.file_name();
            let Some(name) = name.to_str() else { continue };
            if excluded(name) {
                continue;
            }
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            let path = entry.path();
            if kind.is_dir() {
                if depth < MAX_LEVELS {
                    queue.push_back((path, depth + 1));
                } else {
                    limited = true;
                }
            } else if kind.is_file() {
                let Ok(relative) = path.strip_prefix(root) else {
                    continue;
                };
                let relative = relative
                    .iter()
                    .map(|part| part.to_string_lossy())
                    .collect::<Vec<_>>()
                    .join("/");
                if relative.to_lowercase().contains(query) {
                    if paths.len() < MAX_RESULTS {
                        paths.push(relative);
                    } else {
                        limited = true;
                    }
                }
            }
        }
        if visited > MAX_ENTRIES {
            break;
        }
    }
    paths.sort_unstable();
    FileMatches { paths, limited }
}

#[tauri::command]
pub async fn code_find_paths(
    state: State<'_, CodeStore>,
    query: String,
) -> Result<FileMatches, String> {
    let query = query.trim().to_lowercase();
    if query.is_empty() || query.len() > 200 {
        return Err("Enter a file name or part of a path.".into());
    }
    let root = {
        let state = state.lock().await;
        root_of(&state)?.to_path_buf()
    };
    tauri::async_runtime::spawn_blocking(move || find_paths(&root, &query))
        .await
        .map_err(|error| error.to_string())
}
