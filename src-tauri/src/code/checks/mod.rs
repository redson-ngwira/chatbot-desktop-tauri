pub(super) mod catalog;
#[cfg(target_os = "linux")]
mod sandbox;
#[cfg(target_os = "linux")]
mod snapshot;

use super::state::CodeStore;
use serde::Deserialize;
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};
use tauri::State;

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ProjectCheck {
    check: catalog::Check,
    directory: String,
    include_proposals: bool,
}

#[tauri::command]
pub async fn code_check_capabilities() -> Vec<catalog::Check> {
    #[cfg(target_os = "linux")]
    {
        return tauri::async_runtime::spawn_blocking(|| {
            const SYSTEM_PATHS: [&str; 4] =
                ["/usr/local/go/bin", "/usr/bin", "/bin", "/usr/local/bin"];
            if !sandbox::available() {
                return vec![];
            }
            catalog::CHECKS
                .into_iter()
                .filter(|check| {
                    SYSTEM_PATHS
                        .iter()
                        .any(|base| std::path::Path::new(base).join(check.program()).is_file())
                })
                .collect()
        })
        .await
        .unwrap_or_default();
    }
    #[cfg(not(target_os = "linux"))]
    Vec::new()
}

#[tauri::command]
pub async fn code_cancel_check(state: State<'_, CodeStore>) -> Result<(), String> {
    let state = state.lock().await;
    if let Some(cancel) = &state.active_check {
        cancel.store(true, Ordering::Relaxed);
    }
    Ok(())
}

pub async fn run(state: State<'_, CodeStore>, request: ProjectCheck) -> Result<String, String> {
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (state, request);
        Err("Isolated project checks require a Linux desktop with Bubblewrap.".into())
    }
    #[cfg(target_os = "linux")]
    {
        use super::{
            changes::proposed_files,
            paths::{resolve, root_of},
        };
        let (root, proposals, cancel) = {
            let mut state = state.lock().await;
            if state.active_check.is_some() {
                return Err("Wait for the current project check to finish.".into());
            }
            let root = root_of(&state)?.to_path_buf();
            if !request.directory.is_empty() && !resolve(&root, &request.directory)?.is_dir() {
                return Err("Select a directory inside the project.".into());
            }
            let proposals = if request.include_proposals {
                proposed_files(&state, &root)?
            } else {
                Vec::new()
            };
            let cancel = Arc::new(AtomicBool::new(false));
            state.active_check = Some(cancel.clone());
            (root, proposals, cancel)
        };
        let result = tauri::async_runtime::spawn_blocking(move || {
            let temp = snapshot::copy_project(&root, &cancel)?;
            for (relative, before, after) in proposals {
                let path = resolve(temp.path(), &relative)?;
                let current = super::paths::snapshot(&path)?;
                if current.as_deref() != before.as_deref().map(str::as_bytes) {
                    return Err(
                        "A proposed edit is stale. Review it before running the check.".into(),
                    );
                }
                super::paths::atomic_write(&path, after.as_bytes())?;
            }
            if let Some(manifest) = request.check.manifest()
                && !temp
                    .path()
                    .join(&request.directory)
                    .join(manifest)
                    .is_file()
            {
                return Err(format!("Choose a directory containing {manifest}."));
            }
            let where_run = if request.directory.is_empty() {
                "project root"
            } else {
                &request.directory
            };
            let mode = if request.include_proposals {
                "snapshot with proposed edits"
            } else {
                "working-file snapshot"
            };
            let label = format!("Checked {where_run} ({mode}).");
            sandbox::run(request.check, temp.path(), &request.directory, &cancel)
                .map(|output| format!("{label}\n{output}"))
                .map_err(|output| format!("{label}\n{output}"))
        })
        .await;
        state.lock().await.active_check = None;
        result.map_err(|error| error.to_string())?
    }
}
