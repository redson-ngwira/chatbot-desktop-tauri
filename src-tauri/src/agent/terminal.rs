//! Agent-module seam to the real terminal implementation.
//!
//! User PTY sessions live in the sibling `crate::terminal` module
//! (`src-tauri/src/terminal/`): owner-scoped sessions behind the
//! `terminal_start` / `terminal_write` / `terminal_resize` /
//! `terminal_close` / `terminal_list` / `terminal_poll_output`
//! delegates. Those commands are registered via `host_commands` in
//! `lib.rs` against the main-webview gate (owner/project are
//! host-resolved there, never trusted from the client — see the
//! sibling module's wiring contract); this module copies no code —
//! it only re-exports the sibling module's real public surface so
//! agent code can speak of terminal types through the `agent` tree.

pub use crate::terminal::{
    CLOSE_GRACE, CloseOutcome, MAX_SESSIONS, MAX_TRANSCRIPT_BYTES, OutputBatch,
    PROGRESS_QUEUE_CAP, PhaseView, REQUIRED_QUEUE_CAP, SessionError, SessionId, SessionInfo,
    ShellKind, ShellProfile, TerminalCloseDto, TerminalInfoDto, TerminalPollDto,
    TerminalRegistry, TerminalResizeDto, TerminalStartDto, TerminalWriteDto, parse_wire,
    terminal_close, terminal_list, terminal_poll_output, terminal_resize, terminal_start,
    terminal_write,
};
