//! Files adapters + review-journal adapters (RP-C host halves).
//! Every path goes through the `code-core` fence (`resolve` +
//! `recheck` inside `snapshot`/writes); journal operations delegate
//! to `redchats-code-review` under the per-scope journal lock held
//! by `CodeState`. Adapters carry no journal core logic.

use super::execution::tools::diff_counts;
use super::projects::validate_root_dir;
use super::protocol::{
    ChangesPayload, DocumentContent, FileContent, FileEntry, FileKind, ReconcileVerdict,
    ReconcileVerdictKind, RecordViewDto, StageResult,
};
use super::state::CodeState;
use redchats_code_core::{MAX_SNAPSHOT_BYTES, resolve, scope_digest, snapshot};
use redchats_code_review::{JournalHandle, ProposalKind, RecordView, StageOutcome};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, State};

fn not_found(path: &str) -> String {
    format!("file not found within project root: {path}")
}

fn record_dto(view: &RecordView) -> RecordViewDto {
    let kind = match view.kind {
        Some(ProposalKind::Create) => Some("create"),
        Some(ProposalKind::Edit) => Some("edit"),
        Some(ProposalKind::Delete) => Some("delete"),
        None => None,
    };
    let phase = match view.phase {
        redchats_code_review::Phase::Proposed => "proposed",
        redchats_code_review::Phase::Applying => "applying",
        redchats_code_review::Phase::Applied => "applied",
        redchats_code_review::Phase::Undoing => "undoing",
        redchats_code_review::Phase::Conflict => "conflict",
    };
    let (additions, deletions) = diff_counts(view.before.as_deref(), view.after.as_deref());
    RecordViewDto {
        id: view.id.clone(),
        path: view.path.clone(),
        kind: kind.map(str::to_owned),
        phase: phase.to_owned(),
        revision: view.revision,
        before: view.before.clone(),
        after: view.after.clone(),
        additions: Some(additions),
        deletions: Some(deletions),
    }
}

fn verdict_of(phase: redchats_code_review::Phase) -> ReconcileVerdictKind {
    use redchats_code_review::Phase as P;
    match phase {
        P::Proposed => ReconcileVerdictKind::NotStarted,
        P::Applied => ReconcileVerdictKind::Applied,
        P::Conflict => ReconcileVerdictKind::Conflict,
        P::Applying | P::Undoing => ReconcileVerdictKind::Unknown,
    }
}

/// List one fenced directory (root itself when `relative` is empty).
/// Excluded/symlink entries are skipped by the same fence that
/// guards opens, so the tree never renders an unopenable row.
pub fn list_at(root: &Path, relative: Option<&str>) -> Result<Vec<FileEntry>, String> {
    let root = validate_root_dir(root)?;
    let (dir_path, rel_base) = match relative {
        None | Some("") => (root.clone(), PathBuf::new()),
        Some(rel) => {
            let target = resolve(&root, Path::new(rel)).map_err(|e| e.to_string())?;
            let fresh = target.recheck().map_err(|e| e.to_string())?;
            if !fresh.path().is_dir() {
                return Err(format!("{rel} is not a directory"));
            }
            (fresh.path().to_path_buf(), PathBuf::from(rel))
        }
    };
    let mut entries = Vec::new();
    let read = fs::read_dir(&dir_path).map_err(|e| format!("cannot list {relative:?}: {e}"))?;
    for item in read {
        let Ok(item) = item else { continue };
        let name = item.file_name();
        let rel_child = rel_base.join(&name);
        let Ok(target) = resolve(&root, &rel_child) else {
            continue;
        };
        let Ok(meta) = fs::symlink_metadata(target.path()) else {
            continue;
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        let (kind, size) = if meta.is_dir() {
            (FileKind::Directory, None)
        } else if meta.is_file() {
            (FileKind::File, Some(meta.len()))
        } else {
            continue;
        };
        entries.push(FileEntry {
            path: rel_child.to_string_lossy().replace('\\', "/"),
            kind,
            size_bytes: size,
        });
    }
    entries.sort_by(|a, b| {
        let rank = |e: &FileEntry| match e.kind {
            FileKind::Directory => 0,
            FileKind::File => 1,
        };
        rank(a).cmp(&rank(b)).then_with(|| a.path.cmp(&b.path))
    });
    Ok(entries)
}

/// Read one fenced file's text (64 KiB editor pin; missing errors).
pub fn read_at(root: &Path, path: &str) -> Result<FileContent, String> {
    let root = validate_root_dir(root)?;
    let target = resolve(&root, Path::new(path)).map_err(|e| e.to_string())?;
    let text = snapshot(&target)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| not_found(path))?;
    Ok(FileContent {
        size_bytes: text.len() as u64,
        path: path.to_owned(),
        text,
    })
}

