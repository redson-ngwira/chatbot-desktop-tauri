//! Per-turn host event emission for `agent_send_message`: one
//! `Message` upsert per newly appended protocol message, the
//! session-updated notice, the workspace files-changed notice for
//! done writes/edits, and the terminal turn event. Extracted from
//! `turns.rs` so the send command's queue-chaining loop can emit
//! identically for the initial turn and each chained follow-up.

use tauri::{AppHandle, Emitter};

use redchats_protocol::Message;

use super::TurnRun;
use super::dto::event_for_message;
use crate::agent::protocol::{AGENT_EVENT, FILES_CHANGED_EVENT, AgentEvent as HostAgentEvent};

/// Emit the host events for one settled turn, in the order the
/// pre-queue send path used: message upserts, `SessionUpdated`,
/// files-changed (when the turn wrote/edited files), then
/// `TurnError` for an `error` result or `TurnDone` otherwise.
pub(crate) fn emit_run_events(app: &AppHandle, session_id: &str, run: &TurnRun) {
    for message in &run.new_messages {
        let _ = app.emit(AGENT_EVENT, event_for_message(session_id, message));
    }
    // Title/root changes during the turn: frontend re-lists sessions.
    let _ = app.emit(
        AGENT_EVENT,
        HostAgentEvent::SessionUpdated {
            session_id: session_id.to_owned(),
        },
    );
    // Workspace mutations notify file panes (`code:files-changed`).
    let changed_paths: Vec<String> = run
        .new_messages
        .iter()
        .filter_map(|message| match message {
            Message::Tool {
                name: Some(name),
                target,
                stat: Some(stat),
                ..
            } if stat == "done" && matches!(name.as_str(), "write_file" | "edit_file" | "create_directory") => {
                Some(target.clone())
            }
            _ => None,
        })
        .collect();
    if !changed_paths.is_empty() {
        let _ = app.emit(
            FILES_CHANGED_EVENT,
            serde_json::json!({ "paths": changed_paths }),
        );
    }
    if run.result.status == "error" {
        let _ = app.emit(
            AGENT_EVENT,
            HostAgentEvent::TurnError {
                session_id: session_id.to_owned(),
                message: run.result.text.clone().unwrap_or_default(),
            },
        );
    } else {
        let _ = app.emit(
            AGENT_EVENT,
            HostAgentEvent::TurnDone {
                session_id: session_id.to_owned(),
                worked_label: None,
            },
        );
    }
}
