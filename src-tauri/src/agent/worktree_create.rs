//! `code_worktree_create` — P14 worktree creation contract
//! (`docs/decisions/2026-12-06-worktree-creation-contract.md`,
//! ratified by the coordinator when this landed).
//!
//! Invariants from the proposal, enforced host-side:
//! - path fence: name is a single relative segment (no separators,
//!   no `.`/`..`, no leading `-`, no control chars, excluded names
//!   refused); resulting path ≤1024 bytes, depth ≤32; an existing
//!   symlink in the worktrees parent chain is refused.
//! - branch validated by code-vcs `validate_branch_name`;
//!   `baseRef` required, validated, and must resolve to a named
//!   branch or tag commit.
//! - creation only from a **clean** working tree (dirty → refused).
//! - setup copies only the explicit named-file allowlist in
//!   `<root>/.redchats/worktrees.json` (`setupFiles`); glob patterns
//!   and secret-class names (`.env*`, `*.pem`, `*.key`, `id_rsa`,
//!   credentials) are refused before anything is created.
//! - **no setup-command execution**: any other `worktrees.json`
//!   fields are ignored; this command runs only `git worktree add`.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;

use redchats_code_vcs::git::run_checked;
use redchats_code_vcs::pull_request::validate_branch_name;
use redchats_code_vcs::worktrees::validate_base_ref;
use redchats_git_utils::SystemGitRunner;

use super::host::validate_root_dir;

type CmdResult<T> = Result<T, String>;

/// `code_worktree_create` result (`WorktreeCreateResult`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeCreateResult {
    pub path: String,
    pub branch: String,
}

const EXCLUDED_NAMES: [&str; 3] = [".git", "node_modules", "target"];
const MAX_PATH_BYTES: usize = 1024;
const MAX_PATH_DEPTH: usize = 32;

fn validate_worktree_name(name: &str) -> CmdResult<()> {
    let bad = || format!("invalid worktree name: {name:?}");
    if name.is_empty()
        || name.len() > 255
        || name == "."
        || name == ".."
        || name.starts_with('-')
        || name.contains(['/', '\\'])
        || name.chars().any(|c| c.is_control())
        || EXCLUDED_NAMES.contains(&name)
    {
        return Err(bad());
    }
    Ok(())
}

fn is_secret_class(file_name: &str) -> bool {
    let lower = file_name.to_lowercase();
    lower == ".env"
        || lower.starts_with(".env.")
        || lower.ends_with(".pem")
        || lower.ends_with(".key")
        || lower == "id_rsa"
        || lower == "id_ed25519"
        || lower.contains("credential")
}

/// Read `<root>/.redchats/worktrees.json` `setupFiles` allowlist,
/// validating every entry (relative-only, no globs, no traversal,
/// no secret-class names) before anything is created.
fn setup_allowlist(root: &Path) -> CmdResult<Vec<String>> {
    let cfg_path = root.join(".redchats/worktrees.json");
    if !cfg_path.exists() {
        return Ok(Vec::new());
    }
    let text = std::fs::read_to_string(&cfg_path)
        .map_err(|e| format!("worktrees.json unreadable: {e}"))?;
    let value: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| format!("worktrees.json invalid: {e}"))?;
    let Some(files) = value.get("setupFiles") else {
        return Ok(Vec::new());
    };
    let Some(files) = files.as_array() else {
        return Err("worktrees.json setupFiles must be an array of strings".to_owned());
    };
    let mut out = Vec::new();
    for entry in files {
        let Some(rel) = entry.as_str() else {
            return Err("worktrees.json setupFiles must be an array of strings".to_owned());
        };
        validate_setup_rel(rel)?;
        out.push(rel.to_owned());
    }
    Ok(out)
}

fn validate_setup_rel(rel: &str) -> CmdResult<()> {
    let bad = |why: &str| format!("setupFiles entry {rel:?} refused: {why}");
    if rel.is_empty() || rel.len() > MAX_PATH_BYTES {
        return Err(bad("empty or over 1024 bytes"));
    }
    if rel.contains(['*', '?', '[']) {
        return Err(bad("glob patterns are not allowed (name files explicitly)"));
    }
    let path = Path::new(rel);
    if path.is_absolute() {
        return Err(bad("absolute paths are not allowed"));
    }
    if path.components().count() > MAX_PATH_DEPTH {
        return Err(bad("path depth over 32"));
    }
    for component in path.components() {
        use std::path::Component;
        match component {
            Component::Normal(_) => {}
            _ => return Err(bad("parent/root components are not allowed")),
        }
    }
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or_default();
    if is_secret_class(file_name) {
        return Err(bad(
            "secret-class file (remove it from the allowlist; never copy credentials)",
        ));
    }
    Ok(())
}

