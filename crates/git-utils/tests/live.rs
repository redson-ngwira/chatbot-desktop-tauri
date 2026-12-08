//! Live tests against a real `git` binary in a unique temp repo.
//!
//! Guarded: when `git` is unavailable (or `--version` fails) each
//! test returns early as a pass after an `eprintln!`, so a
//! git-less environment stays green without claiming live coverage.

use redchats_git_utils::GitUtilsError;
use redchats_git_utils::commits::recent_commits;
use redchats_git_utils::diff::file_diff;
use redchats_git_utils::status::{SystemGitRunner, diff_stat, repo_status};
use redchats_git_utils::worktrees::{list_worktrees, worktree_add_argv};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

fn git_available() -> bool {
    match Command::new("git").arg("--version").output() {
        Ok(out) if out.status.success() => true,
        Ok(_) => {
            eprintln!("git --version failed; skipping live git-utils test");
            false
        }
        Err(e) => {
            eprintln!("git unavailable ({e}); skipping live git-utils test");
            false
        }
    }
}

fn unique_temp_dir(label: &str) -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    std::env::temp_dir().join(format!(
        "redchats-git-utils-{label}-{}-{nanos}",
        std::process::id()
    ))
}

fn run_git(dir: &Path, args: &[&str]) {
    let out = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(args)
        .output()
        .expect("spawn git for test setup");
    assert!(
        out.status.success(),
        "git {args:?} failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
}

#[test]
fn live_status_log_diff_and_worktrees() {
    if !git_available() {
        return;
    }
    let dir = unique_temp_dir("repo");
    let wt_dir = unique_temp_dir("worktree");
    std::fs::create_dir_all(&dir).unwrap();

    run_git(&dir, &["init", "-q"]);
    run_git(&dir, &["config", "user.email", "test@example.com"]);
    run_git(&dir, &["config", "user.name", "Git Utils Test"]);
    run_git(&dir, &["config", "commit.gpgsign", "false"]);
    std::fs::write(dir.join("a.txt"), "one\n").unwrap();
    run_git(&dir, &["add", "--", "a.txt"]);
    run_git(&dir, &["commit", "-q", "-m", "initial"]);
    std::fs::write(dir.join("a.txt"), "one\ntwo\n").unwrap();
    std::fs::write(dir.join("b.txt"), "new\n").unwrap();

    // Status: modified tracked file + untracked file.
    let status = repo_status(&dir).unwrap();
    let a = status.iter().find(|c| c.path == "a.txt").unwrap();
    assert_eq!(a.kind, "modified", "{status:?}");
    let b = status.iter().find(|c| c.path == "b.txt").unwrap();
    assert_eq!(b.kind, "untracked", "{status:?}");

    // Numstat: one added line, unstaged; staged side is empty.
    let stats = diff_stat(&dir, false).unwrap();
    let entry = stats.iter().find(|e| e.path == "a.txt").unwrap();
    assert_eq!((entry.added, entry.deleted), (Some(1), Some(0)));
    assert!(diff_stat(&dir, true).unwrap().is_empty());

    // File diff shows the added line.
    let diff = file_diff(&dir, "a.txt").unwrap();
    assert!(diff.contains("+two"), "{diff}");
    assert!(diff.contains("a.txt"), "{diff}");

    // Log: one commit, subject round-trips; limit 0 clamps to 1.
    let commits = recent_commits(&dir, 10).unwrap();
    assert_eq!(commits.len(), 1, "{commits:?}");
    assert_eq!(commits[0].subject, "initial");
    assert_eq!(commits[0].sha.len(), 40);
    assert!(commits[0].sha.chars().all(|c| c.is_ascii_hexdigit()));
    assert_eq!(recent_commits(&dir, 0).unwrap().len(), 1);

    // Worktrees: one listed; builder argv really adds a second.
    let listed = list_worktrees(&dir).unwrap();
    assert_eq!(listed.len(), 1, "{listed:?}");
    assert!(listed[0].branch.is_some(), "{listed:?}");
    let spec = worktree_add_argv(&dir, &wt_dir, "feat/live", Some("HEAD")).unwrap();
    SystemGitRunner.run_checked(&spec).unwrap();
    let listed = list_worktrees(&dir).unwrap();
    assert_eq!(listed.len(), 2, "{listed:?}");
    assert!(
        listed
            .iter()
            .any(|w| w.branch.as_deref() == Some("feat/live")),
        "{listed:?}"
    );

    let _ = std::fs::remove_dir_all(&wt_dir);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn live_not_a_repo_is_classified() {
    if !git_available() {
        return;
    }
    let dir = unique_temp_dir("notrepo");
    std::fs::create_dir_all(&dir).unwrap();
    let err = repo_status(&dir).unwrap_err();
    assert!(matches!(err, GitUtilsError::NotARepo { .. }), "{err:?}");
    let _ = std::fs::remove_dir_all(&dir);
}
