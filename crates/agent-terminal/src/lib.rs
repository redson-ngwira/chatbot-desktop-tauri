//! Pipe-based terminal sessions and read-only agent terminals.
//!
//! Honest scope: sessions are **pipes, not PTYs** — no pseudo-terminal
//! is allocated (see [`pty`]). The host may upgrade to a real PTY
//! later behind the same [`TerminalSession`] API. Neither interactive
//! nor read-only sessions claim TTY semantics (prompts, job control,
//! terminal signalling) today.
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).

pub mod pty;
pub mod readonly;
pub mod scrollback;
pub mod settings;

pub use pty::{TermError, TerminalSession};
pub use readonly::{AnySession, ReadonlySession, TerminalKind, spawn_readonly};
pub use scrollback::{ScrollLine, ScrollbackRing, Stream};
pub use settings::TerminalSettings;
