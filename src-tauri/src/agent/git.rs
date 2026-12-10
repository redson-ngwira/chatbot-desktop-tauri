//! Git host commands: `code_git_status`, `code_git_action`,
//! `code_pull_request_context`, `code_open_pull_request`
//! (worktree list/switch live in `host.rs`).
//! Shapes mirror `bridge/shapes/versioning.ts`; execution
//! delegates to `redchats-git-utils` (`SystemGitRunner`, argv
//! only) + pure `redchats-code-vcs` parsers/plans. The PR opener
//! only assembles the URL — it never spawns a browser.

use super::host::validate_root_dir;
use redchats_code_vcs::git::{GitFileChange, NumstatEntry};
use redchats_code_vcs::pull_request::parse_head_sha;
use redchats_code_vcs::{
    CommandSpec, GitAction, GitRunner, action_argv, build_context,
    parse_branch_header, parse_remote_v,
};
use redchats_git_utils::SystemGitRunner;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;

pub(crate) mod pull_requests;

/// `code_git_status` summary (`versioning.ts` `GitSummary`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitSummary {
    pub is_repo: bool,
    pub branch: Option<String>,
    pub upstream: Option<String>,
    pub ahead: Option<u64>,
    pub behind: Option<u64>,
    pub detached: bool,
    pub changes: Vec<GitFileChange>,
    pub staged_count: u64,
    pub unstaged_count: u64,
    pub untracked_count: u64,
    pub conflicted_count: u64,
    pub binary_count: u64,
    pub added_lines: Option<u64>,
    pub deleted_lines: Option<u64>,
}

/// `code_git_action` request kind (`versioning.ts`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GitActionKind {
    Stage,
    Unstage,
    Commit,
    Diff,
}

/// `code_git_action` request payload; unknown fields refused.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GitActionRequest {
    pub kind: GitActionKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub paths: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub staged: Option<bool>,
}

/// `code_git_action` result (`versioning.ts` `GitActionResult`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitActionResult {
    pub kind: String,
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
}

/// `code_open_pull_request` result (`versioning.ts`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenPullRequestResult {
    pub url: String,
}

fn spec(root: &Path, args: &[&str]) -> CommandSpec {
    let mut all = vec!["-C".to_owned(), root.to_string_lossy().into_owned()];
    all.extend(args.iter().map(|a| (*a).to_owned()));
    CommandSpec::git(root, all)
}

fn run_text(root: &Path, args: &[&str]) -> Option<String> {
    let out = SystemGitRunner.run(&spec(root, args)).ok()?;
    out.success.then_some(out.stdout)
}

fn empty_summary() -> GitSummary {
    GitSummary {
        is_repo: false,
        branch: None,
        upstream: None,
        ahead: None,
        behind: None,
        detached: false,
        changes: Vec::new(),
        staged_count: 0,
        unstaged_count: 0,
        untracked_count: 0,
        conflicted_count: 0,
        binary_count: 0,
        added_lines: None,
        deleted_lines: None,
    }
}

fn merge_counts(
    staged: Option<&NumstatEntry>,
    unstaged: Option<&NumstatEntry>,
) -> (Option<u64>, Option<u64>) {
    let binary = |e: &NumstatEntry| e.added.is_none() && e.deleted.is_none();
    if staged.is_some_and(binary) || unstaged.is_some_and(binary) {
        return (None, None);
    }
    let sum = |get: fn(&NumstatEntry) -> Option<u64>| match (
        staged.and_then(get),
        unstaged.and_then(get),
    ) {
        (Some(a), Some(b)) => Some(a + b),
        (Some(a), None) => Some(a),
        (None, Some(b)) => Some(b),
        (None, None) => None,
    };
    (sum(|e| e.added), sum(|e| e.deleted))
}

