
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
