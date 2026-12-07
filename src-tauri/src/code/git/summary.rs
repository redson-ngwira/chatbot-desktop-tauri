//! Git status summary assembly (RP-D1): every helper stays well
//! under the 100-line clippy gate. Status rows come from
//! `status --porcelain=v1 -z` (crate parser), counts merge from
//! staged+unstaged `diff --numstat -z` by path — binary rows carry
//! both counts `None`, and a binary side makes the merged counts
//! binary too (never an invented total).

use super::super::protocol::GitSummary;
use super::{run_bytes, run_ok};
use redchats_code_vcs::git::{GitFileChange, NumstatEntry};
use redchats_code_vcs::{CommandSpec, parse_branch_header};
use std::collections::HashMap;
use std::path::Path;

/// Worktree probe: `rev-parse --is-inside-work-tree` == true.
pub fn probe_worktree(root: &Path) -> bool {
    let spec = CommandSpec::git(
        root,
        vec![
            "-C".into(),
            root.to_string_lossy().into_owned(),
            "rev-parse".into(),
            "--is-inside-work-tree".into(),
        ],
    );
    match run_ok(&spec) {
        Ok(out) => out.stdout.trim() == "true",
        Err(_) => false,
    }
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

/// Status rows via byte-exact `-z` plumbing (crate parser).
pub fn status_rows(root: &Path) -> Result<Vec<GitFileChange>, String> {
    let spec = redchats_code_vcs::git::status_argv(root);
    let (ok, stdout, stderr) = run_bytes(&spec)?;
    if !ok {
        return Err(format!(
            "git status failed: {}",
            String::from_utf8_lossy(&stderr)
                .chars()
                .take(512)
                .collect::<String>()
                .trim()
        ));
    }
    redchats_code_vcs::parse_porcelain_z(&stdout).map_err(|e| e.to_string())
}

/// One numstat side (staged or unstaged), keyed by path.
pub fn numstat_map(root: &Path, staged: bool) -> Result<HashMap<String, NumstatEntry>, String> {
    let spec = redchats_code_vcs::git::numstat_argv(root, staged);
    let (ok, stdout, stderr) = run_bytes(&spec)?;
    if !ok {
        return Err(format!(
            "git diff --numstat failed: {}",
            String::from_utf8_lossy(&stderr)
                .chars()
                .take(512)
                .collect::<String>()
                .trim()
        ));
    }
    let entries = redchats_code_vcs::git::parse_numstat_z(&stdout).map_err(|e| e.to_string())?;
    Ok(entries.into_iter().map(|e| (e.path.clone(), e)).collect())
}

/// Merge one path's staged+unstaged counts. Both-`None` (either
/// side binary) stays binary; otherwise counts sum.
pub fn merge_counts(
    staged: Option<&NumstatEntry>,
    unstaged: Option<&NumstatEntry>,
) -> (Option<u64>, Option<u64>) {
    let binary = |e: &NumstatEntry| e.added.is_none() && e.deleted.is_none();
    if staged.is_some_and(binary) || unstaged.is_some_and(binary) {
        return (None, None);
    }
    let sum = |get: fn(&NumstatEntry) -> Option<u64>| -> Option<u64> {
        match (staged.and_then(get), unstaged.and_then(get)) {
            (Some(a), Some(b)) => Some(a + b),
            (Some(a), None) => Some(a),
            (None, Some(b)) => Some(b),
            (None, None) => None,
        }
    };
    (sum(|e| e.added), sum(|e| e.deleted))
}

/// Apply merged numstat counts onto status rows by path.
pub fn apply_numstat(
    changes: &mut [GitFileChange],
    staged: &HashMap<String, NumstatEntry>,
    unstaged: &HashMap<String, NumstatEntry>,
) {
    for change in changes.iter_mut() {
        // Renames: numstat keys the destination path (crate rule).
        let (added, deleted) = merge_counts(staged.get(&change.path), unstaged.get(&change.path));
        change.added = added;
        change.deleted = deleted;
    }
}

struct Counts {
    staged: usize,
    unstaged: usize,
    untracked: usize,
    conflicted: usize,
    binary: usize,
    added: Option<u64>,
    deleted: Option<u64>,
}

/// Count assembly over merged rows (XY literal semantics, crate).
fn assemble_counts(changes: &[GitFileChange]) -> Counts {
    let mut c = Counts {
        staged: 0,
        unstaged: 0,
        untracked: 0,
        conflicted: 0,
        binary: 0,
        added: Some(0),
        deleted: Some(0),
    };
    for change in changes {
        if change.index != ' ' && change.index != '?' {
            c.staged += 1;
        }
        if change.worktree != ' ' && change.worktree != '?' {
            c.unstaged += 1;
        }
        if change.kind == "untracked" {
            c.untracked += 1;
        }
        if change.kind == "conflicted" {
            c.conflicted += 1;
        }
        // Untracked files never appear in `diff --numstat`, so their
        // missing counts are absence, not binary evidence.
        let counted_binary =
            change.added.is_none() && change.deleted.is_none() && change.kind != "untracked";
        if counted_binary {
            c.binary += 1;
            c.added = None;
            c.deleted = None;
        } else if change.kind != "untracked" {
            if let (Some(total), Some(added)) = (c.added, change.added) {
                c.added = Some(total + added);
            }
            if let (Some(total), Some(deleted)) = (c.deleted, change.deleted) {
                c.deleted = Some(total + deleted);
            }
        }
    }
    c
}

/// Branch/upstream/ahead/behind from `status --branch --porcelain`.
fn branch_info(root: &Path) -> Option<redchats_code_vcs::pull_request::BranchInfo> {
    let spec = CommandSpec::git(
        root,
        vec![
            "-C".into(),
            root.to_string_lossy().into_owned(),
            "status".into(),
            "--branch".into(),
            "--porcelain".into(),
        ],
    );
    let out = run_ok(&spec).ok()?;
    parse_branch_header(&out.stdout).ok()
}

/// Relative paths with working-tree changes (check snapshot set).
pub fn changed_paths(root: &Path) -> Result<Vec<String>, String> {
    if !probe_worktree(root) {
        return Ok(Vec::new());
    }
    Ok(status_rows(root)?.into_iter().map(|c| c.path).collect())
}

/// Assemble the full summary for one root (non-repo = empty summary,
/// an honest UI state rather than an error).
pub fn status_at(root: &Path) -> Result<GitSummary, String> {
    let root = super::super::projects::validate_root_dir(root)?;
    if !probe_worktree(&root) {
        return Ok(empty_summary());
    }
    let mut changes = status_rows(&root)?;
    let staged = numstat_map(&root, true).unwrap_or_default();
    let unstaged = numstat_map(&root, false).unwrap_or_default();
    apply_numstat(&mut changes, &staged, &unstaged);
    let branch = branch_info(&root);
    let counts = assemble_counts(&changes);
    Ok(GitSummary {
        is_repo: true,
        branch: branch.as_ref().and_then(|b| b.branch.clone()),
        upstream: branch.as_ref().and_then(|b| b.upstream.clone()),
        ahead: branch.as_ref().and_then(|b| b.ahead),
        behind: branch.as_ref().and_then(|b| b.behind),
        detached: branch.as_ref().is_some_and(|b| b.detached),
        changes,
        staged_count: counts.staged,
        unstaged_count: counts.unstaged,
        untracked_count: counts.untracked,
        conflicted_count: counts.conflicted,
        binary_count: counts.binary,
        added_lines: counts.added,
        deleted_lines: counts.deleted,
    })
}

/// `code_git_status` command.
#[tauri::command]
pub fn code_git_status(root: String) -> Result<GitSummary, String> {
    status_at(Path::new(&root))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn change(path: &str, kind: &str, added: Option<u64>, deleted: Option<u64>) -> GitFileChange {
        GitFileChange {
            path: path.into(),
            orig_path: None,
            index: ' ',
            worktree: 'M',
            kind: kind.into(),
            added,
            deleted,
        }
    }

    #[test]
    fn merge_counts_binary_wins_and_sides_sum() {
        let staged = NumstatEntry {
            path: "a".into(),
            added: Some(2),
            deleted: Some(1),
        };
        let unstaged = NumstatEntry {
            path: "a".into(),
            added: Some(3),
            deleted: Some(4),
        };
        assert_eq!(
            merge_counts(Some(&staged), Some(&unstaged)),
            (Some(5), Some(5))
        );
        assert_eq!(merge_counts(Some(&staged), None), (Some(2), Some(1)));
        let binary = NumstatEntry {
            path: "a".into(),
            added: None,
            deleted: None,
        };
        assert_eq!(merge_counts(Some(&binary), Some(&unstaged)), (None, None));
        assert_eq!(merge_counts(Some(&binary), None), (None, None));
    }

    #[test]
    fn apply_numstat_merges_by_path_and_counts_stay_honest() {
        let mut changes = vec![
            change("a.rs", "modified", None, None),
            change("bin.dat", "modified", None, None),
            change("new.txt", "untracked", None, None),
        ];
        changes[2].index = '?';
        changes[2].worktree = '?';
        let staged: HashMap<String, NumstatEntry> = [(
            "a.rs".to_string(),
            NumstatEntry {
                path: "a.rs".into(),
                added: Some(10),
                deleted: Some(2),
            },
        )]
        .into_iter()
        .collect();
        let unstaged: HashMap<String, NumstatEntry> = [
            (
                "a.rs".to_string(),
                NumstatEntry {
                    path: "a.rs".into(),
                    added: Some(1),
                    deleted: Some(1),
                },
            ),
            (
                "bin.dat".to_string(),
                NumstatEntry {
                    path: "bin.dat".into(),
                    added: None,
                    deleted: None,
                },
            ),
        ]
        .into_iter()
        .collect();
        apply_numstat(&mut changes, &staged, &unstaged);
        assert_eq!((changes[0].added, changes[0].deleted), (Some(11), Some(3)));
        assert_eq!((changes[1].added, changes[2].added), (None, None));
        let counts = assemble_counts(&changes);
        assert_eq!(counts.binary, 1);
        assert_eq!(counts.added, None, "binary present: no invented total");
        assert_eq!(counts.untracked, 1);
        assert_eq!(counts.unstaged, 2);
    }

    #[test]
    fn non_repo_root_is_empty_summary_not_error() {
        let dir = std::env::temp_dir().join(format!("redchats-git-norepo-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let summary = status_at(&dir).unwrap();
        assert!(!summary.is_repo);
        assert!(summary.changes.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
