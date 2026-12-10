//! Interactive-session tests. These run the Unix PTY backing
//! (the module is `cfg(all(test, unix))` in `../mod.rs`), so
//! assertions must distinguish real output from tty echo: the
//! echoed line repeats the typed command, and the shell's
//! newline-free prompt can glue onto the following output line
//! (e.g. `$ hello`). `wait_for_output_line` therefore polls for a
//! line showing the marker *without* the typed command text —
//! only real output satisfies that.

use super::*;
use crate::scrollback::{ScrollLine, Stream};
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

/// Poll `session` until its scrollback contains `needle`, or the
/// deadline passes.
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

/// Poll `session` until a scrollback line shows `needle` without
/// also showing `echo_fragment` (a verbatim chunk of the typed
/// command), or the deadline passes. On a PTY the echoed input
/// line repeats both, and the newline-free prompt can prefix the
/// real output line (`$ hello`), so neither substring nor
/// exact-line matching alone can tell output from echo; this can.
fn wait_for_output_line(
    session: &TerminalSession,
    needle: &str,
    echo_fragment: &str,
) -> Vec<ScrollLine> {
    let deadline = Instant::now() + Duration::from_secs(5);
    loop {
        let snapshot = session.scrollback();
        if snapshot
            .iter()
            .any(|l| l.text.contains(needle) && !l.text.contains(echo_fragment))
        {
            return snapshot;
        }
        assert!(
            Instant::now() < deadline,
            "timed out waiting for output {needle:?} (without {echo_fragment:?}); \
             scrollback so far: {:?}",
            session.scrollback()
        );
        std::thread::sleep(Duration::from_millis(10));
    }
}

/// Whether `line` looks like real output for `needle` (see
/// [`wait_for_output_line`]) rather than tty echo of the command.
fn is_output_line(line: &ScrollLine, needle: &str, echo_fragment: &str) -> bool {
    line.text.contains(needle) && !line.text.contains(echo_fragment)
}

#[test]
fn writes_line_to_shell_and_captures_output() {
    let dir = TestDir::new("interactive");
    let session = TerminalSession::spawn(dir.path()).expect("spawn sh");
    assert!(session.is_alive());

    session.write_line("echo hello\n").expect("write echo");
    let snapshot = wait_for_output_line(&session, "hello", "echo hello");
    assert!(
        snapshot
            .iter()
            .any(|l| l.stream == Stream::Out && is_output_line(l, "hello", "echo hello"))
    );

    session.kill();
    assert!(!session.is_alive());
}

#[test]
fn write_line_without_newline_still_executes() {
    let dir = TestDir::new("no-newline");
    let session = TerminalSession::spawn(dir.path()).expect("spawn sh");
    session.write_line("echo bare").expect("write echo");
    wait_for_output_line(&session, "bare", "echo bare");
    session.kill();
}

#[test]
fn new_output_drains_unseen_only() {
    let dir = TestDir::new("drain");
    let session = TerminalSession::spawn(dir.path()).expect("spawn sh");
    session.write_line("echo first-batch\n").expect("write");
    wait_for_output_line(&session, "first-batch", "echo first-batch");

    // First drain returns what scrollback() may also show; we
    // only require it contains the line and a second immediate
    // drain yields nothing new without further output.
    let drained = session.new_output();
    assert!(drained.iter().any(|l| l.text.contains("first-batch")));
    let drained_again = session.new_output();
    assert!(drained_again.is_empty(), "second drain: {drained_again:?}");

    session.kill();
}

/// isatty proof: on a real PTY the shell's stdin is a tty, so
/// `test -t 0` succeeds. A pipe would print NOTTY0 instead. The
/// echoed input line contains both markers (and the typed
/// command), so this waits for ISATTY0 as real output and checks
/// NOTTY0 never appears as real output either.
#[test]
fn stdin_is_a_tty() {
    let dir = TestDir::new("isatty");
    let session = TerminalSession::spawn(dir.path()).expect("spawn sh");
    session
        .write_line("test -t 0 && echo ISATTY0 || echo NOTTY0\n")
        .expect("write test");
    let snapshot = wait_for_output_line(&session, "ISATTY0", "test -t 0");
    assert!(
        !snapshot
            .iter()
            .any(|l| is_output_line(l, "NOTTY0", "test -t 0")),
        "pipe behaviour leaked through: {snapshot:?}"
    );
    session.kill();
}

/// `tty` on the PTY reports the slave device. The `/dev/pts/N`
/// naming is Linux-specific (macOS uses `/dev/ttysNNN`), hence the
/// `target_os` guard on top of this module's `cfg(unix)`.
#[test]
#[cfg(target_os = "linux")]
fn tty_reports_pts_device() {
    let dir = TestDir::new("tty");
    let session = TerminalSession::spawn(dir.path()).expect("spawn sh");
    session.write_line("tty\n").expect("write tty");
    let snapshot = wait_for(&session, "pts");
    assert!(
        snapshot.iter().any(|l| l.text.contains("pts")),
        "expected a /dev/pts path in: {snapshot:?}"
    );
    session.kill();
}

/// A PTY merges stdout and stderr into one stream, so stderr
/// output appears as an ordinary `Out` line (there is no `Err`
/// tagging on the PTY backing). Presence of the text is asserted
/// regardless of stream; waiting for it as real output (not as
/// tty echo of the command) proves the command actually ran.
#[test]
fn stderr_output_merges_into_out_stream() {
    let dir = TestDir::new("stderr");
    let session = TerminalSession::spawn(dir.path()).expect("spawn sh");
    session
        .write_line("echo oops-message >&2\n")
        .expect("write");
    let snapshot = wait_for_output_line(&session, "oops-message", "echo oops-message");
    assert!(snapshot.iter().any(|l| {
        l.stream == Stream::Out && is_output_line(l, "oops-message", "echo oops-message")
    }));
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
