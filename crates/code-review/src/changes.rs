//! Stage→apply→undo core over `&Path` + journal handle (RP-C3/C4/C5).
//! Every mutation goes through `code-core`'s fence: paths are resolved
//! fresh, snapshots rechecked, writes are atomic. Apply and undo are
//! double-checked CAS: revision + phase + snapshot equality are checked
//! before persisting `Applying`/`Undoing` and again after (RP-C3); a
//! disk mismatch persists `Conflict` and leaves the external edit
//! untouched. The apply CAS additionally checks the record's content
//! digest when one is recorded (RP-J3, [`crate::digest`]) — both times,
//! under the journal lock the caller holds through the handle. Undo
//! guards the `after` side, which carries no digest (RP-J3 binds the
//! baseline only), so it stays snapshot equality alone. Nothing here
//! writes project files except the single checked `after`/`before`
//! side of the addressed record.
//!
//! Net derivation (review R-01..R-03 crate half): [`net_changes`] folds
//! all records for one path into one baseline→current pair — earliest
//! `before`, latest `after`, in first-seen order — and drops paths whose
//! net diff is empty. Hunk rendering is presentation (later folder) and
//! consumes these pairs verbatim; stored text is never truncated.

use crate::journal::{JournalError, JournalHandle, Phase, StagedChange};
use crate::proposal::{ProposalKind, StageOutcome, matches_disk, stage};
use redchats_code_core::dto::ChangeView;
use redchats_code_core::{CheckedTarget, atomic_write, resolve, snapshot};
use std::fs;
use std::io;
use std::path::Path;

/// Host-facing view of one record (id/phase/revision gate every later
/// mutation; `before`/`after` are the exact journalled texts).
/// `before_digest` is the RP-J3 additive content digest (`None` on
/// legacy records and creations); it is a crate-level fact only — the
/// host wire DTO is unchanged in this slice.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecordView {
    pub id: String,
    pub path: String,
    pub kind: Option<ProposalKind>,
    pub phase: Phase,
    pub revision: u64,
    pub before: Option<String>,
    pub after: Option<String>,
    pub before_digest: Option<String>,
}

impl From<&StagedChange> for RecordView {
    fn from(e: &StagedChange) -> Self {
        Self {
            id: e.id.clone(),
            path: e.path.clone(),
            kind: e.kind(),
            phase: e.phase,
            revision: e.revision,
            before: e.before.clone(),
            after: e.after.clone(),
            before_digest: e.before_digest.clone(),
        }
    }
}

/// All records as views, in journal order.
pub fn record_views(edits: &[StagedChange]) -> Vec<RecordView> {
    edits.iter().map(RecordView::from).collect()
}

/// Net before/after per path (see module docs). Empty nets are dropped.
pub fn net_changes(edits: &[StagedChange]) -> Vec<ChangeView> {
    let mut nets: Vec<ChangeView> = Vec::new(); // insertion order = first-seen order
    for e in edits {
        match nets.iter_mut().find(|n| n.path == e.path) {
            Some(net) => net.after = e.after.clone(),
            None => nets.push(ChangeView {
                path: e.path.clone(),
                before: e.before.clone(),
                after: e.after.clone(),
            }),
        }
    }
    nets.into_iter().filter(|n| n.before != n.after).collect()
}

/// Net view for one path, if its folded diff is non-empty.
pub fn net_change(edits: &[StagedChange], path: &str) -> Option<ChangeView> {
    net_changes(edits).into_iter().find(|n| n.path == path)
}
fn find_index(edits: &[StagedChange], id: &str) -> Result<usize, JournalError> {
    let mut found: Option<usize> = None;
    for (idx, e) in edits.iter().enumerate() {
        if e.id == id {
            if found.is_some() {
                return Err(JournalError::AmbiguousId { id: id.to_owned() });
            }
            found = Some(idx);
        }
    }
    found.ok_or_else(|| JournalError::NotFound { id: id.to_owned() })
}

