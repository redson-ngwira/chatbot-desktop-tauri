//! Project-root host seams (`code_open_folder`, `code_root`,
//! `code_projects`, `code_reopen_project`, `code_select_project`,
//! `code_forget_project`) plus worktree list/switch
//! (`code_worktrees`, `code_switch_worktree`), which are
//! root-switching seams of the same kind.
//!
//! Wire shapes mirror `bridge/shapes/project.ts` (`ProjectInfo`),
//! `bridge/ports/projects.ts` (args `{account}`, `{account, root}`),
//! and `bridge/shapes/versioning.ts` worktree DTOs (the code-vcs
//! `WorktreeInfo` serializes field-for-field).
//!
//! Project registry: `code_open_folder` success,
//! `code_reopen_project`/`code_select_project`, and a successful
//! `code_switch_worktree` remember the validated root in
//! `AgentState` (most-recent-first, deduped by path, capped),
//! persisted best-effort to `projects.json` beside the session
//! store; `code_root`/`code_projects` report that memory
//! (`None`/empty until something is opened) and
//! `code_forget_project` removes one entry. The frontend workspace
//! store resolves its root from `code_root` first, then passes that
//! root explicitly on other commands; those commands do not consult
//! this registry for it (the folder picker's start dir is an exception).
//! `code_open_folder` runs the same native `rfd` picker seam as
//! the platform `pick_folder` command (`folders.rs`); cancelling
//! yields `Ok(None)`, per the port's `Promise<ProjectInfo | null>`.

use serde::{Deserialize, Serialize};
use std::path::{Component, Path, PathBuf};
use tauri::State;

use super::state::AgentState;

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

/// Maximum remembered project roots (most-recent-first).
pub const MAX_REMEMBERED_PROJECTS: usize = 25;

