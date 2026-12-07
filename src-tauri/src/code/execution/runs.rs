//! Run lifecycle (RP-G6 begin, RP-G5 end; RP-U5/F18-T1 registry
//! replacement) and the facts-only execution capabilities payload
//! (RP-H6). RP-U5 replaces the single `active_run` admission with
//! the bounded registry (cap 8, keyed by run id): begins register
//! in the registry and refuse only at the cap; the legacy ticket
//! slot still binds prepare/execute to whichever run took it first
//! (multi-run ticket routing is the `tickets` owner's seam).

use super::super::checks;
use super::super::projects::validate_root_dir;
use super::super::protocol::{
    BeginRunRequest, BeginRunResult, EndRunResult, ExecutionCapabilities, RUN_BUSY_REFUSAL,
};
use super::super::state::{ActiveRun, CodeState};
use super::registry::{JOB_CAP_PER_RUN, RUN_REGISTRY_CAP, RegistryError, RunRecord};
use super::subagents::{ParentLink, child_depth_floor, write_parent_link};
use super::tools;
use redchats_code_core::policy::{AgentMode, Permissions, Preset, preset_bundle};
use std::collections::HashMap;
use std::path::Path;

/// Delegated-begin facts resolved from the additive request fields
/// (B-U2); plain begins carry none of them.
struct DelegationFacts<'a> {
    descriptor_version: Option<u32>,
    parent_task_id: Option<&'a str>,
    depth_floor: Option<u32>,
}

fn registry_refusal(error: RegistryError) -> String {
    match error {
        // RP-U5 pins the cap (8) and the refusal behaviour but no
        // new literal; reuse the pinned RUN_BUSY literal rather
        // than inventing a user-visible string (RP-G8).
        RegistryError::RegistryFull { .. } => RUN_BUSY_REFUSAL.to_owned(),
        other => other.to_string(),
    }
}

/// Begin a plain run (RP-G6 as replaced by RP-U5): registers in the
/// bounded registry; a begin beyond the cap refuses with the pinned
/// busy literal. Byte-compatible with the pre-F18 plain begin apart
/// from the registry admission replacing the single-run refusal.
pub fn begin_at(
    state: &CodeState,
    account: &str,
    mode: AgentMode,
    permissions: Option<Permissions>,
    root: &Path,
) -> Result<BeginRunResult, String> {
    begin_impl(state, account, mode, permissions, root, None)
}

/// Begin with the additive delegation fields (B-U2 `codeBeginDelegatedRun`
/// shape): records parent lineage + depth floor into the registry
/// entry; the durable parent link is written before registration
/// only when a descriptor is present, the parent resolves in the
/// registry by task id, and a journal dir is configured. Absent
/// fields = plain run. Wiring the Tauri command's scalar params to
/// this entry is the `commands` owner's seam (not owned here).
pub fn begin_delegated_at(
    state: &CodeState,
    request: &BeginRunRequest,
) -> Result<BeginRunResult, String> {
    let facts = DelegationFacts {
        descriptor_version: request.descriptor.as_ref().map(|d| d.version),
        parent_task_id: request.parent_task_id.as_deref(),
        depth_floor: request.depth_floor,
    };
    begin_impl(
        state,
        &request.account,
        request.mode,
        request.permissions,
        Path::new(&request.root),
        Some(&facts),
    )
}

