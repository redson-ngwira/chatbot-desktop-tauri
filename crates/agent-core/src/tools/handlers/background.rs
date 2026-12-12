//! Background shell tasks: processes started detached (explicit
//! `background: true` or moved here when a foreground run hits its
//! timeout — the Claude Code / Cursor CLI pattern), with output
//! appended to a log file the model polls via `background_tasks`.
//!
//! The registry lives on [`ToolHandlers`](super::ToolHandlers) behind
//! an `Arc`, so clones (one per turn) share the same tasks. Children
//! are kept here and reaped lazily on status checks.

use std::collections::HashMap;
use std::path::PathBuf;
use std::process::Child;
use std::sync::{Arc, Mutex};

use super::ToolHandlers;

pub(crate) struct BackgroundTask {
    pub(crate) id: String,
    pub(crate) command: String,
    pub(crate) log_path: PathBuf,
    pub(crate) started_unix: u64,
    /// Byte offset already returned by `read` polls.
    pub(crate) offset: usize,
    /// Live child handle; taken (reaped) once it exits.
    pub(crate) child: Option<Child>,
    pub(crate) exit_code: Option<i32>,
}

pub(crate) struct BackgroundState {
    pub(crate) tasks: HashMap<String, BackgroundTask>,
    pub(crate) counter: u64,
}

pub(crate) type BackgroundRegistry = Arc<Mutex<BackgroundState>>;

pub(crate) fn new_registry() -> BackgroundRegistry {
    Arc::new(Mutex::new(BackgroundState {
        tasks: HashMap::new(),
        counter: 0,
    }))
}

/// Bytes returned per `read` poll (larger remainders stay for later polls).
const READ_CAP_BYTES: usize = 32 * 1024;

fn epoch_now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

impl ToolHandlers {
    /// Whether background execution is configured (a log directory
    /// was supplied by the host). Without it, background requests are
    /// refused honestly and foreground timeouts kill as before.
    pub(crate) fn background_enabled(&self) -> bool {
        self.background_dir.is_some()
    }

    pub(crate) fn background_dir(&self) -> Option<&PathBuf> {
        self.background_dir.as_ref()
    }

    /// Mint the next task id (`bg-1`, `bg-2`, …) for this registry.
    pub(crate) fn next_background_id(&self) -> String {
        let Ok(mut state) = self.background_state.lock() else {
            return "bg-0".to_owned();
        };
        state.counter += 1;
        format!("bg-{}", state.counter)
    }

    pub(crate) fn register_background(&self, id: String, child: Child, command: String, log_path: PathBuf) -> String {
        let task = BackgroundTask {
            id: id.clone(),
            command,
            log_path,
            started_unix: epoch_now(),
            offset: 0,
            child: Some(child),
            exit_code: None,
        };
        if let Ok(mut state) = self.background_state.lock() {
            state.tasks.insert(id.clone(), task);
        }
        id
    }

    fn reap(task: &mut BackgroundTask) {
        if task.exit_code.is_some() {
            return;
        }
        if let Some(child) = task.child.as_mut()
            && let Ok(Some(status)) = child.try_wait()
        {
            task.exit_code = Some(status.code().unwrap_or(-1));
            task.child = None;
        }
    }

    fn task_status(task: &BackgroundTask) -> String {
        match task.exit_code {
            Some(code) => format!("finished (exit {code})"),
            None => "running".to_owned(),
        }
    }

    /// The `background_tasks` tool: `list` / `read` (incremental
    /// output since the last read) / `kill` (whole process group).
    pub fn background_tool(&self, action: &str, task_id: Option<&str>) -> Result<String, String> {
        match action {
            "list" => {
                let Ok(mut state) = self.background_state.lock() else {
                    return Err("background task registry unavailable".to_owned());
                };
                if state.tasks.is_empty() {
                    return Ok("no background tasks".to_owned());
                }
                let mut lines: Vec<String> = state
                    .tasks
                    .values_mut()
                    .map(|task| {
                        Self::reap(task);
                        format!(
                            "{} [{}] started={} command={} log={}",
                            task.id,
                            Self::task_status(task),
                            task.started_unix,
                            task.command,
                            task.log_path.display()
                        )
                    })
                    .collect();
                lines.sort();
                Ok(lines.join("\n"))
            }
            "read" => {
                let id = task_id.ok_or("background_tasks read requires \"task_id\"")?;
                let mut state = self
                    .background_state
                    .lock()
                    .map_err(|_| "background task registry unavailable".to_owned())?;
                let task = state
                    .tasks
                    .get_mut(id)
                    .ok_or_else(|| format!("unknown background task: {id}"))?;
                Self::reap(task);
                let status = Self::task_status(task);
                let bytes = std::fs::read(&task.log_path).unwrap_or_default();
                let from = task.offset.min(bytes.len());
                let end = (from + READ_CAP_BYTES).min(bytes.len());
                let text = String::from_utf8_lossy(&bytes[from..end]).into_owned();
                task.offset = end;
                let mut out = format!("[{id} {status}]\n{text}");
                if end < bytes.len() {
                    out.push_str("\n…(more output available; read again)");
                }
                Ok(out)
            }
            "kill" => {
                let id = task_id.ok_or("background_tasks kill requires \"task_id\"")?;
                let mut state = self
                    .background_state
                    .lock()
                    .map_err(|_| "background task registry unavailable".to_owned())?;
                let task = state
                    .tasks
                    .get_mut(id)
                    .ok_or_else(|| format!("unknown background task: {id}"))?;
                Self::reap(task);
                if task.exit_code.is_some() {
                    return Ok(format!("{id} already finished (exit {})", task.exit_code.unwrap()));
                }
                let pid = task.child.as_ref().map(|child| child.id()).unwrap_or(0);
                redchats_linux_sandbox::kill_process_group(pid);
                // Reap briefly so status settles before replying.
                if let Some(child) = task.child.as_mut() {
                    for _ in 0..40 {
                        match child.try_wait() {
                            Ok(Some(status)) => {
                                task.exit_code = Some(status.code().unwrap_or(-1));
                                break;
                            }
                            Ok(None) => std::thread::sleep(std::time::Duration::from_millis(25)),
                            Err(_) => break,
                        }
                    }
                }
                task.child = None;
                if task.exit_code.is_none() {
                    task.exit_code = Some(-1);
                }
                Ok(format!("killed {id} (pid {pid})"))
            }
            other => Err(format!(
                "background_tasks action must be list, read, or kill (got {other:?})"
            )),
        }
    }
}
