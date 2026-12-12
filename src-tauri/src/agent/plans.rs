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
    drop(plans);
    // Best-effort workspace mirror (see mirror_plan_file).
    let _ = mirror_plan_file(state, &plan, None);
    Ok(plan)
}


/// Plan to-dos as `(text, pending|in-progress|completed)`, parsed
/// from the markdown To-dos section (or a trailing task list) —
/// the Rust mirror of frontend `planTodos.ts`.
pub(crate) fn parse_todos(markdown: &str) -> Vec<(String, String)> {
    todo_line_indexes(markdown)
        .into_iter()
        .map(|index| {
            let line = markdown.lines().nth(index).unwrap_or_default();
            parse_todo_line(line).expect("indexed todo line parses")
        })
        .collect()
}

fn parse_todo_line(line: &str) -> Option<(String, String)> {
    let trimmed = line.trim_start();
    let rest = trimmed.strip_prefix("- [").or_else(|| trimmed.strip_prefix("* ["))?;
    let (mark, text) = rest.split_once("] ")?;
    let status = match mark {
        "x" | "X" => "completed",
        "~" => "in-progress",
        _ => "pending",
    };
    Some((text.trim().to_owned(), status.to_owned()))
}

/// Line indexes of to-do items inside the To-dos section (heading
/// section, else trailing task list at end of document).
fn todo_line_indexes(markdown: &str) -> Vec<usize> {
    let lines: Vec<&str> = markdown.lines().collect();
    let is_heading = |line: &str| line.trim_start().starts_with('#');
    let heading_text = |line: &str| {
        line.trim_start().trim_start_matches('#').trim().to_ascii_lowercase()
    };
    let mut section: Option<(usize, usize)> = None;
    for (i, line) in lines.iter().enumerate() {
        if is_heading(line) {
            let text = heading_text(line);
            if text.contains("to-do") || text.contains("todo") {
                let end = lines[i + 1..].iter().position(|next| is_heading(next))
                    .map(|offset| i + 1 + offset)
                    .unwrap_or(lines.len());
                section = Some((i, end));
                break;
            }
        }
    }
    let (start, end) = match section {
        Some(range) => range,
        None => {
            let mut end = lines.len();
            while end > 0 && lines[end - 1].trim().is_empty() { end -= 1; }
            let mut start = end;
            while start > 0 && parse_todo_line(lines[start - 1]).is_some() { start -= 1; }
            if start == end { return Vec::new(); }
            (start, end)
        }
    };
    (start..end).filter(|&i| parse_todo_line(lines[i]).is_some()).collect()
}

/// Rewrite to-do checkboxes by index (host `todo_write` path).
pub(crate) fn apply_todo_statuses(markdown: &str, updates: &[(usize, &str)]) -> String {
    let indexes = todo_line_indexes(markdown);
    let mut lines: Vec<String> = markdown.lines().map(str::to_owned).collect();
    for (index, status) in updates {
        let Some(&line_index) = indexes.get(*index) else { continue };
        let mark = match *status {
            "completed" => 'x',
            "in-progress" => '~',
            _ => ' ',
        };
        if let Some(pos) = lines[line_index].find("[") {
            lines[line_index].replace_range(pos + 1..pos + 2, &mark.to_string());
        }
    }
    let mut out = lines.join("\n");
    if markdown.ends_with('\n') && !out.ends_with('\n') {
        out.push('\n');
    }
    out
}

/// Apply `todo_write` statuses to a saved plan (store + mirror).
pub(crate) fn apply_todos(
    state: &AgentState,
    plan_id: &str,
    updates: &[(usize, &str)],
) -> Result<(), String> {
    let plan = get_inner(state, plan_id)?.ok_or_else(|| "saved plan not found".to_owned())?;
    if updates.is_empty() {
        return Ok(());
    }
    let markdown = apply_todo_statuses(&plan.markdown, updates);
    save_inner(state, plan_id, &plan.title, &markdown)?;
    Ok(())
}

fn slugify(title: &str) -> String {
    let mut slug = String::new();
    for ch in title.trim().to_ascii_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            if slug.len() < 60 {
                slug.push(ch);
            }
        } else if !slug.is_empty() && !slug.ends_with('-') && slug.len() < 60 {
            slug.push('-');
        }
    }
    let slug = slug.trim_matches('-').to_owned();
    if slug.is_empty() { "plan".to_owned() } else { slug }
}

fn plan_frontmatter(plan: &PlanDto) -> String {
    let overview = plan
        .markdown
        .lines()
        .map(|line| line.trim().trim_start_matches('#').trim())
        .find(|line| !line.is_empty())
        .unwrap_or("")
        .chars()
        .take(200)
        .collect::<String>();
    let mut out = String::new();
    out.push_str("---\n");
    out.push_str(&format!("name: {}\n", serde_json::to_string(&plan.title).unwrap_or_default()));
    out.push_str(&format!("overview: {}\n", serde_json::to_string(&overview).unwrap_or_default()));
    out.push_str("todos:\n");
    for (index, (text, status)) in parse_todos(&plan.markdown).iter().enumerate() {
        let id = format!("{}-{index}", plan.session_id);
        out.push_str(&format!("  - id: {}\n", serde_json::to_string(&id).unwrap_or_default()));
        out.push_str(&format!("    content: {}\n", serde_json::to_string(text).unwrap_or_default()));
        out.push_str(&format!("    status: {status}\n"));
    }
    out.push_str("isProject: false\n---\n");
    out
}

/// Mirror the saved plan to `<root>/.redchats/plans/<slug>.plan.md`
/// (Cursor-shaped: frontmatter registry metadata + markdown body)
/// so plans are real workspace files visible to Files/Changes and
/// ordinary tools. The JSON store stays the registry; this mirror
/// is best-effort transparency — callers ignore its errors.
pub(crate) fn mirror_plan_file(
    state: &AgentState,
    plan: &PlanDto,
    cwd_hint: Option<&Path>,
) -> Result<(), String> {
    let root = cwd_hint.map(Path::to_path_buf).or_else(|| {
        state
            .lock_sessions()
            .ok()
            .and_then(|sessions| sessions.session_root(&plan.session_id))
            .map(std::path::PathBuf::from)
    });
    let Some(root) = root else {
        return Err("no workspace root for plan mirror".to_owned());
    };
    let dir = root.join(".redchats").join("plans");
    std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let file = format!("{}.plan.md", slugify(&plan.title));
    let target = redchats_code_core::resolve(&dir, Path::new(&file)).map_err(|error| error.to_string())?;
    let text = format!("{}\n{}", plan_frontmatter(plan), plan.markdown);
    redchats_code_core::atomic_write_private(&target, &text).map_err(|error| error.to_string())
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
