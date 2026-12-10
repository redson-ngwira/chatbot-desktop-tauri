//! Owner-scoped terminal sessions (RP-F9/F9a, eng-11): Rust-minted
//! ids bound to `(owner, project, generation)`, verified on every op;
//! hidden-but-live sessions (hide ≠ close; scope change hides, never
//! silently destroys); close protocol (first close drains, second
//! forces — RP-F10 adaptation for PTYs); bounded retained transcript
//! and progress queue (RP-F5/F9a caps). The user terminal only — there
//! is deliberately **no model-callable surface** in this module.

use super::process::ProcessError;
use std::fmt;
use std::io;
use std::path::PathBuf;
use std::time::Duration;

mod lifecycle;
mod output;
mod registry;
mod threads;
mod types;

pub use registry::TerminalRegistry;
pub use types::{CloseOutcome, OutputBatch, PhaseView, SessionId, SessionInfo, parse_wire};

/// Global session cap (RP-F9a pin: ≤4 sessions).
pub const MAX_SESSIONS: usize = 4;
/// Retained transcript per session (RP-F9a: ≤1 MiB, tail kept).
pub const MAX_TRANSCRIPT_BYTES: usize = 1024 * 1024;
/// Optional-progress queue cap (RP-F5): drop-oldest, never block the PTY.
pub const PROGRESS_QUEUE_CAP: usize = 128;
/// Required-state channel cap for the sibling's bridge wiring (RP-F5).
pub const REQUIRED_QUEUE_CAP: usize = 1024;
/// Advisory drain grace (eng-11 DeepSeek ~3 s shape): a second close
/// forces immediately, so this is the caller's scheduling hint only.
pub const CLOSE_GRACE: Duration = Duration::from_secs(3);

/// Every registry rejection, as a handleable enum.
#[derive(Debug)]
pub enum SessionError {
    InvalidOwner,
    InvalidProject(PathBuf),
    MalformedId(String),
    /// Id names a live session under a different owner/project.
    Foreign,
    NotFound,
    CapExceeded,
    ShuttingDown,
    Exited,
    Process(ProcessError),
    Io(io::Error),
}
impl fmt::Display for SessionError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidOwner => write!(f, "terminal owner is invalid"),
            Self::InvalidProject(p) => write!(
                f,
                "terminal project {} is not an existing directory",
                p.display()
            ),
            Self::MalformedId(id) => write!(f, "malformed terminal session id {id:?}"),
            Self::Foreign => write!(f, "terminal session belongs to another owner/project"),
            Self::NotFound => write!(f, "terminal session not found"),
            Self::CapExceeded => write!(f, "terminal session cap reached ({MAX_SESSIONS})"),
            Self::ShuttingDown => write!(f, "terminal registry is shutting down"),
            Self::Exited => write!(f, "terminal session has exited"),
            Self::Process(e) => write!(f, "{e}"),
            Self::Io(e) => write!(f, "terminal i/o: {e}"),
        }
    }
}
impl std::error::Error for SessionError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Process(e) => Some(e),
            Self::Io(e) => Some(e),
            _ => None,
        }
    }
}
impl From<ProcessError> for SessionError {
    fn from(e: ProcessError) -> Self {
        Self::Process(e)
    }
}
impl From<io::Error> for SessionError {
    fn from(e: io::Error) -> Self {
        Self::Io(e)
    }
}
