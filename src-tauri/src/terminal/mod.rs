//! Terminal host module (RP-F9/F9a): owner-scoped user PTY sessions
//! behind the five additive command pins `terminal_start`,
//! `terminal_write`, `terminal_resize`, `terminal_close`,
//! `terminal_list`. Fresh code; `portable-pty` spawn (WS-K per RP-K7).
//!
//! Wiring contract for the sibling/coordinator (registration bodies
//! delegate here; DTOs below are the exact shapes exposed):
//! - Register each `terminal_*` fn below behind the `"main"`-webview
//!   gate (RP-F2). The `owner` argument must be populated by the host
//!   from its authenticated account state, **never trusted from the
//!   client**: these delegates treat it as the already-resolved owner
//!   and verify it against the session binding on every op.
//! - `project` must likewise be the host-resolved project root for
//!   that owner (the registry re-checks it is an existing directory
//!   and binds it into the session id at start).
//! - Manage one `TerminalRegistry` as Tauri state; output streaming
//!   to the frontend polls [`terminal_poll_output`]-equivalent core
//!   APIs (`TerminalRegistry::poll_output`/`transcript`) — RP-F5 caps:
//!   progress 128 (drop-oldest, [`session::PROGRESS_QUEUE_CAP`]),
//!   required state 1024 ([`session::REQUIRED_QUEUE_CAP`], sibling
//!   Channel sizing). Window close: wire `begin_shutdown` on first
//!   close and `force_shutdown` on second (RP-F10).
//! - The model has **no** surface here: no tool maps to these fns.

pub mod process;
pub mod session;

mod delegates;

pub use delegates::{
    TerminalCloseDto, TerminalInfoDto, TerminalPollDto, TerminalResizeDto, TerminalStartDto,
    TerminalWriteDto, terminal_close, terminal_list, terminal_poll_output, terminal_resize,
    terminal_start, terminal_write,
};
pub use process::{ShellKind, ShellProfile};
pub use session::{
    CLOSE_GRACE, CloseOutcome, MAX_SESSIONS, MAX_TRANSCRIPT_BYTES, OutputBatch, PROGRESS_QUEUE_CAP,
    PhaseView, REQUIRED_QUEUE_CAP, SessionError, SessionId, SessionInfo, TerminalRegistry,
    parse_wire,
};
