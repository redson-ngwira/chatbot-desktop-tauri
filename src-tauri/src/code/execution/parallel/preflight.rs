//! Bundle preflight-all + serial bundle apply (RP-U9 host half,
//! PLAN F19-T3; review R-23b). Preflight checks *every* bundle file
//! (record exists, revision current, phase `Proposed`,
//! `snapshot == before` through the fence) without writing anything
//! — it borrows the journal immutably and saves nothing. Any stale
//! preflight refuses the whole bundle with per-file reasons and zero
//! writes. When all preflights are ready, application is the landed
//! serial path: crate `apply` per file in sorted path order (each
//! re-checks revision + snapshot around its `Applying` save), exact
//! per-file outcomes, earlier files stay applied on a mid-bundle
//! failure. The promise is "fail before touching anything" for the
//! stale case only — never all-or-nothing across a crash (R-15).

use redchats_code_core::{resolve, snapshot};
use redchats_code_review::{JournalHandle, Phase, apply as journal_apply, matches_disk};
use std::collections::BTreeMap;
use std::path::Path;

/// One bundle member to preflight: journal id + expected revision
/// (the CAS token paired with the snapshot check).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PreflightItem {
    pub id: String,
    pub expected_revision: u64,
}
impl PreflightItem {
    pub fn new(id: impl Into<String>, expected_revision: u64) -> Self {
        Self {
            id: id.into(),
            expected_revision,
        }
    }
}

/// Why one file did or did not pass preflight.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PreflightStatus {
    Ready,
    /// Disk no longer equals the journalled `before`.
    StaleDisk,
    StaleRevision {
        expected: u64,
        actual: u64,
    },
    WrongPhase {
        actual: Phase,
    },
    NotFound,
    /// Fence/snapshot refusal (symlink, oversize, non-UTF-8, IO…).
    InvalidPath {
        reason: String,
    },
}
impl PreflightStatus {
    pub fn is_ready(&self) -> bool {
        matches!(self, Self::Ready)
    }
    pub fn reason(&self) -> String {
        match self {
            Self::Ready => String::new(),
            Self::StaleDisk => {
                "disk no longer matches the staged before (stale snapshot)".to_owned()
            }
            Self::StaleRevision { expected, actual } => {
                format!("stale revision (expected {expected}, actual {actual})")
            }
            Self::WrongPhase { actual } => {
                format!("record is {actual:?}, not Proposed — preflight refuses it")
            }
            Self::NotFound => "no journalled record with this id".to_owned(),
            Self::InvalidPath { reason } => reason.clone(),
        }
    }
}

/// Per-file preflight verdict (sorted bundle order in results).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PreflightOutcome {
    pub id: String,
    pub path: String,
    pub status: PreflightStatus,
    pub reason: String,
}
impl PreflightOutcome {
    pub fn is_ready(&self) -> bool {
        self.status.is_ready()
    }
}

/// Preflight one record. Read-only: resolves + snapshots through the
/// fence, never saves the journal or writes the tree.
pub fn preflight_one(
    root: &Path,
    journal: &JournalHandle,
    item: &PreflightItem,
) -> PreflightOutcome {
    let outcome = |path: &str, status: PreflightStatus| PreflightOutcome {
        id: item.id.clone(),
        path: path.to_owned(),
        reason: status.reason(),
        status,
    };
    let Some(record) = journal.edits().iter().find(|e| e.id == item.id) else {
        return outcome("", PreflightStatus::NotFound);
    };
    if record.revision != item.expected_revision {
        return outcome(
            &record.path,
            PreflightStatus::StaleRevision {
                expected: item.expected_revision,
                actual: record.revision,
            },
        );
    }
    if record.phase != Phase::Proposed {
        return outcome(
            &record.path,
            PreflightStatus::WrongPhase {
                actual: record.phase,
            },
        );
    }
    let disk = match resolve(root, Path::new(&record.path)).and_then(|t| snapshot(&t)) {
        Ok(disk) => disk,
        Err(e) => {
            return outcome(
                &record.path,
                PreflightStatus::InvalidPath {
                    reason: e.to_string(),
                },
            );
        }
    };
    if matches_disk(record.before.as_deref(), disk.as_deref()) {
        outcome(&record.path, PreflightStatus::Ready)
    } else {
        outcome(&record.path, PreflightStatus::StaleDisk)
    }
}