/// (staged, unstaged, untracked, conflicted, binary, added, deleted)
fn assemble_counts(
    changes: &[GitFileChange],
) -> (u64, u64, u64, u64, u64, Option<u64>, Option<u64>) {
    let (mut staged, mut unstaged, mut untracked, mut conflicted, mut binary) = (0, 0, 0, 0, 0);
    let (mut added, mut deleted): (Option<u64>, Option<u64>) = (Some(0), Some(0));
    for change in changes {
        staged += u64::from(!matches!(change.index, ' ' | '?'));
        unstaged += u64::from(!matches!(change.worktree, ' ' | '?'));
        untracked += u64::from(change.kind == "untracked");
        conflicted += u64::from(change.kind == "conflicted");
        // Untracked never appears in numstat: missing counts are
        // absence, not binary evidence.
        let counted_binary =
            change.added.is_none() && change.deleted.is_none() && change.kind != "untracked";
        if counted_binary {
            binary += 1;
            added = None;
            deleted = None;
        } else if change.kind != "untracked" {
            if let (Some(total), Some(v)) = (added, change.added) {
                added = Some(total + v);
            }
            if let (Some(total), Some(v)) = (deleted, change.deleted) {
                deleted = Some(total + v);
            }
        }
    }
    (
        staged, unstaged, untracked, conflicted, binary, added, deleted,
    )
}

/// `code_git_status` core: non-repo roots yield the honest empty
/// summary (an honest UI state), never an error.
pub fn status_inner(root: &Path) -> Result<GitSummary, String> {
    let root = validate_root_dir(root)?;
    let inside = run_text(&root, &["rev-parse", "--is-inside-work-tree"]);
    if inside.as_deref().map(str::trim) != Some("true") {
        return Ok(empty_summary());
    }
    let mut changes = redchats_git_utils::status::repo_status(&root).map_err(|e| e.to_string())?;
    let numstat_map = |staged_side: bool| {
        redchats_git_utils::status::diff_stat(&root, staged_side)
            .unwrap_or_default()
            .into_iter()
            .map(|e| (e.path.clone(), e))
            .collect::<HashMap<String, NumstatEntry>>()
    };
    let (staged, unstaged) = (numstat_map(true), numstat_map(false));
    for change in &mut changes {
        let (added, deleted) = merge_counts(staged.get(&change.path), unstaged.get(&change.path));
        change.added = added;
        change.deleted = deleted;
    }
    let branch = run_text(&root, &["status", "--branch", "--porcelain"])
        .and_then(|out| parse_branch_header(&out).ok());
    let (
        staged_count,
        unstaged_count,
        untracked_count,
        conflicted_count,
        binary_count,
        added_lines,
        deleted_lines,
    ) = assemble_counts(&changes);
    Ok(GitSummary {
        is_repo: true,
        branch: branch.as_ref().and_then(|b| b.branch.clone()),
        upstream: branch.as_ref().and_then(|b| b.upstream.clone()),
        ahead: branch.as_ref().and_then(|b| b.ahead),
        behind: branch.as_ref().and_then(|b| b.behind),
        detached: branch.as_ref().is_some_and(|b| b.detached),
        changes,
        staged_count,
        unstaged_count,
        untracked_count,
        conflicted_count,
        binary_count,
        added_lines,
        deleted_lines,
    })
}

/// `code_git_action` core: argv via code-vcs + `SystemGitRunner`;
/// git failures report `success: false`, validation errors error.
pub fn action_inner(root: &Path, request: &GitActionRequest) -> Result<GitActionResult, String> {
    let root = validate_root_dir(root)?;
    let (kind_name, action) = match request.kind {
        GitActionKind::Stage => (
            "stage",
            GitAction::Stage(request.paths.clone().unwrap_or_default()),
        ),
        GitActionKind::Unstage => (
            "unstage",
            GitAction::Unstage(request.paths.clone().unwrap_or_default()),
        ),
        GitActionKind::Commit => (
            "commit",
            GitAction::Commit(
                request
                    .message
                    .clone()
                    .ok_or_else(|| "commit message is required".to_owned())?,
            ),
        ),
        GitActionKind::Diff => (
            "diff",
            GitAction::Diff {
                path: request
                    .path
                    .clone()
                    .ok_or_else(|| "diff path is required".to_owned())?,
                staged: request.staged.unwrap_or(false),
            },
        ),
    };
    let planned = action_argv(&root, &action).map_err(|e| e.to_string())?;
    let out = SystemGitRunner.run(&planned).map_err(|e| e.to_string())?;
    Ok(GitActionResult {
        kind: kind_name.to_owned(),
        success: out.success,
        stdout: out.stdout,
        stderr: out.stderr,
    })
}

