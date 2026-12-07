//! Parallel-read admission and the bounded journal-lock open (RP-H7,
//! PLAN F19-T1; eng-09 Phase 1). Overlap is fail-closed: only the eight
//! named Read tools may run concurrently (cap [`READ_BATCH_CAP`]);
//! Edit/Check calls are barriers — a barrier runs only after every
//! earlier read has settled, and no read starts until it finishes
//! (C6 read-your-writes). Results always settle in ticket (input)
//! order regardless of completion order; cancelled-unstarted calls
//! settle synthetically ([`BatchOutcome::CancelledUnstarted`]) and
//! started calls drain (the worker checks `cancel` only before
//! starting an item, never mid-work).
//!
//! Ticket-map integration note: the live single-flight ticket slot
//! (`tickets.rs`/`state.rs`) is outside this folder's ownership, so
//! this module is the additive admission/barrier core plus a bounded
//! runner over caller-supplied read work. Wiring `ActiveRun` to a
//! ticket-keyed in-flight map is the tickets owner's seam (reported,
//! not silently half-wired here).
//!
//! Journal-lock contention (RP-F7 overlay-lock note, Phase 1
//! accepted): overlay reads serialise on the journal flock. This
//! module never bypasses that flock — [`open_journal_bounded`] polls
//! the crate's nonblocking open until a named deadline and then
//! fails as [`ParallelError::JournalLockTimeout`]. The contention
//! experiment lives in `tests.rs` (`contention_held_flock_*`).

use redchats_code_core::policy::ToolKind;
use redchats_code_review::{JournalError, JournalHandle};
use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::{Duration, Instant};

pub mod cas;
pub mod preflight;

#[cfg(test)]
mod cas_tests;
#[cfg(test)]
mod contention_tests;
#[cfg(test)]
mod preflight_tests;
#[cfg(test)]
mod tests;

/// Maximum concurrently executing reads in one batch (RP-H7 cap 4).
pub const READ_BATCH_CAP: usize = 4;
/// The exact Read tool names admitted to overlap (RP-H7); anything
/// else — Edit, Check, MCP passthroughs, unknowns — is a barrier.
pub const READ_TOOL_NAMES: [&str; 8] = [
    "list_files",
    "read_file",
    "read_document",
    "find_paths",
    "search_files",
    "project_matches",
    "git_status",
    "project_context",
];
/// Poll interval when queueing for the journal lock (bounded queue).
pub const JOURNAL_LOCK_POLL_MS: u64 = 5;
/// Default bounded wait for [`open_journal_bounded`].
pub const DEFAULT_JOURNAL_LOCK_TIMEOUT_MS: u64 = 250;

/// Failures of the bounded journal open, named for callers/tests.
#[derive(Debug)]
pub enum ParallelError {
    /// The flock stayed held past the deadline (honest queue timeout;
    /// the lock was never bypassed or stolen).
    JournalLockTimeout { lock_path: PathBuf, timeout_ms: u64 },
    /// Any other journal open failure, verbatim-ish (scope named).
    Journal(String),
}
impl fmt::Display for ParallelError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::JournalLockTimeout {
                lock_path,
                timeout_ms,
            } => write!(
                f,
                "journal lock timeout after {timeout_ms} ms waiting for {}",
                lock_path.display()
            ),
            Self::Journal(message) => write!(f, "journal open failed: {message}"),
        }
    }
}
impl std::error::Error for ParallelError {}

/// Open a journal handle, queueing (bounded) for the per-root flock:
/// the crate open is nonblocking (`Locked` immediately), so retry
/// until `timeout` elapses, then fail named. Holding the lock for a
/// handle's life is unchanged — contention is waited out, never
/// bypassed. A zero timeout is exactly one attempt.
pub fn open_journal_bounded(
    dir: &Path,
    account: &str,
    root: &Path,
    timeout: Duration,
) -> Result<JournalHandle, ParallelError> {
    let deadline = Instant::now() + timeout;
    loop {
        match JournalHandle::open(dir, account, root) {
            Ok(handle) => return Ok(handle),
            Err(JournalError::Locked { lock_path }) => {
                let now = Instant::now();
                if now >= deadline {
                    return Err(ParallelError::JournalLockTimeout {
                        lock_path,
                        timeout_ms: timeout.as_millis() as u64,
                    });
                }
                let remaining = deadline - now;
                std::thread::sleep(remaining.min(Duration::from_millis(JOURNAL_LOCK_POLL_MS)));
            }
            Err(e) => return Err(ParallelError::Journal(e.to_string())),
        }
    }
}

/// One planned scheduling segment over a model step's calls.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Segment {
    /// Read-kind calls (indices), at most [`READ_BATCH_CAP`] of them.
    Reads(Vec<usize>),
    /// A single barrier call (Edit/Check/unknown) at this index.
    Barrier(usize),
}

/// Fail-closed read admission: kind is exactly `Read` *and* the tool
/// name is one of the eight RP-H7 read names.
pub fn is_read_tool(name: &str, kind: ToolKind) -> bool {
    kind == ToolKind::Read && READ_TOOL_NAMES.contains(&name)
}

