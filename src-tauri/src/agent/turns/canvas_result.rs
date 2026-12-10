//! Document canvas instructions and cards for actual workspace writes.

use std::{collections::HashSet, path::Path};
use redchats_agent_core::session::{SessionService, convert::protocol_message_to_record};
use redchats_protocol::Message;

const GUIDANCE: &str = r#"

Create a canvas by calling write_file with a project-relative name ending in .canvas.json. Use JSON {"version":1,"title":"Title","blocks":[...]}. Supported blocks:
{"type":"text","title":"Optional heading","text":"Plain text"},
{"type":"stat","title":"Metric","value":42},
{"type":"table","title":"Optional table title","columns":["Name","Count"],"rows":[["Example",42]]},
{"type":"bar","title":"Optional heading","labels":["Jan","Feb"],"values":[5,8]},
{"type":"line","title":"Optional heading","labels":["Jan","Feb"],"values":[5,8]}.
Use at most 24 blocks and keep the whole document below 64 KiB. Chart values must be nonnegative. Use source data the user provided or identify examples explicitly. Report the file only after the write tool succeeds."#;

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
        let Some(path) = args["path"].as_str().filter(|path| path.ends_with(".canvas.json")) else { continue };
        if !seen.insert(path.to_owned()) {
            continue;
        }
        let Ok(target) = redchats_code_core::resolve(root, Path::new(path)) else { continue };
        let Ok(Some(source)) = redchats_code_core::snapshot(&target) else { continue };
        let Some(title) = redchats_agent_canvas::document_title(source.as_bytes()) else { continue };
        sessions.engine_mut().append_message(session_id, protocol_message_to_record(Message::CanvasArtifact {
            id: format!("canvas-{id}"), title, file: path.replace('\\', "/"),
        }), "now");
    }
}
