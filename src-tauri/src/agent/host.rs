//! Project-root host seams (`code_open_folder`, `code_root`,
//! `code_projects`, `code_reopen_project`) plus worktree
//! list/switch (`code_worktrees`, `code_switch_worktree`), which
//! are root-switching seams of the same kind.
//!
//! Wire shapes mirror `bridge/shapes/project.ts` (`ProjectInfo`),
//! `bridge/ports/projects.ts` (args `{account}`, `{account, root}`),
//! and `bridge/shapes/versioning.ts` worktree DTOs (the code-vcs
//! `WorktreeInfo` serializes field-for-field).
//!
//! Honesty notes for this slice: there is no host-owned project
//! registry yet (`AgentState` carries sessions only), and the
//! frontend passes the selected root explicitly on every other
//! command, so `code_root` reports `None` and `code_projects`
//! reports empty rather than inventing remembered state.
//! `code_reopen_project` validates + reports the root echo.
//! `code_open_folder` runs the same native `rfd` picker seam as
//! the platform `pick_folder` command (`folders.rs`); cancelling
//! yields `Ok(None)`, per the port's `Promise<ProjectInfo | null>`.

use serde::{Deserialize, Serialize};
use std::path::{Component, Path, PathBuf};

/// One opened/remembered project root (`project.ts` `ProjectInfo`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectInfo {
    pub path: String,
    pub name: String,
}

/// Validate a project root: non-empty, exists, is a directory,
/// returned in canonical form. Shared by every agent module that
/// fences filesystem access under a selected root.
pub fn validate_root_dir(path: &Path) -> Result<PathBuf, String> {
    if path.as_os_str().is_empty() {
        return Err("project root is empty".to_owned());
    }
    let canonical = path
        .canonicalize()
        .map_err(|e| format!("project root {} unavailable: {e}", path.display()))?;
    if !canonical.is_dir() {
        return Err(format!(
            "project root {} is not a directory",
            canonical.display()
        ));
    }
    Ok(canonical)
}

/// The bridge always carries an account id (journal scoping +
/// profile identity); the raw id is never persisted by this file.
pub fn require_account(account: &str) -> Result<(), String> {
    if account.trim().is_empty() {
        return Err("account is required".to_owned());
    }
    Ok(())
}

/// `ProjectInfo` for a validated root (leaf name, else full path).
pub fn project_info(path: &Path) -> ProjectInfo {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.to_string_lossy().into_owned());
    ProjectInfo {
        path: path.to_string_lossy().into_owned(),
        name,
    }
}

/// Inner core of `code_reopen_project`: validate, then report.
pub fn reopen_inner(root: &Path) -> Result<ProjectInfo, String> {
    Ok(project_info(&validate_root_dir(root)?))
}

/// `code_switch_worktree` result (`versioning.ts`); `root` is the
/// new current root as validated by the host.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeSwitchResult {
    pub path: String,
    pub root: String,
}

/// `code_worktrees` core (crate porcelain parser via git-utils).
pub fn worktrees_inner(
    root: &Path,
) -> Result<Vec<redchats_code_vcs::worktrees::WorktreeInfo>, String> {
    let root = validate_root_dir(root)?;
    redchats_git_utils::worktrees::list_worktrees(&root).map_err(|e| e.to_string())
}

fn normalize(path: &Path) -> PathBuf {
    path.components()
        .filter(|c| !matches!(c, Component::CurDir))
        .collect()
}

/// `code_switch_worktree` core: crate guard (unknown/already-current/
/// busy/editor-dirty/target-dirty/prunable/bare refusals), then
/// report the validated target as the new root. Run-busy reads the
/// `agent::state` seam; target-dirty probes status (fail-closed).
/// Recording the new current root is frontend state in this slice.
pub fn switch_inner(
    root: &Path,
    target: &str,
    editor_dirty: bool,
) -> Result<WorktreeSwitchResult, String> {
    let root = validate_root_dir(root)?;
    let entries = worktrees_inner(&root)?;
    let wanted = normalize(Path::new(target));
    let target_dirty = match entries
        .iter()
        .find(|e| normalize(Path::new(&e.path)) == wanted)
    {
        Some(entry) => match redchats_git_utils::status::repo_status(Path::new(&entry.path)) {
            Ok(rows) => !rows.is_empty(),
            Err(_) => true,
        },
        None => false, // guard_switch names the unknown worktree first
    };
    let run_busy = crate::agent::state::active_run_id()
        .ok()
        .flatten()
        .is_some();
    let guarded = redchats_code_vcs::guard_switch(
        &entries,
        target,
        &root,
        run_busy,
        editor_dirty,
        target_dirty,
    )
    .map_err(|e| e.to_string())?;
    let canonical = validate_root_dir(Path::new(&guarded))?;
    Ok(WorktreeSwitchResult {
        path: guarded,
        root: canonical.to_string_lossy().into_owned(),
    })
}

/// `code_root`: the host holds no current-root registry in this
/// slice (the frontend owns the selected root), so this honestly
/// reports `None` instead of guessing a root.
#[tauri::command]
pub fn code_root(account: String) -> Result<Option<String>, String> {
    require_account(&account)?;
    Ok(None)
}

/// `agent_current_dir`: process working directory as an absolute
/// scope key for host surfaces that bind by (owner, project)
/// (e.g. the browser preview store). No filesystem access beyond
/// `current_dir` itself.
#[tauri::command]
pub fn agent_current_dir() -> Result<String, String> {
    std::env::current_dir()
        .map(|p| p.to_string_lossy().into_owned())
        .map_err(|e| e.to_string())
}

