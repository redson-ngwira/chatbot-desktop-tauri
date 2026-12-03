use serde::Serialize;
use std::{
    path::Path,
    time::{Duration, Instant},
};
use tauri::State;

use super::{
    paths::root_of,
    search::{relative, walk},
    state::CodeStore,
};

const MAX_ENTRIES: usize = 64_000;
const MAX_RESULTS: usize = 80;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMatches {
    paths: Vec<String>,
    limited: bool,
}

fn find_paths(root: &Path, query: &str) -> FileMatches {
    let started = Instant::now();
    let mut matches = Vec::new();
    let mut limited = false;
    for (index, entry) in walk(root, root).enumerate() {
        if index >= MAX_ENTRIES || started.elapsed() >= Duration::from_secs(5) {
            limited = true;
            break;
        }
        if !entry.file_type().is_some_and(|kind| kind.is_file()) {
            continue;
        }
        let Some(path) = relative(root, entry.path()) else {
            continue;
        };
        let name = entry.file_name().to_string_lossy().to_lowercase();
        let rank = if name == query {
            0
        } else if name.starts_with(query) {
            1
        } else if name.contains(query) {
            2
        } else if path.to_lowercase().contains(query) {
            3
        } else {
            continue;
        };
        matches.push((rank, path.len(), path));
    }
    matches.sort_unstable();
    limited |= matches.len() > MAX_RESULTS;
    let paths = matches
        .into_iter()
        .take(MAX_RESULTS)
        .map(|(_, _, path)| path)
        .collect();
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
