//! Per-turn composer-mode enforcement at the final tool boundary.

use crate::session::TurnMode;

/// Allow only inspected read handlers in read-only modes. The shell
/// classifier is an approval heuristic and cannot enforce read-only I/O.
pub(in crate::session::turn_loop) fn permits(mode: TurnMode, name: &str) -> bool {
    mode.permits_mutations()
        || (mode == TurnMode::WorktreeWorker && matches!(name, "write_file" | "edit_file" | "create_directory"))
        || matches!(
        name,
        "read_file" | "read_document" | "grep" | "glob" | "list_files"
        | "find_paths" | "search_files" | "project_matches" | "background_tasks"
    )
}

pub(super) fn refusal(mode: TurnMode, name: &str) -> Option<String> {
    (!permits(mode, name)).then(|| {
        format!(
            "{} mode is read-only; {name} was not executed. Switch to Code mode to make changes.",
            mode.as_str()
        )
    })
}
