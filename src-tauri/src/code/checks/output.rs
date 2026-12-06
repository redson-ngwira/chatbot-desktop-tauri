//! Bounded check-output capture + classification (RP-M1 output leg).
//!
//! Capture retains at most [`MAX_OUTPUT_BYTES`] bytes per stream (head
//! retained, omitted count reported honestly — truncation is never
//! reported as program failure). Classification is a pure precedence
//! table over the recorded flags/exit; denial signatures over stderr
//! are [`super::denial`]'s job, not this module's.

/// Per-stream retention cap (48 KiB).
pub const MAX_OUTPUT_BYTES: usize = 48 * 1024;

/// Bound retained bytes to `cap`, returning `(kept, omitted_bytes)`.
fn bound(bytes: &[u8], cap: usize) -> (Vec<u8>, usize) {
    if bytes.len() <= cap {
        return (bytes.to_vec(), 0);
    }
    (bytes[..cap].to_vec(), bytes.len() - cap)
}

/// Lossy text preview of at most `cap` bytes, cut on a char boundary
/// so multi-byte sequences are never split into replacement noise.
pub fn preview(text: &str, cap: usize) -> String {
    if text.len() <= cap {
        return text.to_owned();
    }
    let mut end = cap;
    while end > 0 && !text.is_char_boundary(end) {
        end -= 1;
    }
    text[..end].to_owned()
}

/// Bounded capture of one check run's streams.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OutputCapture {
    pub exit_code: Option<i32>,
    pub stdout: Vec<u8>,
    pub stderr: Vec<u8>,
    pub stdout_omitted: usize,
    pub stderr_omitted: usize,
    pub timed_out: bool,
    pub cancelled: bool,
}

impl OutputCapture {
    /// Capture raw streams, bounding each at [`MAX_OUTPUT_BYTES`].
    pub fn capture(
        exit_code: Option<i32>,
        stdout: &[u8],
        stderr: &[u8],
        timed_out: bool,
        cancelled: bool,
    ) -> Self {
        let (stdout, stdout_omitted) = bound(stdout, MAX_OUTPUT_BYTES);
        let (stderr, stderr_omitted) = bound(stderr, MAX_OUTPUT_BYTES);
        Self {
            exit_code,
            stdout,
            stderr,
            stdout_omitted,
            stderr_omitted,
            timed_out,
            cancelled,
        }
    }

    pub const fn truncated(&self) -> bool {
        self.stdout_omitted > 0 || self.stderr_omitted > 0
    }

    /// Retained stdout as lossy text (non-UTF-8 becomes U+FFFD;
    /// classification never depends on decoded text).
    pub fn stdout_text(&self) -> String {
        String::from_utf8_lossy(&self.stdout).into_owned()
    }

    /// Retained stderr as lossy text.
    pub fn stderr_text(&self) -> String {
        String::from_utf8_lossy(&self.stderr).into_owned()
    }
}

/// Outcome of a captured run. `Unknown` = runner produced no exit and
/// neither timeout nor cancel was recorded — stated, never guessed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OutputClass {
    Cancelled,
    TimedOut,
    Passed,
    Failed,
    Unknown,
}

/// Precedence: cancelled > timed_out > exit status > unknown.
/// Cancellation wins over everything (RP-G2 spirit: stop settles
/// cancelled, never late-attached as passed/failed).
pub fn classify(capture: &OutputCapture) -> OutputClass {
    if capture.cancelled {
        return OutputClass::Cancelled;
    }
    if capture.timed_out {
        return OutputClass::TimedOut;
    }
    match capture.exit_code {
        Some(0) => OutputClass::Passed,
        Some(_) => OutputClass::Failed,
        None => OutputClass::Unknown,
    }
}

/// Bounded, model-facing summary of one capture.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OutputSummary {
    pub class: OutputClass,
    pub stdout_preview: String,
    pub stderr_preview: String,
    pub truncated: bool,
    pub omitted_bytes: usize,
}

/// Summarise with each stream previewed to at most `preview_cap` bytes.
pub fn summarize(capture: &OutputCapture, preview_cap: usize) -> OutputSummary {
    OutputSummary {
        class: classify(capture),
        stdout_preview: preview(&capture.stdout_text(), preview_cap),
        stderr_preview: preview(&capture.stderr_text(), preview_cap),
        truncated: capture.truncated(),
        omitted_bytes: capture.stdout_omitted + capture.stderr_omitted,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn capture(exit: Option<i32>, out: &[u8], err: &[u8]) -> OutputCapture {
        OutputCapture::capture(exit, out, err, false, false)
    }

    #[test]
    fn bounded_capture_retains_head_and_counts_omitted() {
        let big = vec![b'x'; MAX_OUTPUT_BYTES + 10];
        let got = capture(Some(0), &big, b"err");
        assert_eq!(got.stdout.len(), MAX_OUTPUT_BYTES);
        assert_eq!(got.stdout_omitted, 10);
        assert_eq!(got.stderr_omitted, 0);
        assert!(got.truncated());
        let exact = vec![b'y'; MAX_OUTPUT_BYTES];
        let got = capture(Some(0), &exact, b"");
        assert_eq!(got.stdout_omitted, 0);
        assert!(!got.truncated(), "exactly at cap is not truncation");
    }

    #[test]
    fn classification_precedence_table() {
        let mut c = capture(Some(0), b"", b"");
        assert_eq!(classify(&c), OutputClass::Passed);
        c.exit_code = Some(2);
        assert_eq!(classify(&c), OutputClass::Failed);
        c.timed_out = true;
        assert_eq!(classify(&c), OutputClass::TimedOut, "timeout beats exit");
        c.cancelled = true;
        assert_eq!(classify(&c), OutputClass::Cancelled, "cancel beats timeout");
        let none = capture(None, b"", b"");
        assert_eq!(classify(&none), OutputClass::Unknown);
    }

    #[test]
    fn truncation_is_reported_separately_from_failure() {
        let big = vec![b'x'; MAX_OUTPUT_BYTES + 1];
        let summary = summarize(&capture(Some(0), &big, b""), 16);
        assert_eq!(
            summary.class,
            OutputClass::Passed,
            "truncated output still passed"
        );
        assert!(summary.truncated);
        assert_eq!(summary.omitted_bytes, 1);
        assert_eq!(summary.stdout_preview.len(), 16);
    }

    #[test]
    fn preview_never_splits_a_char_and_summary_bounds_streams() {
        // "ééé" is 6 bytes; a 3-byte cap must land on a boundary.
        let text = "ééé".repeat(4);
        let got = preview(&text, 3);
        assert_eq!(got, "é");
        assert!(got.len() <= 3);
        let summary = summarize(&capture(Some(1), b"hello world", b"oops"), 5);
        assert_eq!(summary.class, OutputClass::Failed);
        assert_eq!(summary.stdout_preview, "hello");
        assert_eq!(summary.stderr_preview, "oops");
        assert!(!summary.truncated);
    }

    #[test]
    fn non_utf8_output_is_lossy_not_fatal() {
        let got = capture(Some(0), &[0xff, 0xfe, b'a'], b"");
        assert_eq!(classify(&got), OutputClass::Passed);
        assert!(got.stdout_text().ends_with('a'));
    }
}
