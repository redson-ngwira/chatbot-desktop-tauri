//! Pipe-backed session — the pre-PTY implementation, kept internal.
//!
//! The child (`sh` by default) is spawned with piped
//! stdin/stdout/stderr, so stdout and stderr stay separately tagged.
//! This backing is used by read-only sessions on every platform
//! ([`super::TerminalSession::spawn_command`] with `piped_stdin =
//! false`) and by interactive sessions off Unix (see
//! [`super::TerminalSession`]). Interactive Unix sessions use the
//! real PTY in [`super::pty_session`] instead.
//!
//! Threading: one writer thread owns the child's stdin and drains a
//! channel fed by [`PipeSession::write_line`]; two reader threads
//! (stdout, stderr) push tagged lines into one shared
//! [`ScrollbackRing`]. Dropping or killing a session kills the child.

use std::io::{BufRead, BufReader, Read, Write as _};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;

use crate::scrollback::{ScrollLine, ScrollbackRing, Stream};

use super::{SharedRing, TermError, lock};

/// Reader thread shared by the pipe streams: `read_until(b'\n')`
/// chunks are decoded lossily, so one invalid-UTF-8 byte cannot kill
/// a line (or the thread). A partial final line at EOF is pushed
/// too. Trailing `\n` (and a `\r` before it) is stripped, matching
/// the old `BufRead::lines` behaviour.
fn spawn_reader<R>(reader: R, stream: Stream, ring: SharedRing) -> JoinHandle<()>
where
    R: Read + Send + 'static,
{
    std::thread::spawn(move || {
        let mut buffered = BufReader::new(reader);
        let mut buf: Vec<u8> = Vec::new();
        loop {
            buf.clear();
            match buffered.read_until(b'\n', &mut buf) {
                // EOF with nothing buffered.
                Ok(0) => break,
                Ok(_) => {
                    if buf.last() == Some(&b'\n') {
                        buf.pop();
                    }
                    if buf.last() == Some(&b'\r') {
                        buf.pop();
                    }
                    let text = String::from_utf8_lossy(&buf).into_owned();
                    lock(&ring).push(ScrollLine { stream, text });
                }
                Err(_) => break,
            }
        }
    })
}

/// An interactive pipe-based shell session in a working directory.
/// Internal backing for [`super::TerminalSession`]; not part of the
/// public API.
pub(super) struct PipeSession {
    ring: SharedRing,
    /// Absolute scrollback cursor for `new_output` drains.
    cursor: Mutex<u64>,
    child: Mutex<Option<Child>>,
    /// Sender half of the writer-thread channel; taken on shutdown
    /// so the writer sees EOF and exits.
    stdin_tx: Mutex<Option<mpsc::Sender<String>>>,
    writer: Mutex<Option<JoinHandle<()>>>,
    readers: Mutex<Vec<JoinHandle<()>>>,
}

impl PipeSession {
    /// Spawn `program` + `args` directly (no shell) in `cwd` with
    /// piped stdout/stderr. Interactive sessions pass a shell with
    /// `piped_stdin = true`; read-only sessions pass their fixed
    /// command with `piped_stdin = false` (stdin is `/dev/null`, and
    /// writes are rejected at the wrapper layer).
    pub(super) fn spawn_command(
        cwd: &Path,
        program: &str,
        args: &[String],
        scrollback_lines: usize,
        piped_stdin: bool,
    ) -> Result<Self, TermError> {
        let mut child = Command::new(program)
            .args(args)
            .current_dir(cwd)
            .stdin(if piped_stdin {
                Stdio::piped()
            } else {
                Stdio::null()
            })
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|source| TermError::Spawn {
                program: program.to_string(),
                source,
            })?;

        let ring: SharedRing = Arc::new(Mutex::new(ScrollbackRing::new(scrollback_lines)));
        let mut reader_handles = Vec::new();
        if let Some(stdout) = child.stdout.take() {
            reader_handles.push(spawn_reader(stdout, Stream::Out, Arc::clone(&ring)));
        }
        if let Some(stderr) = child.stderr.take() {
            reader_handles.push(spawn_reader(stderr, Stream::Err, Arc::clone(&ring)));
        }

        let (stdin_tx, writer_handle) = match (piped_stdin, child.stdin.take()) {
            (true, Some(mut stdin)) => {
                let (tx, rx) = mpsc::channel::<String>();
                let handle = std::thread::spawn(move || {
                    while let Ok(line) = rx.recv() {
                        let mut payload = line;
                        if !payload.ends_with('\n') {
                            payload.push('\n');
                        }
                        if stdin.write_all(payload.as_bytes()).is_err() || stdin.flush().is_err() {
                            break;
                        }
                    }
                });
                (Some(tx), Some(handle))
            }
            _ => (None, None),
        };

        Ok(Self {
            ring,
            cursor: Mutex::new(0),
            child: Mutex::new(Some(child)),
            stdin_tx: Mutex::new(stdin_tx),
            writer: Mutex::new(writer_handle),
            readers: Mutex::new(reader_handles),
        })
    }

    /// Write one line to the child's stdin (a trailing newline is
    /// added when missing). The write happens on the writer thread;
    /// a `Send` here only fails once that thread is gone (child
    /// exited or session shutting down).
    pub(super) fn write_line(&self, text: &str) -> Result<(), TermError> {
        let tx = lock(&self.stdin_tx);
        let sender = tx.as_ref().ok_or(TermError::StdinUnavailable)?;
        sender
            .send(text.to_string())
            .map_err(|_| TermError::StdinUnavailable)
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

    /// Whether the child is still running.
    pub(super) fn is_alive(&self) -> bool {
        let mut child = lock(&self.child);
        match child.as_mut() {
            Some(child) => matches!(child.try_wait(), Ok(None)),
            None => false,
        }
    }

    /// Kill the child (if any) and reap helper threads. Idempotent:
    /// later calls are no-ops.
    pub(super) fn kill(&self) {
        self.shutdown();
    }

    /// The kill sequence: close stdin first (so the writer thread
    /// unblocks), kill/wait the child (so reader pipes hit EOF),
    /// then join every helper thread.
    fn shutdown(&self) {
        let sender = lock(&self.stdin_tx).take();
        drop(sender);

        {
            let mut child = lock(&self.child);
            if let Some(mut child) = child.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }

        if let Some(handle) = lock(&self.writer).take() {
            let _ = handle.join();
        }
        let handles = std::mem::take(&mut *lock(&self.readers));
        for handle in handles {
            let _ = handle.join();
        }
    }
}

impl Drop for PipeSession {
    fn drop(&mut self) {
        self.shutdown();
    }
}
