//! Terminal sessions and read-only agent terminals.
//!
//! Interactive [`TerminalSession`]s are backed by a **real PTY**
//! on Unix, allocated with `portable-pty` (see [`pty`]): the
//! shell's stdin/stdout/stderr are a tty, so prompts and tty
//! checks (`test -t 0`, `tty`) behave genuinely. Off Unix,
//! interactive sessions fall back to pipes behind the same API.
//!
//! Honest caveats:
//! - A PTY merges stdout and stderr, so PTY scrollback lines are
//!   all tagged [`Stream::Out`]; the merged stream is read
//!   line-wise with lossy UTF-8 decoding (invalid bytes become
//!   replacement characters, and newline-free output such as a
//!   prompt is held until the next newline or EOF).
//! - The tty echoes input and interactive shells print prompts,
//!   so scrollback can include echoed commands beside real output.
//! - [`ReadonlySession`]s are deliberately not PTY-backed: they run
//!   one fixed command with stdin closed and separately tagged
//!   stdout/stderr (see [`readonly`]).
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).

pub mod pty;
pub mod readonly;
pub mod scrollback;
pub mod settings;
pub mod process;
pub mod session;
mod delegates;

pub use pty::{TermError, TerminalSession};
pub use readonly::{AnySession, ReadonlySession, TerminalKind, spawn_readonly};
pub use scrollback::{ScrollLine, ScrollbackRing, Stream};
pub use settings::TerminalSettings;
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
