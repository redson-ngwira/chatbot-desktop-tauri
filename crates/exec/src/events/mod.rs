//! Events emitted by a non-interactive exec run.
//!
//! The event stream is deliberately small: a run starts, optionally
//! emits captured output per stream, and completes. Output events
//! carry whole captured chunks (the runner captures to completion
//! rather than streaming), so a host replaying events sees at most
//! one `stdout` and one `stderr` output event per run.

use serde::Deserialize;
use serde::Serialize;

/// One step of a non-interactive exec run.
///
/// Serialized as an internally tagged object with a kebab-case
/// `kind` discriminant, e.g.
/// `{"kind":"started","words":["echo","hi"],"cwd":"/tmp"}`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum ExecEvent {
    /// The command is about to run (policy allowed it).
    Started {
        /// The words that were executed, program first.
        words: Vec<String>,
        /// Working directory the command runs in.
        cwd: String,
    },
    /// Captured output on one stream.
    Output {
        /// `"stdout"` or `"stderr"`.
        stream: String,
        /// The captured text for that stream (lossy UTF-8).
        text: String,
    },
    /// The process finished.
    Completed {
        /// Exit code, or `None` when terminated by a signal.
        code: Option<i32>,
        /// Whether the process exited successfully (code 0).
        success: bool,
    },
}