/// `code_pull_request_context` core: probes via code-vcs
/// `build_context` (disabled reasons are data, never errors).
pub fn pull_request_context_inner(
    root: &Path,
) -> Result<redchats_code_vcs::PullRequestContext, String> {
    let root = validate_root_dir(root)?;
    let header = run_text(&root, &["status", "--branch", "--porcelain"])
        .ok_or_else(|| "git status --branch failed".to_owned())?;
    let branch = parse_branch_header(&header)
        .map_err(|e| e.to_string())?
        .branch;
    let head_sha =
        run_text(&root, &["rev-parse", "HEAD"]).and_then(|out| parse_head_sha(&out).ok());
    let upstream = run_text(&root, &["rev-parse", "--abbrev-ref", "@{u}"])
        .map(|out| out.trim().to_owned())
        .filter(|text| !text.is_empty());
    let remotes_out =
        run_text(&root, &["remote", "-v"]).ok_or_else(|| "git remote -v failed".to_owned())?;
    let remotes = parse_remote_v(&remotes_out).map_err(|e| e.to_string())?;
    let mut context = build_context(redchats_code_vcs::pull_request::PullRequestContextInput {
        branch,
        head_sha,
        upstream,
        remotes,
    })
    .map_err(|e| e.to_string())?;
    // A feature branch's tracking branch is normally the feature itself.
    // Use the selected remote's default branch as the compare base.
    context.base_branch = context.remote_name.as_deref().and_then(|remote| {
        let symbolic = format!("refs/remotes/{remote}/HEAD");
        let prefix = format!("{remote}/");
        let head = run_text(&root, &["symbolic-ref", "--quiet", "--short", &symbolic])?;
        let branch = head.trim().strip_prefix(&prefix)?;
        redchats_code_vcs::pull_request::validate_branch_name(branch).ok()?;
        Some(branch.to_owned())
    });
    Ok(context)
}

/// `code_open_pull_request` core: assemble URL only, never spawn a browser.
pub fn open_pull_request_inner(
    root: &Path,
    pr_number: Option<u32>,
) -> Result<OpenPullRequestResult, String> {
    let ctx = pull_request_context_inner(root)?;
    let url = pull_requests::browser_url(&ctx, pr_number, None)?;
    Ok(OpenPullRequestResult { url })
}

// --- Tauri commands (thin wrappers over the *_inner helpers) ---

#[tauri::command]
pub fn code_git_status(root: String) -> Result<GitSummary, String> {
    status_inner(Path::new(&root))
}

#[tauri::command]
pub fn code_git_action(root: String, action: GitActionRequest) -> Result<GitActionResult, String> {
    action_inner(Path::new(&root), &action)
}

#[tauri::command]
pub fn code_pull_request_context(
    root: String,
) -> Result<redchats_code_vcs::PullRequestContext, String> {
    pull_request_context_inner(Path::new(&root))
}

