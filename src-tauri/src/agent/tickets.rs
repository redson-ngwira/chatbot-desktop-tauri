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
//! `always` executes the approving ticket (trace
//! `approveAndRemember`) and, on success, records a persisted
//! key-scoped grant (see `state::GrantRecord`; `grants.json` beside
//! the store, or `REDCHATS_AGENT_GRANTS`). A later `prepare` whose
//! grant key matches a recorded grant downgrades `needsApproval`
//! to `automatic` (never `forbidden`), so the trace outcome is the
//! plain `automatic` path rather than `grantedByAlways`.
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
//! `builtin_specs` (the 6 agent-core tools plus the 9 TS
//! Code-catalogue tools from `bridge/shapes/run.ts`). Dispatch
//! lives in `dispatch`: host reads delegate to the `*_inner`
//! functions in `files`/`search`/`git`/`catalog`;
//! `run_project_command` rides the guardian-gated shell path;
//! `stage_document` stages through the shared
//! `redchats-code-review` journal (same store `code_changes`
//! reconciles), so ticket-staged proposals surface in
//! Changes/Review like direct `code_stage_document` calls.
//! Execution lives in `execute`, DTOs in `shapes`.

mod dispatch;
mod execute;
mod shapes;

use std::sync::atomic::{AtomicU64, Ordering};

use serde_json::Value;
use tauri::{AppHandle, State};


use redchats_agent_core::guardian::{Guardian, GuardianDecision};
use redchats_code_core::policy::{
    AgentMode, Permissions, Preset, Requirement, ToolKind, preset_bundle,
    requirement as policy_requirement,
};
use redchats_config::AgentConfig;
use redchats_protocol::Decision;
use redchats_tools::{ToolRegistry, builtin_specs};

use super::files;
use super::state::{AgentState, GrantRecord, RunRecord, TicketRecord};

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
/// Reads: every read tool; edits: `write_file`/`edit_file`/
/// `stage_document`; checks: `shell`/`run_project_command`.
fn kind_for(tool: &str) -> ToolKind {
    match tool {
        "write_file" | "edit_file" | "stage_document" => ToolKind::Edit,
        "shell" | "run_project_command" => ToolKind::Check,
        _ => ToolKind::Read,
    }
}

pub(crate) fn string_field(args: &Value, field: &str) -> Option<String> {
    args.get(field).and_then(Value::as_str).map(str::to_owned)
}

/// The command words for a check call, from either spelling:
/// `{command}` (plain whitespace-split by the caller downstream) or
/// `{program, args}` where `args` is an optional string array.
/// `None` when neither spelling yields words (including a
/// wrong-typed `args` rather than an approximate join).
pub(crate) fn check_words(args: &Value) -> Option<Vec<String>> {
    if let Some(command) = string_field(args, "command") {
        let words: Vec<String> = command.split_whitespace().map(str::to_owned).collect();
        return (!words.is_empty()).then_some(words);
    }
    let program = string_field(args, "program").filter(|p| !p.is_empty())?;
    let mut words = vec![program];
    match args.get("args") {
        None | Some(Value::Null) => {}
        Some(Value::Array(items)) => {
            for item in items {
                words.push(item.as_str()?.to_owned());
            }
        }
        Some(_) => return None,
    }
    Some(words)
}

/// One-line command string for a check call (guardian input):
/// the `{command}` value, or `program` + `args` joined by spaces.
pub(crate) fn check_command(args: &Value) -> Option<String> {
    if let Some(command) = string_field(args, "command") {
        return Some(command);
    }
    check_words(args).map(|words| words.join(" "))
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
            // The `{command}` spelling keeps the old refusal of
            // quoted/operator-shaped input; the `{program,args}`
            // spelling is already word-split, so it needs no scan.
            if string_field(args, "command").is_some_and(|command| {
                command.contains(['"', '\'', '\\', '`', '$', '|', '>', '<', ';', '&'])
            }) {
                return None;
            }
            let mut words = check_words(args)?.into_iter();
            let program = words.next()?;
            Some(GrantKeyDto::CheckProgram {
                program,
                args_prefix: words.collect(),
            })
        }
        ToolKind::Read => None,
    }
}

/// Persistable grant record for one wire grant key.
fn grant_record_for(key: &GrantKeyDto) -> GrantRecord {
    match key {
        GrantKeyDto::EditFile { path } => GrantRecord {
            kind: "edit".to_owned(),
            path: Some(path.clone()),
            program: None,
            args_prefix: Vec::new(),
        },
        GrantKeyDto::CheckProgram {
            program,
            args_prefix,
        } => GrantRecord {
            kind: "check".to_owned(),
            path: None,
            program: Some(program.clone()),
            args_prefix: args_prefix.clone(),
        },
    }
}

/// Does a recorded grant cover this (freshly computed) grant key?
/// Edit: same kind + exact path. Check: same program and the
/// recorded `args_prefix` is a prefix of the new command words
/// (the fresh key's `args_prefix` carries every word after the
/// program).
fn grant_matches(key: &GrantKeyDto, record: &GrantRecord) -> bool {
    match key {
        GrantKeyDto::EditFile { path } => {
            record.kind == "edit" && record.path.as_deref() == Some(path.as_str())
        }
        GrantKeyDto::CheckProgram {
            program,
            args_prefix,
        } => {
            record.kind == "check"
                && record.program.as_deref() == Some(program.as_str())
                && args_prefix.starts_with(&record.args_prefix)
        }
    }
}

/// Core matrix, guardian-refined for `shell`/`run_project_command`.
fn requirement_for(run: &RunRecord, tool: &str, kind: ToolKind, args: &Value) -> Requirement {
    let base = policy_requirement(run.mode, run.permissions, kind);
    if !matches!(tool, "shell" | "run_project_command") || base == Requirement::Forbidden {
        return base;
    }
    let command = check_command(args).unwrap_or_default();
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
    let mut requirement = requirement_for(&run_record, &name, kind, &arguments);
    let grant_key = grant_key_for(kind, &arguments);
    // Persisted Always grant: a matching record satisfies a
    // needs-approval call outright. `forbidden` is never downgraded
    // (mode/guardian forbids stay forbids); the ticket then stores
    // `automatic`, so execution traces the plain automatic outcome.
    if requirement == Requirement::NeedsApproval
        && let Some(key) = &grant_key
    {
        let grants = state.lock_grants()?;
        if grants.iter().any(|record| grant_matches(key, record)) {
            requirement = Requirement::Automatic;
        }
    }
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
    app: AppHandle,
    state: State<'_, AgentState>,
    ticket_id: String,
    decision: Option<Decision>,
    decline_reason: Option<String>,
) -> CmdResult<ToolResult> {
    let journal_dir = files::journal_dir(&app).ok();
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        execute_tool_inner(&state, &ticket_id, decision, decline_reason, journal_dir)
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

pub mod journal_cmds;
pub use journal_cmds::{code_forget_edit, code_review, code_stage_document, code_undo};

#[cfg(test)]
mod tests;
