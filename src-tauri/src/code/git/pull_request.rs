use std::path::Path;

use serde::{Deserialize, Serialize};
use tauri::State;

use super::{actions::GitScope, first_line, github::Repository, run_git};
use crate::code::CodeStore;

struct Remote {
    name: String,
    repository: Repository,
    push: Option<(Repository, String)>,
    default_branch: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RemoteView {
    name: String,
    repository: String,
    push_repository: Option<String>,
    default_branch: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PullRequestContext {
    branch: String,
    commit: String,
    remotes: Vec<RemoteView>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PullRequestRequest {
    branch: String,
    commit: String,
    base_remote: String,
    base_branch: String,
    head_remote: String,
    push_repository: String,
    base_repository: String,
}

fn branch_tip(root: &Path) -> Result<(String, String), String> {
    let branch = first_line(
        &run_git(root, &["symbolic-ref", "--quiet", "--short", "HEAD"])
            .map_err(|_| "Switch to a branch before preparing a pull request.")?,
    );
    let commit = first_line(
        &run_git(root, &["rev-parse", "--verify", "HEAD"])
            .map_err(|_| "Create a commit before preparing a pull request.")?,
    );
    Ok((branch, commit))
}

fn single_url(root: &Path, name: &str, push: bool) -> Option<(Repository, String)> {
    let output = if push {
        run_git(root, &["remote", "get-url", "--all", "--push", "--", name])
    } else {
        run_git(root, &["remote", "get-url", "--all", "--", name])
    }
    .ok()?;
    let mut lines = output.lines();
    let address = lines.next()?;
    if lines.next().is_some() {
        return None;
    }
    Some((Repository::parse(address)?, address.into()))
}

fn remotes(root: &Path) -> Result<Vec<Remote>, String> {
    let names = run_git(root, &["remote"])?;
    Ok(names
        .lines()
        .filter(|name| !name.starts_with('-'))
        .filter_map(|name| {
            let (repository, _) = single_url(root, name, false)?;
            let default_ref = format!("refs/remotes/{name}/HEAD");
            let prefix = format!("{name}/");
            let default_branch =
                run_git(root, &["symbolic-ref", "--short", "--quiet", &default_ref])
                    .ok()
                    .and_then(|value| first_line(&value).strip_prefix(&prefix).map(str::to_owned))
                    .unwrap_or_default();
            Some(Remote {
                name: name.into(),
                repository,
                push: single_url(root, name, true),
                default_branch,
            })
        })
        .collect())
}

#[tauri::command]
pub async fn code_pull_request_context(
    state: State<'_, CodeStore>,
    scope: GitScope,
) -> Result<PullRequestContext, String> {
    let root = scope.root(&*state.lock().await)?;
    tauri::async_runtime::spawn_blocking(move || {
        let (branch, commit) = branch_tip(&root)?;
        let remotes = remotes(&root)?
            .into_iter()
            .map(|remote| RemoteView {
                name: remote.name,
                repository: remote.repository.label(),
                push_repository: remote.push.map(|(repository, _)| repository.label()),
                default_branch: remote.default_branch,
            })
            .collect();
        Ok(PullRequestContext {
            branch,
            commit,
            remotes,
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn code_open_pull_request(
    state: State<'_, CodeStore>,
    scope: GitScope,
    request: PullRequestRequest,
    publish: bool,
) -> Result<String, String> {
    let guard = state.lock().await;
    if guard.active_run.is_some() {
        return Err("Stop the active coding run before preparing a pull request.".into());
    }
    let root = scope.root(&guard)?;
    drop(guard);
    tauri::async_runtime::spawn_blocking(move || handoff(&root, request, publish))
        .await
        .map_err(|error| error.to_string())?
}

fn handoff(root: &Path, request: PullRequestRequest, publish: bool) -> Result<String, String> {
    let top = run_git(root, &["rev-parse", "--show-toplevel"])?;
    if std::fs::canonicalize(top.trim_end_matches(['\r', '\n']))
        .ok()
        .as_deref()
        != Some(root)
    {
        return Err("Open the repository root before preparing a pull request.".into());
    }
    let (branch, commit) = branch_tip(root)?;
    if branch != request.branch || commit != request.commit {
        return Err("The branch or commit changed. Refresh the pull-request details.".into());
    }
    let base_branch = request.base_branch.trim();
    if base_branch.is_empty() || base_branch.len() > 240 {
        return Err("Enter a base branch for the pull request.".into());
    }
    run_git(
        root,
        &["check-ref-format", &format!("refs/heads/{base_branch}")],
    )
    .map_err(|_| "Enter a valid Git branch name.")?;
    let (base, _) = single_url(root, &request.base_remote, false)
        .ok_or("The base remote no longer points to a supported GitHub repository.")?;
    let (head, push_url) = single_url(root, &request.head_remote, true)
        .ok_or("The head remote no longer has a single supported GitHub push destination.")?;
    if base.label() != request.base_repository || head.label() != request.push_repository {
        return Err("The GitHub destination changed. Refresh the pull-request details.".into());
    }
    if base.same_repository(&head) && branch == base_branch {
        return Err("Choose a different base branch for the pull request.".into());
    }
    if publish {
        let refspec = format!("{commit}:refs/heads/{branch}");
        run_git(
            root,
            &[
                "-c",
                "protocol.allow=never",
                "-c",
                "protocol.https.allow=always",
                "-c",
                "protocol.ssh.allow=always",
                "-c",
                "http.followRedirects=false",
                "push",
                "--porcelain",
                "--no-follow-tags",
                "--recurse-submodules=no",
                "--",
                &push_url,
                &refspec,
            ],
        )
        .map_err(|error| {
            if error.is_empty() {
                "Git declined the push. Check your remote credentials and branch permissions."
                    .into()
            } else {
                error
            }
        })?;
    }
    let url = base.compare(&head, base_branch, &branch);
    if crate::browser::open_url(&url).is_err() {
        return Ok(if publish {
            format!("Branch published. Open this URL to review the pull request: {url}")
        } else {
            format!("Open this URL to review the pull request: {url}")
        });
    }
    Ok(if publish {
        "Branch published. Review the pull request in GitHub.".into()
    } else {
        "Review the pull request in GitHub.".into()
    })
}