#[tauri::command]
pub fn code_open_pull_request(
    root: String,
    pr_number: Option<u32>,
) -> Result<OpenPullRequestResult, String> {
    open_pull_request_inner(Path::new(&root), pr_number)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command as Proc;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::{fs, path::PathBuf};

    fn git(dir: &Path, args: &[&str]) -> bool {
        Proc::new("git")
            .args(args)
            .current_dir(dir)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    }

    fn temp_repo(tag: &str) -> Option<PathBuf> {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-agent-git-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        if fs::create_dir_all(&dir).is_err() || !git(&dir, &["init", "-q", "-b", "feature/x"]) {
            return None; // git unavailable here; crate tests cover the pure halves
        }
        git(&dir, &["config", "user.email", "t@example.com"]);
        git(&dir, &["config", "user.name", "T"]);
        fs::write(dir.join("a.txt"), "a\n").expect("write a");
        git(&dir, &["add", "."]);
        git(&dir, &["commit", "-qm", "init"]);
        Some(dir)
    }

    #[test]
    fn merge_counts_binary_wins_and_sides_sum() {
        let entry = |path: &str, added: Option<u64>, deleted: Option<u64>| NumstatEntry {
            path: path.into(),
            added,
            deleted,
        };
        assert_eq!(
            merge_counts(
                Some(&entry("a", Some(2), Some(1))),
                Some(&entry("a", Some(3), Some(4)))
            ),
            (Some(5), Some(5))
        );
        let binary = entry("b", None, None);
        assert_eq!(
            merge_counts(Some(&binary), Some(&entry("b", Some(1), Some(1)))),
            (None, None)
        );
    }

    #[test]
    fn status_action_and_pr_on_temp_repo() {
        let Some(repo) = temp_repo("repo") else {
            return;
        };
        fs::write(repo.join("a.txt"), "a\nchanged\n").expect("modify a");
        fs::write(repo.join("new.txt"), "new\n").expect("write new");
        let summary = status_inner(&repo).expect("status");
        assert!(summary.is_repo);
        assert_eq!(summary.branch.as_deref(), Some("feature/x"));
        assert_eq!(summary.unstaged_count, 1);
        assert_eq!(summary.untracked_count, 1);
        assert_eq!(summary.added_lines, Some(1));
        let staged = action_inner(
            &repo,
            &GitActionRequest {
                kind: GitActionKind::Stage,
                paths: Some(vec!["a.txt".into()]),
                message: None,
                path: None,
                staged: None,
            },
        )
        .expect("stage");
        assert!(staged.success, "stage: {}", staged.stderr);
        let diff = action_inner(
            &repo,
            &GitActionRequest {
                kind: GitActionKind::Diff,
                paths: None,
                message: None,
                path: Some("a.txt".into()),
                staged: Some(true),
            },
        )
        .expect("diff");
        assert!(
            diff.success && diff.stdout.contains("changed"),
            "diff: {}",
            diff.stdout
        );
        git(
            &repo,
            &["remote", "add", "origin", "git@github.com:octo/repo.git"],
        );
        let ctx = pull_request_context_inner(&repo).expect("pr context");
        assert_eq!(ctx.branch.as_deref(), Some("feature/x"));
        assert!(ctx.head_sha.is_some() && ctx.is_github && ctx.can_open);
        let url = open_pull_request_inner(&repo, Some(7)).expect("pr url");
        assert_eq!(url.url, "https://github.com/octo/repo/pull/7");
        let _ = fs::remove_dir_all(&repo);
    }

    #[test]
    fn non_repo_status_is_empty_and_unknown_action_fields_refused() {
        let dir =
            std::env::temp_dir().join(format!("redchats-agent-git-norepo-{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let summary = status_inner(&dir).expect("empty summary");
        assert!(!summary.is_repo && summary.changes.is_empty());
        let _ = fs::remove_dir_all(&dir);
        let bad: Result<GitActionRequest, _> =
            serde_json::from_str(r#"{"kind":"stage","paths":[],"bogus":1}"#);
        assert!(bad.is_err());
        let bad_kind: Result<GitActionRequest, _> = serde_json::from_str(r#"{"kind":"discard"}"#);
        assert!(bad_kind.is_err(), "unknown action kind refused");
    }
}
