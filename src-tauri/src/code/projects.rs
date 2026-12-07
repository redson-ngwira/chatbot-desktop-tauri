//! Project open/root/list/reopen adapters (RP-F7 project lock state).
//! Native picking reuses the existing `rfd` seam (same dialog as the
//! platform `pick_folder`); roots are canonicalised and must be
//! existing directories before any state records them.

use super::protocol::ProjectInfo;
use super::state::CodeState;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, State};

/// Validate a project root: exists, is a directory, canonical form.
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

/// Account is required (journal scoping + profile identity); the raw
/// id is used only inside Rust scoping, never persisted by this file.
pub fn require_account(account: &str) -> Result<(), String> {
    if account.trim().is_empty() {
        return Err("account is required".to_owned());
    }
    Ok(())
}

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

/// Pure reopen core: validate, remember, report.
pub fn reopen_at(state: &CodeState, root: &Path) -> Result<ProjectInfo, String> {
    let canonical = validate_root_dir(root)?;
    state.remember_project(&canonical);
    Ok(project_info(&canonical))
}

/// Pick a project folder natively, remember it, and return it.
/// Cancel returns `Ok(None)` (the typed `FolderResult` seam is the
/// F22 RP-U24 leg and does not change this pin now).
#[tauri::command]
pub async fn code_open_folder(
    app: AppHandle,
    state: State<'_, CodeState>,
    account: String,
) -> Result<Option<ProjectInfo>, String> {
    require_account(&account)?;
    let picked = rfd::AsyncFileDialog::new()
        .set_title("Choose a project source folder")
        .pick_folder()
        .await;
    let Some(handle) = picked else {
        return Ok(None);
    };
    let canonical = validate_root_dir(handle.path())?;
    state.remember_project(&canonical);
    // Watcher lifecycle follows the current root; failure never
    // blocks the open (explicit lists still refresh the tree).
    let _ = super::host::watcher::attach(&state, app, &canonical);
    Ok(Some(project_info(&canonical)))
}

/// Current project root for the main surface, if any.
#[tauri::command]
pub fn code_root(state: State<'_, CodeState>, account: String) -> Result<Option<String>, String> {
    require_account(&account)?;
    Ok(state
        .current_root()
        .map(|p| p.to_string_lossy().into_owned()))
}

/// Remembered project roots for this surface, in open order.
#[tauri::command]
pub fn code_projects(
    state: State<'_, CodeState>,
    account: String,
) -> Result<Vec<ProjectInfo>, String> {
    require_account(&account)?;
    Ok(state.projects().iter().map(|p| project_info(p)).collect())
}

/// Revalidate and re-select a previously known root (no picker).
#[tauri::command]
pub fn code_reopen_project(
    app: AppHandle,
    state: State<'_, CodeState>,
    account: String,
    root: String,
) -> Result<ProjectInfo, String> {
    require_account(&account)?;
    let info = reopen_at(&state, Path::new(&root))?;
    let _ = super::host::watcher::attach(&state, app, Path::new(&info.path));
    Ok(info)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn reopen_validates_remembers_and_reports() {
        let dir =
            std::env::temp_dir().join(format!("redchats-projects-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("myproj")).unwrap();
        let state = CodeState::new();
        let root = dir.join("myproj");
        let info = reopen_at(&state, &root).unwrap();
        assert_eq!(info.name, "myproj");
        assert!(require_account("").is_err());
        assert!(reopen_at(&state, Path::new("/definitely/missing/redchats")).is_err());
        let file = dir.join("a.txt");
        fs::write(&file, "x").unwrap();
        assert!(reopen_at(&state, &file).is_err(), "a file is not a root");
        let _ = fs::remove_dir_all(&dir);
    }
}
