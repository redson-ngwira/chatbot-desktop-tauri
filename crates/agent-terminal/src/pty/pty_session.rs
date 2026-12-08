//! Real-PTY interactive session (Unix), via `portable-pty`.
//!
//! Mirrors the host's existing PTY idioms in
//! `src-tauri/src/terminal/process/spawn.rs`:
//! `native_pty_system().openpty(PtySize { .. })`,
//! `CommandBuilder` with `cwd`/`env`, `slave.spawn_command(cmd)`,
//! `master.take_writer()` / `master.try_clone_reader()`, and the
//! slave end dropped right after spawn so reader EOF tracks child
//! exit. Size is fixed at open (24 rows x 80 cols); resize is not
//! exposed through [`super::TerminalSession`].
//!
//! A PTY merges the child's stdout and stderr into one stream, so
//! every scrollback line from this backing is tagged
//! [`Stream::Out`] — stderr cannot be told apart. The terminal also
//! echoes input and may print a shell prompt, so scrollback lines
//! can include the echoed command (and any prompt prefix on the
//! same line) in addition to real output. Output is read line-wise
//! (`read_until(b'\n')` + lossy UTF-8); a prompt with no trailing
//! newline is held until the next newline or EOF.

use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;

use portable_pty::{Child, CommandBuilder, MasterPty, PtySize};

use crate::scrollback::{ScrollLine, ScrollbackRing, Stream};

use super::{SharedRing, TermError, lock};

/// portable-pty reports `anyhow::Error`; flatten to `io` at this
/// boundary (same style as the src-tauri PTY layer) so
/// [`TermError::Spawn`] keeps its existing shape.
fn pty_err(program: &str, error: impl std::fmt::Display) -> TermError {
    TermError::Spawn {
        program: program.to_string(),
        source: io::Error::other(error.to_string()),
    }
}

/// Reader thread over the PTY master: `read_until(b'\n')` chunks
/// are decoded lossily, so one invalid-UTF-8 byte cannot kill a
/// line (or the thread). A partial final line at EOF is pushed
/// too. Trailing `\n` (and the `\r` the tty line discipline adds
/// before it) is stripped.
fn spawn_reader(reader: Box<dyn Read + Send>, ring: SharedRing) -> JoinHandle<()> {
    std::thread::spawn(move || {
        let mut buffered = BufReader::new(reader);
        let mut buf: Vec<u8> = Vec::new();
        loop {
            buf.clear();
            match buffered.read_until(b'\n', &mut buf) {
                // EOF: child exited and the slave side closed.
                Ok(0) => break,
                Ok(_) => {
                    if buf.last() == Some(&b'\n') {
                        buf.pop();
                    }
                    if buf.last() == Some(&b'\r') {
                        buf.pop();
                    }
                    let text = String::from_utf8_lossy(&buf).into_owned();
                    // PTY output is one merged stream: always Out.
                    lock(&ring).push(ScrollLine {
                        stream: Stream::Out,
                        text,
                    });
                }
                Err(_) => break,
            }
        }
    })
}

/// An interactive PTY-backed shell session in a working directory.
/// Internal backing for [`super::TerminalSession`]; not part of the
/// public API.
pub(super) struct PtySession {
    ring: SharedRing,
    /// Absolute scrollback cursor for `new_output` drains.
    cursor: Mutex<u64>,
    /// `try_wait`/`kill` need `&mut`, hence the `Mutex`.
    child: Mutex<Option<Box<dyn Child + Send + Sync>>>,
    writer: Mutex<Option<Box<dyn Write + Send>>>,
    master: Mutex<Option<Box<dyn MasterPty + Send>>>,
    reader: Mutex<Option<JoinHandle<()>>>,
    /// Idempotent-kill guard: only the first `kill`/`Drop` runs the
    /// shutdown sequence.
    killed: AtomicBool,
}

