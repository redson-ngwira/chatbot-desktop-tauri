mod repository;

use super::{git::run_git, state::CodeStore};
use repository::{Checkout, Repository};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager, State};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeScope {
    account_id: String,
    project_root: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Worktree {
    path: String,
    branch: String,
    primary: bool,
    active: bool,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum WorktreeAction {
    Create { name: String },
    Open { path: String },
}

fn selected(state: &super::state::CodeState, scope: &WorktreeScope) -> Result<PathBuf, String> {
    state
        .selected_root(&scope.account_id)
        .filter(|root| root.to_str() == Some(&scope.project_root))
        .ok_or_else(|| "The selected project changed. Reopen the Worktrees panel.".into())
}

fn data_root(app: &AppHandle) -> Result<PathBuf, String> {
    let data = app
        .path()
        .app_local_data_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&data).map_err(|error| error.to_string())?;
    fs::canonicalize(data).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn code_worktrees(
    app: AppHandle,
    state: State<'_, CodeStore>,
    scope: WorktreeScope,
) -> Result<Vec<Worktree>, String> {
    let root = selected(&*state.lock().await, &scope)?;
    tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::open(&root, &data_root(&app)?, &scope.account_id)?;
        Ok(repo
            .checkouts(&root)?
            .into_iter()
            .map(|item| Worktree {
                active: item.path == root,
                path: item.path.to_string_lossy().into_owned(),
                branch: item.branch,
                primary: item.primary,
            })
            .collect())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn code_switch_worktree(
    app: AppHandle,
    state: State<'_, CodeStore>,
    scope: WorktreeScope,
    action: WorktreeAction,
) -> Result<String, String> {
    let mut guard = state.lock().await;
    if guard.active_run.is_some() {
        return Err("Stop the current coding run before switching worktrees.".into());
    }
    let root = selected(&guard, &scope)?;
    let account = scope.account_id;
    let data = data_root(&app)?;
    let work_data = data.clone();
    let work_account = account.clone();
    let destination = tauri::async_runtime::spawn_blocking(move || {
        let repo = Repository::open(&root, &work_data, &work_account)?;
        let path = match action {
            WorktreeAction::Create { name } => create(&repo, &root, &work_data, &name)?,
            WorktreeAction::Open { path } => repo
                .checkouts(&root)?
                .into_iter()
                .find(|item| item.path.to_str() == Some(&path))
                .map(|Checkout { path, .. }| path)
                .ok_or("This worktree is unavailable in the current profile.")?,
        };
        repo.verify(&path)?;
        Ok::<_, String>(path)
    })
    .await
    .map_err(|error| error.to_string())??;
    guard.select_project(&data, account, destination)
}

fn create(repo: &Repository, root: &Path, data: &Path, name: &str) -> Result<PathBuf, String> {
    let valid = (1..=48).contains(&name.len())
        && name.as_bytes()[0].is_ascii_lowercase()
        && name
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-');
    if !valid {
        return Err("Use a lowercase branch name starting with a letter, with only letters, numbers, and hyphens.".into());
    }
    let target = repo.managed.join(format!("worktree-{name}"));
    if target.symlink_metadata().is_ok() {
        return Err("A worktree already uses this name. Open it from the list.".into());
    }
    fs::create_dir_all(&repo.managed).map_err(|error| error.to_string())?;
    if fs::canonicalize(&repo.managed).ok().as_ref() != Some(&repo.managed) {
        return Err("The managed worktree directory changed.".into());
    }
    let hooks = data.join("code-worktree-hooks-disabled");
    fs::create_dir_all(&hooks).map_err(|error| error.to_string())?;
    let hooks = format!("core.hooksPath={}", hooks.display());
    let target = target
        .to_str()
        .ok_or("The worktree path is not valid UTF-8.")?;
    let branch = format!("redchats/{name}");
    run_git(
        root,
        &[
            "-c",
            &hooks,
            "worktree",
            "add",
            "--no-track",
            "-b",
            &branch,
            target,
            "HEAD",
        ],
    )?;
    fs::canonicalize(target).map_err(|error| error.to_string())
}
