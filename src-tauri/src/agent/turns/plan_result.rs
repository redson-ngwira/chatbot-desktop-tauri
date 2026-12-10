//! Convert an explicitly returned Plan document into a review card.

use redchats_agent_core::session::{SessionService, convert::protocol_message_to_record};
use redchats_protocol::Message;

use crate::agent::{plans, state::AgentState};

const PLAN_GUIDANCE: &str = "\n\nPlan mode is read-only. Inspect the relevant project files and ask a question if the task cannot be planned yet. When you have a concrete implementation plan, begin the final response with a Markdown heading of the form `# Plan: <specific title>`, then give ordered changes and verification steps. Do not use that heading when asking a question or giving a status update.";

pub(super) fn request_history(history: &[Message]) -> Vec<Message> {
    let mut history = history.to_vec();
    if let Some(Message::User { text, .. }) = history.iter_mut().rev()
        .find(|message| matches!(message, Message::User { .. }))
    {
        text.push_str(PLAN_GUIDANCE);
    }
    history
}

pub(super) fn record_plan(
    state: &AgentState,
    sessions: &mut SessionService,
    session_id: &str,
    answer: &str,
) -> Result<(), String> {
    let Some((heading, body)) = answer.trim().split_once('\n') else { return Ok(()) };
    let Some(title) = heading.trim().strip_prefix("# Plan: ").map(str::trim)
        .filter(|title| !title.is_empty() && title.len() <= 240)
    else { return Ok(()) };
    let body = body.trim();
    if body.is_empty() { return Ok(()) }
    let Some(Message::Assistant { id, .. }) = sessions.messages(session_id).pop() else {
        return Err("The completed plan has no transcript message.".to_owned());
    };
    let id = format!("plan-doc-{id}");
    plans::save_inner(state, &id, title, body)?;
    let message = Message::Plan { id, title: title.to_owned(), summary: body.to_owned() };
    if !sessions.engine_mut().append_message(session_id, protocol_message_to_record(message), "now") {
        return Err("The conversation closed before the plan could be recorded.".to_owned());
    }
    Ok(())
}
