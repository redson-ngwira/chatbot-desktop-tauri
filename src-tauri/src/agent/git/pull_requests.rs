//! GitHub pull requests for the workspace's selected remote.

use std::{path::Path, process::Stdio, time::Duration};

use redchats_code_vcs::{PullRequestContext, github::{RemoteRef, build_pr_url}, pull_request::validate_branch_name};
use reqwest::Url;
use serde::{Deserialize, Serialize};

use super::pull_request_context_inner;

pub(crate) mod changes;

const LIST_LIMIT: usize = 50;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PullRequestRow {
    number: u32,
    title: String,
    state: String,
    is_draft: bool,
    head_ref_name: String,
    base_ref_name: String,
    updated_at: String,
}

fn github_remote(context: &PullRequestContext) -> Result<&RemoteRef, String> {
    context.remote.as_ref().filter(|remote| remote.host == "github.com")
        .ok_or_else(|| "Connect this workspace to a GitHub remote to view pull requests.".to_owned())
}

fn repository_name(remote: &RemoteRef) -> String {
    format!("{}/{}/{}", remote.host, remote.owner, remote.repo)
}

fn pinned_remote<'a>(context: &'a PullRequestContext, repository: &str) -> Result<&'a RemoteRef, String> {
    let remote = github_remote(context)?;
    if !repository_name(remote).eq_ignore_ascii_case(repository) {
        return Err("The workspace's GitHub remote changed. Refresh the pull request list.".to_owned());
    }
    Ok(remote)
}

fn github_cli() -> tokio::process::Command {
    let mut command = tokio::process::Command::new("gh");
    command.env("GH_PROMPT_DISABLED", "1")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .stdin(Stdio::null())
        .kill_on_drop(true);
    command
}

pub(super) fn browser_url(context: &PullRequestContext, number: Option<u32>, base: Option<&str>) -> Result<String, String> {
    let remote = github_remote(context)?;
    if let Some(number) = number {
        return build_pr_url(&remote.owner, &remote.repo, number).map_err(|error| error.to_string());
    }
    let branch = context.branch.as_deref().filter(|_| context.head_sha.is_some())
        .ok_or("Check out a branch with a commit before opening a comparison.")?;
    validate_branch_name(branch).map_err(|error| error.to_string())?;
    let base = base.filter(|text| !text.is_empty()).or_else(|| {
        context.base_branch.as_deref().filter(|default| *default != branch)
    });
    let mut url = Url::parse("https://github.com").map_err(|error| error.to_string())?;
    let mut path = url.path_segments_mut().map_err(|()| "Invalid GitHub URL.")?;
    path.extend([remote.owner.as_str(), remote.repo.as_str(), "compare"]);
    if let Some(base) = base {
        validate_branch_name(base).map_err(|error| error.to_string())?;
        if base == branch {
            return Err("Choose a base branch different from the current branch.".to_owned());
        }
        path.push(&format!("{base}...{branch}"));
    }
    drop(path);
    Ok(url.to_string())
}

async fn workspace_context(root: String) -> Result<PullRequestContext, String> {
    tauri::async_runtime::spawn_blocking(move || pull_request_context_inner(Path::new(&root)))
        .await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn code_list_pull_requests(root: String) -> Result<Vec<PullRequestRow>, String> {
    let context = workspace_context(root).await?;
    let remote = github_remote(&context)?;
    let repository = repository_name(remote);
    let mut command = github_cli();
    command.args([
        "pr", "list", "--repo", &repository, "--state", "all", "--limit", &LIST_LIMIT.to_string(),
        "--json", "number,title,state,isDraft,headRefName,baseRefName,updatedAt",
    ]);
    let output = tokio::time::timeout(Duration::from_secs(15), command.output()).await
        .map_err(|_| "GitHub did not respond in time. Refresh to retry.".to_owned())?
        .map_err(|error| {
            if error.kind() == std::io::ErrorKind::NotFound {
                "Install the GitHub CLI and run gh auth login to load pull requests.".to_owned()
            } else {
                "Could not start the GitHub CLI.".to_owned()
            }
        })?;
    if !output.status.success() {
        let detail = String::from_utf8_lossy(&output.stderr);
        return Err(if detail.contains("auth login") || detail.contains("401") {
            "Sign in to GitHub with gh auth login, then refresh.".to_owned()
        } else {
            "Could not load pull requests. Check your GitHub access to this repository and refresh.".to_owned()
        });
    }
    let mut rows: Vec<PullRequestRow> = serde_json::from_slice(&output.stdout)
        .map_err(|_| "GitHub returned an unreadable pull request list.".to_owned())?;
    rows.retain(|row| row.number > 0);
    rows.truncate(LIST_LIMIT);
    Ok(rows)
}

#[tauri::command]
pub(crate) async fn code_browse_pull_request(
    root: String,
    repository: String,
    pr_number: Option<u32>,
    base_branch: Option<String>,
) -> Result<(), String> {
    let context = workspace_context(root).await?;
    pinned_remote(&context, &repository)?;
    let url = browser_url(&context, pr_number, base_branch.as_deref())?;
    let url = Url::parse(&url).map_err(|_| "Invalid GitHub URL.".to_owned())?;
    crate::browser::open_url(&url).map_err(|_| "Could not open GitHub in your browser.".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_code_vcs::github::parse_remote_url;

    #[test]
    fn opens_existing_pr_without_a_branch_and_compares_slash_named_branches() {
        let mut context = PullRequestContext {
            branch: None, head_sha: None, upstream: None, remote_name: Some("origin".into()),
            remote: Some(parse_remote_url("https://github.com/octo/repo").unwrap()),
            is_github: true, base_branch: Some("main".into()), can_open: false, disabled_reason: None,
        };
        assert_eq!(browser_url(&context, Some(12), None).unwrap(), "https://github.com/octo/repo/pull/12");
        context.branch = Some("feature/sidebar".into());
        context.head_sha = Some("abc".into());
        assert_eq!(browser_url(&context, None, None).unwrap(), "https://github.com/octo/repo/compare/main...feature%2Fsidebar");
        assert!(browser_url(&context, None, Some("feature/sidebar")).is_err());
    }
}
