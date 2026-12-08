//! Pipe-based terminal session — honestly **not** a PTY.
//!
//! No pseudo-terminal is allocated: the child (`sh` by default) is
//! spawned with piped stdin/stdout/stderr. That means no TTY line
//! discipline (no prompt redraw, no job control, no `Ctrl-C`
//! signalling through the terminal), which is exactly right for an
//! agent-driven shell but wrong for a human terminal emulator. The
//! host may upgrade this module to a real PTY later without changing
//! the [`TerminalSession`] API; until then, docs must not claim PTY
//! behaviour.
//!
//! Threading: one writer thread owns the child's stdin and drains a
//! channel fed by [`TerminalSession::write_line`]; two reader threads
//! (stdout, stderr) push tagged lines into one shared
//! [`ScrollbackRing`]. Dropping or killing a session kills the child.

use std::io::{BufRead, BufReader, Read, Write as _};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread::JoinHandle;

use crate::scrollback::{ScrollLine, ScrollbackRing, Stream};
use crate::settings::TerminalSettings;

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
type SharedRing = Arc<Mutex<ScrollbackRing>>;

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    // A poisoned lock means a reader/writer thread panicked while
    // holding it; the ring contents are still the best available
    // history, so recover instead of cascading the panic.
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn spawn_reader<R>(reader: R, stream: Stream, ring: SharedRing) -> JoinHandle<()>
where
    R: Read + Send + 'static,
{
    std::thread::spawn(move || {
        let buffered = BufReader::new(reader);
        for line in buffered.lines() {
            match line {
                Ok(text) => lock(&ring).push(ScrollLine { stream, text }),
                Err(_) => break,
            }
        }
    })
}

/// An interactive pipe-based shell session in a working directory.
pub struct TerminalSession {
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

impl TerminalSession {
    /// Spawn `sh` (see [`TerminalSettings::shell_or_default`]) in
    /// `cwd` with default settings.
    pub fn spawn(cwd: impl AsRef<Path>) -> Result<Self, TermError> {
        let settings = TerminalSettings::default();
        let program = settings.shell_or_default().to_string();
        Self::spawn_command(cwd.as_ref(), &program, &[], settings.scrollback_lines, true)
    }

    /// Spawn the configured shell in `cwd` under `settings`.
    pub fn spawn_with_settings(
        cwd: impl AsRef<Path>,
        settings: &TerminalSettings,
    ) -> Result<Self, TermError> {
        let program = settings.shell_or_default().to_string();
        Self::spawn_command(cwd.as_ref(), &program, &[], settings.scrollback_lines, true)
    }