/// `code_projects`: no remembered-projects registry exists in this
/// slice; returns empty until the host registry lands (never
/// fabricated entries).
#[tauri::command]
pub fn code_projects(account: String) -> Result<Vec<ProjectInfo>, String> {
    require_account(&account)?;
    Ok(Vec::new())
}

/// `code_reopen_project`: revalidate a root and report it. No
/// remembered set is mutated (none exists in this slice); the
/// frontend passes the returned root back on later calls.
#[tauri::command]
pub fn code_reopen_project(account: String, root: String) -> Result<ProjectInfo, String> {
    require_account(&account)?;
    reopen_inner(Path::new(&root))
}

/// `code_open_folder`: native folder picker (same `rfd` seam as
/// `folders::pick_folder`); cancel yields `Ok(None)`.
#[tauri::command]
pub async fn code_open_folder(account: String) -> Result<Option<ProjectInfo>, String> {
    require_account(&account)?;
    let picked = rfd::AsyncFileDialog::new()
        .set_title("Choose a project source folder")
        .pick_folder()
        .await;
    let Some(handle) = picked else {
        return Ok(None);
    };
    Ok(Some(reopen_inner(handle.path())?))
}

/// `code_worktrees` command (additive delegation run fields are
/// absent in this slice: no run registry rides along).
#[tauri::command]
pub fn code_worktrees(
    root: String,
) -> Result<Vec<redchats_code_vcs::worktrees::WorktreeInfo>, String> {
    worktrees_inner(Path::new(&root))
}

/// `code_switch_worktree` command. `editorDirty` comes from the
/// bridge editor state (the host cannot see unsaved buffers);
/// `runId` is the additive delegation arg, accepted and unused
/// here (no per-run worktree records in this slice).
#[tauri::command]
pub fn code_switch_worktree(
    root: String,
    target: String,
    editor_dirty: Option<bool>,
    run_id: Option<String>,
) -> Result<WorktreeSwitchResult, String> {
    let _ = run_id;
    switch_inner(Path::new(&root), &target, editor_dirty.unwrap_or(false))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp_dir(tag: &str) -> PathBuf {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-agent-host-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        fs_remove(&dir);
        std::fs::create_dir_all(&dir).expect("mkdir temp root");
        dir
    }

    fn fs_remove(dir: &Path) {
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn validate_accepts_dir_and_rejects_file_missing_and_empty() {
        let dir = temp_dir("root");
        let file = dir.join("a.txt");
        std::fs::write(&file, "x").expect("write");
        assert!(validate_root_dir(&dir).is_ok());
        assert!(validate_root_dir(&file).is_err(), "a file is not a root");
        assert!(validate_root_dir(&dir.join("missing")).is_err());
        assert!(validate_root_dir(Path::new("")).is_err());
        fs_remove(&dir);
    }

    #[test]
    fn reopen_reports_leaf_name_and_canonical_path() {
        let base = temp_dir("reopen");
        let root = base.join("myproj");
        std::fs::create_dir_all(&root).expect("mkdir proj");
        let info = reopen_inner(&root).expect("reopen");
        assert_eq!(info.name, "myproj");
        assert!(
            Path::new(&info.path).is_absolute(),
            "canonical root is absolute: {}",
            info.path
        );
        assert!(reopen_inner(Path::new("/definitely/missing/redchats")).is_err());
        fs_remove(&base);
    }

    #[test]
    fn account_required_and_empty_registry_facts_hold() {
        assert!(require_account("").is_err());
        assert!(require_account("  ").is_err());
        assert!(require_account("acct").is_ok());
        assert_eq!(code_root("acct".to_owned()).expect("root"), None);
        assert!(
            code_projects("acct".to_owned())
                .expect("projects")
                .is_empty()
        );
        assert!(code_root("".to_owned()).is_err());
    }

    #[test]
    fn worktree_list_and_guarded_switch_on_temp_repo() {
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
        let base = temp_dir("wt");
        let repo = base.join("repo");
        if std::fs::create_dir_all(&repo).is_err() || !git(&repo, &["init", "-q"]) {
            return; // git unavailable here; pure guard tests live in the crate
        }
        git(&repo, &["config", "user.email", "t@example.com"]);
        git(&repo, &["config", "user.name", "T"]);
        std::fs::write(repo.join("a.txt"), "a\n").expect("write a");
        git(&repo, &["add", "."]);
        git(&repo, &["commit", "-qm", "init"]);
        let other = base.join("other");
        let listed = worktrees_inner(&repo).expect("list worktrees");
        assert!(!listed.is_empty());
        let target = listed[0].path.clone();
        assert!(
            switch_inner(&repo, &target, true).is_err(),
            "editor-dirty switch refused before any root change"
        );
        assert!(
            switch_inner(&repo, "/definitely/not/a/worktree", false).is_err(),
            "unknown worktree refused"
        );
        if git(&repo, &["worktree", "add", "-q", &other.to_string_lossy()]) {
            let switched =
                switch_inner(&repo, &other.to_string_lossy(), false).expect("clean switch");
            assert_eq!(switched.path, other.to_string_lossy().into_owned());
            assert!(Path::new(&switched.root).is_dir());
        }
        fs_remove(&base);
    }

    #[test]
    fn project_info_wire_shape_is_camel_case() {
        let info = project_info(Path::new("/x/y/proj"));
        let json = serde_json::to_string(&info).expect("serialize");
        assert!(json.contains("\"path\":\"/x/y/proj\""), "{json}");
        assert!(json.contains("\"name\":\"proj\""), "{json}");
    }
}
