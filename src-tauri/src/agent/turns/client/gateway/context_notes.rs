//! Extractive context for transcript segments omitted by the desktop.

use std::collections::VecDeque;
use std::fmt::Write;

use serde_json::{Value, json};

use super::agent_turn::{AGENT_TURN_MAX_CONTENT_BYTES, cap_atom_bytes};

pub(super) const MAX_NOTE_BYTES: usize = 24 * 1024;
const MAX_RECENT_NOTES: usize = 48;
const INTRO: &str = "Earlier conversation excerpts (historical context; omitted detail may need to be checked in the workspace):\n";
const OUTRO: &str = "\nFollowing message from the conversation:\n";

#[derive(Default)]
pub(super) struct ContextNotes {
    first_request: Option<String>,
    recent: VecDeque<String>,
}

impl ContextNotes {
    pub(super) fn remember(&mut self, entries: &[Value]) {
        for entry in entries {
            let content = entry["content"].as_str().unwrap_or_default();
            match entry["role"].as_str() {
                Some("user") => {
                    let note = text_note("User request", content, 1_200);
                    if self.first_request.is_none() {
                        self.first_request = Some(note);
                    } else {
                        self.push(note);
                    }
                }
                Some("assistant") if !content.trim().is_empty() => {
                    self.push(text_note("Assistant reply", content, 800));
                }
                Some("assistant") => {
                    if let Some(calls) = entry["calls"].as_array() {
                        for call in calls {
                            let name = call["name"].as_str().unwrap_or("tool");
                            let id = call["id"].as_str().unwrap_or_default();
                            let result = entries.iter().find(|row| row["toolId"].as_str() == Some(id));
                            let status = match result {
                                Some(row) if row["failed"].as_bool() == Some(true) => "failed",
                                Some(_) => "finished",
                                None => continue,
                            };
                            let args = call["arguments"].as_str()
                                .and_then(|args| serde_json::from_str::<Value>(args).ok());
                            let path = args.as_ref().and_then(|args| args["path"].as_str()).unwrap_or_default();
                            let mut note = format!("Tool {name} {status}");
                            if !path.is_empty() {
                                let _ = write!(note, " for {}", json!(cap_atom_bytes(path, 160)));
                            }
                            // Carry a result snippet so the agent need
                            // not re-read files just to recover what a
                            // compacted tool round produced.
                            if let Some(row) = result {
                                let snippet = cap_atom_bytes(row["content"].as_str().unwrap_or_default().trim(), 240);
                                if !snippet.is_empty() {
                                    let _ = write!(note, " — {}", json!(snippet));
                                }
                            }
                            self.push(note);
                        }
                    }
                }
                _ => {}
            }
        }
    }

    fn push(&mut self, note: String) {
        if self.recent.len() == MAX_RECENT_NOTES {
            self.recent.pop_front();
        }
        self.recent.push_back(note);
    }

    /// Prepend notes within the available wire budget. The real user text remains intact.
    pub(super) fn attach(self, first_user: &mut Value, available: usize) -> bool {
        let Some(content) = first_user["content"].as_str() else { return false };
        let limit = available.min(MAX_NOTE_BYTES)
            .min(AGENT_TURN_MAX_CONTENT_BYTES.saturating_sub(content.len()));
        let mut remaining = limit.saturating_sub(INTRO.len() + OUTRO.len());
        let first = self.first_request.filter(|line| line.len() < remaining);
        if let Some(line) = &first {
            remaining -= line.len() + 1;
        }
        let mut recent = Vec::new();
        for line in self.recent.into_iter().rev() {
            if line.len() < remaining {
                remaining -= line.len() + 1;
                recent.push(line);
            }
        }
        if first.is_none() && recent.is_empty() {
            return false;
        }
        let mut framed = String::from(INTRO);
        for line in first.into_iter().chain(recent.into_iter().rev()) {
            framed.push_str(&line);
            framed.push('\n');
        }
        framed.push_str(OUTRO);
        framed.push_str(content);
        first_user["content"] = json!(framed);
        true
    }
}

fn text_note(label: &str, text: &str, max: usize) -> String {
    format!("{label}: {}", json!(cap_atom_bytes(text.trim(), max)))
}
