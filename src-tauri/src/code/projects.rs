use std::{
    fs,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

use super::{
    paths::{atomic_write_private, scope_digest},
    state::CodeStore,
};

const MAX_PROJECTS: usize = 24;
const MAX_INDEX_BYTES: u64 = 128 * 1024;

#[derive(Deserialize, Serialize)]
pub struct Project {
    id: String,
    name: String,
    path: String,
}

fn index_path(data: &Path, account: &str) -> Result<PathBuf, String> {
    if account.is_empty() || account.len() > 1024 {
        return Err("Choose a Code profile first.".into());
    }
    Ok(data
        .join("code-projects")
        .join(format!("{}.json", scope_digest(account))))
}

fn read_projects(path: &Path) -> Result<Vec<Project>, String> {
    match fs::metadata(path) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Ok(meta) if meta.is_file() && meta.len() <= MAX_INDEX_BYTES => {}
        _ => return Err("Could not read saved projects.".into()),
    }
    let content = fs::read(path).map_err(|_| "Could not read saved projects.")?;
    let projects: Vec<Project> =
        serde_json::from_slice(&content).map_err(|_| "Could not read saved projects.")?;
    if projects.len() > MAX_PROJECTS
        || projects.iter().any(|project| {
            project.path.len() > 4096
                || !Path::new(&project.path).is_absolute()
                || project.id != scope_digest(&project.path)
        })
    {
        return Err("Could not read saved projects.".into());
    }
    Ok(projects)
}

pub(super) fn remember(data: &Path, account: &str, root: &Path) -> Result<(), String> {
    let path = index_path(data, account)?;
    let absolute = root
        .to_str()
        .filter(|value| value.len() <= 4096)
        .ok_or("Choose a project folder with a supported path.")?;
    let mut projects = read_projects(&path)?;
    let id = scope_digest(absolute);
    projects.retain(|project| project.id != id);
    projects.insert(
        0,
        Project {
            id,
            name: root
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or(absolute)
                .to_owned(),
            path: absolute.to_owned(),
        },
    );
    projects.truncate(MAX_PROJECTS);
    let data = serde_json::to_vec(&projects).map_err(|_| "Could not save the project list.")?;
    if data.len() as u64 > MAX_INDEX_BYTES {
        return Err("The saved project list is too large.".into());
    }
    atomic_write_private(&path, &data).map_err(|_| "Could not save the project list.".into())
}

#[tauri::command]
pub async fn code_projects(
    app: AppHandle,
    state: State<'_, CodeStore>,
    account_id: String,
) -> Result<Vec<Project>, String> {
    let data = app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    let _guard = state.lock().await;
    read_projects(&index_path(&data, &account_id)?)
}

#[tauri::command]
pub async fn code_reopen_project(
    app: AppHandle,
    state: State<'_, CodeStore>,
    account_id: String,
    id: String,
) -> Result<String, String> {
    let data = app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    let mut state = state.lock().await;
    let project = read_projects(&index_path(&data, &account_id)?)?
        .into_iter()
        .find(|project| project.id == id)
        .ok_or("Choose a saved project or open a folder.")?;
    let original = PathBuf::from(project.path);
    let root = original
        .canonicalize()
        .map_err(|_| "The saved folder is unavailable. Open it from its new location.")?;
    if root != original || !root.is_dir() {
        return Err(
            "The saved folder has moved. Open its current location from the folder picker.".into(),
        );
    }
    state.select_project(&data, account_id, root)
}
