//! Tauri command wrappers over the run/ticket lifecycle in this module.

use super::super::checks;
use super::super::protocol::{
    BeginRunRequest, BeginRunResult, ChildDescriptorDto, Decision, EndRunResult,
    ExecutionCapabilities, PrepareResult, ToolResult,
};
use super::super::state::CodeState;
use super::runs::{begin_at, begin_delegated_at, capabilities_at, end_at};
use super::tickets::{execute_at, prepare_at};
use super::tools;
use redchats_code_core::policy::{AgentMode, Permissions};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, State};

fn journal_and_catalog(
    app: &AppHandle,
    state: &CodeState,
) -> Result<(PathBuf, checks::programs::Catalog), String> {
    let dir = state.journal_dir(app)?;
    Ok((dir.clone(), tools::load_catalog(&dir)?))
}

#[tauri::command]
// IPC-fixed signature (state + account/root/mode/permissions + additive
// delegation optionals); bundling would change the frozen bridge call shape.
#[allow(clippy::too_many_arguments)]
pub fn code_begin_run(
    state: State<'_, CodeState>,
    account: String,
    root: String,
    mode: AgentMode,
    permissions: Option<Permissions>,
    descriptor: Option<ChildDescriptorDto>,
    parent_task_id: Option<String>,
    depth_floor: Option<u32>,
) -> Result<BeginRunResult, String> {
    if descriptor.is_some() || parent_task_id.is_some() || depth_floor.is_some() {
        let request = BeginRunRequest {
            account,
            root,
            mode,
            permissions,
            descriptor,
            parent_task_id,
            depth_floor,
        };
        begin_delegated_at(&state, &request)
    } else {
        begin_at(&state, &account, mode, permissions, Path::new(&root))
    }
}
#[tauri::command]
pub fn code_prepare_tool(
    app: AppHandle,
    state: State<'_, CodeState>,
    id: String,
    name: String,
    arguments: serde_json::Value,
) -> Result<PrepareResult, String> {
    let (_dir, catalog) = journal_and_catalog(&app, &state)?;
    prepare_at(&state, &catalog, &id, &name, &arguments)
}
#[tauri::command]
pub fn code_execute_tool(
    app: AppHandle,
    state: State<'_, CodeState>,
    ticket_id: String,
    decision: Option<Decision>,
    decline_reason: Option<String>,
) -> Result<ToolResult, String> {
    let (dir, catalog) = journal_and_catalog(&app, &state)?;
    execute_at(&state, &dir, &catalog, &ticket_id, decision, decline_reason)
}
#[tauri::command]
pub fn code_end_run(state: State<'_, CodeState>, run_id: String) -> Result<EndRunResult, String> {
    end_at(&state, &run_id)
}
#[tauri::command]
pub fn code_execution_capabilities(
    app: AppHandle,
    state: State<'_, CodeState>,
) -> Result<ExecutionCapabilities, String> {
    let (_dir, catalog) = journal_and_catalog(&app, &state)?;
    Ok(capabilities_at(&state, &catalog))
}
