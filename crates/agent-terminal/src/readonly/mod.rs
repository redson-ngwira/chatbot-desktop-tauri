//! Read-only (agent-observed) terminals, Zed-style.
//!
//! A [`ReadonlySession`] runs one fixed command — program plus args,
//! spawned directly with **no shell** — captures its output into
//! scrollback, and rejects every write with [`TermError::Readonly`].
//! The agent can watch a long-running command (build, server, test
//! run) without being able to type into it. Interactive typing is
//! what [`crate::pty::TerminalSession`] is for.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::pty::{TermError, TerminalSession};
use crate::scrollback::ScrollLine;

/// Whether a terminal accepts input or only reports output.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TerminalKind {
    /// Interactive shell; writes go to the child's stdin.
    Interactive,
    /// Fixed-command observer; writes are rejected.
    Readonly,
}

/// A fixed-command terminal whose input is permanently closed.
///
/// The command is given once at spawn and never changes; its stdin
/// is `/dev/null` (see [`spawn_readonly`]).
pub struct ReadonlySession {
    inner: TerminalSession,
}

impl ReadonlySession {
    /// Run `command_words` (`[program, args...]`, no shell) in
    /// `cwd`, capturing stdout/stderr into scrollback.
    ///
    /// # Errors
    /// [`TermError::EmptyCommand`] when `command_words` is empty;
    /// [`TermError::Spawn`] when the program cannot start.
    pub fn spawn(cwd: impl AsRef<Path>, command_words: &[String]) -> Result<Self, TermError> {
        Ok(Self {
            inner: spawn_readonly_inner(cwd.as_ref(), command_words)?,
        })
    }

    /// Read-only terminals never accept input.
    pub fn write_line(&self, _text: &str) -> Result<(), TermError> {
        Err(TermError::Readonly)
    }

    /// Retained scrollback since spawn, oldest first.
    pub fn scrollback(&self) -> Vec<ScrollLine> {
        self.inner.scrollback()
    }

    /// Drain scrollback lines not yet returned by `new_output`.
    pub fn new_output(&self) -> Vec<ScrollLine> {
        self.inner.new_output()
    }

    /// Whether the fixed command is still running.
    pub fn is_alive(&self) -> bool {
        self.inner.is_alive()
    }

    /// Kill the fixed command (if still running). Idempotent.
    pub fn kill(&self) {
        self.inner.kill();
    }

    /// This session's kind: always [`TerminalKind::Readonly`].
    pub fn kind(&self) -> TerminalKind {
        TerminalKind::Readonly
    }
}

/// Spawn a read-only terminal running a fixed command in `cwd`.
///
/// `command_words[0]` is the program and the rest are its arguments,
/// passed straight to [`std::process::Command`] — no shell parsing,
/// quoting, or expansion happens. See [`ReadonlySession`].
pub fn spawn_readonly(
    cwd: impl AsRef<Path>,
    command_words: &[String],
) -> Result<ReadonlySession, TermError> {
    ReadonlySession::spawn(cwd, command_words)
}

fn spawn_readonly_inner(
    cwd: &Path,
    command_words: &[String],
) -> Result<TerminalSession, TermError> {
    let (program, args) = command_words.split_first().ok_or(TermError::EmptyCommand)?;
    if program.trim().is_empty() {
        return Err(TermError::EmptyCommand);
    }
    let scrollback_lines = crate::settings::TerminalSettings::default().scrollback_lines;
    TerminalSession::spawn_command(cwd, program, args, scrollback_lines, false)
}

/// Either kind of terminal behind one surface, for hosts that hold
/// both. Writes dispatch on the variant, so a read-only terminal
/// still rejects input with [`TermError::Readonly`].
pub enum AnySession {
    /// Interactive pipe shell.
    Interactive(TerminalSession),
    /// Fixed-command observer.
    Readonly(ReadonlySession),
}

impl AnySession {
    /// Which kind this session is.
    pub fn kind(&self) -> TerminalKind {
        match self {
            Self::Interactive(_) => TerminalKind::Interactive,
            Self::Readonly(_) => TerminalKind::Readonly,
        }
    }

