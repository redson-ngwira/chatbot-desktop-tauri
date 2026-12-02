use serde::Serialize;
use std::path::{Component, Path, PathBuf};
use tauri::State;

use super::{
    paths::{resolve, root_of, snapshot, text},
    state::CodeStore,
};

const INSTRUCTION_LIMIT: usize = 12_288;
const FILE_LIMIT: usize = 3_072;
const MAX_ATTACHMENTS: usize = 4;
const MAX_INSTRUCTION_FILES: usize = 8;
// Discover instructions in the selected project, root first, with a local
// override at each level. See notes in docs/mode-feature-tracker.md (website).
const INSTRUCTION_NAMES: [&str; 2] = ["AGENTS.override.md", "AGENTS.md"];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Source {
    path: String,
    text: String,
    truncated: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectContext {
    directory: String,
    instructions: Vec<Source>,
    files: Vec<Source>,
    notices: Vec<String>,
}

fn relative_path(path: &Path) -> String {
    path.iter()
        .map(|segment| segment.to_string_lossy())
        .collect::<Vec<_>>()
        .join("/")
}

fn source(root: &Path, path: &str, limit: usize) -> Result<Option<Source>, String> {
    let file = resolve(root, path)?;
    let Some(bytes) = snapshot(&file)? else {
        return Ok(None);
    };
    let mut value = text(&bytes)?;
    if value.contains('\0') {
        return Err("This is not a text file.".into());
    }
    let truncated = value.len() > limit;
    if truncated {
        value.truncate(value.floor_char_boundary(limit));
    }
    Ok(Some(Source {
        path: path.to_string(),
        text: value,
        truncated,
    }))
}

fn instructions(root: &Path, directory: &str, result: &mut ProjectContext) {
    let mut candidate = PathBuf::new();
    let mut remaining = INSTRUCTION_LIMIT;
    for component in std::iter::once(None).chain(Path::new(directory).components().map(Some)) {
        if let Some(Component::Normal(name)) = component {
            candidate.push(name);
        }
        if remaining == 0 || result.instructions.len() >= MAX_INSTRUCTION_FILES {
            result
                .notices
                .push("Some project instructions exceed the context limit.".into());
            break;
        }
        for name in INSTRUCTION_NAMES {
            let path = relative_path(&candidate.join(name));
            match source(root, &path, remaining) {
                Ok(Some(item)) if !item.text.trim().is_empty() => {
                    remaining -= item.text.len();
                    result.instructions.push(item);
                    break;
                }
                Ok(_) => continue,
                Err(error) => {
                    result.notices.push(format!("{path}: {error}"));
                    break;
                }
            }
        }
    }
}

#[tauri::command]
pub async fn code_project_context(
    state: State<'_, CodeStore>,
    directory: String,
    paths: Vec<String>,
    include_instructions: bool,
) -> Result<ProjectContext, String> {
    project_context(&state, directory, paths, include_instructions, None).await
}

pub(super) async fn project_context(
    state: &CodeStore,
    directory: String,
    paths: Vec<String>,
    include_instructions: bool,
    account_id: Option<&str>,
) -> Result<ProjectContext, String> {
    if paths.len() > MAX_ATTACHMENTS {
        return Err("Choose up to four context files.".into());
    }
    let state = state.lock().await;
    if account_id.is_some_and(|account| state.account_id != account) {
        return Err("Select a folder in Local Code before sending a task.".into());
    }
    let root = root_of(&state)?;
    if !directory.is_empty() && !resolve(root, &directory)?.is_dir() {
        return Err("Choose a project directory that still exists.".into());
    }
    let mut result = ProjectContext {
        directory,
        instructions: vec![],
        files: vec![],
        notices: vec![],
    };
    if include_instructions {
        instructions(root, &result.directory.clone(), &mut result);
    }
    for path in paths {
        if result.files.iter().any(|source| source.path == path) {
            continue;
        }
        let item = source(root, &path, FILE_LIMIT)
            .map_err(|error| format!("{path}: {error}"))?
            .ok_or_else(|| format!("{path}: This file is no longer available."))?;
        result.files.push(item);
    }
    Ok(result)
}
