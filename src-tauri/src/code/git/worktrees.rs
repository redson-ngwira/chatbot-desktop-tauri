//! Worktree list/switch adapters (RP-D4). Switch is guarded by the
//! crate `guard_switch` (busy/dirty/prunable/bare refusals), then the
//! host changes the current root. Creation is **not** registered:
//! worktree-create exists only on P14 ratification (RP-D7).

use super::super::projects::validate_root_dir;
use super::super::protocol::WorktreeInfo;
use super::super::protocol::WorktreeSwitchResult;
use super::super::state::CodeState;
use super::run_ok;
use super::summary;
use redchats_code_vcs::worktrees::worktree_list_argv;
use redchats_code_vcs::{guard_switch, parse_worktree_list};
use std::path::Path;
use tauri::State;

/// List worktrees for a repo root (crate porcelain parser).
pub fn list_at(root: &Path) -> Result<Vec<WorktreeInfo>, String> {
    let root = validate_root_dir(root)?;
    let spec = worktree_list_argv(&root);
    let out = run_ok(&spec)?;
    parse_worktree_list(&out.stdout).map_err(|e| e.to_string())
}

/// Target-dirty probe for the switch guard: any status row in the
/// target means dirty; probe failure is dirty (fail-closed).
fn target_is_dirty(target: &Path) -> bool {
    match summary::status_rows(target) {
        Ok(rows) => !rows.is_empty(),
        Err(_) => true,
    }
}

/// Guarded switch core: list, guard (run-busy from host state,
/// editor-dirty supplied by the bridge, target-dirty probed), then
/// record the new current root.
pub fn switch_at(
    state: &CodeState,
    root: &Path,
    target: &str,
    editor_dirty: bool,
) -> Result<WorktreeSwitchResult, String> {
    let root = validate_root_dir(root)?;
    let entries = list_at(&root)?;
    let target_path = entries
        .iter()
        .find(|e| e.path == target)
        .map(|e| Path::new(&e.path).to_path_buf());
    let target_dirty = match &target_path {
        Some(p) => target_is_dirty(p),
        None => false, // guard_switch names the unknown worktree first
    };
    let guarded = guard_switch(
        &entries,
        target,
        &root,
        state.has_active_run(),
        editor_dirty,
        target_dirty,
    )
    .map_err(|e| e.to_string())?;
    let canonical = validate_root_dir(Path::new(&guarded))?;
    state.set_current_root(&canonical);
    Ok(WorktreeSwitchResult {
        path: guarded,
        root: canonical.to_string_lossy().into_owned(),
    })
}

/// `code_worktrees` command.
#[tauri::command]
pub fn code_worktrees(root: String) -> Result<Vec<WorktreeInfo>, String> {
    list_at(Path::new(&root))
}

/// `code_switch_worktree` command. `editorDirty` comes from the
/// bridge editor state (the host cannot see unsaved buffers).
#[tauri::command]
pub fn code_switch_worktree(
    app: tauri::AppHandle,
    state: State<'_, CodeState>,
    root: String,
    target: String,
    editor_dirty: Option<bool>,
) -> Result<WorktreeSwitchResult, String> {
    let result = switch_at(
        &state,
        Path::new(&root),
        &target,
        editor_dirty.unwrap_or(false),
    )?;
    // The switch changes the current root: re-point the watcher.
    let _ = super::super::host::watcher::attach(&state, app, Path::new(&result.root));
    Ok(result)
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
    fn list_and_guarded_switch_on_a_real_temp_repo() {
        let base =
            std::env::temp_dir().join(format!("redchats-worktrees-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&base);
        let repo = base.join("repo");
        if std::fs::create_dir_all(&repo).is_err() || !git(&repo, &["init", "-q"]) {
            return; // git unavailable in this environment; pure guard tests live in the crate
        }
        git(&repo, &["config", "user.email", "t@example.com"]);
        git(&repo, &["config", "user.name", "T"]);
        std::fs::write(repo.join("a.txt"), "a\n").unwrap();
        git(&repo, &["add", "."]);
        if !git(&repo, &["commit", "-qm", "init"]) {
            return;
        }
        let other = base.join("other");
        let added = git(&repo, &["worktree", "add", "-q", other.to_str().unwrap()]);
        assert!(added, "worktree fixture must be creatable by git itself");
        let listed = list_at(&repo).unwrap();
        assert!(listed.len() >= 2, "main + linked worktree: {listed:?}");
        let state = CodeState::new();
        let target = other.to_string_lossy().into_owned();
        // Editor-dirty refusal is named before any root change.
        assert!(switch_at(&state, &repo, &target, true).is_err());
        assert_eq!(state.current_root(), None);
        let switched = switch_at(&state, &repo, &target, false).unwrap();
        assert_eq!(switched.path, target);
        assert_eq!(
            state
                .current_root()
                .map(|p| p.to_string_lossy().into_owned()),
            Some(switched.root.clone())
        );
        // Switching to the now-current worktree is refused as such
        // (the caller's current root is now the target).
        assert!(switch_at(&state, &other, &target, false).is_err());
        let _ = std::fs::remove_dir_all(&base);
    }
}
