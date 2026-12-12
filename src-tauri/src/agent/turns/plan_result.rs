//! Convert an explicitly returned Plan document into a review card.

use redchats_agent_core::session::{SessionService, convert::protocol_message_to_record};
use redchats_protocol::Message;

use crate::agent::{plans, state::AgentState};

const PLAN_GUIDANCE: &str = "\n\nPlan mode is read-only: inspect the relevant project files first (list/read/search) before asking or planning — ground every recommendation in what is actually in the workspace. If a few choices would shape the whole build, ask at most 2-3 numbered decision questions: each as `1. <Question>?` followed by bullet options whose lead words are bold, with the trade-off in parentheses, and your recommended option first. Close by telling the user to reply with their picks (e.g. \"paper + EMA crossover\") and end the turn; do NOT use the plan heading when asking questions. When you have a concrete plan, begin the final response with a Markdown heading of the form `# Plan: <specific title>`, then write a build-ready plan: a one-line summary; a decision/stack table when there is a real choice (columns: Layer | Choice | Why); an Architecture section with a ```mermaid flowchart diagram (boxes and arrows: config -> engine -> components -> integrations); the concrete implementation steps; code/config examples in fenced blocks tagged with their language; a Project layout tree when files are created; safety defaults; out of scope for v1; verification steps; and finally a `## To-dos` section with 3-7 `- [ ]` items, one per build step in order. End the plan message with that To-dos section — do NOT add a \"Next step: say approve\" paragraph or ask the user to approve in chat; building starts from the plan's Build button and you cannot build yourself in Plan mode. Do not use that heading for questions or status updates.";

const CODE_SWITCH_GUIDANCE: &str = "\n\nFor a large or ambiguous task with major trade-offs (new product area, architecture/stack choices, strategy choices), first inspect the workspace briefly (list/read/search a little), then call switch_mode to propose Plan mode with a one-sentence explanation of those trade-offs — do not scaffold code before planning. For small, clear tasks, just build.";

pub(super) fn code_request_history(history: &[Message]) -> Vec<Message> {
    let mut history = history.to_vec();
    if let Some(Message::User { text, .. }) = history.iter_mut().rev()
        .find(|message| matches!(message, Message::User { .. }))
        && !text.starts_with("/canvas ")
    {
        text.push_str(CODE_SWITCH_GUIDANCE);
    }
    history
}

/// Plan-build hand-off from the frontend (`planBuild` send option):
/// the saved plan's document id (when it has one), build kind, title,
/// and its parsed to-dos. The turn loop appends the Build progress
/// segment and offers `todo_write` for this turn only.
#[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlanBuildRequest {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub document_id: Option<String>,
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub todos: Vec<PlanBuildTodoRequest>,
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlanBuildTodoRequest {
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub status: String,
}


pub(super) fn request_history(history: &[Message]) -> Vec<Message> {
    let mut history = history.to_vec();
    if let Some(Message::User { text, .. }) = history.iter_mut().rev()
        .find(|message| matches!(message, Message::User { .. }))
    {
        text.push_str(PLAN_GUIDANCE);
    }
    history
}

/// Whether this session's latest mode-switch proposal settled as
/// switched (a Code turn that became a Plan turn mid-flight via
/// `switch_mode` records its plan exactly like a Plan-mode turn).
pub(super) fn turn_switched_to_plan(sessions: &SessionService, session_id: &str) -> bool {
    let messages = sessions.messages(session_id);
    let last_user = messages.iter().rposition(|message| matches!(message, Message::User { .. }));
    messages.iter().enumerate()
        .filter(|(index, _)| last_user.is_none_or(|user| *index > user))
        .any(|(_, message)| matches!(message, Message::ModeSwitch { state, .. } if state == "switched"))
}

/// Plan title from the final answer's first line. Accepts the
/// guided `# Plan: <title>` forms, plus plain `# <title>` when the
/// body looks like a plan (To-dos task list, or ≥2 section
/// headings) — models deviate from the guided form in practice
/// (2026-12-12 screenshots) and an unrecorded plan stays
/// duplicated as chat prose with no Build path.
fn plan_title(heading: &str, body: &str) -> Option<String> {
    const PREFIXES: [&str; 5] = ["# Plan: ", "# Plan — ", "# Plan - ", "## Plan: ", "## Plan — "];
    if let Some(title) = PREFIXES.iter().find_map(|prefix| heading.strip_prefix(prefix)) {
        let title = title.trim();
        if !title.is_empty() && title.len() <= 240 {
            return Some(title.to_owned());
        }
        return None;
    }
    let looks_like_plan = body.lines().any(|line| {
        let line = line.trim_start();
        (line.starts_with("- [") || line.starts_with("* ["))
            || line.trim_start_matches('#').trim().to_ascii_lowercase().contains("to-do")
    }) || body.lines().filter(|line| line.trim_start().starts_with("## ")).count() >= 2;
    if !looks_like_plan {
        return None;
    }
    let title = heading.strip_prefix("# ").or_else(|| heading.strip_prefix("## "))?.trim();
    (!title.is_empty() && title.len() <= 240).then(|| title.to_owned())
}

pub(super) fn record_plan(
    state: &AgentState,
    sessions: &mut SessionService,
    session_id: &str,
    answer: &str,
    cwd: &std::path::Path,
) -> Result<(), String> {
    let Some((heading, body)) = answer.trim().split_once('\n') else { return Ok(()) };
    let Some(title) = plan_title(heading.trim(), body) else { return Ok(()) };
    let body = body.trim();
    if body.is_empty() { return Ok(()) }
    let Some(Message::Assistant { id, .. }) = sessions.messages(session_id).pop() else {
        return Err("The completed plan has no transcript message.".to_owned());
    };
    let id = format!("plan-doc-{id}");
    let saved = plans::save_inner(state, &id, &title, body)?;
    // Real workspace file (Cursor .plan.md shape); best-effort.
    let _ = plans::mirror_plan_file(state, &saved, Some(cwd));
    let message = Message::Plan { id, title: title.to_owned(), summary: body.to_owned() };
    if !sessions.engine_mut().append_message(session_id, protocol_message_to_record(message), "now") {
        return Err("The conversation closed before the plan could be recorded.".to_owned());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::plan_title;

    #[test]
    fn guided_and_tolerant_plan_headings() {
        assert_eq!(plan_title("# Plan: MT5 Bot", "steps").as_deref(), Some("MT5 Bot"));
        assert_eq!(plan_title("## Plan — MT5 Bot", "steps").as_deref(), Some("MT5 Bot"));
        // Plain title + To-dos task list (screenshot shape).
        assert_eq!(
            plan_title("# Simulated Forex Trading Bot", "## To-dos\n\n- [ ] Scaffold").as_deref(),
            Some("Simulated Forex Trading Bot"),
        );
        // Plain title + structured sections, no task list.
        assert_eq!(
            plan_title("# Trading Bot", "## Safety guardrails\n\nx\n\n## Next step\n\ny").as_deref(),
            Some("Trading Bot"),
        );
        // Plain title + thin body: not a plan.
        assert_eq!(plan_title("# Broker choice?", "OANDA is a good option."), None);
        // Empty guided title never records.
        assert_eq!(plan_title("# Plan: ", "## To-dos\n\n- [ ] x"), None);
    }
}
