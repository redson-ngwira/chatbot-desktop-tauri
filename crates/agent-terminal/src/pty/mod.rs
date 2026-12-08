//! Terminal session: a real PTY on Unix, pipes elsewhere.
//!
//! Interactive sessions ([`TerminalSession::spawn`] /
//! [`TerminalSession::spawn_with_settings`]) allocate a genuine
//! pseudo-terminal via `portable-pty` on Unix (see the
//! `pty_session` module): the child's stdin/stdout/stderr are a
//! tty, so prompts, `test -t 0`, `tty`, and job control behave as
//! they would in a terminal emulator. Off Unix they fall back to
//! the pipe backing in the `pipe` module. Read-only sessions
//! always use the
//! pipe backing (fixed command, stdin `/dev/null`, stdout/stderr
//! tagged separately — see [`crate::readonly`]).
//!
//! PTY caveats, all inherent to a merged tty stream:
//! - stdout and stderr are merged; every PTY scrollback line is
//!   tagged `Stream::Out`.
//! - The tty echoes input, and an interactive shell prints a
//!   prompt, so scrollback can contain echoed commands (with any
//!   prompt prefix on the same line) next to real output.
//! - Scrollback is line-based: a reader thread splits the merged
//!   stream on `\n`, decoding each chunk lossily
//!   (`read_until(b'\n')` + `from_utf8_lossy`), so invalid UTF-8
//!   becomes replacement characters instead of dropping the line.
//!   Output without a trailing newline (e.g. a prompt) is held
//!   until the next newline or EOF.
//! - The PTY size is fixed at spawn (24x80); resize is not exposed.
//!
//! Threading (PTY): one reader thread pushes merged lines into the
//! shared [`ScrollbackRing`]; writes go straight to the master
//! writer under a lock. Dropping or killing a session kills the
//! child, drops writer/master, and joins the reader (which EOFs
//! once the child dies and the slave side closes).

mod pipe;
#[cfg(unix)]
mod pty_session;
#[cfg(all(test, unix))]
mod tests;

use std::path::Path;
use std::sync::{Mutex, MutexGuard};

#[cfg(unix)]
use pty_session::PtySession;

use crate::scrollback::{ScrollLine, ScrollbackRing};
use crate::settings::TerminalSettings;

use pipe::PipeSession;

/// Errors from terminal session lifecycle and writes.
#[derive(Debug, thiserror::Error)]
pub enum TermError {
    /// Spawning the child program failed.
    #[error("failed to spawn {program:?}: {source}")]
    Spawn {
        /// Program we tried to spawn.
        program: String,
        /// Underlying OS error.
        #[source]
        source: std::io::Error,
    },
    /// A write was attempted on a read-only terminal.
    #[error("terminal is read-only")]
    Readonly,
    /// A read-only terminal was given no command to run.
    #[error("read-only terminal command is empty")]
    EmptyCommand,
    /// The child's stdin pipe is gone (exited shell or no writer).
    /// Actual byte writes happen on the writer thread, so a dead
    /// pipe surfaces here on the *next* `write_line` once that
    /// thread has exited.
    #[error("child stdin is unavailable")]
    StdinUnavailable,
}

/// Shared scrollback behind the reader threads. Aliased for brevity.
type SharedRing = std::sync::Arc<Mutex<ScrollbackRing>>;

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    // A poisoned lock means a reader/writer thread panicked while
    // holding it; the ring contents are still the best available
    // history, so recover instead of cascading the panic.
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Which backing a [`TerminalSession`] drives.
enum Inner {
    /// Real PTY (Unix interactive sessions).
    #[cfg(unix)]
    Pty(PtySession),
    /// Pipes (read-only sessions everywhere; interactive off Unix).
    Pipe(PipeSession),
}

/// An interactive terminal session in a working directory.
///
/// Backed by a real PTY on Unix and by pipes off Unix; the public
/// API is identical either way. See the module docs for the merged
/// stdout/stderr, echo/prompt, and line-splitting caveats.
pub struct TerminalSession {
    inner: Inner,
}