/// Preflight every bundle file, returned in sorted `(path, id)`
/// order. Writes nothing: the journal file and the tree are
/// byte-identical afterwards (asserted in tests).
pub fn preflight_all(
    root: &Path,
    journal: &JournalHandle,
    items: &[PreflightItem],
) -> Vec<PreflightOutcome> {
    let mut outcomes: Vec<PreflightOutcome> = items
        .iter()
        .map(|item| preflight_one(root, journal, item))
        .collect();
    outcomes.sort_by(|a, b| a.path.cmp(&b.path).then_with(|| a.id.cmp(&b.id)));
    outcomes
}

/// `Ok(outcomes)` iff every file is ready; otherwise `Err(all
/// outcomes)` so the caller can list every reason while writing
/// nothing (the R-23b refusal shape).
pub fn preflight_all_or_refuse(
    root: &Path,
    journal: &JournalHandle,
    items: &[PreflightItem],
) -> Result<Vec<PreflightOutcome>, Vec<PreflightOutcome>> {
    let outcomes = preflight_all(root, journal, items);
    if outcomes.iter().all(PreflightOutcome::is_ready) {
        Ok(outcomes)
    } else {
        Err(outcomes)
    }
}

/// Exact per-file bundle verdict.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BundleStatus {
    Applied,
    /// Preflight failed somewhere in the bundle: nothing was written.
    RefusedPreflight,
    /// Serial apply failed for this file after preflight passed;
    /// earlier files stay applied, later files are still attempted.
    Failed,
}

/// Per-file bundle outcome with the stated reason.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BundleOutcome {
    pub id: String,
    pub path: String,
    pub status: BundleStatus,
    pub reason: String,
}

/// Preflight-all, then (only when every file is ready) serial apply
/// in sorted path order over crate `apply`, which re-checks revision
/// and snapshot around each `Applying` save. A mid-bundle failure
/// leaves earlier files applied and later files still attempted,
/// with exact per-file outcomes and no rollback claimed (R-15/R-23).
pub fn apply_bundle_preflighted(
    root: &Path,
    journal: &mut JournalHandle,
    items: &[PreflightItem],
) -> Vec<BundleOutcome> {
    let preflight = preflight_all(root, journal, items);
    if preflight.iter().any(|o| !o.is_ready()) {
        return preflight
            .into_iter()
            .map(|o| {
                let reason = if o.is_ready() {
                    "bundle refused at preflight (another file is stale); nothing was written"
                        .to_owned()
                } else {
                    o.reason.clone()
                };
                BundleOutcome {
                    id: o.id,
                    path: o.path,
                    status: BundleStatus::RefusedPreflight,
                    reason,
                }
            })
            .collect();
    }
    let revisions: BTreeMap<String, u64> = items
        .iter()
        .map(|i| (i.id.clone(), i.expected_revision))
        .collect();
    let mut outcomes = Vec::new();
    for ready in preflight {
        let revision = revisions[&ready.id];
        let outcome = match journal_apply(root, journal, &ready.id, revision) {
            Ok(_) => BundleOutcome {
                id: ready.id.clone(),
                path: ready.path.clone(),
                status: BundleStatus::Applied,
                reason: String::new(),
            },
            Err(e) => BundleOutcome {
                id: ready.id.clone(),
                path: ready.path.clone(),
                status: BundleStatus::Failed,
                reason: e.to_string(),
            },
        };
        outcomes.push(outcome);
    }
    outcomes
}
