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
        super::super::SWITCH_MODE => "Switched",
        super::super::TODO_WRITE => "Updated",
        other => other,
    }
}

/// Last path component ("src/code" → "code"); `None` for "."/"/"
/// scopes, which would read as noise in a target line.
fn scope_name(path: &str) -> Option<String> {
    let trimmed = path.trim_end_matches('/');
    if trimmed.is_empty() || trimmed == "." { return None; }
    let last = trimmed.rsplit('/').next().filter(|part| !part.is_empty() && *part != ".")?;
    Some(last.to_owned())
}

fn number_field(args: &Value, fields: &[&str]) -> Option<u64> {
    fields.iter().find_map(|field| args.get(field).and_then(Value::as_u64))
}

/// Best-effort display target per tool (Cursor grammar): searches
/// name the pattern with their scope (`**/* in nsx`), reads carry
/// their line range (`risk.py L1-162`), everything else its
/// path/command/query argument, or the tool name when none is
/// recoverable.
fn target_for(call: &ToolCallReq) -> String {
    if call.name == super::super::START_DEV_SERVER || call.name == super::super::STOP_DEV_SERVER {
        return "development server".to_owned();
    }
    if matches!(call.name.as_str(), super::super::INSPECT_PREVIEW | super::super::INTERACT_WITH_PREVIEW) {
        return "browser preview".to_owned();
    }
    if call.name == super::super::SWITCH_MODE {
        return "Plan Mode".to_owned();
    }
    if call.name == super::super::TODO_WRITE {
        return "to-dos".to_owned();
    }
    let Ok(args) = serde_json::from_str::<Value>(&call.args_json) else {
        return call.name.clone();
    };
    let field = |name: &str| string_field(&args, name);
    match call.name.as_str() {
        "search_files" | "project_matches" | "grep" | "glob" | "find_paths" => {
            let pattern = field("pattern").or_else(|| field("query"));
            if let Some(pattern) = pattern {
                return match field("path").as_deref().and_then(scope_name) {
                    Some(scope) => format!("{pattern} in {scope}"),
                    None => pattern.to_owned(),
                };
            }
        }
        "read_file" | "read_document" => {
            if let Some(path) = field("path") {
                let start = number_field(&args, &["start_line", "startLine"]);
                let end = number_field(&args, &["end_line", "endLine"]);
                return match (start, end) {
                    (Some(start), Some(end)) if end >= start => format!("{path} L{start}-{end}"),
                    (Some(start), None) => format!("{path} L{start}"),
                    _ => path.to_owned(),
                };
            }
        }
        _ => {}
    }
    for field_name in ["path", "program", "command", "pattern", "query", "url", "description"] {
        if let Some(value) = string_field(&args, field_name) {
            return value;
        }
    }
    call.name.clone()
}

/// Attach the distinct result paths of a glob/search/grep success
/// so the expanded row can list them (Cursor's searched-files
/// list). Output grammars come from the dispatch formatters:
/// newline paths (glob), `path:line:col:` (search), `path:line:`
/// (grep). Capped; empty results attach nothing.
pub(crate) fn attach_files(message: &mut Message, name: &str, output: &str) {
    const MAX_FILES: usize = 99;
    let mut files: Vec<String> = Vec::new();
    let mut push = |path: &str| {
        let path = path.trim();
        if !path.is_empty() && !path.starts_with('(') && !files.iter().any(|f| f == path) && files.len() < MAX_FILES {
            files.push(path.to_owned());
        }
    };
    match name {
        "glob" | "find_paths" => {
            for line in output.lines() { push(line); }
        }
        "search_files" | "project_matches" => {
            for line in output.lines() {
                let mut parts = line.splitn(4, ':');
                let (Some(path), Some(line_no), Some(col)) = (parts.next(), parts.next(), parts.next()) else { continue };
                if line_no.trim().parse::<u64>().is_ok() && col.trim().parse::<u64>().is_ok() {
                    push(path);
                }
            }
        }
        "grep" => {
            for line in output.lines() {
                let mut parts = line.splitn(3, ':');
                let (Some(path), Some(line_no)) = (parts.next(), parts.next()) else { continue };
                if line_no.trim().parse::<u64>().is_ok() { push(path); }
            }
        }
        _ => return,
    }
    if !files.is_empty() {
        if let Message::Tool { files: slot, .. } = message {
            *slot = Some(files);
        }
    }
}