    /// Spawn `program` + `args` directly (no shell) in `cwd`.
    ///
    /// Crate-internal shared constructor: interactive sessions pass
    /// a shell program with `piped_stdin = true`; read-only sessions
    /// pass their fixed command with `piped_stdin = false` (stdin is
    /// `/dev/null`, and writes are rejected at the wrapper layer).
    pub(crate) fn spawn_command(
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
    pub fn write_line(&self, text: &str) -> Result<(), TermError> {
        let tx = lock(&self.stdin_tx);
        let sender = tx.as_ref().ok_or(TermError::StdinUnavailable)?;
        sender
            .send(text.to_string())
            .map_err(|_| TermError::StdinUnavailable)
    }

    /// Snapshot of all retained scrollback since spawn, oldest first.
    pub fn scrollback(&self) -> Vec<ScrollLine> {
        lock(&self.ring).snapshot()
    }

    /// Drain scrollback lines not yet returned by `new_output`.
    /// Lines evicted before being drained are skipped (the ring
    /// keeps only its newest lines); repeated calls return `[]`
    /// until more output arrives.
    pub fn new_output(&self) -> Vec<ScrollLine> {
        let mut cursor = lock(&self.cursor);
        let (lines, next) = lock(&self.ring).lines_since(*cursor);
        *cursor = next;
        lines
    }

    /// Whether the child is still running.
    pub fn is_alive(&self) -> bool {
        let mut child = lock(&self.child);
        match child.as_mut() {
            Some(child) => matches!(child.try_wait(), Ok(None)),
            None => false,
        }
    }

    /// Kill the child (if any) and reap helper threads. Idempotent:
    /// later calls are no-ops.
    pub fn kill(&self) {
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

impl Drop for TerminalSession {
    fn drop(&mut self) {
        self.shutdown();
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::time::{Duration, Instant};

    /// Minimal unique temp dir that cleans itself up (no extra dev
    /// dependency needed for these tests).
    struct TestDir(std::path::PathBuf);

    impl TestDir {
        fn new(tag: &str) -> Self {
            static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
            let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            let nanos = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let path = std::env::temp_dir().join(format!(
                "redchats-agent-terminal-{tag}-{}-{nanos}-{n}",
                std::process::id()
            ));
            std::fs::create_dir_all(&path).expect("create temp dir");
            Self(path)
        }
        fn path(&self) -> &std::path::Path {
            &self.0
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    /// Poll `session` until its scrollback (or a drained batch)
    /// contains `needle`, or the deadline passes.
    fn wait_for(session: &TerminalSession, needle: &str) -> Vec<ScrollLine> {
        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            let snapshot = session.scrollback();
            if snapshot.iter().any(|l| l.text.contains(needle)) {
                return snapshot;
            }
            assert!(
                Instant::now() < deadline,
                "timed out waiting for {needle:?}; scrollback so far: {:?}",
                session.scrollback()
            );
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    #[test]
    fn writes_line_to_shell_and_captures_output() {
        let dir = TestDir::new("interactive");
        let session = TerminalSession::spawn(dir.path()).expect("spawn sh");
        assert!(session.is_alive());

        session.write_line("echo hello\n").expect("write echo");
        let snapshot = wait_for(&session, "hello");
        assert!(
            snapshot
                .iter()
                .any(|l| l.stream == Stream::Out && l.text.contains("hello"))
        );

        session.kill();
        assert!(!session.is_alive());
    }

    #[test]
    fn write_line_without_newline_still_executes() {
        let dir = TestDir::new("no-newline");
        let session = TerminalSession::spawn(dir.path()).expect("spawn sh");
        session.write_line("echo bare").expect("write echo");
        wait_for(&session, "bare");
        session.kill();
    }

    #[test]
    fn new_output_drains_unseen_only() {
        let dir = TestDir::new("drain");
        let session = TerminalSession::spawn(dir.path()).expect("spawn sh");
        session.write_line("echo first-batch\n").expect("write");
        wait_for(&session, "first-batch");

        // First drain returns what scrollback() may also show; we
        // only require it contains the line and a second immediate
        // drain yields nothing new without further output.
        let drained = session.new_output();
        assert!(drained.iter().any(|l| l.text.contains("first-batch")));
        let drained_again = session.new_output();
        assert!(drained_again.is_empty(), "second drain: {drained_again:?}");

        session.kill();
    }

    #[test]
    fn stderr_lines_are_tagged_err() {
        let dir = TestDir::new("stderr");
        let session = TerminalSession::spawn(dir.path()).expect("spawn sh");
        session
            .write_line("echo oops-message >&2\n")
            .expect("write");
        let snapshot = wait_for(&session, "oops-message");
        assert!(
            snapshot
                .iter()
                .any(|l| l.stream == Stream::Err && l.text.contains("oops-message"))
        );
        session.kill();
    }

    #[test]
    fn spawn_in_missing_dir_errors() {
        let missing = std::env::temp_dir().join(format!(
            "redchats-agent-terminal-missing-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&missing);
        let result = TerminalSession::spawn(&missing);
        assert!(matches!(result, Err(TermError::Spawn { .. })));
    }
}
