use serde::{Deserialize, Serialize};
use std::{fs, path::Path};
use tauri::State;

use super::{first_line, git_summary, run_git};
use crate::code::{CodeStore, paths::resolve};

#[derive(Clone, Deserialize, PartialEq, Eq, Serialize)]
pub struct CommitSnapshot {
    branch: String,
    head: String,
    tree: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitScope {
    account_id: String,
    project_root: String,
}

impl GitScope {
    pub(super) fn root(
        &self,
        state: &crate::code::state::CodeState,
    ) -> Result<std::path::PathBuf, String> {
        state
            .selected_root(&self.account_id)
            .filter(|root| root.to_str() == Some(&self.project_root))
            .ok_or_else(|| "The Git checkout changed. Refresh Review and try again.".into())
    }
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum GitAction {
    Stage {
        path: String,
    },
    Unstage {
        path: String,
    },
    Commit {
        snapshot: CommitSnapshot,
        message: String,
    },
}

#[derive(Serialize)]
pub struct GitResult {
    commit: Option<String>,
}

pub(super) fn snapshot(root: &Path) -> Result<CommitSnapshot, String> {
    let branch = first_line(
        &run_git(root, &["symbolic-ref", "--quiet", "HEAD"])
            .map_err(|_| "Switch to a branch before committing.")?,
    );
    let head = head(root).unwrap_or_default();
    let tree = first_line(&run_git(root, &["write-tree"])?);
    Ok(CommitSnapshot { branch, head, tree })
}

fn head(root: &Path) -> Option<String> {
    run_git(root, &["rev-parse", "--verify", "--quiet", "HEAD"])
        .ok()
        .map(|value| first_line(&value))
}

fn validate_commit_location(root: &Path) -> Result<(), String> {
    let top = run_git(root, &["rev-parse", "--show-toplevel"])?;
    if fs::canonicalize(top.trim_end_matches(['\r', '\n']))
        .ok()
        .as_deref()
        != Some(root)
    {
        return Err("Open the repository root before committing.".into());
    }
    for name in [
        "MERGE_HEAD",
        "CHERRY_PICK_HEAD",
        "REVERT_HEAD",
        "rebase-merge",
        "rebase-apply",
        "sequencer",
    ] {
        let path = run_git(
            root,
            &["rev-parse", "--path-format=absolute", "--git-path", name],
        )?;
        if Path::new(path.trim_end_matches(['\r', '\n'])).exists() {
            return Err("Finish the active Git operation before committing in Code.".into());
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn code_git_action(
    state: State<'_, CodeStore>,
    scope: GitScope,
    action: GitAction,
) -> Result<GitResult, String> {
    let guard = state.lock().await;
    if guard.active_run.is_some() {
        return Err("Stop the active coding run before changing Git state.".into());
    }
    let root = scope.root(&guard)?;
    let result = tauri::async_runtime::spawn_blocking(move || execute(&root, action))
        .await
        .map_err(|error| error.to_string())?;
    drop(guard);
    result
}

fn execute(root: &Path, action: GitAction) -> Result<GitResult, String> {
    let commit = match action {
        GitAction::Stage { path } => {
            file_path(root, &path)?;
            run_git(root, &["--literal-pathspecs", "add", "-A", "--", &path])?;
            None
        }
        GitAction::Unstage { path } => {
            file_path(root, &path)?;
            if head(root).is_some() {
                run_git(
                    root,
                    &["--literal-pathspecs", "restore", "--staged", "--", &path],
                )?;
            } else {
                run_git(
                    root,
                    &["--literal-pathspecs", "rm", "--cached", "-f", "--", &path],
                )?;
            }
            None
        }
        GitAction::Commit {
            snapshot: expected,
            message,
        } => {
            let message = message.trim();
            if message.is_empty() || message.len() > 4096 || message.contains('\0') {
                return Err("Enter a commit message of up to 4 KB.".into());
            }
            validate_commit_location(root)?;
            let review = git_summary(root, true)?;
            if review.commit_snapshot.as_ref() != Some(&expected) {
                return Err("The staged changes or branch changed. Review the Git index again before committing.".into());
            }
            run_git(root, &["commit", "-m", message])?;
            Some(head(root).ok_or(
                "Git committed the changes, but the commit ID could not be read. Refresh Review.",
            )?)
        }
    };
    Ok(GitResult { commit })
}

fn file_path(root: &Path, path: &str) -> Result<(), String> {
    if resolve(root, path)?.is_dir() {
        return Err("Select an individual changed file.".into());
    }
    Ok(())
}
