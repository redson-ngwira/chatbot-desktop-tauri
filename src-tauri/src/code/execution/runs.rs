//! Single-active-run lifecycle (RP-G6 begin, RP-G5 end) and the
//! facts-only execution capabilities payload (RP-H6).

use super::super::checks;
use super::super::projects::validate_root_dir;
use super::super::protocol::{
    BeginRunResult, EndRunResult, ExecutionCapabilities, RUN_BUSY_REFUSAL,
};
use super::super::state::{ActiveRun, CodeState};
use super::tools;
use redchats_code_core::policy::{AgentMode, Permissions, Preset, preset_bundle};
use std::collections::HashMap;
use std::path::Path;

/// Begin the single active run (RP-G6); a second begin gets the pinned literal.
pub fn begin_at(
    state: &CodeState,
    account: &str,
    mode: AgentMode,
    permissions: Option<Permissions>,
    root: &Path,
) -> Result<BeginRunResult, String> {
    super::super::projects::require_account(account)?;
    let root = validate_root_dir(root)?;
    let permissions = permissions.unwrap_or_else(|| {
        let preset = match mode {
            AgentMode::Ask => Preset::Ask,
            AgentMode::Plan => Preset::Plan,
            AgentMode::Build => Preset::Build,
        };
        preset_bundle(preset).map(|(_, p)| p).unwrap_or_default()
    });
    let run_id = state.next_run_id();
    state.with_run(|slot| {
        if slot.is_some() {
            return Err(RUN_BUSY_REFUSAL.to_owned());
        }
        *slot = Some(ActiveRun {
            run_id: run_id.clone(),
            account: account.to_owned(),
            root: root.clone(),
            mode,
            permissions,
            seen_call_ids: Default::default(),
            identical_counts: HashMap::new(),
            pending: HashMap::new(),
            executing_ticket: None,
            stopping: false,
        });
        Ok(())
    })?;
    Ok(BeginRunResult {
        run_id,
        root: root.to_string_lossy().into_owned(),
        mode,
        permissions,
    })
}

/// End the run: clear pending; an executing call keeps the run until finally-clear.
pub fn end_at(state: &CodeState, run_id: &str) -> Result<EndRunResult, String> {
    state.with_run(|slot| {
        let Some(run) = slot.as_ref() else {
            return Ok(EndRunResult {
                run_id: run_id.to_owned(),
                ended: true,
                was_executing: false,
            });
        };
        if run.run_id != run_id {
            return Err(format!("no active coding run {run_id:?}"));
        }
        let was_executing = run.executing_ticket.is_some();
        if was_executing {
            let run = slot.as_mut().expect("checked above");
            run.stopping = true;
            run.pending.clear();
        } else {
            *slot = None;
        }
        Ok(EndRunResult {
            run_id: run_id.to_owned(),
            ended: true,
            was_executing,
        })
    })
}

/// Capability payload (RP-I1/H6): facts only, never a grant.
pub fn capabilities_at(
    state: &CodeState,
    catalog: &checks::programs::Catalog,
) -> ExecutionCapabilities {
    let report = checks::current_enforcement(state.sandbox().probe());
    let full = report.level == checks::EnforcementLevel::Full;
    ExecutionCapabilities {
        enforcement: report.level.wire_name().to_owned(),
        backend: report.backend.name().to_owned(),
        reason: report.reason.clone(),
        check_programs: if full {
            catalog.entries().iter().map(|e| e.name.clone()).collect()
        } else {
            Vec::new()
        },
        writable_checks: full,
        tools: tools::TOOL_NAMES.iter().map(|t| (*t).to_owned()).collect(),
    }
}
