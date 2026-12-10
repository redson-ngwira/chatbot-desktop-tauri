//! Per-turn composer-mode enforcement at the final tool boundary.

use crate::session::TurnMode;

/// Allow only inspected read handlers in read-only modes. The shell
/// classifier is an approval heuristic and cannot enforce read-only I/O.
pub(super) fn refusal(mode: TurnMode, name: &str) -> Option<String> {
    if mode.permits_mutations() {
        return None;
    }

    match name {
        "read_file" | "read_document" | "grep" | "glob" | "list_files"
        | "find_paths" | "search_files" | "project_matches" => None,
        _ => Some(format!(
            "{} mode is read-only; {name} was not executed. Switch to Code mode to make changes.",
            mode.as_str()
        )),
    }
}
