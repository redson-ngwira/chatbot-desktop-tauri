//! CAS-gated disjoint parallel writes (RP-U9, PLAN F19-T2; eng-09
//! Phase 2). The *computation* overlaps: preparation (fence resolve +
//! snapshot + digest) for up to [`CAS_BATCH_CAP`] writes runs on a
//! bounded worker pool. The *application* stays serial and CAS-guarded
//! exactly as RP-U9 pins: under one apply lock, each write re-resolves
//! and re-checks `snapshot == expected_before` (plaintext equality via
//! `matches_disk`, plus the SHA-256 digest of the expected baseline)
//! immediately before its single atomic write — mtime is never used.
//! A same-path race therefore has exactly one winner: the loser
//! re-checks under the lock, sees the winner's `after`, and settles
//! `Conflict` having written nothing. Every outcome is per-file exact
//! (`Applied`/`Conflict`/`Failed`); no all-or-nothing is claimed.

use crate::code::execution::registry::{JobOutcome, JobRecord};
use crate::code::state::CodeState;
use redchats_code_core::paths::sha256_hex;
use redchats_code_core::{atomic_write, resolve, snapshot};
use redchats_code_review::matches_disk;
use std::fs;
use std::io;
use std::path::Path;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};

/// In-flight bound for CAS preparation/application workers.
pub const CAS_BATCH_CAP: usize = 4;

/// SHA-256 hex digest of an expected baseline side. `None` (absence)
/// digests the empty byte string; absence vs `Some("")` are still
/// distinguished by the full `Option<String>` equality check — the
/// digest is a reporting/comparison token, never the sole CAS.
pub fn before_digest(before: Option<&str>) -> String {
    sha256_hex(before.unwrap_or("").as_bytes())
}

/// One CAS write: write `after` (`None` = delete) only while disk
/// still equals `expected_before` (`None` = must not exist).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CasWrite {
    pub path: String,
    pub expected_before: Option<String>,
    pub after: Option<String>,
}
impl CasWrite {
    /// Digest token of the expected baseline (see [`before_digest`]).
    pub fn digest(&self) -> String {
        before_digest(self.expected_before.as_deref())
    }
}

/// Exact per-file CAS verdict.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CasStatus {
    Applied,
    Conflict,
    Failed,
}

/// Per-file outcome with the stated reason (empty when applied).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CasOutcome {
    pub path: String,
    pub status: CasStatus,
    pub reason: String,
}

/// Admission refusals for concurrent staging (RP-U9 admission test).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AdmissionError {
    /// Same resolved target staged by two different tasks.
    SameTargetCrossTask {
        path: String,
        first_task: String,
        second_task: String,
    },
    /// One target is a proper component-prefix of the other
    /// (file-vs-directory reuse hazard).
    PrefixOverlap { prefix: String, path: String },
}
impl std::fmt::Display for AdmissionError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::SameTargetCrossTask {
                path,
                first_task,
                second_task,
            } => write!(
                f,
                "target {path:?} staged by both {first_task:?} and {second_task:?} (cross-task same-target refused; same-task chains serially)"
            ),
            Self::PrefixOverlap { prefix, path } => write!(
                f,
                "targets {prefix:?} and {path:?} overlap by prefix (disjoint admission refused)"
            ),
        }
    }
}
impl std::error::Error for AdmissionError {}

fn components(path: &str) -> Vec<&str> {
    path.split('/').filter(|c| !c.is_empty()).collect()
}

fn is_proper_prefix(shorter: &str, longer: &str) -> bool {
    let (a, b) = (components(shorter), components(longer));
    a.len() < b.len() && a.iter().zip(b.iter()).all(|(x, y)| x == y)
}

/// RP-U9 admission test over `(task, path)` staging targets: disjoint
/// targets admit; the same target from the *same* task admits (it
/// chains serially, as journal staging does); the same target from
/// different tasks refuses; any proper-prefix overlap refuses.
pub fn admit_targets(targets: &[(String, String)]) -> Result<(), AdmissionError> {
    for (i, (task_a, path_a)) in targets.iter().enumerate() {
        for (task_b, path_b) in &targets[i + 1..] {
            if path_a == path_b {
                if task_a != task_b {
                    return Err(AdmissionError::SameTargetCrossTask {
                        path: path_a.clone(),
                        first_task: task_a.clone(),
                        second_task: task_b.clone(),
                    });
                }
            } else if is_proper_prefix(path_a, path_b) {
                return Err(AdmissionError::PrefixOverlap {
                    prefix: path_a.clone(),
                    path: path_b.clone(),
                });
            } else if is_proper_prefix(path_b, path_a) {
                return Err(AdmissionError::PrefixOverlap {
                    prefix: path_b.clone(),
                    path: path_a.clone(),
                });
            }
        }
    }
    Ok(())
}

/// Preparation (the overlapping computation): fence-resolve and
/// snapshot the target outside the apply lock. The authoritative CAS
/// re-check (snapshot + digest) always re-runs under the lock; a
/// preparation failure (fence/IO) settles `Failed` lock-free.
fn prepare(root: &Path, write: &CasWrite) -> Result<(), String> {
    let target = resolve(root, Path::new(&write.path)).map_err(|e| e.to_string())?;
    let _ = snapshot(&target).map_err(|e| e.to_string())?;
    Ok(())
}