fn resolve_named_base(root: &Path, base_ref: &str) -> CmdResult<()> {
    validate_base_ref(base_ref).map_err(|e| e.to_string())?;
    for candidate in [
        format!("refs/heads/{base_ref}^{{commit}}"),
        format!("refs/tags/{base_ref}^{{commit}}"),
    ] {
        let ok = Command::new("git")
            .arg("-C")
            .arg(root)
            .args(["rev-parse", "--verify", "--quiet", &candidate])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false);
        if ok {
            return Ok(());
        }
    }
    Err(format!(
        "baseRef must name an existing branch or tag: {base_ref}"
    ))
}

pub(crate) fn worktree_create_inner(
    root: &Path,
    name: &str,
    branch: &str,
    base_ref: &str,
) -> CmdResult<WorktreeCreateResult> {
    let root = validate_root_dir(root)?;
    validate_worktree_name(name)?;
    validate_branch_name(branch).map_err(|e| e.to_string())?;
    if base_ref.trim().is_empty() {
        return Err("baseRef is required".to_owned());
    }
    // Validate setup allowlist BEFORE creating anything, so a
    // refusal leaves no worktree behind (fail-closed).
    let allowlist = setup_allowlist(&root)?;
    let changes = redchats_git_utils::status::repo_status(&root).map_err(|e| e.to_string())?;
    if !changes.is_empty() {
        return Err(format!(
            "dirty workspace: {} uncommitted change(s); commit or stash before creating a worktree",
            changes.len()
        ));
    }
    resolve_named_base(&root, base_ref)?;
    let parent = root
        .parent()
        .ok_or_else(|| "project root has no parent".to_owned())?;
    let root_name = root
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "project".to_owned());
    let worktrees_dir = parent.join(format!("{root_name}-worktrees"));
    let target: PathBuf = worktrees_dir.join(name);
    if target.to_string_lossy().len() > MAX_PATH_BYTES {
        return Err("worktree path over 1024 bytes".to_owned());
    }
    if target.components().count() > MAX_PATH_DEPTH {
        return Err("worktree path depth over 32".to_owned());
    }
    if target.exists() {
        return Err(format!(
            "worktree path already exists: {}",
            target.display()
        ));
    }
    if worktrees_dir.exists() {
        let canonical_parent = parent
            .canonicalize()
            .map_err(|e| format!("worktrees parent unavailable: {e}"))?;
        let canonical_base = worktrees_dir
            .canonicalize()
            .map_err(|e| format!("worktrees dir unavailable: {e}"))?;
        if !canonical_base.starts_with(&canonical_parent) {
            return Err("worktrees dir escapes the project parent (symlink refused)".to_owned());
        }
    }
    let spec = redchats_git_utils::worktrees::worktree_add_argv(
        &root,
        &target,
        branch,
        Some(base_ref),
    )
    .map_err(|e| e.to_string())?;
    run_checked(&SystemGitRunner, &spec).map_err(|e| e.to_string())?;
    // Setup copies: allowlisted named files only, never commands.
    for rel in &allowlist {
        let src = root.join(rel);
        if src.is_file() {
            let dst = target.join(rel);
            if let Some(dst_parent) = dst.parent() {
                let _ = std::fs::create_dir_all(dst_parent);
            }
            std::fs::copy(&src, &dst)
                .map_err(|e| format!("setup copy failed for {rel}: {e}"))?;
        }
    }
    Ok(WorktreeCreateResult {
        path: target.to_string_lossy().into_owned(),
        branch: branch.to_owned(),
    })
}