fn begin_impl(
    state: &CodeState,
    account: &str,
    mode: AgentMode,
    permissions: Option<Permissions>,
    root: &Path,
    delegation: Option<&DelegationFacts<'_>>,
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
    // Resolve delegated lineage before any registration (RP-U6):
    // a descriptor-present begin writes its durable parent link
    // strictly before the child record exists.
    let mut parent_run_id = None;
    let mut parent_task_id = None;
    let mut depth_floor = 0;
    if let Some(facts) = delegation {
        parent_task_id = facts.parent_task_id.map(str::to_owned);
        let parent = match parent_task_id.as_deref() {
            Some(task_id) => state.with_registry(|reg| {
                Ok(reg
                    .list()
                    .iter()
                    .find(|r| r.task_id.as_deref() == Some(task_id))
                    .map(|r| (r.run_id.clone(), r.depth_floor)))
            })?,
            None => None,
        };
        depth_floor = facts.depth_floor.unwrap_or_else(|| match &parent {
            Some((_, floor)) => child_depth_floor(*floor, None),
            None => 0,
        });
        parent_run_id = parent.as_ref().map(|(id, _)| id.clone());
        if let (Some(version), Some(parent_run)) = (facts.descriptor_version, parent_run_id.clone())
            && let Some(dir) = state.configured_journal_dir()
        {
            write_parent_link(
                &dir,
                &ParentLink {
                    parent_run_id: parent_run,
                    parent_task_id: parent_task_id.clone(),
                    child_run_id: run_id.clone(),
                    child_task_id: None,
                    depth_floor,
                    descriptor_version: version,
                },
            )?;
        }
    }
    let mut record = RunRecord::new(run_id.clone(), root.clone());
    record.parent_run_id = parent_run_id;
    record.parent_task_id = parent_task_id;
    record.depth_floor = depth_floor;
    state.with_registry(|reg| reg.register(record).map_err(registry_refusal))?;
    // The ticket slot binds to the first live run only; later
    // registry runs exist without ticket execution until the
    // tickets owner routes by run id. Roll back on slot failure.
    let slot_result = state.with_run(|slot| {
        if slot.is_none() {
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
        }
        Ok(())
    });
    if let Err(error) = slot_result {
        let _ = state.with_registry(|reg| {
            reg.remove_quiet(&run_id);
            Ok(())
        });
        return Err(error);
    }
    Ok(BeginRunResult {
        run_id,
        root: root.to_string_lossy().into_owned(),
        mode,
        permissions,
    })
}

/// End one run by id (per-agent stop seam, S2-11): a registry run
/// settles via `settle_run` — refusal while jobs are still running
/// (`JobsStillRunning` preserved, slot and record untouched) — and
/// frees both the registry slot and, when held, the ticket slot.
/// While a ticket is executing the RP-G5 posture holds: the run is
/// marked stopping (never claimed stopped) until execute's
/// finally-clear releases the slot. Unknown ids keep the legacy
/// slot behaviour (ended, or `no active coding run` on mismatch).
pub fn end_at(state: &CodeState, run_id: &str) -> Result<EndRunResult, String> {
    let slot_facts = state.with_run(|slot| {
        Ok(slot
            .as_ref()
            .map(|r| (r.run_id.clone(), r.executing_ticket.is_some())))
    })?;
    let in_registry = state.with_registry(|reg| Ok(reg.contains(run_id)))?;
    if in_registry {
        let holds_slot = slot_facts
            .as_ref()
            .map(|(id, _)| id.as_str() == run_id)
            .unwrap_or(false);
        let executing = slot_facts
            .as_ref()
            .map(|(_, executing)| *executing)
            .unwrap_or(false);
        if holds_slot && executing {
            state.with_run(|slot| {
                if let Some(run) = slot.as_mut() {
                    run.stopping = true;
                    run.pending.clear();
                }
                Ok(())
            })?;
            let _ = state.with_registry(|reg| {
                let _ = reg.request_stop(run_id);
                Ok(())
            });
            return Ok(EndRunResult {
                run_id: run_id.to_owned(),
                ended: true,
                was_executing: true,
            });
        }
        state.with_registry(|reg| {
            reg.settle_run(run_id)
                .map(|_| ())
                .map_err(|error| match error {
                    RegistryError::JobsStillRunning(pending) => {
                        format!("jobs still running: {}", pending.join(", "))
                    }
                    other => other.to_string(),
                })
        })?;
        if holds_slot {
            state.with_run(|slot| {
                if slot.as_ref().map(|r| r.run_id.as_str()) == Some(run_id) {
                    *slot = None;
                }
                Ok(())
            })?;
        }
        return Ok(EndRunResult {
            run_id: run_id.to_owned(),
            ended: true,
            was_executing: false,
        });
    }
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

/// Capability payload (RP-I1/H6): facts only, never a grant. The
/// additive F18 fields are populated from the registry (caps are
/// the registry's own constants; `runs` is the live roster).
/// `maxDepth` stays absent: no configured global maximum is
/// tracked honestly, and absent means not advertised (B-U2).
pub fn capabilities_at(
    state: &CodeState,
    catalog: &checks::programs::Catalog,
) -> ExecutionCapabilities {
    let report = checks::current_enforcement(state.sandbox().probe());
    let full = report.level == checks::EnforcementLevel::Full;
    let runs = state
        .with_registry(|reg| Ok(reg.list().iter().map(|r| r.to_dto()).collect::<Vec<_>>()))
        .unwrap_or_default();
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
        max_concurrent_runs: RUN_REGISTRY_CAP,
        max_jobs_per_run: JOB_CAP_PER_RUN,
        runs,
    }
}