impl TerminalSession {
    /// Spawn `sh` (see [`TerminalSettings::shell_or_default`]) in
    /// `cwd` with default settings.
    pub fn spawn(cwd: impl AsRef<Path>) -> Result<Self, TermError> {
        Self::spawn_with_settings(cwd, &TerminalSettings::default())
    }

    /// Spawn the configured shell in `cwd` under `settings`.
    pub fn spawn_with_settings(
        cwd: impl AsRef<Path>,
        settings: &TerminalSettings,
    ) -> Result<Self, TermError> {
        let program = settings.shell_or_default().to_string();
        Self::spawn_interactive(cwd.as_ref(), &program, settings.scrollback_lines)
    }

    /// Interactive spawn dispatch: PTY on Unix, pipe fallback
    /// elsewhere.
    #[cfg(unix)]
    fn spawn_interactive(
        cwd: &Path,
        program: &str,
        scrollback_lines: usize,
    ) -> Result<Self, TermError> {
        Ok(Self {
            inner: Inner::Pty(PtySession::spawn(cwd, program, scrollback_lines)?),
        })
    }

    /// Interactive spawn dispatch: PTY on Unix, pipe fallback
    /// elsewhere.
    #[cfg(not(unix))]
    fn spawn_interactive(
        cwd: &Path,
        program: &str,
        scrollback_lines: usize,
    ) -> Result<Self, TermError> {
        Self::spawn_command(cwd, program, &[], scrollback_lines, true)
    }

    /// Spawn `program` + `args` directly (no shell) in `cwd` on the
    /// pipe backing.
    ///
    /// Crate-internal shared constructor: read-only sessions pass
    /// their fixed command with `piped_stdin = false` (stdin is
    /// `/dev/null`, and writes are rejected at the wrapper layer);
    /// off Unix, interactive sessions pass a shell with
    /// `piped_stdin = true`.
    pub(crate) fn spawn_command(
        cwd: &Path,
        program: &str,
        args: &[String],
        scrollback_lines: usize,
        piped_stdin: bool,
    ) -> Result<Self, TermError> {
        Ok(Self {
            inner: Inner::Pipe(PipeSession::spawn_command(
                cwd,
                program,
                args,
                scrollback_lines,
                piped_stdin,
            )?),
        })
    }

    /// Write one line to the child's stdin (a trailing newline is
    /// added when missing).
    pub fn write_line(&self, text: &str) -> Result<(), TermError> {
        match &self.inner {
            #[cfg(unix)]
            Inner::Pty(session) => session.write_line(text),
            Inner::Pipe(session) => session.write_line(text),
        }
    }

    /// Snapshot of all retained scrollback since spawn, oldest first.
    pub fn scrollback(&self) -> Vec<ScrollLine> {
        match &self.inner {
            #[cfg(unix)]
            Inner::Pty(session) => session.scrollback(),
            Inner::Pipe(session) => session.scrollback(),
        }
    }

    /// Drain scrollback lines not yet returned by `new_output`.
    /// Lines evicted before being drained are skipped (the ring
    /// keeps only its newest lines); repeated calls return `[]`
    /// until more output arrives.
    pub fn new_output(&self) -> Vec<ScrollLine> {
        match &self.inner {
            #[cfg(unix)]
            Inner::Pty(session) => session.new_output(),
            Inner::Pipe(session) => session.new_output(),
        }
    }

    /// Whether the child is still running.
    pub fn is_alive(&self) -> bool {
        match &self.inner {
            #[cfg(unix)]
            Inner::Pty(session) => session.is_alive(),
            Inner::Pipe(session) => session.is_alive(),
        }
    }

    /// Kill the child (if any) and reap helper threads. Idempotent:
    /// later calls are no-ops.
    pub fn kill(&self) {
        match &self.inner {
            #[cfg(unix)]
            Inner::Pty(session) => session.kill(),
            Inner::Pipe(session) => session.kill(),
        }
    }
}

impl Drop for TerminalSession {
    fn drop(&mut self) {
        self.kill();
    }
}
