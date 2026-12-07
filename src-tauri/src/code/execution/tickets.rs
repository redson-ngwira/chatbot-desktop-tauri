//! Single-use prepare -> decide -> execute tickets (RP-G/H): replay and
//! doom-loop guards at prepare, fail-closed decisions at execute.

use super::super::checks;
use super::super::protocol::{
    BUDGET_EXHAUSTED, CALL_LIMIT, DOOM_LOOP_REFUSAL, DUPLICATE_ID_REFUSAL, Decision, PrepareResult,
    RUN_BUSY_REFUSAL, SETTLE_MARKER_STARTED, ToolResult, ToolTrace, wire_of,
};
use super::super::state::{CodeState, Ticket};
use super::permissions;
use super::tools;
use redchats_code_core::policy::{ApprovalOutcome, GrantKey, Requirement};
use std::path::Path;

fn sha256_hex(bytes: &[u8]) -> String {
    redchats_code_core::paths::sha256_hex(bytes)
}

fn grant_key_for(
    root: &Path,
    catalog: &checks::programs::Catalog,
    parsed: &tools::ParsedCall,
) -> Result<Option<GrantKey>, String> {
    match &parsed.args {
        tools::ToolArgs::StageDocument(a) => {
            // Fence first: the grant is for the checked relative path.
            redchats_code_core::resolve(root, Path::new(&a.path))
                .map_err(|e| e.to_string())?
                .recheck()
                .map_err(|e| e.to_string())?;
            Ok(Some(permissions::edit_grant_key(Path::new(&a.path))))
        }
        tools::ToolArgs::RunProjectCommand(a) => Ok(Some(permissions::check_grant_key(
            &tools::plan_check(catalog, a)?,
        ))),
        _ => Ok(None),
    }
}

/// Prepare one call: validate, guard replay/doom-loop/budget, mint a ticket.
pub fn prepare_at(
    state: &CodeState,
    catalog: &checks::programs::Catalog,
    call_id: &str,
    name: &str,
    arguments: &serde_json::Value,
) -> Result<PrepareResult, String> {
    if call_id.is_empty() {
        return Err("tool call id is required".to_owned());
    }
    let (parsed, canonical) = tools::parse_call(name, arguments)?;
    let identical_key = (name.to_owned(), sha256_hex(canonical.as_bytes()));
    // Snapshot run facts; compute the grant key outside the run lock
    // (fence resolve / program planning may IO), then mint under lock.
    let (root, run_id) = state.with_run(|slot| {
        let run = slot
            .as_ref()
            .ok_or_else(|| SETTLE_MARKER_STARTED.to_owned())?;
        Ok((run.root.clone(), run.run_id.clone()))
    })?;
    let grant_key = grant_key_for(&root, catalog, &parsed)?;
    let (ticket_id, kind, requirement, needs_approval) = state.with_run(|slot| {
        let run = slot
            .as_mut()
            .ok_or_else(|| SETTLE_MARKER_STARTED.to_owned())?;
        if run.stopping || run.run_id != run_id {
            return Err(RUN_BUSY_REFUSAL.to_owned());
        }
        if run.seen_call_ids.contains(call_id) {
            return Err(DUPLICATE_ID_REFUSAL.to_owned());
        }
        if run.seen_call_ids.len() >= CALL_LIMIT {
            return Err(BUDGET_EXHAUSTED.to_owned());
        }
        if run
            .identical_counts
            .get(&identical_key)
            .copied()
            .unwrap_or(0)
            >= super::super::protocol::IDENTICAL_PREPARE_LIMIT
        {
            return Err(DOOM_LOOP_REFUSAL.to_owned());
        }
        let req = permissions::requirement_for(run.mode, run.permissions, parsed.kind);
        let ticket = Ticket {
            id: state.next_ticket_id(call_id),
            run_id: run.run_id.clone(),
            call_id: call_id.to_owned(),
            tool: name.to_owned(),
            kind: parsed.kind,
            requirement: req,
            grant_key: grant_key.clone(),
            canonical_args: canonical.clone(),
        };
        run.seen_call_ids.insert(call_id.to_owned());
        *run.identical_counts
            .entry(identical_key.clone())
            .or_insert(0) += 1;
        let needs = req == Requirement::NeedsApproval;
        let (tid, k, r) = (ticket.id.clone(), parsed.kind, req);
        run.pending.insert(tid.clone(), ticket);
        Ok((tid, k, r, needs))
    })?;
    Ok(PrepareResult {
        ticket_id,
        call_id: call_id.to_owned(),
        tool: name.to_owned(),
        kind: wire_of(&kind),
        requirement: wire_of(&requirement),
        needs_approval,
        grant_key: grant_key.as_ref().map(permissions::grant_key_dto),
    })
}