/// Locked CAS application for one write: re-resolve, re-snapshot,
/// compare `expected_before`, then exactly one atomic write (or the
/// checked removal for a delete). Caller holds the apply lock.
fn apply_one_locked(root: &Path, write: &CasWrite) -> CasOutcome {
    let fail = |reason: String| CasOutcome {
        path: write.path.clone(),
        status: CasStatus::Failed,
        reason,
    };
    let target = match resolve(root, Path::new(&write.path)) {
        Ok(t) => t,
        Err(e) => return fail(e.to_string()),
    };
    let disk = match snapshot(&target) {
        Ok(d) => d,
        Err(e) => return fail(e.to_string()),
    };
    if !matches_disk(write.expected_before.as_deref(), disk.as_deref())
        || before_digest(disk.as_deref()) != write.digest()
    {
        return CasOutcome {
            path: write.path.clone(),
            status: CasStatus::Conflict,
            reason: format!(
                "disk no longer matches the expected baseline for {:?} (CAS conflict; nothing written)",
                write.path
            ),
        };
    }
    let fresh = match target.recheck() {
        Ok(t) => t,
        Err(e) => return fail(e.to_string()),
    };
    let result = match &write.after {
        Some(text) => atomic_write(&fresh, text).map_err(|e| e.to_string()),
        None => match fs::remove_file(fresh.path()) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                Err("baseline matched but the file vanished before removal".to_owned())
            }
            Err(e) => Err(e.to_string()),
        },
    };
    match result {
        Ok(()) => CasOutcome {
            path: write.path.clone(),
            status: CasStatus::Applied,
            reason: String::new(),
        },
        Err(e) => fail(e),
    }
}

/// Apply CAS writes concurrently: preparation overlaps on a bounded
/// pool (cap [`CAS_BATCH_CAP`]); the CAS check + atomic write for each
/// file is serialised under one apply lock (RP-U9: application serial
/// under the lock). Disjoint writes all apply byte-exact;
/// same-path writes settle exactly one `Applied` and the rest
/// `Conflict`. Outcomes return in input order.
pub fn apply_cas_writes_with_cap(root: &Path, writes: &[CasWrite], cap: usize) -> Vec<CasOutcome> {
    if writes.is_empty() {
        return Vec::new();
    }
    let slots: Mutex<Vec<Option<CasOutcome>>> = Mutex::new(writes.iter().map(|_| None).collect());
    let apply_lock = Mutex::new(());
    let cursor = AtomicUsize::new(0);
    let workers = cap.max(1).min(writes.len());
    std::thread::scope(|scope| {
        for _ in 0..workers {
            scope.spawn(|| {
                loop {
                    let idx = cursor.fetch_add(1, Ordering::Relaxed);
                    if idx >= writes.len() {
                        break;
                    }
                    let write = &writes[idx];
                    let outcome = match prepare(root, write) {
                        Err(e) => CasOutcome {
                            path: write.path.clone(),
                            status: CasStatus::Failed,
                            reason: e,
                        },
                        Ok(()) => {
                            let _guard = apply_lock.lock().unwrap_or_else(|p| p.into_inner());
                            apply_one_locked(root, write)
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
        .map(|slot| {
            slot.unwrap_or_else(|| CasOutcome {
                path: String::new(),
                status: CasStatus::Failed,
                reason: "worker settled no outcome (internal)".to_owned(),
            })
        })
        .collect()
}

/// [`apply_cas_writes_with_cap`] at [`CAS_BATCH_CAP`].
pub fn apply_cas_writes(root: &Path, writes: &[CasWrite]) -> Vec<CasOutcome> {
    apply_cas_writes_with_cap(root, writes, CAS_BATCH_CAP)
}

/// Registry-reported CAS batch (F18 registry jobs): registers one
/// `parallel-cas-writes` job (running) before any write, runs the CAS
/// batch, then settles it (`Completed` iff every file applied, else
/// `Failed`) for the session's notice drain. Registration failure
/// (unknown run / cap) refuses before touching disk.
pub fn apply_cas_writes_registered(
    state: &CodeState,
    run_id: &str,
    root: &Path,
    writes: &[CasWrite],
) -> Result<Vec<CasOutcome>, String> {
    static JOB_SEQ: AtomicU64 = AtomicU64::new(0);
    let job_id = format!(
        "parallel-cas-{run_id}-{}",
        JOB_SEQ.fetch_add(1, Ordering::Relaxed) + 1
    );
    let label = format!("CAS parallel writes ({})", writes.len());
    state.with_registry(|registry| {
        registry
            .add_job(
                run_id,
                JobRecord::new(job_id.clone(), "parallel-cas-writes", label),
            )
            .map(|_| ())
            .map_err(|e| e.to_string())
    })?;
    let outcomes = apply_cas_writes(root, writes);
    let job_outcome = if outcomes.iter().all(|o| o.status == CasStatus::Applied) {
        JobOutcome::Completed
    } else {
        JobOutcome::Failed
    };
    state.with_registry(|registry| {
        registry
            .settle_job(run_id, &job_id, job_outcome)
            .map_err(|e| e.to_string())
    })?;
    Ok(outcomes)
}
