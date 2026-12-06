pub(super) mod catalog;
mod output;
pub use output::CommandOutput;
mod programs;
#[cfg(target_os = "linux")]
mod sandbox;
#[cfg(target_os = "linux")]
mod snapshot;

use super::state::CodeStore;
use serde::{Deserialize, Serialize};
use std::sync::{Arc, atomic::AtomicBool};
use tauri::ipc::Channel;

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ProjectCheck {
    check: catalog::Check,
    #[serde(default)]
    directory: String,
    #[serde(default)]
    include_proposals: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ProjectCommand {
    program: String,
    args: Vec<String>,
    #[serde(default)]
    directory: String,
    #[serde(default)]
    include_proposals: bool,
}

impl ProjectCommand {
    pub(super) fn validate(&self) -> Result<(), String> {
        if !programs::valid(&self.program)
            || self.args.len() > 32
            || self
                .args
                .iter()
                .any(|arg| arg.len() > 1024 || arg.contains('\0'))
            || self.args.iter().map(String::len).sum::<usize>() > 8192
        {
            return Err(
                "Use an executable name or ./project-script with a bounded argument list.".into(),
            );
        }
        if self.directory.len() > 1024 {
            return Err("The project directory is too long.".into());
        }
        Ok(())
    }
}

#[derive(Default, Serialize)]
pub struct Capabilities {
    pub(super) checks: Vec<catalog::Check>,
    pub(super) commands: Vec<&'static str>,
    #[serde(rename = "workspaceCommands")]
    pub(super) workspace_commands: bool,
}

#[tauri::command]
pub async fn code_execution_capabilities() -> Capabilities {
    #[cfg(target_os = "linux")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            if !sandbox::available() {
                return Capabilities::default();
            }
            let workspace_commands = std::path::Path::new("/bin/sh").is_file()
                && programs::installed("cp").is_some()
                && programs::installed("mkdir").is_some();
            let commands = if workspace_commands {
                programs::PROGRAMS
                    .iter()
                    .copied()
                    .filter(|program| programs::installed(program).is_some())
                    .collect()
            } else {
                Vec::new()
            };
            Capabilities {
                checks: catalog::CHECKS
                    .into_iter()
                    .filter(|check| programs::installed(check.program()).is_some())
                    .collect(),
                commands,
                workspace_commands,
            }
        })
        .await
        .unwrap_or_default()
    }
    #[cfg(not(target_os = "linux"))]
    Capabilities::default()
}

pub(super) async fn run(
    state: &CodeStore,
    task_id: &str,
    request: ProjectCheck,
    cancel: Arc<AtomicBool>,
    output: Option<Channel<CommandOutput>>,
) -> Result<String, String> {
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (state, task_id, request, cancel, output);
        Err("Isolated project checks require a Linux desktop with Bubblewrap.".into())
    }
    #[cfg(target_os = "linux")]
    {
        let program = programs::installed(request.check.program())
            .ok_or("The check's toolchain is not installed.")?;
        let args = request
            .check
            .args()
            .iter()
            .map(|arg| (*arg).to_owned())
            .collect();
        run_snapshot(
            state,
            task_id,
            request.directory,
            request.include_proposals,
            sandbox::Invocation {
                program,
                args,
                writable: false,
                manifest: request.check.manifest(),
            },
            cancel,
            output,
        )
        .await
    }
}

pub(super) async fn run_command(
    state: &CodeStore,
    task_id: &str,
    request: ProjectCommand,
    cancel: Arc<AtomicBool>,
    output: Option<Channel<CommandOutput>>,
) -> Result<String, String> {
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (state, task_id, request, cancel, output);
        Err("Isolated project commands require a Linux desktop with Bubblewrap.".into())
    }
    #[cfg(target_os = "linux")]
    {
        let program = if request.program.starts_with("./") {
            std::path::PathBuf::from(request.program)
        } else {
            programs::installed(&request.program).ok_or_else(|| {
                format!(
                    "{} is unavailable on the isolated workspace PATH.",
                    request.program
                )
            })?
        };
        run_snapshot(
            state,
            task_id,
            request.directory,
            request.include_proposals,
            sandbox::Invocation {
                program,
                args: request.args,
                writable: true,
                manifest: None,
            },
            cancel,
            output,
        )
        .await
    }
}

#[cfg(target_os = "linux")]
async fn run_snapshot(
    state: &CodeStore,
    task_id: &str,
    directory: String,
    include_proposals: bool,
    invocation: sandbox::Invocation,
    cancel: Arc<AtomicBool>,
    output: Option<Channel<CommandOutput>>,
) -> Result<String, String> {
    use super::{
        changes::proposed_files,
        paths::{atomic_write, resolve, root_of, snapshot},
    };
    let directory = if directory == "." { String::new() } else { directory };
    let (root, proposals) = {
        let state = state.lock().await;
        let root = root_of(&state)?.to_path_buf();
        if !directory.is_empty() {
            resolve(&root, &directory)?;
        }
        let proposals = if include_proposals {
            proposed_files(&state, &root, task_id)?
        } else {
            Vec::new()
        };
        (root, proposals)
    };
    tauri::async_runtime::spawn_blocking(move || {
        let temp = self::snapshot::copy_project(&root, &cancel)?;
        let proposal_count = proposals.len();
        for (relative, before, after) in proposals {
            let path = resolve(temp.path(), &relative)?;
            if snapshot(&path)?.as_deref() != before.as_deref().map(str::as_bytes) {
                return Err(
                    "A proposed edit is stale. Review it before running the command.".into(),
                );
            }
            atomic_write(&path, after.as_bytes())?;
        }
        if !directory.is_empty() && !resolve(temp.path(), &directory)?.is_dir() {
            return Err("Select a directory available in the project snapshot.".into());
        }
        if let Some(relative) = invocation.program.to_str().and_then(|program| program.strip_prefix("./")) {
            let workdir = if directory.is_empty() { temp.path().to_path_buf() } else { resolve(temp.path(), &directory)? };
            let file = resolve(&workdir, relative)?;
            if !programs::executable(&file) {
                return Err("The project script is missing or lacks execute permission in the snapshot. For a text script, use its interpreter with a relative path argument.".into());
            }
        }
        if let Some(manifest) = invocation.manifest
            && !temp.path().join(&directory).join(manifest).is_file()
        {
            return Err(format!("Choose a directory containing {manifest}."));
        }
        let directory_label = if directory.is_empty() {
            "project root"
        } else {
            &directory
        };
        let source = match (include_proposals, proposal_count) {
            (true, 0) => "working files, no proposals from this task".to_owned(),
            (true, 1) => "with one proposal from this task".to_owned(),
            (true, count) => format!("with {count} proposals from this task"),
            (false, _) => "working files".to_owned(),
        };
        let label = format!("Offline snapshot of {directory_label} ({source}).");
        sandbox::run(invocation, temp.path(), &directory, &cancel, output)
            .map(|output| format!("{label}\n{output}"))
            .map_err(|output| format!("{label}\n{output}"))
    })
    .await
    .map_err(|error| error.to_string())?
}
