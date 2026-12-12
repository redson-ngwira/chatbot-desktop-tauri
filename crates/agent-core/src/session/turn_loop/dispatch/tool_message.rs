//! Protocol tool-message construction for dispatched calls.

use redchats_protocol::Message;

use serde_json::Value;

use super::string_field;
use crate::client::ToolCallReq;

/// Build the protocol tool message for `call`: display verb from the
/// tool name, target from its arguments (best-effort), `stat` and
/// pre-truncated `detail` from the outcome. The originating call
/// identity (`call_id`, original `name`, verbatim `args_json`) is
/// stored alongside so a later gateway round can rebuild the
/// server transcript exactly — host dispatch translations never
/// rewrite these stored originals.
pub(crate) fn tool_message(
    id: &str,
    call_id: &str,
    call: &ToolCallReq,
    stat: &str,
    detail: String,
) -> Message {
    Message::Tool {
        id: id.to_owned(),
        verb: verb_for(&call.name).to_owned(),
        target: target_for(call),
        stat: Some(stat.to_owned()),
        detail: Some(detail),
        diff: None,
        files: None,
        call_id: Some(call_id.to_owned()),
        name: Some(call.name.clone()),
        args_json: Some(call.args_json.clone()),
    }
}

fn verb_for(name: &str) -> &str {
    match name {
        "read_file" => "Read",
        "write_file" => "Wrote",
        "edit_file" => "Edited",
        "grep" | "search_files" => "Searched",
        "glob" | "list_files" => "Listed",
        "shell" | "run_command" | "run_project_command" | "run_project_check" => "Ran",
        "create_directory" => "Created",
        "task" => "Delegated",
        super::super::INSPECT_PREVIEW => "Inspected",
        super::super::INTERACT_WITH_PREVIEW => "Operated",
        super::super::START_DEV_SERVER => "Started",
        super::super::STOP_DEV_SERVER => "Stopped",
        super::super::WEB_FETCH => "Fetched",
        super::super::WEB_SEARCH => "Searched web",
        other => other,
    }
}

/// Best-effort display target: the call's path/command/pattern
/// argument, or the tool name when none is recoverable.
fn target_for(call: &ToolCallReq) -> String {
    if call.name == super::super::START_DEV_SERVER || call.name == super::super::STOP_DEV_SERVER {
        return "development server".to_owned();
    }
    if matches!(call.name.as_str(), super::super::INSPECT_PREVIEW | super::super::INTERACT_WITH_PREVIEW) {
        return "browser preview".to_owned();
    }
    let Ok(args) = serde_json::from_str::<Value>(&call.args_json) else {
        return call.name.clone();
    };
    for field in ["path", "program", "command", "pattern", "query", "url", "description"] {
        if let Some(value) = string_field(&args, field) {
            return value;
        }
    }
    call.name.clone()
}
