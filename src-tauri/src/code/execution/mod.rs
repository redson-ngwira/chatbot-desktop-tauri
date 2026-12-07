//! Run/ticket lifecycle commands (RP-G/H): single active run, single-use
//! prepare->decide->execute tickets, replay + doom-loop guards at prepare,
//! fail-closed decisions at execute. Durable pending approvals are the
//! session's (TS) concern; tickets here are in-memory only.
//! `code_execution_capabilities` reports facts and grants nothing (RP-H6).
pub mod permissions;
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
pub use runs::{begin_at, capabilities_at, end_at};
pub use tickets::{execute_at, prepare_at};
