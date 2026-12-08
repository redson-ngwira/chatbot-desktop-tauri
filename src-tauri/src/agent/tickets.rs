//! Run/ticket command surface (`code_begin_run` / `code_prepare_tool`
//! / `code_execute_tool` / `code_end_run`) plus the chat approval
//! resume (`agent_execute_approved_shell`).
//!
//! Wire shapes mirror `bridge/shapes/run.ts` field-for-field (see
//! `shapes`); arguments mirror `bridge/ports/runs.ts`.
//! `PrepareResult` has no error variant, so unknown tools /
//! non-object arguments are command errors; `ToolResult` carries
//! tool failures as `ok:false` results, and command errors are
//! ticket/run discipline only.
//!
//! Binding: `code_prepare_tool` carries no run id, so tickets bind
//! to the most recent active run (highest begin sequence); none
//! active is a command error (`no active run`).
//!
//! Requirement is the `redchats-code-core` matrix
//! (`requirement(mode, permissions, kind)`), guardian-refined for
//! `shell` (Allow→automatic, NeedsApproval→needsApproval,
//! Forbidden→forbidden; a core-Forbidden run stays forbidden).
//! Execution is fail-closed: forbidden never runs, needsApproval
//! runs only on explicit `once`/`always`, decline never runs.
//! `always` executes only the approving ticket (trace
//! `approveAndRemember`); no standing grant persists in this slice.
//!
//! Shell approval seam: `automatic`/missing decision on a
//! guardian-NeedsApproval shell ticket returns a needs-approval
//! result (`ok:false`, error prefix `needs approval:`, trace
//! requirement `needsApproval`, outcome `declined` — the shape has
//! no needs-approval outcome) and does **not** consume the ticket;
//! retry the same ticket with `once` to execute. All other outcomes
//! consume the ticket before dispatch. Approved shell runs bypass
//! the policy prompt (empty policy, allow-all classifier); guardian
//! Forbidden never runs. Guardian = default `AgentConfig`
//! (mirroring `turns.rs`). Catalogue = `redchats-tools`
//! `builtin_specs`; Code-catalogue tools have no agent-core handlers
//! yet and are refused as unknown. Execution lives in `execute`,
//! dispatch in `dispatch`, DTOs in `shapes`.

mod dispatch;
mod execute;
mod shapes;

use std::sync::atomic::{AtomicU64, Ordering};

use serde_json::Value;
use tauri::State;

use redchats_agent_core::guardian::{Guardian, GuardianDecision};
use redchats_code_core::policy::{
    AgentMode, Permissions, Preset, Requirement, ToolKind, preset_bundle,
    requirement as policy_requirement,
};
use redchats_config::AgentConfig;
use redchats_protocol::Decision;
use redchats_tools::{ToolRegistry, builtin_specs};

use super::state::{AgentState, RunRecord, TicketRecord};

use execute::{execute_approved_shell_inner, execute_tool_inner};
pub use shapes::{
    ApprovedShellResult, BeginRunResult, EndRunResult, GrantKeyDto, PrepareResult, ToolResult,
    ToolTrace,
};

static NEXT_RUN_SEQ: AtomicU64 = AtomicU64::new(0);
static NEXT_TICKET_SEQ: AtomicU64 = AtomicU64::new(0);

type CmdResult<T> = Result<T, String>;

pub(crate) fn guardian_default() -> Guardian {
    Guardian::from_config(&AgentConfig::default())
}

fn registry() -> ToolRegistry {
    let mut registry = ToolRegistry::new();
    for spec in builtin_specs() {
        let _ = registry.register(spec);
    }
    registry
}

/// Kind partition for the built-in catalogue (post-validation only).
fn kind_for(tool: &str) -> ToolKind {
    match tool {
        "write_file" | "edit_file" => ToolKind::Edit,
        "shell" => ToolKind::Check,
        _ => ToolKind::Read,
    }
}

pub(crate) fn string_field(args: &Value, field: &str) -> Option<String> {
    args.get(field).and_then(Value::as_str).map(str::to_owned)
}

/// Exact-file key for edits; program+argv for plain whitespace-split
/// shell commands. Quoted/operator-shaped commands and reads get no
/// key rather than an approximate one.
fn grant_key_for(kind: ToolKind, args: &Value) -> Option<GrantKeyDto> {
    match kind {
        ToolKind::Edit => string_field(args, "path")
            .filter(|path| !path.is_empty())
            .map(|path| GrantKeyDto::EditFile { path }),
        ToolKind::Check => {
            let command = string_field(args, "command")?;
            if command.contains(['"', '\'', '\\', '`', '$', '|', '>', '<', ';', '&']) {
                return None;
            }
            let mut words = command.split_whitespace();
            let program = words.next()?.to_owned();
            Some(GrantKeyDto::CheckProgram {
                program,
                args_prefix: words.map(str::to_owned).collect(),
            })
        }
        ToolKind::Read => None,
    }
}

/// Core matrix, guardian-refined for `shell`.
fn requirement_for(run: &RunRecord, tool: &str, kind: ToolKind, args: &Value) -> Requirement {
    let base = policy_requirement(run.mode, run.permissions, kind);
    if tool != "shell" || base == Requirement::Forbidden {
        return base;
    }
    let command = string_field(args, "command").unwrap_or_default();
    match guardian_default().decide(&command) {
        GuardianDecision::Allow => Requirement::Automatic,
        GuardianDecision::NeedsApproval => Requirement::NeedsApproval,
        GuardianDecision::Forbidden => Requirement::Forbidden,
    }
}

