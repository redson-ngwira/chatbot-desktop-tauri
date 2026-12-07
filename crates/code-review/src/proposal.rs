//! Pure proposal logic (RP-C4): proposal kinds, disk matching, and
//! chaining a repeat edit onto its pending proposal. No IO lives here;
//! `changes` supplies the fenced disk snapshot and persists the result.
//!
//! Rules, one per spec bullet:
//! - kind is derived, never stored: `before: None` ⇒ create,
//!   `after: None` ⇒ delete, both present and different ⇒ edit; equal
//!   sides (including both `None`) have no kind and no net diff.
//! - `matches_disk`: the proposal's `before` must equal the current disk
//!   snapshot exactly (plaintext equality, RP-J3; CRLF preserved verbatim).
//! - chaining: a repeat stage for a path with a pending (`Proposed`)
//!   proposal keeps the original `before` baseline, replaces `after`,
//!   and bumps `revision` with a checked add. More than one pending
//!   proposal for one path is ambiguous and refused.
//! - a stage whose `after` equals the baseline collapses the net diff to
//!   empty and drops the record; a stage that changes nothing against
//!   current disk creates no record. Both report [`StageOutcome::Dropped`].

use crate::journal::{JournalError, MAX_RECORDS, Phase, StagedChange};

/// Derived kind of a journalled before/after pair.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProposalKind {
    Create,
    Edit,
    Delete,
}

/// The kind for a before/after pair, or `None` when both sides are equal
/// (no net change; such a pair must never be journalled as a proposal).
pub fn kind_of(before: Option<&str>, after: Option<&str>) -> Option<ProposalKind> {
    match (before, after) {
        (None, Some(_)) => Some(ProposalKind::Create),
        (Some(_), None) => Some(ProposalKind::Delete),
        (Some(old), Some(new)) if old != new => Some(ProposalKind::Edit),
        _ => None,
    }
}

impl StagedChange {
    /// This record's derived kind; `None` for an empty net diff.
    pub fn kind(&self) -> Option<ProposalKind> {
        kind_of(self.before.as_deref(), self.after.as_deref())
    }
}

/// Plaintext snapshot equality (RP-J3): proposal baseline vs disk now.
pub fn matches_disk(before: Option<&str>, disk: Option<&str>) -> bool {
    before == disk
}

/// What a successful [`stage`] did to the record set.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StageOutcome {
    Created,
    Chained { revision: u64 },
    Dropped,
}

/// Pure staging core over the in-memory record set. `disk` is the fenced
/// snapshot at `path` right now; `after` is the intended new content
/// (`None` = delete). All validation happens before any mutation, so an
/// `Err` leaves `edits` byte-identical.
pub fn stage(
    edits: &mut Vec<StagedChange>,
    id: &str,
    path: &str,
    disk: Option<&str>,
    after: Option<String>,
) -> Result<StageOutcome, JournalError> {
    if id.is_empty() {
        return Err(JournalError::Invalid { field: "id" });
    }
    if path.is_empty() {
        return Err(JournalError::Invalid { field: "path" });
    }
    let pending: Vec<usize> = edits
        .iter()
        .enumerate()
        .filter(|(_, e)| e.phase == Phase::Proposed && e.path == path)
        .map(|(i, _)| i)
        .collect();
    if pending.len() > 1 {
        return Err(JournalError::AmbiguousPath {
            path: path.to_owned(),
        });
    }
    if let Some(&idx) = pending.first() {
        let baseline = edits[idx].before.clone();
        if !matches_disk(baseline.as_deref(), disk) {
            return Err(JournalError::StaleDisk {
                path: path.to_owned(),
            });
        }
        if after.as_deref() == baseline.as_deref() {
            edits.remove(idx);
            return Ok(StageOutcome::Dropped);
        }
        let revision =
            edits[idx]
                .revision
                .checked_add(1)
                .ok_or_else(|| JournalError::RevisionOverflow {
                    id: edits[idx].id.clone(),
                })?;
        edits[idx].after = after;
        edits[idx].revision = revision;
        return Ok(StageOutcome::Chained { revision });
    }
    if edits.iter().any(|e| e.id == id) {
        return Err(JournalError::DuplicateId { id: id.to_owned() });
    }
    if after.as_deref() == disk {
        return Ok(StageOutcome::Dropped);
    }
    if edits.len() >= MAX_RECORDS {
        return Err(JournalError::TooManyRecords {
            count: edits.len() + 1,
        });
    }
    edits.push(StagedChange {
        id: id.to_owned(),
        path: path.to_owned(),
        before: disk.map(str::to_owned),
        after,
        phase: Phase::Proposed,
        revision: 1,
    });
    Ok(StageOutcome::Created)
}