/// Read for the document viewer: missing/binary/oversized are named
/// states, other fence failures are errors.
pub fn read_document_at(root: &Path, path: &str) -> Result<DocumentContent, String> {
    let root = validate_root_dir(root)?;
    let target = resolve(&root, Path::new(path)).map_err(|e| e.to_string())?;
    let base = |text, size_bytes, binary, oversized, missing| DocumentContent {
        path: path.to_owned(),
        text,
        size_bytes,
        binary,
        oversized,
        missing,
    };
    match snapshot(&target) {
        Ok(Some(text)) => {
            let size = text.len() as u64;
            Ok(base(Some(text), Some(size), false, false, false))
        }
        Ok(None) => Ok(base(None, None, false, false, true)),
        Err(redchats_code_core::PathError::NotUtf8) => Ok(base(None, None, true, false, false)),
        Err(redchats_code_core::PathError::SnapshotTooLarge { bytes }) => {
            Ok(base(None, Some(bytes), false, true, false))
        }
        Err(e) => Err(e.to_string()),
    }
}

/// Stage one intended content (`None` = delete) through the crate.
/// The proposed `after` obeys the same 64 KiB editor pin as disk
/// snapshots, so a journalled proposal is always reviewable.
pub fn stage_at(
    root: &Path,
    journal: &mut JournalHandle,
    id: &str,
    path: &str,
    after: Option<String>,
) -> Result<StageResult, String> {
    if let Some(text) = &after
        && text.len() > MAX_SNAPSHOT_BYTES
    {
        return Err(format!(
            "staged content is {} bytes (max {MAX_SNAPSHOT_BYTES})",
            text.len()
        ));
    }
    let outcome = redchats_code_review::stage_document(root, journal, id, path, after)
        .map_err(|e| e.to_string())?;
    let (outcome_name, found) = match outcome {
        StageOutcome::Created => ("created", journal.edits().iter().find(|e| e.id == id)),
        StageOutcome::Chained { .. } => {
            ("chained", journal.edits().iter().find(|e| e.path == path))
        }
        StageOutcome::Dropped => ("dropped", None),
    };
    // Additive counts describe the journalled record's before→after;
    // a dropped (empty-net) stage honestly counts 0/0.
    let (additions, deletions) = match &found {
        Some(edit) => diff_counts(edit.before.as_deref(), edit.after.as_deref()),
        None => (0, 0),
    };
    Ok(StageResult {
        outcome: outcome_name.to_owned(),
        id: found.map(|e| e.id.clone()),
        path: path.to_owned(),
        revision: found.map(|e| e.revision),
        additions: Some(additions),
        deletions: Some(deletions),
    })
}

/// Reconcile, then report net changes + records + verdicts.
pub fn changes_at(
    account: &str,
    root: &Path,
    journal: &mut JournalHandle,
) -> Result<ChangesPayload, String> {
    redchats_code_review::reconcile(root, journal).map_err(|e| e.to_string())?;
    let scope = scope_digest(account, root);
    let records = redchats_code_review::record_views(journal.edits());
    let verdicts = records
        .iter()
        .map(|r| ReconcileVerdict {
            scope: scope.clone(),
            edit_id: r.id.clone(),
            verdict: verdict_of(r.phase),
        })
        .collect();
    Ok(ChangesPayload {
        changes: redchats_code_review::net_changes(journal.edits()),
        records: records.iter().map(record_dto).collect(),
        verdicts,
    })
}

/// Apply one proposal (double-checked CAS lives in the crate).
pub fn apply_at(
    root: &Path,
    journal: &mut JournalHandle,
    id: &str,
    revision: u64,
) -> Result<RecordViewDto, String> {
    let applied =
        redchats_code_review::apply(root, journal, id, revision).map_err(|e| e.to_string())?;
    Ok(record_dto(&RecordView::from(&applied)))
}

/// Undo one applied proposal; the crate removes the record.
pub fn undo_at(
    root: &Path,
    journal: &mut JournalHandle,
    id: &str,
    revision: u64,
) -> Result<RecordViewDto, String> {
    let undone =
        redchats_code_review::undo(root, journal, id, revision).map_err(|e| e.to_string())?;
    Ok(record_dto(&RecordView::from(&undone)))
}

/// Forget one settled record without touching disk.
pub fn forget_at(
    journal: &mut JournalHandle,
    id: &str,
    revision: u64,
) -> Result<RecordViewDto, String> {
    let forgotten =
        redchats_code_review::forget(journal, id, revision).map_err(|e| e.to_string())?;
    Ok(record_dto(&RecordView::from(&forgotten)))
}

// --- Tauri commands (thin State/AppHandle wrappers) ---

#[tauri::command]
pub fn code_list_files(root: String, path: Option<String>) -> Result<Vec<FileEntry>, String> {
    list_at(Path::new(&root), path.as_deref())
}