// --- inner helpers (testable without Tauri) ---

pub(crate) fn begin_run_inner(
    state: &AgentState,
    account: String,
    root: String,
    mode: AgentMode,
    permissions: Option<Permissions>,
) -> CmdResult<BeginRunResult> {
    if account.trim().is_empty() {
        return Err("account must not be empty".to_owned());
    }
    match std::fs::metadata(&root) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Err(format!("root does not exist: {root}"));
        }
        Err(error) => return Err(format!("cannot stat root {root}: {error}")),
        Ok(metadata) if !metadata.is_dir() => {
            return Err(format!("root is not a directory: {root}"));
        }
        Ok(_) => {}
    }
    let permissions = permissions
        .or_else(|| {
            preset_bundle(match mode {
                AgentMode::Ask => Preset::Ask,
                AgentMode::Plan => Preset::Plan,
                AgentMode::Build => Preset::Build,
            })
            .map(|(_, permissions)| permissions)
        })
        .unwrap_or_default();
    let seq = NEXT_RUN_SEQ.fetch_add(1, Ordering::Relaxed) + 1;
    let run_id = format!("run-{seq}");
    state.lock_runs()?.insert(
        run_id.clone(),
        RunRecord {
            account,
            root: root.clone(),
            mode,
            permissions,
            seq,
        },
    );
    Ok(BeginRunResult {
        run_id,
        root,
        mode,
        permissions,
    })
}

pub(crate) fn prepare_tool_inner(
    state: &AgentState,
    id: String,
    name: String,
    arguments: Value,
) -> CmdResult<PrepareResult> {
    if id.trim().is_empty() {
        return Err("call id must not be empty".to_owned());
    }
    let arguments_json = serde_json::to_string(&arguments).map_err(|e| e.to_string())?;
    registry()
        .validate_args(&name, &arguments_json)
        .map_err(|error| error.to_string())?;
    let run = {
        let runs = state.lock_runs()?;
        runs.values()
            .max_by_key(|record| record.seq)
            .map(|record| (format!("run-{}", record.seq), record.clone()))
    };
    let Some((run_id, run_record)) = run else {
        return Err("no active run".to_owned());
    };
    let kind = kind_for(&name);
    let requirement = requirement_for(&run_record, &name, kind, &arguments);
    let grant_key = grant_key_for(kind, &arguments);
    let seq = NEXT_TICKET_SEQ.fetch_add(1, Ordering::Relaxed) + 1;
    let ticket_id = format!("ticket-{seq}");
    state.lock_tickets()?.insert(
        ticket_id.clone(),
        TicketRecord {
            call_id: id.clone(),
            tool: name.clone(),
            arguments_json,
            run_id,
            kind,
            requirement,
            consumed: false,
            executing: false,
            seq,
        },
    );
    Ok(PrepareResult {
        ticket_id,
        call_id: id,
        tool: name,
        kind,
        requirement,
        needs_approval: requirement == Requirement::NeedsApproval,
        grant_key,
    })
}

pub(crate) fn end_run_inner(state: &AgentState, run_id: &str) -> CmdResult<EndRunResult> {
    let ended = state.lock_runs()?.remove(run_id).is_some();
    if !ended {
        return Ok(EndRunResult {
            run_id: run_id.to_owned(),
            ended: false,
            was_executing: false,
        });
    }
    let mut tickets = state.lock_tickets()?;
    let was_executing = tickets
        .values()
        .any(|ticket| ticket.run_id == run_id && ticket.executing);
    tickets.retain(|_, ticket| ticket.run_id != run_id);
    Ok(EndRunResult {
        run_id: run_id.to_owned(),
        ended: true,
        was_executing,
    })
}

// --- Tauri commands (registration: `agent::tickets::*`) ---

#[tauri::command]
pub fn code_begin_run(
    state: State<'_, AgentState>,
    account: String,
    root: String,
    mode: AgentMode,
    permissions: Option<Permissions>,
) -> CmdResult<BeginRunResult> {
    begin_run_inner(state.inner(), account, root, mode, permissions)
}

#[tauri::command]
pub fn code_prepare_tool(
    state: State<'_, AgentState>,
    id: String,
    name: String,
    arguments: Value,
) -> CmdResult<PrepareResult> {
    prepare_tool_inner(state.inner(), id, name, arguments)
}

#[tauri::command]
pub async fn code_execute_tool(
    state: State<'_, AgentState>,
    ticket_id: String,
    decision: Option<Decision>,
    decline_reason: Option<String>,
) -> CmdResult<ToolResult> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        execute_tool_inner(&state, &ticket_id, decision, decline_reason)
    })
    .await
    .map_err(|error| format!("execute task failed to join: {error}"))?
}

#[tauri::command]
pub fn code_end_run(state: State<'_, AgentState>, run_id: String) -> CmdResult<EndRunResult> {
    end_run_inner(state.inner(), &run_id)
}

#[tauri::command]
pub async fn agent_execute_approved_shell(
    state: State<'_, AgentState>,
    session_id: String,
    command: String,
    cwd: String,
    decision: Option<Decision>,
) -> CmdResult<ApprovedShellResult> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        execute_approved_shell_inner(&state, &session_id, &command, &cwd, decision)
    })
    .await
    .map_err(|error| format!("execute task failed to join: {error}"))?
}

#[cfg(test)]
mod tests;