fn expect_revision(edit: &StagedChange, expected: u64) -> Result<(), JournalError> {
    if edit.revision != expected {
        return Err(JournalError::StaleRevision {
            id: edit.id.clone(),
            expected,
            actual: edit.revision,
        });
    }
    Ok(())
}

fn expect_phase(edit: &StagedChange, phase: Phase, name: &'static str) -> Result<(), JournalError> {
    if edit.phase != phase {
        return Err(JournalError::WrongPhase {
            id: edit.id.clone(),
            expected: name,
            actual: edit.phase,
        });
    }
    Ok(())
}

/// Write one side of a record through a fresh checked target;
/// `None` removes the file (already-checked CAS by the caller).
fn write_side(target: &CheckedTarget, side: &Option<String>) -> Result<(), JournalError> {
    let fresh = target.recheck()?;
    match side {
        Some(text) => {
            atomic_write(&fresh, text)?;
            Ok(())
        }
        None => match fs::remove_file(fresh.path()) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(JournalError::Io(e)),
        },
    }
}

/// Stage an intended new content for `path` (`None` = delete), chaining
/// onto any pending proposal for the path, then persist iff changed.
/// Disk is read through the fence; a refused stage writes nothing.
pub fn stage_document(
    root: &Path,
    journal: &mut JournalHandle,
    id: &str,
    path: &str,
    after: Option<String>,
) -> Result<StageOutcome, JournalError> {
    let target = resolve(root, Path::new(path))?;
    let disk = snapshot(&target)?;
    let backup = journal.data().clone();
    let outcome = stage(journal.edits_mut(), id, path, disk.as_deref(), after)?;
    if let Err(e) = journal.save_if_changed() {
        journal.restore_data(backup);
        return Err(e);
    }
    Ok(outcome)
}

fn load_one(
    journal: &JournalHandle,
    id: &str,
    expected_revision: u64,
) -> Result<StagedChange, JournalError> {
    let idx = find_index(journal.edits(), id)?;
    let edit = journal.edits()[idx].clone();
    expect_revision(&edit, expected_revision)?;
    Ok(edit)
}

/// Set one record's phase and persist; `backup` always holds the last
/// persisted set, so a save failure restores memory to match the file,
/// and each success refreshes it.
fn persist_phase(
    journal: &mut JournalHandle,
    id: &str,
    phase: Phase,
    backup: &mut crate::journal::EditJournal,
) -> Result<(), JournalError> {
    let idx = find_index(journal.edits(), id)?;
    journal.edits_mut()[idx].phase = phase;
    if let Err(e) = journal.save_if_changed() {
        journal.restore_data(backup.clone());
        return Err(e);
    }
    *backup = journal.data().clone();
    Ok(())
}

fn persist_conflict(
    journal: &mut JournalHandle,
    id: &str,
    backup: &mut crate::journal::EditJournal,
) -> Result<(), JournalError> {
    persist_phase(journal, id, Phase::Conflict, backup)
}

fn persist_remove(
    journal: &mut JournalHandle,
    id: &str,
    backup: &mut crate::journal::EditJournal,
) -> Result<StagedChange, JournalError> {
    let idx = find_index(journal.edits(), id)?;
    let removed = journal.edits_mut().remove(idx);
    if let Err(e) = journal.save_if_changed() {
        journal.restore_data(backup.clone());
        return Err(e);
    }
    *backup = journal.data().clone();
    Ok(removed)
}

