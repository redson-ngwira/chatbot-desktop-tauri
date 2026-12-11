//! Document canvas instructions and cards for actual workspace writes.

use std::{collections::HashSet, path::Path};
use redchats_agent_core::session::{SessionService, convert::protocol_message_to_record};
use redchats_protocol::Message;

const GUIDANCE: &str = r#"

Create the visual artifact using write_file at a project-relative path ending in .canvas.html.
Write a complete HTML document with a meaningful <title>, inline CSS, readable layout and semantic text, tables, or inline SVG graphics as appropriate.
Use user-provided data or label examples clearly. Self-contained resources only. Use native HTML interactions, such as details/summary. Scripts and network dependencies are unavailable inside the preview.
For an existing .canvas.json or .canvas.html, keep its path on edit and preserve any existing content the user asked to keep. Fix invalid documents in the file.
Report the artifact only after it is written. Give a concise description, without pasting source or JSON into the reply."#;

pub(super) fn prepare(history: &mut [Message]) {
    if let Some(Message::User { text, .. }) = history.iter_mut().rev()
        .find(|message| matches!(message, Message::User { .. }))
        && text.starts_with("/canvas ")
    {
        text.push_str(GUIDANCE);
    }
}

pub(super) fn record(
    sessions: &mut SessionService, session_id: &str, root: &Path, new_messages: &[Message],
) {
    let mut seen = HashSet::new();
    for message in new_messages.iter().rev() {
        let Message::Tool { id, name: Some(name), stat: Some(stat), args_json: Some(args), .. } = message else { continue };
        if stat != "done" || !matches!(name.as_str(), "write_file" | "edit_file") {
            continue;
        }
        let Ok(args) = serde_json::from_str::<serde_json::Value>(args) else { continue };
        let Some(path) = args["path"].as_str().filter(|path| path.ends_with(".canvas.json") || path.ends_with(".canvas.html")) else { continue };
        if !seen.insert(path.to_owned()) {
            continue;
        }
        let Ok(target) = redchats_code_core::resolve(root, Path::new(path)) else { continue };
        let Ok(Some(source)) = redchats_code_core::snapshot(&target) else { continue };
        let title = if path.ends_with(".canvas.html") {
            redchats_agent_canvas::registry::html_title(source.as_bytes())
        } else {
            redchats_agent_canvas::document_title(source.as_bytes())
        };
        let Some(title) = title else { continue };
        sessions.engine_mut().append_message(session_id, protocol_message_to_record(Message::CanvasArtifact {
            id: format!("canvas-{id}"), title, file: path.replace('\\', "/"),
        }), "now");
    }
}
