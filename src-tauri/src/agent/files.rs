//! File read/list commands (`code_list_files`, `code_read_file`,
//! `code_read_document`) plus the proposal-journal read command
//! (`code_changes`).
//!
//! Wire shapes mirror `bridge/shapes/project.ts` (`FileEntry`,
//! `FileContent`, `DocumentContent`) and
//! `bridge/shapes/proposal.ts` (`ChangesPayload`); ports in
//! `bridge/ports/projects.ts` / `proposals.ts`.
//!
//! Fence: every read goes through the `redchats-code-core` fence
//! (`resolve` + `snapshot`): absolute paths, `..` escapes, symlink
//! components, excluded credential names and >64 KiB snapshots are
//! refused by the crate, never reimplemented here. The 64 KiB cap
//! is the shape's documented editor pin (`project.ts` FileContent).
//! Listing delegates the walk to `redchats-file-search`
//! (`find_files`, cap 5000, hidden/`target`/`node_modules` pruned,
//! symlinks never followed) and reports regular files only.

use super::host::{require_account, validate_root_dir};
use redchats_code_review::{JournalHandle, Phase, ProposalKind};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

mod directory;
pub use directory::DirectoryPage;

/// Maximum files reported by one `code_list_files` call.
pub const MAX_LIST_FILES: usize = 5000;

/// File kind wire spelling (`project.ts` `FileKind`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FileKind {
    File,
    Directory,
}

/// One listed entry (`project.ts` `FileEntry`); `sizeBytes` absent
/// for directories and unknown sizes (never invented).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub path: String,
    pub kind: FileKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size_bytes: Option<u64>,
}

/// `code_read_file` result (`project.ts` `FileContent`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileContent {
    pub path: String,
    pub text: String,
    pub size_bytes: u64,
}

/// `code_read_document` result (`project.ts` `DocumentContent`):
/// missing/binary/oversized are honest states, not errors.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentContent {
    pub path: String,
    pub text: Option<String>,
    pub size_bytes: Option<u64>,
    pub binary: bool,
    pub oversized: bool,
    pub missing: bool,
}

fn not_found(path: &str) -> String {
    format!("file not found within project root: {path}")
}

fn slash(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

/// List regular files under `root` (or under the fenced `relative`
/// subdirectory when given), project-relative, via
/// `redchats-file-search::find_files` capped at [`MAX_LIST_FILES`].
pub fn list_inner(root: &Path, relative: Option<&str>) -> Result<Vec<FileEntry>, String> {
    let root = validate_root_dir(root)?;
    let (dir, prefix): (PathBuf, PathBuf) = match relative {
        None | Some("") => (root.clone(), PathBuf::new()),
        Some(rel) => {
            let target =
                redchats_code_core::resolve(&root, Path::new(rel)).map_err(|e| e.to_string())?;
            let fresh = target.recheck().map_err(|e| e.to_string())?;
            if !fresh.path().is_dir() {
                return Err(format!("{rel} is not a directory"));
            }
            (fresh.path().to_path_buf(), PathBuf::from(rel))
        }
    };
    let found =
        redchats_file_search::find_files(&dir, None, MAX_LIST_FILES).map_err(|e| e.to_string())?;
    Ok(found
        .iter()
        .map(|rel_path| {
            let size_bytes = fs::metadata(dir.join(rel_path)).ok().map(|m| m.len());
            FileEntry {
                path: slash(&prefix.join(rel_path)),
                kind: FileKind::File,
                size_bytes,
            }
        })
        .collect())
}

/// Read one fenced file as text (64 KiB editor pin; missing,
/// binary, oversized and excluded targets are errors here).
pub fn read_inner(root: &Path, path: &str) -> Result<FileContent, String> {
    let root = validate_root_dir(root)?;
    let target = redchats_code_core::resolve(&root, Path::new(path)).map_err(|e| e.to_string())?;
    let text = redchats_code_core::snapshot(&target)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| not_found(path))?;
    Ok(FileContent {
        size_bytes: text.len() as u64,
        path: path.to_owned(),
        text,
    })
}

/// Read for the document viewer: missing/binary/oversized are
/// named states; other fence failures (excluded names, escapes)
/// stay errors.
pub fn read_document_inner(root: &Path, path: &str) -> Result<DocumentContent, String> {
    let root = validate_root_dir(root)?;
    let target = redchats_code_core::resolve(&root, Path::new(path)).map_err(|e| e.to_string())?;
    let base = |text, size_bytes, binary, oversized, missing| DocumentContent {
        path: path.to_owned(),
        text,
        size_bytes,
        binary,
        oversized,
        missing,
    };
    match redchats_code_core::snapshot(&target) {
        Ok(Some(text)) => {
            let size = text.len() as u64;
            Ok(base(Some(text), Some(size), false, false, false))
        }
        Ok(None) => Ok(base(None, None, false, false, true)),
        Err(redchats_code_core::PathError::NotUtf8) => Ok(base(None, None, true, false, false)),
        Err(redchats_code_core::PathError::SnapshotTooLarge { bytes, .. }) => {
            Ok(base(None, Some(bytes), false, true, false))
        }
        Err(e) => Err(e.to_string()),
    }
}

