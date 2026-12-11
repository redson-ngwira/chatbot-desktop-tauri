//! Repo-picker host seams for the Cursor-style workspace picker:
//! directory picking without side effects (`code_pick_directory`)
//! and new-local-git-repo creation (`code_create_repo`: mkdir +
//! `git init`, then remembered as the most-recent project).

use std::path::{Path, PathBuf};
use std::process::Command;

use tauri::State;

use super::host::{picker_start_dir, reopen_and_record_inner, require_account, validate_root_dir};
use super::state::AgentState;

/// A folder name for a new repo: one path segment, no separators,
/// controls, or dot segments. Returns the trimmed name.
pub fn valid_repo_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("name a folder for the new repo".to_owned());
    }
    if name == "." || name == ".." || name.contains(['/', '\\', '\0']) || name.chars().any(char::is_control) {
        return Err("repo name must be a single folder name (no paths)".to_owned());
    }
    if name.chars().count() > 64 {
        return Err("repo name is too long (64 characters max)".to_owned());
    }
    Ok(name.to_owned())
}

/// Create `parent/<name>` and `git init` it; cleans up on failure.
pub fn create_repo_fs(parent: &Path, name: &str) -> Result<PathBuf, String> {
    let name = valid_repo_name(name)?;
    let parent = validate_root_dir(parent)?;
    let target = parent.join(&name);
    if std::fs::symlink_metadata(&target).is_ok() {
        return Err(format!("folder already exists: {}", target.display()));
    }
    std::fs::create_dir(&target).map_err(|e| format!("cannot create {}: {e}", target.display()))?;
    let cleanup = |target: &Path| {
        let _ = std::fs::remove_dir_all(target);
    };
    let output = match Command::new("git")
        .arg("init").arg("--quiet")
        .current_dir(&target)
        .output()
    {
        Ok(output) => output,
        Err(e) => {
            cleanup(&target);
            return Err(format!("cannot run `git init` (is git installed?): {e}"));
        }
    };
    if !output.status.success() {
        let detail = String::from_utf8_lossy(&output.stderr).trim().to_owned();
        cleanup(&target);
        return Err(if detail.is_empty() {
            "git init failed".to_owned()
        } else {
            format!("git init failed: {detail}")
        });
    }
    Ok(target)
}

/// `code_create_repo` core: create + remember most-recent.
pub fn create_repo_inner(state: &AgentState, parent: &Path, name: &str) -> Result<super::host::ProjectInfo, String> {
    let target = create_repo_fs(parent, name)?;
    reopen_and_record_inner(state, &target)
}

/// `code_pick_directory`: native folder picker with NO side
/// effects (no remember/select); cancel yields `Ok(None)`.
#[tauri::command]
pub async fn code_pick_directory(
    window: tauri::WebviewWindow,
    agent: State<'_, AgentState>,
) -> Result<Option<String>, String> {
    let mut dialog = rfd::AsyncFileDialog::new()
        .set_title("Choose parent folder")
        .set_parent(&window);
    if let Some(start) = picker_start_dir(agent.inner()) {
        dialog = dialog.set_directory(start);
    }
    let picked = dialog.pick_folder().await;
    Ok(picked.map(|handle| handle.path().to_string_lossy().into_owned()))
}

/// `code_create_repo`: create a new local git repo under `parent`
/// and remember it most-recent; reports its `ProjectInfo`.
#[tauri::command]
pub fn code_create_repo(
    agent: State<'_, AgentState>,
    account: String,
    parent: String,
    name: String,
) -> Result<super::host::ProjectInfo, String> {
    require_account(&account)?;
    create_repo_inner(agent.inner(), Path::new(&parent), &name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp(tag: &str) -> PathBuf {
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, Ordering::Relaxed);
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos()).unwrap_or(0);
        let path = std::env::temp_dir().join(format!("redchats-repopicker-{tag}-{}-{nanos}-{n}", std::process::id()));
        std::fs::create_dir_all(&path).expect("temp dir");
        path
    }

    #[test]
    fn repo_name_validation() {
        assert_eq!(valid_repo_name(" my-app ").unwrap(), "my-app");
        assert!(valid_repo_name("").is_err());
        assert!(valid_repo_name("a/b").is_err());
        assert!(valid_repo_name("..").is_err());
        assert!(valid_repo_name(&"x".repeat(65)).is_err());
    }

    #[test]
    fn create_repo_makes_git_repo_and_refuses_existing() {
        let parent = temp("create");
        let created = create_repo_fs(&parent, "demo-app").expect("create repo");
        assert!(created.join(".git").is_dir());
        assert!(create_repo_fs(&parent, "demo-app").is_err());
        assert!(create_repo_fs(&parent, "bad/name").is_err());
        std::fs::remove_dir_all(&parent).ok();
    }
}
