mod policy;

use std::{
    collections::HashSet,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
};

use serde::{Deserialize, Serialize};
use tauri::State;

use super::{state::CodeStore, tools::Tool};
pub(super) use policy::ToolKind;
pub(crate) use policy::{Decision, Permissions};

const CALL_LIMIT: usize = 320;

#[derive(Deserialize, Eq, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RunKey {
    id: String,
    task_id: String,
}

impl RunKey {
    fn valid(&self) -> bool {
        let valid_id = |id: &str| {
            id.len() == 36
                && id
                    .bytes()
                    .all(|byte| byte.is_ascii_hexdigit() || byte == b'-')
        };
        valid_id(&self.id) && valid_id(&self.task_id)
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BeginRun {
    key: RunKey,
    account_id: String,
    project_root: String,
    permissions: Permissions,
    #[serde(default)]
    mode: policy::AgentMode,
}

#[derive(Deserialize)]
pub struct ModelCall {
    id: String,
    name: String,
    arguments: String,
}

struct Pending {
    ticket: usize,
    tool: Tool,
    needs_approval: bool,
}

pub(crate) struct Run {
    key: RunKey,
    permissions: Permissions,
    mode: policy::AgentMode,
    pending: Option<Pending>,
    executing: bool,
    stopped: Arc<AtomicBool>,
    seen: HashSet<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Prepared {
    ticket: usize,
    needs_approval: bool,
}

#[derive(Serialize)]
pub struct ToolResult {
    text: String,
    failed: bool,
    permissions: Permissions,
}

fn available<'a>(run: &'a mut Option<Run>, key: &RunKey) -> Result<&'a mut Run, String> {
    run.as_mut()
        .filter(|active| active.key == *key && !active.stopped.load(Ordering::Acquire))
        .ok_or_else(|| "This coding run is no longer active.".into())
}

#[tauri::command]
pub async fn code_begin_run(state: State<'_, CodeStore>, request: BeginRun) -> Result<(), String> {
    if !request.key.valid() {
        return Err("Invalid coding task or run identifier.".into());
    }
    let mut state = state.lock().await;
    if state.active_run.is_some() {
        return Err("Wait for the current coding run to stop.".into());
    }
    let root = state
        .selected_root(&request.account_id)
        .ok_or("Open a folder in the current Code profile before sending a task.")?;
    if root.to_string_lossy() != request.project_root {
        return Err("The selected project folder changed. Reopen your coding task.".into());
    }
    state.active_run = Some(Run {
        key: request.key,
        permissions: request.permissions,
        mode: request.mode,
        pending: None,
        executing: false,
        stopped: Arc::new(AtomicBool::new(false)),
        seen: HashSet::new(),
    });
    Ok(())
}

#[tauri::command]
pub async fn code_prepare_tool(
    state: State<'_, CodeStore>,
    key: RunKey,
    call: ModelCall,
) -> Result<Prepared, String> {
    if call.id.is_empty() || call.id.len() > 200 || call.arguments.len() > 132_000 {
        return Err("The model returned an oversized or invalid tool call.".into());
    }
    let tool = Tool::parse(&call.name, &call.arguments)?;
    let mut state = state.lock().await;
    let run = available(&mut state.active_run, &key)?;
    if run.pending.is_some() || run.executing {
        return Err("The previous tool still has to finish.".into());
    }
    if run.seen.len() >= CALL_LIMIT || !run.seen.insert(call.id.clone()) {
        return Err("The run exceeded its tool limit or repeated a tool call.".into());
    }
    if !run.mode.allows(tool.kind()) {
        return Err("This action is disabled in Ask and Plan. Use Build to edit files or run project commands.".into());
    }
    let ticket = run.seen.len();
    let needs_approval = !run.permissions.allows(tool.kind());
    run.pending = Some(Pending {
        ticket,
        tool,
        needs_approval,
    });
    Ok(Prepared {
        ticket,
        needs_approval,
    })
}

#[tauri::command]
pub async fn code_execute_tool(
    webview: tauri::Webview,
    state: State<'_, CodeStore>,
    key: RunKey,
    ticket: usize,
    decision: Decision,
    reason: String,
    output: Option<tauri::ipc::JavaScriptChannelId>,
) -> Result<ToolResult, String> {
    let (pending, stopped, permissions) = {
        let mut state = state.lock().await;
        let run = available(&mut state.active_run, &key)?;
        let pending = run
            .pending
            .as_ref()
            .filter(|item| item.ticket == ticket)
            .ok_or("This tool request has already been resolved or was replaced.")?;
        if pending.needs_approval && decision == Decision::Automatic {
            return Err("This action requires your approval.".into());
        }
        let pending = run
            .pending
            .take()
            .ok_or("This tool request is unavailable.")?;
        if decision == Decision::Decline {
            let text = if reason.trim().is_empty() {
                "Skipped by user.".into()
            } else {
                reason.chars().take(2000).collect()
            };
            return Ok(ToolResult {
                text,
                failed: true,
                permissions: run.permissions,
            });
        }
        if decision == Decision::Always {
            run.permissions.grant(pending.tool.kind());
        }
        run.executing = true;
        (pending, run.stopped.clone(), run.permissions)
    };
    let result = if stopped.load(Ordering::Acquire) {
        Err("The coding run was stopped.".into())
    } else {
        let output = output.map(|channel| channel.channel_on(webview));
        pending
            .tool
            .execute(&state, &key.task_id, stopped, output)
            .await
    };
    let mut state = state.lock().await;
    if let Some(run) = state.active_run.as_mut().filter(|run| run.key == key) {
        run.executing = false;
        if run.stopped.load(Ordering::Acquire) {
            state.active_run = None;
        }
    }
    Ok(match result {
        Ok(text) => ToolResult {
            text,
            failed: false,
            permissions,
        },
        Err(text) => ToolResult {
            text,
            failed: true,
            permissions,
        },
    })
}

#[tauri::command]
pub async fn code_end_run(state: State<'_, CodeStore>, key: RunKey) -> Result<(), String> {
    let mut state = state.lock().await;
    if let Some(run) = state.active_run.as_mut().filter(|run| run.key == key) {
        run.stopped.store(true, Ordering::Release);
        run.pending = None;
        if !run.executing {
            state.active_run = None;
        }
    }
    Ok(())
}
