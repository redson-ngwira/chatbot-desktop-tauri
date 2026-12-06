use std::{collections::BTreeMap, path::Path, sync::atomic::AtomicBool};

use serde::Serialize;
use tauri::State;

use super::{
    paths::{resolve, root_of},
    state::CodeStore,
};

pub(super) use redchats_code_search::{relative, source, walk};

pub(super) fn read_range(
    root: &Path,
    target: &Path,
    start: Option<usize>,
    count: Option<usize>,
) -> Result<String, String> {
    let (text, partial) = redchats_code_search::read_prefix(root, target)?;
    let mut result = super::files::read_lines(&text, start, count)?;
    if partial {
        result.push_str("\nThis file exceeds 4 MiB. Only its first 4 MiB were available.");
    }
    Ok(result)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMatches {
    hits: Vec<ProjectMatch>,
    partial_files: Vec<String>,
    limited: bool,
}

#[derive(Serialize)]
struct ProjectMatch {
    path: String,
    line: usize,
    excerpt: String,
}

#[tauri::command]
pub async fn code_project_matches(
    state: State<'_, CodeStore>,
    project_root: String,
    directory: String,
    query: String,
) -> Result<ProjectMatches, String> {
    if query.trim().is_empty() || query.len() > 200 || query.contains('\0') {
        return Err("Enter a short search phrase.".into());
    }
    let (root, start) = {
        let state = state.lock().await;
        let root = root_of(&state)?.to_path_buf();
        if root.to_string_lossy() != project_root {
            return Err("Select the project again before searching.".into());
        }
        let start = if directory.is_empty() {
            root.clone()
        } else {
            resolve(&root, &directory)?
        };
        (root, start)
    };
    tauri::async_runtime::spawn_blocking(move || {
        let result = redchats_code_search::find(
            &root, &start, &query, &BTreeMap::new(), &AtomicBool::new(false),
        )?;
        Ok(ProjectMatches {
            hits: result.hits.into_iter().map(|hit| ProjectMatch {
                path: hit.path, line: hit.line, excerpt: hit.excerpt,
            }).collect(),
            partial_files: result.partial_files,
            limited: result.limited,
        })
    })
    .await
    .map_err(|error| error.to_string())?
}
