//! Run/ticket lifecycle commands (RP-G/H + RP-U5/F18): the bounded
//! run registry (cap 8) replaces the single-active-run admission;
//! the legacy ticket slot still binds prepare/execute to one run at
//! a time (multi-run ticket routing is the tickets owner's seam).
//! Single-use prepare->decide->execute tickets, replay + doom-loop
//! guards at prepare, fail-closed decisions at execute. Durable
//! pending approvals are the session's (TS) concern; tickets here
//! are in-memory only.
//! `code_execution_capabilities` reports facts and grants nothing (RP-H6).
pub mod delegation_dto;
pub mod parallel;
pub mod permissions;
pub mod registry;
pub mod subagents;
pub mod tools;

mod commands;
mod runs;
mod tickets;

#[cfg(test)]
mod tests;

pub use commands::{
    __cmd__code_begin_run, __cmd__code_end_run, __cmd__code_execute_tool,
    __cmd__code_execution_capabilities, __cmd__code_prepare_tool,
    __tauri_command_name_code_begin_run, __tauri_command_name_code_end_run,
    __tauri_command_name_code_execute_tool, __tauri_command_name_code_execution_capabilities,
    __tauri_command_name_code_prepare_tool, code_begin_run, code_end_run, code_execute_tool,
    code_execution_capabilities, code_prepare_tool,
};
pub use runs::{begin_at, begin_delegated_at, capabilities_at, end_at};
pub use tickets::{execute_at, prepare_at};