/// Persist remembered projects best-effort (parent create + write;
/// every failure swallowed, like grants in `state`).
fn persist_projects(state: &AgentState, projects: &[ProjectInfo]) {
    let Some(path) = state.projects_path.as_deref() else {
        return;
    };
    if let Some(parent) = path.parent()
        && !parent.as_os_str().is_empty()
    {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(text) = serde_json::to_string_pretty(projects) {
        let _ = std::fs::write(path, text);
    }
}

/// Remember `info` most-recent-first (deduped by path, capped at
/// [`MAX_REMEMBERED_PROJECTS`]) and persist best-effort.
pub fn record_project(state: &AgentState, info: &ProjectInfo) {
    let snapshot = {
        let Ok(mut projects) = state.projects.lock() else {
            return;
        };
        projects.retain(|existing| existing.path != info.path);
        projects.insert(0, info.clone());
        projects.truncate(MAX_REMEMBERED_PROJECTS);
        projects.clone()
    };
    persist_projects(state, &snapshot);
}

/// Remembered projects, most-recent-first (empty until an open).
pub fn projects_inner(state: &AgentState) -> Vec<ProjectInfo> {
    state
        .projects
        .lock()
        .map(|projects| projects.clone())
        .unwrap_or_default()
}

/// Most-recent remembered root, or `None` when empty.
pub fn root_inner(state: &AgentState) -> Option<String> {
    projects_inner(state).first().map(|info| info.path.clone())
}

/// `code_forget_project` core: validate the root, drop its
/// remembered entry (exact canonical-path match), persist
/// best-effort, and report the remaining projects
/// (most-recent-first). Forgetting an absent but valid root is
/// harmless and returns the current list unchanged. Unlike
/// [`record_project`], a poisoned projects lock is an error
/// (same policy as the `AgentState` lock helpers): the caller
/// must not be told a forget succeeded when it did not run.
pub fn forget_project_inner(
    state: &AgentState,
    root: &Path,
) -> Result<Vec<ProjectInfo>, String> {
    let target = validate_root_dir(root)?.to_string_lossy().into_owned();
    let snapshot = {
        let mut projects = state
            .projects
            .lock()
            .map_err(|error| format!("agent projects lock poisoned: {error}"))?;
        projects.retain(|existing| existing.path != target);
        projects.clone()
    };
    persist_projects(state, &snapshot);
    Ok(snapshot)
}

/// `code_reopen_project`/`code_select_project` core: validate,
/// remember, report.
pub fn reopen_and_record_inner(
    state: &AgentState,
    root: &Path,
) -> Result<ProjectInfo, String> {
    let info = reopen_inner(root)?;
    record_project(state, &info);
    Ok(info)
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
/// A successful switch records the target as the most-recent
/// remembered project, so `code_root` follows worktree switches.
pub fn switch_inner(
    agent: &AgentState,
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
    let run_busy = crate::agent::state::active_run_id(agent)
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
    record_project(agent, &project_info(&canonical));
    Ok(WorktreeSwitchResult {
        path: guarded,
        root: canonical.to_string_lossy().into_owned(),
    })
}

/// `code_root`: the most-recent remembered root, or `None` when
/// nothing has been opened/reopened yet this profile.
#[tauri::command]
pub fn code_root(
    agent: State<'_, AgentState>,
    account: String,
) -> Result<Option<String>, String> {
    require_account(&account)?;
    Ok(root_inner(agent.inner()))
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

/// `code_projects`: remembered roots, most-recent-first (empty
/// until a folder is opened or reopened; never fabricated entries).
#[tauri::command]
pub fn code_projects(
    agent: State<'_, AgentState>,
    account: String,
) -> Result<Vec<ProjectInfo>, String> {
    require_account(&account)?;
    Ok(projects_inner(agent.inner()))
}

/// `code_reopen_project`: revalidate a root, remember it as the
/// most-recent project, and report it.
#[tauri::command]
pub fn code_reopen_project(
    agent: State<'_, AgentState>,
    account: String,
    root: String,
) -> Result<ProjectInfo, String> {
    require_account(&account)?;
    reopen_and_record_inner(agent.inner(), Path::new(&root))
}

/// `code_select_project`: validate a root and make it the
/// most-recent (current) remembered project; reports it. Same
/// core as `code_reopen_project` (the frontend's explicit
/// "make current" verb).
#[tauri::command]
pub fn code_select_project(
    agent: State<'_, AgentState>,
    account: String,
    root: String,
) -> Result<ProjectInfo, String> {
    require_account(&account)?;
    reopen_and_record_inner(agent.inner(), Path::new(&root))
}

/// `code_forget_project`: forget a remembered root (it must
/// still exist to validate); returns the remaining remembered
/// projects, most-recent-first.
#[tauri::command]
pub fn code_forget_project(
    agent: State<'_, AgentState>,
    account: String,
    root: String,
) -> Result<Vec<ProjectInfo>, String> {
    require_account(&account)?;
    forget_project_inner(agent.inner(), Path::new(&root))
}

/// Start directory for the native pickers: the most-recent
/// remembered project root, when it still exists as a directory.
/// Without it the portal chooser opens on "Recent"/home, so picking
/// a sibling of the current project starts with a hunt (observed
/// in GUI drives). A stale root is dropped, never handed to `rfd`
/// (a nonexistent `current_folder` makes the portal request fail).
pub(super) fn picker_start_dir(agent: &AgentState) -> Option<PathBuf> {
    root_inner(agent)
        .map(PathBuf::from)
        .filter(|path| path.is_dir())
}

/// `code_open_folder`: native folder picker (same `rfd` seam as
/// `folders::pick_folder`); cancel yields `Ok(None)`. A successful
/// pick is remembered as the most-recent project.
///
/// The dialog is parented to the main window (`set_parent`): on
/// Linux the `rfd` default backend is the XDG portal, which uses
/// the parent window identifier to raise/transient the chooser
/// above the app. Without it the chooser can open behind the main
/// window and never take keyboard focus. NOTE: parenting only
/// works when the portal backend renders on the app's own display
/// (same session bus); under a bare Xvfb whose app inherited a
/// foreign `DBUS_SESSION_BUS_ADDRESS`, the portal dialog renders
/// on the bus owner's display instead (GUI-drive evidence
/// 2026-12-09: the 234x47 window seen on :99 was the button
/// tooltip, the real chooser was on :0). That mismatch is a
/// harness artefact, not fixable from here — rfd's zenity fallback
/// ignores parent/title/directory entirely (rfd 0.15.4).
#[tauri::command]
pub async fn code_open_folder(
    window: tauri::WebviewWindow,
    agent: State<'_, AgentState>,
    account: String,
) -> Result<Option<ProjectInfo>, String> {
    require_account(&account)?;
    let mut dialog = rfd::AsyncFileDialog::new()
        .set_title("Choose a project source folder")
        .set_parent(&window);
    if let Some(start) = picker_start_dir(agent.inner()) {
        dialog = dialog.set_directory(start);
    }
    let picked = dialog.pick_folder().await;
    let Some(handle) = picked else {
        return Ok(None);
    };
    Ok(Some(reopen_and_record_inner(
        agent.inner(),
        handle.path(),
    )?))
}

/// `code_open_file`: native single-file picker for FilesPane's
/// "Browse Files" (same parented `rfd` seam as `code_open_folder`).
/// Returns the absolute picked path, or `None` on cancel. The
/// caller (pane) is responsible for fencing it under the selected
/// workspace root before opening.
#[tauri::command]
pub async fn code_open_file(
    window: tauri::WebviewWindow,
    agent: State<'_, AgentState>,
) -> Result<Option<String>, String> {
    let mut dialog = rfd::AsyncFileDialog::new()
        .set_title("Choose a file to open")
        .set_parent(&window);
    if let Some(start) = picker_start_dir(agent.inner()) {
        dialog = dialog.set_directory(start);
    }
    let picked = dialog.pick_file().await;
    Ok(picked.map(|handle| handle.path().to_string_lossy().to_string()))
}

/// `code_worktrees` command (no additive per-entry delegation run
/// fields ride the response in this slice).
#[tauri::command]
pub fn code_worktrees(
    root: String,
) -> Result<Vec<redchats_code_vcs::worktrees::WorktreeInfo>, String> {
    worktrees_inner(Path::new(&root))
}

/// `code_switch_worktree` command. `editorDirty` comes from the
/// bridge editor state (the host cannot see unsaved buffers). The
/// additive `runId` arg is accepted and unused: the busy guard reads
/// the host's latest active run (`active_run_id`), not a per-run record.
#[tauri::command]
pub fn code_switch_worktree(
    agent: State<'_, AgentState>,
    root: String,
    target: String,
    editor_dirty: Option<bool>,
    run_id: Option<String>,
) -> Result<WorktreeSwitchResult, String> {
    let _ = run_id;
    switch_inner(agent.inner(), Path::new(&root), &target, editor_dirty.unwrap_or(false))
}
#[cfg(test)]
mod tests;
