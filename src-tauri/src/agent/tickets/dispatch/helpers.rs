//! Small argument/result helpers for ticket dispatch.

use serde::Serialize;
use serde_json::Value;

use super::{DispatchResult, err_text};
use redchats_file_search::GrepMatch;

/// Successful host payload, serialised verbatim as the tool output
/// (the `*_inner` wire shapes the TS ports already consume).
pub(super) fn ok_json<T: Serialize>(value: T) -> DispatchResult {
    match serde_json::to_value(value) {
        Ok(output) => DispatchResult {
            ok: true,
            output: Some(output),
            error: None,
            outcome: None,
        },
        Err(error) => err_text(error.to_string()),
    }
}

/// Optional string-array field: absent/`null` is `None`; a JSON
/// array of strings is `Some`; anything else is an error detail.
pub(super) fn string_vec_field(args: &Value, field: &str) -> Result<Option<Vec<String>>, String> {
    match args.get(field) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Array(items)) => items
            .iter()
            .map(|item| {
                item.as_str()
                    .map(str::to_owned)
                    .ok_or_else(|| format!("\"{field}\" must be an array of strings"))
            })
            .collect::<Result<Vec<_>, _>>()
            .map(Some),
        Some(_) => Err(format!("\"{field}\" must be an array of strings")),
    }
}

pub(super) fn u64_field(args: &Value, field: &str) -> Result<Option<u64>, String> {
    match args.get(field) {
        None | Some(Value::Null) => Ok(None),
        Some(value) => value
            .as_u64()
            .map(Some)
            .ok_or_else(|| format!("\"{field}\" must be a non-negative integer")),
    }
}

pub(super) fn format_grep_matches(matches: &[GrepMatch]) -> String {
    if matches.is_empty() {
        "(no matches)".to_owned()
    } else {
        matches
            .iter()
            .map(|m| format!("{}:{}: {}", m.path.display(), m.line_no, m.line))
            .collect::<Vec<_>>()
            .join("\n")
    }
}


pub(super) fn exit_marker(code: Option<i32>) -> String {
    match code {
        Some(0) => String::new(),
        Some(code) => format!("[exit code: {code}]"),
        None => "[exit code: none (signaled or failed to start)]".to_owned(),
    }
}