/// Apply one proposal: revision/phase/snapshot checked before and after
/// persisting `Applying`; the `after` side is then written atomically
/// (or removed for a delete) and `Applied` persisted. A write failure
/// leaves the record `Applying` for `reconcile` to settle honestly.
/// Both snapshot checks are the RP-J3 CAS: snapshot equality plus, on
/// records that carry one, content-digest equality (legacy records
/// fall back to snapshot equality alone).
pub fn apply(
    root: &Path,
    journal: &mut JournalHandle,
    id: &str,
    expected_revision: u64,
) -> Result<StagedChange, JournalError> {
    let edit = load_one(journal, id, expected_revision)?;
    expect_phase(&edit, Phase::Proposed, "proposed")?;
    let mut backup = journal.data().clone();
    let target = resolve(root, Path::new(&edit.path))?;
    if !crate::digest::cas_matches(
        edit.before.as_deref(),
        edit.before_digest.as_deref(),
        snapshot(&target)?.as_deref(),
    ) {
        persist_conflict(journal, id, &mut backup)?;
        return Err(JournalError::Conflict { id: id.to_owned() });
    }
    persist_phase(journal, id, Phase::Applying, &mut backup)?;
    let fresh = resolve(root, Path::new(&edit.path))?;
    if !crate::digest::cas_matches(
        edit.before.as_deref(),
        edit.before_digest.as_deref(),
        snapshot(&fresh)?.as_deref(),
    ) {
        persist_conflict(journal, id, &mut backup)?;
        return Err(JournalError::Conflict { id: id.to_owned() });
    }
    write_side(&fresh, &edit.after)?;
    persist_phase(journal, id, Phase::Applied, &mut backup)?;
    Ok(StagedChange {
        phase: Phase::Applied,
        ..edit
    })
}

/// Undo one applied proposal: symmetric to [`apply`], ending by removing
/// the record (a completed undo is dropped, not returned to `Proposed`).
/// A save failure after the inverse write leaves `Undoing`, which
/// `reconcile` drops once disk matches `before`.
pub fn undo(
    root: &Path,
    journal: &mut JournalHandle,
    id: &str,
    expected_revision: u64,
) -> Result<StagedChange, JournalError> {
    let edit = load_one(journal, id, expected_revision)?;
    expect_phase(&edit, Phase::Applied, "applied")?;
    let mut backup = journal.data().clone();
    let target = resolve(root, Path::new(&edit.path))?;
    if !matches_disk(edit.after.as_deref(), snapshot(&target)?.as_deref()) {
        persist_conflict(journal, id, &mut backup)?;
        return Err(JournalError::Conflict { id: id.to_owned() });
    }
    persist_phase(journal, id, Phase::Undoing, &mut backup)?;
    let fresh = resolve(root, Path::new(&edit.path))?;
    if !matches_disk(edit.after.as_deref(), snapshot(&fresh)?.as_deref()) {
        persist_conflict(journal, id, &mut backup)?;
        return Err(JournalError::Conflict { id: id.to_owned() });
    }
    write_side(&fresh, &edit.before)?;
    persist_remove(journal, id, &mut backup)
}

/// Forget one settled record without touching disk (the
/// `code_forget_edit` core). In-flight `Applying`/`Undoing` records are
/// refused — `reconcile` settles them first.
pub fn forget(
    journal: &mut JournalHandle,
    id: &str,
    expected_revision: u64,
) -> Result<StagedChange, JournalError> {
    let edit = load_one(journal, id, expected_revision)?;
    if matches!(edit.phase, Phase::Applying | Phase::Undoing) {
        return Err(JournalError::WrongPhase {
            id: id.to_owned(),
            expected: "settled",
            actual: edit.phase,
        });
    }
    let mut backup = journal.data().clone();
    persist_remove(journal, id, &mut backup)
}

/// Settle crashed/stale records against the fenced snapshots under
/// `root` (RP-C5), saving iff anything changed.
pub fn reconcile(root: &Path, journal: &mut JournalHandle) -> Result<bool, JournalError> {
    let backup = journal.data().clone();
    let changed = crate::proposal::reconcile_edits(journal.edits_mut(), &|path: &str| {
        let target = resolve(root, Path::new(path))?;
        Ok(snapshot(&target)?)
    })?;
    if changed && let Err(e) = journal.save_if_changed() {
        journal.restore_data(backup);
        return Err(e);
    }
    Ok(changed)
}
