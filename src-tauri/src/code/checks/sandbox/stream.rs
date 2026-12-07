//! Streamed-output types and the bounded reader thread (RP-E1/F5).

use super::super::denial::DenialVerdict;
use super::super::output::{self, OutputCapture, OutputClass};
use std::io::Read;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{SyncSender, TrySendError};
/// RP-F5 progress cap: excess chunks drop (counted), never block.
pub const PROGRESS_CAP: usize = 128;
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Stream {
    Stdout,
    Stderr,
}
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OutputChunk {
    pub stream: Stream,
    pub bytes: Vec<u8>,
}
/// Streamed-output sink (RP-E1 host side). C-OBJECT (RP-A10):
/// generics by default — `dyn` rejected, **zero** of (i) external
/// implementors, (ii) heterogeneous runtime collections, (iii)
/// compile-time-unknown types hold. Kept object-safe regardless.
pub trait CheckOutputSink {
    fn on_output(&mut self, chunk: &OutputChunk);
}
/// Discard streamed chunks (retention lives in [`RunOutcome`]).
pub struct NullSink;
impl CheckOutputSink for NullSink {
    fn on_output(&mut self, _chunk: &OutputChunk) {}
}
/// Result of one sandboxed run.
#[derive(Debug)]
pub struct RunOutcome {
    pub capture: OutputCapture,
    pub class: OutputClass,
    /// Denial verdict when the program itself failed; else `None`.
    pub verdict: Option<DenialVerdict>,
    /// Progress chunks dropped by the bounded stream (RP-F5 honesty).
    pub dropped_progress_chunks: usize,
}
pub(super) fn spawn_reader(
    mut pipe: impl Read + Send + 'static,
    stream: Stream,
    tx: SyncSender<OutputChunk>,
    dropped: std::sync::Arc<AtomicUsize>,
) -> std::thread::JoinHandle<(Vec<u8>, usize)> {
    std::thread::spawn(move || {
        let (mut retained, mut omitted) = (Vec::new(), 0usize);
        let mut buf = [0u8; 8192];
        loop {
            match pipe.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let keep = output::MAX_OUTPUT_BYTES
                        .saturating_sub(retained.len())
                        .min(n);
                    retained.extend_from_slice(&buf[..keep]);
                    omitted += n - keep;
                    let msg = OutputChunk {
                        stream,
                        bytes: buf[..n].to_vec(),
                    };
                    if matches!(tx.try_send(msg), Err(TrySendError::Full(_))) {
                        dropped.fetch_add(1, Ordering::Relaxed);
                    }
                }
            }
        }
        (retained, omitted)
    })
}
