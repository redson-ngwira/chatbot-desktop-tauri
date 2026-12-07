//! PR context + open adapters (RP-D4/R-11): pinned branch/commit/
//! remote context assembled from given probe outputs via the crate;
//! opening hands the assembled URL to the existing platform browser
//! opener. No network calls and no `gh` anywhere here.

use super::super::projects::validate_root_dir;
use super::super::protocol::{OpenPullRequestResult, PullRequestContext};
use super::run_ok;
use redchats_code_vcs::pull_request::PullRequestContextInput;
use redchats_code_vcs::{CommandSpec, build_context, build_open_url, parse_remote_v};
use std::path::Path;

fn git_spec(root: &Path, args: &[&str]) -> CommandSpec {
    let mut all = vec!["-C".to_owned(), root.to_string_lossy().into_owned()];
    all.extend(args.iter().map(|a| (*a).to_owned()));
    CommandSpec::git(root, all)
}

/// HEAD sha probe: `rev-parse HEAD`, `None` when unavailable
/// (no commits yet / detached probes still yield the crate's
/// disabled-reason context instead of a hard error).
fn head_sha(root: &Path) -> Option<String> {
    let out = run_ok(&git_spec(root, &["rev-parse", "HEAD"])).ok()?;
    redchats_code_vcs::pull_request::parse_head_sha(out.stdout.trim()).ok()
}

/// Branch probe via the crate branch-header parser; a repo with no
/// commits still parses (`No commits yet on …`).
fn branch_probe(root: &Path) -> Result<Option<String>, String> {
    let spec = git_spec(root, &["status", "--branch", "--porcelain"]);
    let out = run_ok(&spec)?;
    let info = redchats_code_vcs::parse_branch_header(&out.stdout).map_err(|e| e.to_string())?;
    Ok(info.branch)
}

/// Upstream probe (`rev-parse --abbrev-ref @{u}`), optional.
fn upstream_probe(root: &Path) -> Option<String> {
    let out = run_ok(&git_spec(root, &["rev-parse", "--abbrev-ref", "@{u}"])).ok()?;
    let text = out.stdout.trim().to_owned();
    if text.is_empty() { None } else { Some(text) }
}

/// Assemble pinned PR context from host probes (crate decides
/// preference + disabled reasons; R-11 keeps this honest).
pub fn context_at(root: &Path) -> Result<PullRequestContext, String> {
    let root = validate_root_dir(root)?;
    let branch = branch_probe(&root)?;
    let remotes_out = run_ok(&git_spec(&root, &["remote", "-v"]))?;
    let remotes = parse_remote_v(&remotes_out.stdout).map_err(|e| e.to_string())?;
    build_context(PullRequestContextInput {
        branch,
        head_sha: head_sha(&root),
        upstream: upstream_probe(&root),
        remotes,
    })
    .map_err(|e| e.to_string())
}

/// Assemble and open the PR/compare URL via the platform opener.
pub fn open_at(root: &Path, pr_number: Option<u32>) -> Result<OpenPullRequestResult, String> {
    let ctx = context_at(root)?;
    let url = build_open_url(&ctx, pr_number).map_err(|e| e.to_string())?;
    let parsed = reqwest::Url::parse(&url).map_err(|e| format!("invalid PR url {url:?}: {e}"))?;
    crate::browser::open_url(&parsed)
        .map_err(|_| format!("could not open your browser; open this link yourself: {url}"))?;
    Ok(OpenPullRequestResult { url })
}

/// `code_pull_request_context` command.
#[tauri::command]
pub fn code_pull_request_context(root: String) -> Result<PullRequestContext, String> {
    context_at(Path::new(&root))
}

/// `code_open_pull_request` command.
#[tauri::command]
pub fn code_open_pull_request(
    root: String,
    pr_number: Option<u32>,
) -> Result<OpenPullRequestResult, String> {
    open_at(Path::new(&root), pr_number)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command as Proc;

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

    #[test]
    fn context_on_temp_repo_is_pinned_and_open_url_assembles() {
        let base = std::env::temp_dir().join(format!("redchats-pr-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        if std::fs::create_dir_all(&base).is_err()
            || !git(&base, &["init", "-q", "-b", "feature/x"])
        {
            return; // git unavailable here; crate context tests cover the pure halves
        }
        git(&base, &["config", "user.email", "t@example.com"]);
        git(&base, &["config", "user.name", "T"]);
        std::fs::write(base.join("a.txt"), "a\n").unwrap();
        git(&base, &["add", "."]);
        if !git(&base, &["commit", "-qm", "init"]) {
            return;
        }
        git(
            &base,
            &["remote", "add", "origin", "git@github.com:octo/repo.git"],
        );
        let ctx = context_at(&base).unwrap();
        assert_eq!(ctx.branch.as_deref(), Some("feature/x"));
        assert!(ctx.head_sha.is_some());
        assert!(ctx.is_github);
        assert_eq!(ctx.remote.as_ref().map(|r| r.repo.as_str()), Some("repo"));
        // No upstream configured: compare URL needs a base branch, so
        // assembly must refuse by name rather than invent one.
        if ctx.base_branch.is_none() {
            assert!(build_open_url(&ctx, None).is_err());
        }
        let url = build_open_url(&ctx, Some(7)).unwrap();
        assert_eq!(url, "https://github.com/octo/repo/pull/7");
        let _ = std::fs::remove_dir_all(&base);
    }
}
