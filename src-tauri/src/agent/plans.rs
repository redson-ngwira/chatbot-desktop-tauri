//! Per-session plan document store (`agent_plan_get` /
//! `agent_plan_save`, bridge `ports/plan.ts`).
//!
//! One saved markdown plan per session id, held in
//! [`AgentState`](super::state::AgentState) beside the session store
//! (`plans.json`, derived like `projects.json`/`grants.json`) and
//! loaded at construction; with no store path the store is in-memory
//! for the process lifetime. `agent_plan_save` is a full-replace
//! upsert (no merge) and saves a fenced snapshot before updating the
//! in-memory store. `updatedAt` is an RFC3339 UTC string
//! built from `SystemTime` by a tiny dependency-free formatter
//! (sessions stamp the literal `"now"`; a plan is a durable user
//! document, so its stamp is a real time).

use std::collections::HashMap;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::State;

use super::state::AgentState;

type CmdResult<T> = Result<T, String>;

/// Maximum title+markdown bytes accepted by one save (256 KiB).
pub const MAX_PLAN_BYTES: usize = 256 * 1024;

/// One saved plan document (`ports/plan.ts` `AgentPlan`, camelCase).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanDto {
    pub session_id: String,
    pub title: String,
    pub markdown: String,
    pub updated_at: String,
}

/// Format epoch seconds as RFC3339 UTC (`YYYY-MM-DDTHH:MM:SSZ`) with
/// the civil-from-days algorithm; no date dependency needed.
fn format_rfc3339_utc(secs: u64) -> String {
    let days = i64::try_from(secs / 86_400).unwrap_or(i64::MAX);
    let tod = secs % 86_400;
    let (hour, minute, second) = (tod / 3600, (tod % 3600) / 60, tod % 60);
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let year = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { year + 1 } else { year };
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

fn now_rfc3339_utc() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format_rfc3339_utc(secs)
}

fn require_session_id(session_id: &str) -> CmdResult<()> {
    if session_id.trim().is_empty() {
        return Err("sessionId is required".to_owned());
    }
    Ok(())
}

/// Persist a complete plans snapshot, without truncating the old store.
fn persist_plans(state: &AgentState, plans: &HashMap<String, PlanDto>) -> CmdResult<()> {
    let Some(path) = state.plans_path.as_deref() else {
        return Ok(());
    };
    let parent = path.parent().filter(|parent| !parent.as_os_str().is_empty()).unwrap_or(Path::new("."));
    let file = path.file_name().ok_or("Plan store filename is missing.")?;
    std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let target = redchats_code_core::resolve(parent, Path::new(file)).map_err(|error| error.to_string())?;
    let text = serde_json::to_string_pretty(plans).map_err(|error| error.to_string())?;
    redchats_code_core::atomic_write_private(&target, &text).map_err(|error| error.to_string())
}

/// `agent_plan_get` core: the saved plan for `session_id`, if any.
pub(crate) fn get_inner(state: &AgentState, session_id: &str) -> CmdResult<Option<PlanDto>> {
    require_session_id(session_id)?;
    Ok(state.lock_plans()?.get(session_id).cloned())
}

/// `agent_plan_save` core: full-replace upsert of the plan for
/// `session_id`, stamped now and persisted before publishing.
pub(crate) fn save_inner(
    state: &AgentState,
    session_id: &str,
    title: &str,
    markdown: &str,
) -> CmdResult<PlanDto> {
    require_session_id(session_id)?;
    let total = title.len().saturating_add(markdown.len());
    if total > MAX_PLAN_BYTES {
        return Err(format!(
            "plan title and markdown exceed maximum size of {MAX_PLAN_BYTES} bytes ({total} bytes)"
        ));
    }
    let plan = PlanDto {
        session_id: session_id.to_owned(),
        title: title.to_owned(),
        markdown: markdown.to_owned(),
        updated_at: now_rfc3339_utc(),
    };
    let mut plans = state.lock_plans()?;
    let mut next = plans.clone();
    next.insert(session_id.to_owned(), plan.clone());
    persist_plans(state, &next)?;
    *plans = next;
    Ok(plan)
}

#[tauri::command]
pub fn agent_plan_get(
    state: State<'_, AgentState>,
    session_id: String,
) -> CmdResult<Option<PlanDto>> {
    get_inner(state.inner(), &session_id)
}

#[tauri::command]
pub fn agent_plan_save(
    state: State<'_, AgentState>,
    session_id: String,
    title: String,
    markdown: String,
) -> CmdResult<PlanDto> {
    save_inner(state.inner(), &session_id, &title, &markdown)
}

#[cfg(test)]
mod tests;