    /// Write a line; read-only sessions always return
    /// [`TermError::Readonly`].
    pub fn write_line(&self, text: &str) -> Result<(), TermError> {
        match self {
            Self::Interactive(session) => session.write_line(text),
            Self::Readonly(session) => session.write_line(text),
        }
    }

    /// Retained scrollback since spawn, oldest first.
    pub fn scrollback(&self) -> Vec<ScrollLine> {
        match self {
            Self::Interactive(session) => session.scrollback(),
            Self::Readonly(session) => session.scrollback(),
        }
    }

    /// Drain scrollback lines not yet returned by `new_output`.
    pub fn new_output(&self) -> Vec<ScrollLine> {
        match self {
            Self::Interactive(session) => session.new_output(),
            Self::Readonly(session) => session.new_output(),
        }
    }

    /// Whether the underlying child is still running.
    pub fn is_alive(&self) -> bool {
        match self {
            Self::Interactive(session) => session.is_alive(),
            Self::Readonly(session) => session.is_alive(),
        }
    }

    /// Kill the underlying child. Idempotent.
    pub fn kill(&self) {
        match self {
            Self::Interactive(session) => session.kill(),
            Self::Readonly(session) => session.kill(),
        }
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use crate::scrollback::Stream;
    use std::time::{Duration, Instant};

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
                "redchats-agent-terminal-ro-{tag}-{}-{nanos}-{n}",
                std::process::id()
            ));
            std::fs::create_dir_all(&path).expect("create temp dir");
            Self(path)
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn wait_for(session: &ReadonlySession, needle: &str) -> Vec<ScrollLine> {
        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            let snapshot = session.scrollback();
            if snapshot.iter().any(|l| l.text.contains(needle)) {
                return snapshot;
            }
            assert!(
                Instant::now() < deadline,
                "timed out waiting for {needle:?}; scrollback: {:?}",
                session.scrollback()
            );
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    #[test]
    fn fixed_command_output_is_captured() {
        let dir = TestDir::new("fixed");
        let session = spawn_readonly(
            dir.0.clone(),
            &["echo".to_string(), "hello-readonly".to_string()],
        )
        .expect("spawn fixed echo");
        assert_eq!(session.kind(), TerminalKind::Readonly);
        let snapshot = wait_for(&session, "hello-readonly");
        assert!(
            snapshot
                .iter()
                .any(|l| l.stream == Stream::Out && l.text.contains("hello-readonly"))
        );
    }

    #[test]
    fn writes_are_rejected() {
        let dir = TestDir::new("reject");
        let session =
            ReadonlySession::spawn(dir.0.clone(), &["sleep".to_string(), "30".to_string()])
                .expect("spawn sleep");
        let err = session.write_line("echo injected\n").unwrap_err();
        assert!(matches!(err, TermError::Readonly), "err: {err:?}");
        // Rejection happens even for empty input.
        assert!(matches!(
            session.write_line("").unwrap_err(),
            TermError::Readonly
        ));
        session.kill();
        assert!(!session.is_alive());
    }

    #[test]
    fn empty_command_is_rejected() {
        let dir = TestDir::new("empty");
        let err = spawn_readonly(dir.0.clone(), &[]).err().expect("must fail");
        assert!(matches!(err, TermError::EmptyCommand), "err: {err:?}");
        let err = spawn_readonly(dir.0.clone(), &["  ".to_string()])
            .err()
            .expect("blank program must fail");
        assert!(matches!(err, TermError::EmptyCommand), "err: {err:?}");
    }

    #[test]
    fn any_session_dispatches_by_kind() {
        let dir = TestDir::new("any");
        let session = AnySession::Readonly(
            spawn_readonly(dir.0.clone(), &["echo".to_string(), "via-any".to_string()])
                .expect("spawn"),
        );
        assert_eq!(session.kind(), TerminalKind::Readonly);
        assert!(matches!(
            session.write_line("nope\n").unwrap_err(),
            TermError::Readonly
        ));
        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            if session
                .scrollback()
                .iter()
                .any(|l| l.text.contains("via-any"))
            {
                break;
            }
            assert!(Instant::now() < deadline, "timed out");
            std::thread::sleep(Duration::from_millis(10));
        }
        assert!(!session.new_output().is_empty());
    }
}