#[tauri::command]
pub fn code_read_file(root: String, path: String) -> Result<FileContent, String> {
    read_at(Path::new(&root), path.as_str())
}

#[tauri::command]
pub fn code_read_document(root: String, path: String) -> Result<DocumentContent, String> {
    read_document_at(Path::new(&root), path.as_str())
}

#[tauri::command]
pub fn code_stage_document(
    app: AppHandle,
    state: State<'_, CodeState>,
    account: String,
    root: String,
    id: String,
    path: String,
    after: Option<String>,
) -> Result<StageResult, String> {
    super::projects::require_account(&account)?;
    let root = validate_root_dir(Path::new(&root))?;
    let dir = state.journal_dir(&app)?;
    state.with_journal(&account, &root, &dir, |handle| {
        stage_at(&root, handle, &id, &path, after)
    })
}

#[tauri::command]
pub fn code_changes(
    app: AppHandle,
    state: State<'_, CodeState>,
    account: String,
    root: String,
) -> Result<ChangesPayload, String> {
    super::projects::require_account(&account)?;
    let root = validate_root_dir(Path::new(&root))?;
    let dir = state.journal_dir(&app)?;
    state.with_journal(&account, &root, &dir, |handle| {
        changes_at(&account, &root, handle)
    })
}

#[tauri::command]
pub fn code_review(
    app: AppHandle,
    state: State<'_, CodeState>,
    account: String,
    root: String,
    id: String,
    revision: u64,
) -> Result<RecordViewDto, String> {
    super::projects::require_account(&account)?;
    let root = validate_root_dir(Path::new(&root))?;
    let dir = state.journal_dir(&app)?;
    state.with_journal(&account, &root, &dir, |handle| {
        apply_at(&root, handle, &id, revision)
    })
}

#[tauri::command]
pub fn code_undo(
    app: AppHandle,
    state: State<'_, CodeState>,
    account: String,
    root: String,
    id: String,
    revision: u64,
) -> Result<RecordViewDto, String> {
    super::projects::require_account(&account)?;
    let root = validate_root_dir(Path::new(&root))?;
    let dir = state.journal_dir(&app)?;
    state.with_journal(&account, &root, &dir, |handle| {
        undo_at(&root, handle, &id, revision)
    })
}

#[tauri::command]
pub fn code_forget_edit(
    app: AppHandle,
    state: State<'_, CodeState>,
    account: String,
    root: String,
    id: String,
    revision: u64,
) -> Result<RecordViewDto, String> {
    super::projects::require_account(&account)?;
    let root = validate_root_dir(Path::new(&root))?;
    let dir = state.journal_dir(&app)?;
    state.with_journal(&account, &root, &dir, |handle| {
        forget_at(handle, &id, revision)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_code_review::JournalHandle;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp(tag: &str) -> PathBuf {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-code-files-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn fence_list_read_and_document_states() {
        let root = temp("root");
        fs::write(root.join("a.txt"), "hello\n").unwrap();
        fs::create_dir(root.join("sub")).unwrap();
        fs::write(root.join("sub/b.txt"), "bee").unwrap();
        fs::write(root.join(".env"), "SECRET=1").unwrap();
        let listed = list_at(&root, None).unwrap();
        let paths: Vec<&str> = listed.iter().map(|e| e.path.as_str()).collect();
        assert!(paths.contains(&"a.txt") && paths.contains(&"sub"));
        assert!(!paths.contains(&".env"), "credential names never list");
        assert_eq!(read_at(&root, "a.txt").unwrap().text, "hello\n");
        assert!(read_at(&root, "../escape.txt").is_err());
        assert!(read_at(&root, ".env").is_err());
        let missing = read_document_at(&root, "nope.txt").unwrap();
        assert!(missing.missing && missing.text.is_none());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn stage_apply_undo_round_trip_through_journal() {
        let root = temp("root");
        let jdir = temp("jdir");
        fs::write(root.join("a.txt"), "one\n").unwrap();
        let mut journal = JournalHandle::open(&jdir, "acct", &root).unwrap();
        let staged = stage_at(&root, &mut journal, "e1", "a.txt", Some("two\n".into())).unwrap();
        assert_eq!(staged.outcome, "created");
        assert_eq!(staged.revision, Some(1));
        // Disk untouched until apply (staging editor contract).
        assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "one\n");
        let applied = apply_at(&root, &mut journal, "e1", 1).unwrap();
        assert_eq!(applied.phase, "applied");
        assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "two\n");
        let changes = changes_at("acct", &root, &mut journal).unwrap();
        assert_eq!(changes.verdicts[0].verdict, ReconcileVerdictKind::Applied);
        let undone = undo_at(&root, &mut journal, "e1", 1).unwrap();
        assert_eq!(undone.path, "a.txt");
        assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "one\n");
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&jdir);
    }
}