/// Plan segments preserving input order: consecutive reads group into
/// chunks of at most [`READ_BATCH_CAP`]; every non-read is its own
/// barrier segment. `names`/`kinds` are parallel slices (same length,
/// from one parsed step); the shorter length wins defensively.
pub fn plan_segments(names: &[&str], kinds: &[ToolKind]) -> Vec<Segment> {
    let n = names.len().min(kinds.len());
    let mut segments: Vec<Segment> = Vec::new();
    let mut reads: Vec<usize> = Vec::new();
    for i in 0..n {
        if is_read_tool(names[i], kinds[i]) {
            reads.push(i);
            if reads.len() == READ_BATCH_CAP {
                segments.push(Segment::Reads(std::mem::take(&mut reads)));
            }
        } else {
            if !reads.is_empty() {
                segments.push(Segment::Reads(std::mem::take(&mut reads)));
            }
            segments.push(Segment::Barrier(i));
        }
    }
    if !reads.is_empty() {
        segments.push(Segment::Reads(reads));
    }
    segments
}

/// One settled call in a batch, always reported in ticket order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BatchOutcome<O> {
    Completed(O),
    Failed(String),
    /// Never started because `cancel` was set first; settled
    /// synthetically so call/result pairing survives (RP-H7).
    CancelledUnstarted,
}

/// Run `work` over `items` with at most `cap` in flight (bounded
/// worker pool over an index cursor; rolling admission), checking
/// `cancel` only before an item starts — started work drains.
/// Outcomes are returned in input (ticket) order.
pub fn run_reads_with_cap<T, O, F>(
    items: &[T],
    cancel: &AtomicBool,
    cap: usize,
    work: &F,
) -> Vec<BatchOutcome<O>>
where
    T: Sync,
    O: Send,
    F: Fn(&T) -> Result<O, String> + Sync,
{
    if items.is_empty() {
        return Vec::new();
    }
    let slots: Mutex<Vec<Option<BatchOutcome<O>>>> =
        Mutex::new(items.iter().map(|_| None).collect());
    let cursor = AtomicUsize::new(0);
    let workers = cap.max(1).min(items.len());
    std::thread::scope(|scope| {
        for _ in 0..workers {
            scope.spawn(|| {
                loop {
                    let idx = cursor.fetch_add(1, Ordering::Relaxed);
                    if idx >= items.len() {
                        break;
                    }
                    let outcome = if cancel.load(Ordering::Relaxed) {
                        BatchOutcome::CancelledUnstarted
                    } else {
                        match work(&items[idx]) {
                            Ok(value) => BatchOutcome::Completed(value),
                            Err(e) => BatchOutcome::Failed(e),
                        }
                    };
                    let mut slots = slots.lock().unwrap_or_else(|p| p.into_inner());
                    slots[idx] = Some(outcome);
                }
            });
        }
    });
    slots
        .into_inner()
        .unwrap_or_else(|p| p.into_inner())
        .into_iter()
        .map(|slot| slot.unwrap_or(BatchOutcome::CancelledUnstarted))
        .collect()
}

/// [`run_reads_with_cap`] at the RP-H7 cap of 4.
pub fn run_reads<T, O, F>(items: &[T], cancel: &AtomicBool, work: F) -> Vec<BatchOutcome<O>>
where
    T: Sync,
    O: Send,
    F: Fn(&T) -> Result<O, String> + Sync,
{
    run_reads_with_cap(items, cancel, READ_BATCH_CAP, &work)
}

/// Execute one model step under the barrier discipline: planned read
/// segments run concurrently (cap 4); each barrier runs alone, only
/// after all earlier reads settled, and blocks later reads until it
/// finishes. A barrier never starts once `cancel` is set (synthetic
/// settle); a started barrier drains. Ticket order is preserved.
pub fn run_scheduled<T, O, F>(
    items: &[T],
    names: &[&str],
    kinds: &[ToolKind],
    cancel: &AtomicBool,
    work: F,
) -> Vec<BatchOutcome<O>>
where
    T: Sync,
    O: Send,
    F: Fn(&T) -> Result<O, String> + Sync,
{
    let mut out: Vec<Option<BatchOutcome<O>>> = items.iter().map(|_| None).collect();
    for segment in plan_segments(names, kinds) {
        match segment {
            Segment::Reads(idxs) => {
                let seg_items: Vec<&T> = idxs.iter().map(|&i| &items[i]).collect();
                let seg_work = |item: &&T| work(*item);
                let settled = run_reads_with_cap(&seg_items, cancel, READ_BATCH_CAP, &seg_work);
                for (slot, outcome) in idxs.into_iter().zip(settled) {
                    out[slot] = Some(outcome);
                }
            }
            Segment::Barrier(idx) => {
                if cancel.load(Ordering::Relaxed) {
                    out[idx] = Some(BatchOutcome::CancelledUnstarted);
                } else {
                    out[idx] = Some(match work(&items[idx]) {
                        Ok(value) => BatchOutcome::Completed(value),
                        Err(e) => BatchOutcome::Failed(e),
                    });
                }
            }
        }
    }
    out.into_iter()
        .map(|slot| slot.unwrap_or(BatchOutcome::CancelledUnstarted))
        .collect()
}