fn trace_of(ticket: &Ticket, outcome: ApprovalOutcome) -> ToolTrace {
    ToolTrace {
        ticket_id: ticket.id.clone(),
        kind: wire_of(&ticket.kind),
        requirement: wire_of(&ticket.requirement),
        outcome: wire_of(&outcome),
    }
}
fn refused(ticket: &Ticket, outcome: ApprovalOutcome, error: String) -> ToolResult {
    ToolResult {
        call_id: ticket.call_id.clone(),
        tool: ticket.tool.clone(),
        ok: false,
        output: None,
        error: Some(error),
        trace: trace_of(ticket, outcome),
    }
}

/// Execute a ticket exactly once: take it, decide fail-closed, dispatch, settle.
pub fn execute_at(
    state: &CodeState,
    journal_dir: &Path,
    catalog: &checks::programs::Catalog,
    ticket_id: &str,
    decision: Option<Decision>,
    decline_reason: Option<String>,
) -> Result<ToolResult, String> {
    let (ticket, root, account) = state.with_run(|slot| {
        let run = slot
            .as_mut()
            .ok_or_else(|| "no active coding run".to_owned())?;
        let ticket = run.pending.remove(ticket_id).ok_or_else(|| {
            "tool ticket is unknown or already used (single-use prepare->decide->execute)"
                .to_owned()
        })?;
        if ticket.run_id != run.run_id {
            return Err(SETTLE_MARKER_STARTED.to_owned());
        }
        if run.stopping {
            return Err(SETTLE_MARKER_STARTED.to_owned());
        }
        run.executing_ticket = Some(ticket_id.to_owned());
        Ok((ticket, run.root.clone(), run.account.clone()))
    })?;
    let granted = permissions::is_granted(&state.grants(), ticket.grant_key.as_ref());
    let outcome = permissions::decide(ticket.requirement, decision, granted);
    let result = match outcome {
        ApprovalOutcome::Declined => Ok(refused(
            &ticket,
            outcome,
            decline_reason
                .filter(|r| !r.trim().is_empty())
                .unwrap_or_else(|| "Declined by user.".to_owned()),
        )),
        ApprovalOutcome::Forbidden => Ok(refused(
            &ticket,
            outcome,
            format!(
                "{} is not available in this mode/permissions preset",
                ticket.tool
            ),
        )),
        ApprovalOutcome::Automatic
        | ApprovalOutcome::GrantedByAlways
        | ApprovalOutcome::ApprovedOnce
        | ApprovalOutcome::ApproveAndRemember => {
            // Re-parse ticketed canonical args: the ticket owns what was prepared.
            let args_value: serde_json::Value =
                serde_json::from_str(&ticket.canonical_args).map_err(|e| e.to_string())?;
            let (parsed, _) = tools::parse_call(&ticket.tool, &args_value)?;
            match tools::dispatch(
                state,
                journal_dir,
                catalog,
                &root,
                &account,
                &parsed,
                &ticket.call_id,
            ) {
                Ok(output) => {
                    if outcome == ApprovalOutcome::ApproveAndRemember
                        && let Some(key) = &ticket.grant_key
                    {
                        state.remember_grant(key.clone());
                    }
                    Ok(ToolResult {
                        call_id: ticket.call_id.clone(),
                        tool: ticket.tool.clone(),
                        ok: true,
                        output: Some(output),
                        error: None,
                        trace: trace_of(&ticket, outcome),
                    })
                }
                Err(e) => Ok(refused(&ticket, outcome, e)),
            }
        }
    };
    // Finally-clear: a stopping run is dropped only now (RP-G5).
    let _ = state.with_run(|slot| {
        if let Some(run) = slot.as_mut() {
            run.executing_ticket = None;
            if run.stopping {
                *slot = None;
            }
        }
        Ok(())
    });
    result
}