impl PtySession {
    /// Open a 24x80 PTY and spawn `program` (no extra args) on its
    /// slave side in `cwd`, with `TERM=xterm-256color` (mirroring
    /// the src-tauri PTY spawn; no login flags are forced).
    pub(super) fn spawn(
        cwd: &Path,
        program: &str,
        scrollback_lines: usize,
    ) -> Result<Self, TermError> {
        // Check cwd up front (like src-tauri's spawn_pty): a bad
        // cwd must surface as TermError::Spawn, not a child that
        // dies cryptically after fork.
        if !cwd.is_dir() {
            return Err(TermError::Spawn {
                program: program.to_string(),
                source: io::Error::new(
                    io::ErrorKind::NotFound,
                    format!("terminal cwd {} is not a directory", cwd.display()),
                ),
            });
        }

        let system = portable_pty::native_pty_system();
        let pair = system
            .openpty(PtySize {
                rows: 24,
                cols: 80,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| pty_err(program, e))?;
        let portable_pty::PtyPair { slave, master } = pair;

        let mut cmd = CommandBuilder::new(program);
        cmd.cwd(cwd);
        cmd.env("TERM", "xterm-256color");
        let mut child = slave.spawn_command(cmd).map_err(|e| pty_err(program, e))?;
        // Drop the slave end so reader EOF tracks child exit.
        drop(slave);

        let reader = match master.try_clone_reader() {
            Ok(reader) => reader,
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(pty_err(program, e));
            }
        };
        let writer = match master.take_writer() {
            Ok(writer) => writer,
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(pty_err(program, e));
            }
        };

        let ring: SharedRing = Arc::new(Mutex::new(ScrollbackRing::new(scrollback_lines)));
        let reader_handle = spawn_reader(reader, Arc::clone(&ring));

        Ok(Self {
            ring,
            cursor: Mutex::new(0),
            child: Mutex::new(Some(child)),
            writer: Mutex::new(Some(writer)),
            master: Mutex::new(Some(master)),
            reader: Mutex::new(Some(reader_handle)),
            killed: AtomicBool::new(false),
        })
    }

    /// Write one line to the PTY master (a trailing newline is
    /// added when missing) and flush, under the writer lock.
    pub(super) fn write_line(&self, text: &str) -> Result<(), TermError> {
        let mut payload = text.to_string();
        if !payload.ends_with('\n') {
            payload.push('\n');
        }
        let mut writer = lock(&self.writer);
        let writer = writer.as_mut().ok_or(TermError::StdinUnavailable)?;
        writer
            .write_all(payload.as_bytes())
            .map_err(|_| TermError::StdinUnavailable)?;
        writer.flush().map_err(|_| TermError::StdinUnavailable)
    }

    /// Snapshot of all retained scrollback since spawn, oldest first.
    pub(super) fn scrollback(&self) -> Vec<ScrollLine> {
        lock(&self.ring).snapshot()
    }

    /// Drain scrollback lines not yet returned by `new_output`.
    pub(super) fn new_output(&self) -> Vec<ScrollLine> {
        let mut cursor = lock(&self.cursor);
        let (lines, next) = lock(&self.ring).lines_since(*cursor);
        *cursor = next;
        lines
    }

    /// Whether the child is still running (`try_wait` `Ok(None)`).
    pub(super) fn is_alive(&self) -> bool {
        let mut child = lock(&self.child);
        match child.as_mut() {
            Some(child) => matches!(child.try_wait(), Ok(None)),
            None => false,
        }
    }

    /// Kill the child (if any) and reap the reader thread.
    /// Idempotent: later calls are no-ops.
    pub(super) fn kill(&self) {
        self.shutdown();
    }

    /// The kill sequence: kill/wait the child (so the slave side
    /// closes and the reader EOFs), then drop writer and master,
    /// then join the reader thread. Guarded so only the first
    /// caller (explicit `kill` or `Drop`) runs it.
    fn shutdown(&self) {
        if self.killed.swap(true, Ordering::SeqCst) {
            return;
        }

        {
            let mut child = lock(&self.child);
            if let Some(mut child) = child.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }

        drop(lock(&self.writer).take());
        drop(lock(&self.master).take());

        if let Some(handle) = lock(&self.reader).take() {
            let _ = handle.join();
        }
    }
}

impl Drop for PtySession {
    fn drop(&mut self) {
        self.shutdown();
    }
}