/// `code_worktree_create {root, name, branch, baseRef}` (P14).
#[tauri::command]
pub fn code_worktree_create(
    root: String,
    name: String,
    branch: String,
    base_ref: String,
) -> CmdResult<WorktreeCreateResult> {
    worktree_create_inner(Path::new(&root), &name, &branch, &base_ref)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp_root(tag: &str) -> PathBuf {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-worktree-create-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("mkdir");
        dir
    }

    fn git(dir: &Path, args: &[&str]) {
        let status = Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(args)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .expect("git must run");
        assert!(status.success(), "git {args:?} failed");
    }

    fn repo_with_commit(tag: &str) -> PathBuf {
        let root = temp_root(tag);
        git(&root, &["init", "-q", "-b", "main"]);
        git(&root, &["config", "user.email", "t@example.com"]);
        git(&root, &["config", "user.name", "T"]);
        std::fs::write(root.join("tracked.txt"), "v1").unwrap();
        std::fs::write(root.join("notes.txt"), "setup-notes").unwrap();
        git(&root, &["add", "-A"]);
        git(&root, &["commit", "-qm", "init"]);
        root
    }

    fn cleanup(root: &Path) {
        // Remove worktrees dir sibling + root.
        if let Some(parent) = root.parent() {
            let base = root
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            let _ = std::fs::remove_dir_all(parent.join(format!("{base}-worktrees")));
        }
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn create_happy_path_copies_allowlist_and_surfaces_in_list() {
        let root = repo_with_commit("happy");
        let cfg_dir = root.join(".redchats");
        std::fs::create_dir_all(&cfg_dir).unwrap();
        std::fs::write(
            cfg_dir.join("worktrees.json"),
            r#"{"setupFiles":["notes.txt"]}"#,
        )
        .unwrap();
        git(&root, &["add", ".redchats/worktrees.json"]);
        git(&root, &["commit", "-qm", "allowlist"]);

        let result = worktree_create_inner(&root, "feat-x", "feat-x", "main").unwrap();
        assert_eq!(result.branch, "feat-x");
        let target = PathBuf::from(&result.path);
        assert!(target.join("tracked.txt").exists());
        assert_eq!(
            std::fs::read_to_string(target.join("notes.txt")).unwrap(),
            "setup-notes"
        );
        assert!(!root.join("feat-x").exists());
        let listed = redchats_git_utils::worktrees::list_worktrees(&root).unwrap();
        assert!(listed.iter().any(|w| w.path == result.path));
        cleanup(&root);
    }

    #[test]
    fn dirty_tree_and_bad_inputs_are_refused_before_creation() {
        let root = repo_with_commit("dirty");
        // Dirty working tree.
        std::fs::write(root.join("tracked.txt"), "modified").unwrap();
        let err = worktree_create_inner(&root, "feat-y", "feat-y", "main").unwrap_err();
        assert!(err.contains("dirty workspace"), "{err}");
        git(&root, &["checkout", "--", "tracked.txt"]);

        // Unknown base ref.
        let err = worktree_create_inner(&root, "feat-y", "feat-y", "no-such-ref").unwrap_err();
        assert!(err.contains("branch or tag"), "{err}");

        // Escaping / invalid names.
        for bad in ["../escape", "a/b", "-dash", "", ".git"] {
            assert!(
                worktree_create_inner(&root, bad, "feat-y", "main").is_err(),
                "name {bad:?} must be refused"
            );
        }
        // Invalid branch.
        assert!(worktree_create_inner(&root, "feat-y", "../evil", "main").is_err());
        cleanup(&root);
    }

    #[test]
    fn secret_class_allowlist_entry_refuses_before_creation() {
        let root = repo_with_commit("secret");
        std::fs::write(root.join(".env"), "TOKEN=1").unwrap();
        let cfg_dir = root.join(".redchats");
        std::fs::create_dir_all(&cfg_dir).unwrap();
        std::fs::write(
            cfg_dir.join("worktrees.json"),
            r#"{"setupFiles":[".env"]}"#,
        )
        .unwrap();
        git(&root, &["add", "-A"]);
        git(&root, &["commit", "-qm", "allowlist-secret"]);

        let err = worktree_create_inner(&root, "feat-z", "feat-z", "main").unwrap_err();
        assert!(err.contains("secret-class"), "{err}");
        let parent = root.parent().unwrap();
        let base = root.file_name().unwrap().to_string_lossy();
        assert!(!parent.join(format!("{base}-worktrees/feat-z")).exists());
        cleanup(&root);
    }
}