// --- `code_changes` journal payload (`proposal.ts`) ---

/// Net before/after pair for one path (`proposal.ts` `ChangeView`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeView {
    pub path: String,
    pub before: Option<String>,
    pub after: Option<String>,
}

/// One journalled record (`proposal.ts` `RecordView`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordView {
    pub id: String,
    pub path: String,
    pub kind: Option<String>,
    pub phase: String,
    pub revision: u64,
    pub before: Option<String>,
    pub after: Option<String>,
}

/// Reconcile verdict for one record (`proposal.ts`
/// `ReconcileVerdict`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReconcileVerdict {
    pub scope: String,
    pub edit_id: String,
    pub verdict: String,
}

/// `code_changes` payload (`proposal.ts` `ChangesPayload`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangesPayload {
    pub changes: Vec<ChangeView>,
    pub records: Vec<RecordView>,
    pub verdicts: Vec<ReconcileVerdict>,
}

pub(crate) fn record_view(view: &redchats_code_review::RecordView) -> RecordView {
    let kind = match view.kind {
        Some(ProposalKind::Create) => Some("create"),
        Some(ProposalKind::Edit) => Some("edit"),
        Some(ProposalKind::Delete) => Some("delete"),
        None => None,
    };
    let phase = match view.phase {
        Phase::Proposed => "proposed",
        Phase::Applying => "applying",
        Phase::Applied => "applied",
        Phase::Undoing => "undoing",
        Phase::Conflict => "conflict",
    };
    RecordView {
        id: view.id.clone(),
        path: view.path.clone(),
        kind: kind.map(str::to_owned),
        phase: phase.to_owned(),
        revision: view.revision,
        before: view.before.clone(),
        after: view.after.clone(),
    }
}

/// Reconcile the journal for `(account, root)`, then report net
/// changes + full records + per-record verdicts. `journal_dir` is
/// host-owned (outside the project tree), as the crate requires.
pub fn changes_inner(
    account: &str,
    root: &Path,
    journal_dir: &Path,
) -> Result<ChangesPayload, String> {
    let root = validate_root_dir(root)?;
    let mut journal =
        JournalHandle::open(journal_dir, account, &root).map_err(|e| e.to_string())?;
    redchats_code_review::reconcile(&root, &mut journal).map_err(|e| e.to_string())?;
    let scope = redchats_code_core::scope_digest(account, &root);
    let records: Vec<RecordView> = redchats_code_review::record_views(journal.edits())
        .iter()
        .map(record_view)
        .collect();
    let verdicts = records
        .iter()
        .map(|r| ReconcileVerdict {
            scope: scope.clone(),
            edit_id: r.id.clone(),
            verdict: match r.phase.as_str() {
                "proposed" => "not-started".to_owned(),
                "applied" => "applied".to_owned(),
                "conflict" => "conflict".to_owned(),
                _ => "unknown".to_owned(),
            },
        })
        .collect();
    Ok(ChangesPayload {
        changes: redchats_code_review::net_changes(journal.edits())
            .into_iter()
            .map(|c| ChangeView {
                path: c.path,
                before: c.before,
                after: c.after,
            })
            .collect(),
        records,
        verdicts,
    })
}

pub(crate) fn journal_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    use tauri::Manager;
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("code-journals"))
        .map_err(|e| format!("app data dir unavailable: {e}"))
}

// --- Tauri commands (thin wrappers over the *_inner helpers) ---

#[tauri::command]
pub fn code_list_files(root: String, path: Option<String>) -> Result<Vec<FileEntry>, String> {
    list_inner(Path::new(&root), path.as_deref())
}

#[tauri::command]
pub async fn code_list_directory(root: String, path: Option<String>) -> Result<DirectoryPage, String> {
    tauri::async_runtime::spawn_blocking(move || directory::list_directory(Path::new(&root), path.as_deref()))
        .await
        .map_err(|error| format!("Could not load folder: {error}"))?
}