/// Pure crash settle (RP-C5): classify each record against its disk
/// snapshot, supplied by the caller through the fence. `Applying` →
/// `Applied`/`Proposed`/`Conflict`; `Undoing` → dropped (completed
/// undo)/`Applied`/`Conflict`; `Proposed`/`Applied` whose disk side no
/// longer matches → `Conflict`; `Conflict` is sticky until forget.
/// Returns whether the set changed (callers save iff changed). All
/// snapshots are taken before any mutation, so an `Err` mid-scan
/// leaves `edits` untouched.
pub fn reconcile_edits(
    edits: &mut Vec<StagedChange>,
    disk: &dyn Fn(&str) -> Result<Option<String>, JournalError>,
) -> Result<bool, JournalError> {
    let mut transitions: Vec<(usize, Phase)> = Vec::new();
    let mut removals: Vec<usize> = Vec::new();
    for (idx, edit) in edits.iter().enumerate() {
        let now = disk(&edit.path)?;
        let same = |side: &Option<String>| now.as_deref() == side.as_deref();
        match edit.phase {
            Phase::Applying => transitions.push((
                idx,
                if same(&edit.after) {
                    Phase::Applied
                } else if same(&edit.before) {
                    Phase::Proposed
                } else {
                    Phase::Conflict
                },
            )),
            Phase::Undoing => {
                if same(&edit.before) {
                    removals.push(idx);
                } else {
                    transitions.push((
                        idx,
                        if same(&edit.after) {
                            Phase::Applied
                        } else {
                            Phase::Conflict
                        },
                    ));
                }
            }
            Phase::Proposed if !same(&edit.before) => transitions.push((idx, Phase::Conflict)),
            Phase::Applied if !same(&edit.after) => transitions.push((idx, Phase::Conflict)),
            Phase::Proposed | Phase::Applied | Phase::Conflict => {}
        }
    }
    let changed = !transitions.is_empty() || !removals.is_empty();
    for (idx, phase) in transitions {
        edits[idx].phase = phase;
    }
    for idx in removals.into_iter().rev() {
        edits.remove(idx);
    }
    Ok(changed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn change(before: Option<&str>, after: Option<&str>) -> StagedChange {
        StagedChange {
            id: "e1".into(),
            path: "a.txt".into(),
            before: before.map(str::to_owned),
            after: after.map(str::to_owned),
            phase: Phase::Proposed,
            revision: 1,
        }
    }

    #[test]
    fn kinds_cover_create_edit_delete_and_empty() {
        assert_eq!(kind_of(None, Some("x")), Some(ProposalKind::Create));
        assert_eq!(kind_of(Some("x"), None), Some(ProposalKind::Delete));
        assert_eq!(kind_of(Some("x"), Some("y")), Some(ProposalKind::Edit));
        assert_eq!(kind_of(Some("x"), Some("x")), None);
        assert_eq!(kind_of(None, None), None);
        assert_eq!(change(None, Some("x")).kind(), Some(ProposalKind::Create));
    }

    #[test]
    fn stage_chains_onto_pending_after_with_checked_bump() {
        let mut edits = vec![change(Some("base\n"), Some("v1\n"))];
        let out = stage(
            &mut edits,
            "e2",
            "a.txt",
            Some("base\n"),
            Some("v2\n".into()),
        )
        .unwrap();
        assert_eq!(out, StageOutcome::Chained { revision: 2 });
        assert_eq!(edits.len(), 1);
        assert_eq!(edits[0].before.as_deref(), Some("base\n"));
        assert_eq!(edits[0].after.as_deref(), Some("v2\n"));
        assert_eq!(edits[0].revision, 2);
    }

    #[test]
    fn stage_back_to_baseline_drops_the_record() {
        let mut edits = vec![change(Some("base\n"), Some("v1\n"))];
        let out = stage(
            &mut edits,
            "e2",
            "a.txt",
            Some("base\n"),
            Some("base\n".into()),
        )
        .unwrap();
        assert_eq!(out, StageOutcome::Dropped);
        assert!(edits.is_empty());
    }

    #[test]
    fn stage_refuses_diverged_disk_and_duplicate_ids_without_mutating() {
        let mut edits = vec![change(Some("base\n"), Some("v1\n"))];
        let before = edits.clone();
        let err = stage(
            &mut edits,
            "e2",
            "a.txt",
            Some("other\n"),
            Some("v2\n".into()),
        )
        .unwrap_err();
        assert!(matches!(err, JournalError::StaleDisk { .. }));
        assert_eq!(edits, before);
        let mut applied = vec![change(Some("base\n"), Some("v1\n"))];
        applied[0].phase = Phase::Applied;
        let err = stage(&mut applied, "e1", "b.txt", None, Some("x\n".into())).unwrap_err();
        assert!(matches!(err, JournalError::DuplicateId { .. }));
    }

    #[test]
    fn ambiguous_pending_and_noop_stage() {
        let mut edits = vec![
            change(Some("a\n"), Some("b\n")),
            StagedChange {
                id: "e2".into(),
                ..change(Some("a\n"), Some("c\n"))
            },
        ];
        let err = stage(&mut edits, "e3", "a.txt", Some("a\n"), Some("d\n".into())).unwrap_err();
        assert!(matches!(err, JournalError::AmbiguousPath { .. }));
        let mut edits = Vec::new();
        let out = stage(
            &mut edits,
            "e9",
            "a.txt",
            Some("same\n"),
            Some("same\n".into()),
        )
        .unwrap();
        assert_eq!(out, StageOutcome::Dropped);
        assert!(edits.is_empty());
    }
}
