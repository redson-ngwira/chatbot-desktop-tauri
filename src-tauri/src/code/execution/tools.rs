//! Tool catalogue, argument parsing, dispatch, and the sandbox seam (RP-H7
//! kinds, RP-I8 check planning, RP-M6 `deny_unknown_fields`). Model-facing
//! names are the session allowlist (`stage_document` edit, `run_project_command`
//! check). The sandbox runner is sibling-owned `checks::sandbox`;
//! `HostSandboxRunner` adapts it here, and `UnavailableCheckSandbox` is the
//! fail-closed default until production state wires the host runner (RP-I4).

/// Model-facing tools this host dispatches (single catalogue home).
pub const TOOL_NAMES: &[&str] = &[
    "list_files",
    "read_file",
    "read_document",
    "find_paths",
    "search_files",
    "project_matches",
    "git_status",
    "project_context",
    "stage_document",
    "run_project_command",
    // Session-handled (C-47 producer): advertised so the model may
    // call it, but the session intercepts it before prepare/dispatch;
    // direct bridge calls refuse named in parse (see parse.rs).
    "ask_question",
];
/// Per-stream preview bound in check results (bytes, char-safe).
pub const CHECK_PREVIEW_BYTES: usize = 4096;

mod dispatch;
mod parse;
mod plan;
mod sandbox;

#[cfg(test)]
mod tests;

pub use dispatch::dispatch;
pub use parse::{
    EmptyArgs, ListFilesArgs, ParsedCall, PathArgs, QueryArgs, RunProjectCommandArgs,
    StageDocumentArgs, ToolArgs, parse_call,
};
pub use plan::{diff_counts, load_catalog, plan_check};
pub use sandbox::{
    CheckSandbox, HostSandboxRunner, SandboxOutput, SandboxRequest, UnavailableCheckSandbox,
};