#[tauri::command]
pub fn code_read_file(root: String, path: String) -> Result<FileContent, String> {
    read_inner(Path::new(&root), &path)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceMatchWindow {
    start_line: u64,
    lines: Vec<String>,
    clipped: bool,
}

#[tauri::command]
pub async fn agent_read_source_match(
    state: tauri::State<'_, super::state::AgentState>,
    session_id: String,
    path: String,
    line: u64,
) -> Result<SourceMatchWindow, String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let root = state.lock_sessions()?.session_root(&session_id)
            .ok_or("This conversation has no bound workspace.")?;
        let root = validate_root_dir(Path::new(&root))?;
        let handlers = redchats_agent_core::tools::handlers::ToolHandlers::new(root)
            .map_err(|error| error.to_string())?;
        let (start_line, lines, clipped) = handlers.source_match_window(&path, line)
            .map_err(|error| error.to_string())?;
        Ok(SourceMatchWindow { start_line, lines, clipped })
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn code_read_document(root: String, path: String) -> Result<DocumentContent, String> {
    read_document_inner(Path::new(&root), &path)
}

#[tauri::command]
pub fn code_changes(
    app: tauri::AppHandle,
    account: String,
    root: String,
) -> Result<ChangesPayload, String> {
    require_account(&account)?;
    let root = validate_root_dir(Path::new(&root))?;
    let dir = journal_dir(&app)?;
    changes_inner(&account, &root, &dir)
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_code_review::StagedChange;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp(tag: &str) -> PathBuf {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-agent-files-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("mkdir temp root");
        dir
    }

    fn fixture(tag: &str) -> PathBuf {
        let root = temp(tag);
        fs::write(root.join("a.txt"), "hello\n").expect("write a");
        fs::create_dir(root.join("sub")).expect("mkdir sub");
        fs::write(root.join("sub/b.txt"), "bee").expect("write b");
        root
    }

    #[test]
    fn fence_rejects_escapes_absolute_and_excluded() {
        let root = fixture("fence");
        for bad in ["../etc/passwd", "..", "/etc/passwd", "sub/../../x"] {
            assert!(read_inner(&root, bad).is_err(), "{bad} must be refused");
        }
        fs::write(root.join(".env"), "SECRET=1").expect("write env");
        assert!(
            read_inner(&root, ".env").is_err(),
            "credential names refused"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn read_and_document_states_are_honest() {
        let root = fixture("read");
        let got = read_inner(&root, "a.txt").expect("read a");
        assert_eq!(got.text, "hello\n");
        assert_eq!(got.size_bytes, 6);
        assert!(
            read_inner(&root, "nope.txt").is_err(),
            "missing read errors"
        );
        let missing = read_document_inner(&root, "nope.txt").expect("missing state");
        assert!(missing.missing && missing.text.is_none() && missing.size_bytes.is_none());
        fs::write(root.join("bin.dat"), [0xff, 0xfe, 0x00]).expect("write bin");
        let binary = read_document_inner(&root, "bin.dat").expect("binary state");
        assert!(binary.binary && !binary.missing);
        fs::write(root.join("big.txt"), "y".repeat(70 * 1024)).expect("write big");
        let big = read_document_inner(&root, "big.txt").expect("oversized state");
        assert!(big.oversized && big.size_bytes == Some(70 * 1024));
        assert!(
            read_inner(&root, "big.txt").is_err(),
            "oversized read errors"
        );
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn list_is_recursive_relative_and_prunes_hidden() {
        let root = fixture("list");
        fs::write(root.join(".hidden"), "x").expect("write hidden");
        fs::create_dir(root.join("target")).expect("mkdir target");
        fs::write(root.join("target/t.txt"), "x").expect("write target");
        let listed = list_inner(&root, None).expect("list");
        let paths: Vec<&str> = listed.iter().map(|e| e.path.as_str()).collect();
        assert!(
            paths.contains(&"a.txt") && paths.contains(&"sub/b.txt"),
            "{paths:?}"
        );
        assert!(!paths.contains(&".hidden"), "hidden entries pruned");
        assert!(
            !paths.iter().any(|p| p.starts_with("target/")),
            "target pruned"
        );
        assert!(listed.iter().all(|e| e.kind == FileKind::File));
        let sub = list_inner(&root, Some("sub")).expect("list sub");
        assert_eq!(sub.len(), 1);
        assert_eq!(sub[0].path, "sub/b.txt");
        assert!(list_inner(&root, Some("../escape")).is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn changes_reports_journal_records_and_verdicts() {
        let root = fixture("changes");
        let jdir = temp("jdir");
        let empty = changes_inner("acct", &root, &jdir).expect("empty changes");
        assert!(empty.changes.is_empty() && empty.records.is_empty() && empty.verdicts.is_empty());
        {
            let mut journal = JournalHandle::open(&jdir, "acct", &root).expect("open journal");
            journal
                .append(StagedChange {
                    id: "e1".into(),
                    path: "a.txt".into(),
                    before: Some("hello\n".into()),
                    after: Some("bye\n".into()),
                    before_digest: None,
                    phase: Phase::Proposed,
                    revision: 1,
                })
                .expect("append record");
        }
        let payload = changes_inner("acct", &root, &jdir).expect("changes");
        assert_eq!(payload.records.len(), 1);
        assert_eq!(payload.records[0].kind.as_deref(), Some("edit"));
        assert_eq!(payload.records[0].phase, "proposed");
        assert_eq!(payload.changes.len(), 1);
        assert_eq!(payload.changes[0].after.as_deref(), Some("bye\n"));
        assert_eq!(payload.verdicts.len(), 1);
        assert_eq!(payload.verdicts[0].verdict, "not-started");
        assert!(!payload.verdicts[0].scope.is_empty());
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&jdir);
    }
}
