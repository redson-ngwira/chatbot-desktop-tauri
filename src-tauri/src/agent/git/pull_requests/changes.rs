//! Explicit, repository-pinned pull request actions using the local GitHub account.

use std::{process::Stdio, time::Duration};

use redchats_code_vcs::{github::RemoteRef, pull_request::validate_branch_name};
use reqwest::Url;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::json;
use tokio::io::AsyncWriteExt;

use super::{github_cli, pinned_remote, workspace_context};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct CreatePullRequest {
    repository: String,
    branch: String,
    head_sha: String,
    base_branch: String,
    title: String,
    body: String,
    draft: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CreatedPullRequest {
    number: u32,
    already_open: bool,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PullRequestDetails {
    number: u32,
    title: String,
    state: String,
    is_draft: bool,
    body: String,
    author: Option<String>,
    changed_files: u32,
    additions: u32,
    deletions: u32,
    review_decision: Option<String>,
    checks_succeeded: u32,
    checks_failed: u32,
    checks_pending: u32,
}

#[tauri::command]
pub(crate) async fn code_create_pull_request(
    webview: tauri::Webview,
    root: String,
    request: CreatePullRequest,
) -> Result<CreatedPullRequest, String> {
    main_window(&webview)?;
    let context = workspace_context(root).await?;
    let remote = pinned_remote(&context, &request.repository)?;
    let branch = &request.branch;
    let base = request.base_branch.trim();
    let title = request.title.trim();
    if context.branch.as_ref() != Some(branch) || context.head_sha.as_ref() != Some(&request.head_sha) {
        return Err("The checked-out branch or commit changed. Refresh and review the pull request.".into());
    }
    for name in [branch.as_str(), base] {
        validate_branch_name(name).map_err(|error| error.to_string())?;
    }
    if base == branch.as_str() {
        return Err("Choose a base branch different from the current branch.".into());
    }
    if title.is_empty() || title.chars().count() > 256 || title.chars().any(char::is_control)
        || request.body.len() > 32 * 1024
    {
        return Err("Enter a single-line title of up to 256 characters and a description under 32 KB.".into());
    }

    let mut head_route = vec!["git", "ref", "heads"];
    head_route.extend(branch.split('/'));
    let published = api_endpoint(remote, &head_route, &[])?;
    #[derive(Deserialize)]
    struct RemoteCommit { sha: String }
    let head: RemoteCommit = github_api(&published, None, ".object | {sha}").await.map_err(|error| {
        match error {
            ApiError::Missing => "Push this branch to the selected GitHub repository before opening a pull request.".to_owned(),
            other => other.to_string(),
        }
    })?;
    if head.sha != request.head_sha {
        return Err("The published branch points to a different commit. Push your changes and refresh.".into());
    }

    let owner_head = format!("{}:{branch}", remote.owner);
    let existing = api_endpoint(remote, &["pulls"], &[
        ("state", "open"), ("head", &owner_head), ("base", base), ("per_page", "1"),
    ])?;
    if let Some(number) = find_existing(&existing).await? {
        return Ok(CreatedPullRequest { number, already_open: true });
    }
    let endpoint = api_endpoint(remote, &["pulls"], &[])?;
    let payload = json!({ "head": branch, "base": base, "title": title, "body": request.body, "draft": request.draft });
    let created: Result<u32, ApiError> = github_api(&endpoint, Some(payload), ".number").await;
    match created {
        Ok(number) if number > 0 => Ok(CreatedPullRequest { number, already_open: false }),
        Ok(_) => Err("GitHub did not return a pull request number. Refresh before retrying.".into()),
        Err(error) => match find_existing(&existing).await {
            Ok(Some(number)) => Ok(CreatedPullRequest { number, already_open: true }),
            _ => Err(format!("{error} Refresh the list before retrying.")),
        },
    }
}

#[tauri::command]
pub(crate) async fn code_pull_request_details(
    webview: tauri::Webview,
    root: String,
    repository: String,
    number: u32,
) -> Result<PullRequestDetails, String> {
    main_window(&webview)?;
    if number == 0 {
        return Err("Select a pull request first.".into());
    }
    let context = workspace_context(root).await?;
    let remote = pinned_remote(&context, &repository)?;
    let mut command = github_cli();
    let repository = super::repository_name(remote);
    command.args([
        "pr", "view", &number.to_string(), "--repo", &repository, "--json",
        "number,title,state,isDraft,body,author,changedFiles,additions,deletions,reviewDecision,statusCheckRollup",
        "--jq",
        r#"
        def success: IN("SUCCESS","NEUTRAL","SKIPPED");
        def unfinished: IN("PENDING","QUEUED","IN_PROGRESS","REQUESTED","WAITING","EXPECTED");
        (.statusCheckRollup // [] | map(.conclusion // .state // .status)) as $checks |
        {number,title,state,isDraft,body: ((.body // "")[:16000]),author: .author.login,
        changedFiles,additions,deletions,reviewDecision,
        checksSucceeded: ($checks | map(select(success)) | length),
        checksPending: ($checks | map(select(. == null or . == "" or unfinished)) | length),
        checksFailed: ($checks | map(select(. != null and . != "" and ((success or unfinished) | not))) | length)}
        "#,
    ]);
    let output = run_cli(command, None).await.map_err(|error| error.to_string())?;
    serde_json::from_slice(&output).map_err(|_| "GitHub returned unreadable pull request details.".into())
}

fn main_window(webview: &tauri::Webview) -> Result<(), String> {
    if webview.label() != "main" {
        return Err("Open pull requests from the main desktop window.".into());
    }
    Ok(())
}

async fn find_existing(endpoint: &str) -> Result<Option<u32>, String> {
    let numbers: Vec<u32> = github_api(endpoint, None, "map(.number)").await.map_err(|error| error.to_string())?;
    Ok(numbers.into_iter().find(|number| *number > 0))
}

fn api_endpoint(remote: &RemoteRef, route: &[&str], query: &[(&str, &str)]) -> Result<String, String> {
    let mut url = Url::parse("https://api.github.com/").map_err(|error| error.to_string())?;
    url.path_segments_mut().map_err(|()| "Invalid GitHub API URL.")?
        .pop_if_empty().extend(["repos", remote.owner.as_str(), remote.repo.as_str()])
        .extend(route.iter().copied());
    if !query.is_empty() {
        url.query_pairs_mut().extend_pairs(query.iter().copied());
    }
    let path = url.path().trim_start_matches('/');
    Ok(match url.query() {
        Some(query) => format!("{path}?{query}"),
        None => path.to_owned(),
    })
}

#[derive(Debug, thiserror::Error)]
enum ApiError {
    #[error("Install the GitHub CLI and sign in with gh auth login.")]
    NotInstalled,
    #[error("Sign in to GitHub with gh auth login.")]
    Authentication,
    #[error("GitHub could not find the branch or pull request, or the account lacks access.")]
    Missing,
    #[error("GitHub did not respond in time.")]
    Timeout,
    #[error("GitHub rejected the request. Check branch names, repository permissions, and draft availability.")]
    Rejected,
    #[error("Could not read a valid response from the GitHub CLI.")]
    Unavailable,
}

async fn github_api<T: DeserializeOwned>(
    endpoint: &str,
    payload: Option<serde_json::Value>,
    filter: &str,
) -> Result<T, ApiError> {
    let mut command = github_cli();
    command.args(["api", endpoint, "--hostname", "github.com", "--jq", filter]);
    let input = match payload {
        Some(payload) => {
            command.args(["--method", "POST", "--input", "-"]);
            Some(serde_json::to_vec(&payload).map_err(|_| ApiError::Unavailable)?)
        }
        None => None,
    };
    let output = run_cli(command, input).await?;
    serde_json::from_slice(&output).map_err(|_| ApiError::Unavailable)
}

async fn run_cli(mut command: tokio::process::Command, input: Option<Vec<u8>>) -> Result<Vec<u8>, ApiError> {
    command.stdout(Stdio::piped()).stderr(Stdio::piped());
    if input.is_some() {
        command.stdin(Stdio::piped());
    }
    let mut child = command.spawn().map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound { ApiError::NotInstalled } else { ApiError::Unavailable }
    })?;
    let output = tokio::time::timeout(Duration::from_secs(18), async move {
        if let Some(input) = input {
            let mut stdin = child.stdin.take().ok_or(ApiError::Unavailable)?;
            stdin.write_all(&input).await.map_err(|_| ApiError::Unavailable)?;
        }
        child.wait_with_output().await.map_err(|_| ApiError::Unavailable)
    }).await.map_err(|_| ApiError::Timeout)??;
    if output.status.success() {
        if output.stdout.len() > 128 * 1024 {
            return Err(ApiError::Unavailable);
        }
        return Ok(output.stdout);
    }
    let detail = String::from_utf8_lossy(&output.stderr);
    Err(if detail.contains("auth login") || detail.contains("HTTP 401") {
        ApiError::Authentication
    } else if detail.contains("HTTP 404") {
        ApiError::Missing
    } else {
        ApiError::Rejected
    })
}
