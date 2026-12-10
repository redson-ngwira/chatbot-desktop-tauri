//! Direct journal proposal commands (`code_stage_document`,
//! `code_review`, `code_undo`, `code_forget_edit`) over the shared
//! `redchats-code-review` journal — see `bridge/ports/proposals.ts`.

use std::path::Path;

use serde::Serialize;
use tauri::AppHandle;

use redchats_code_review::{JournalHandle, StageOutcome};

use super::CmdResult;
use super::files;
use crate::agent::host::{require_account, validate_root_dir};

// --- Direct journal proposal commands (bridge/ports/proposals.ts) ---

/// `code_stage_document` result (mirrors `StageResult` in
/// `bridge/shapes/proposal.ts`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StageResultDto {
    pub outcome: String,
    pub id: Option<String>,
    pub path: String,
    pub revision: Option<u64>,
}

fn stage_result_dto(
    outcome: StageOutcome,
    handle: &JournalHandle,
    id: &str,
    path: &str,
) -> StageResultDto {
    let (outcome, id_out, revision) = match outcome {
        StageOutcome::Created => (
            "created".to_owned(),
            Some(id.to_owned()),
            handle
                .edits()
                .iter()
                .find(|e| e.id == id)
                .map(|e| e.revision),
        ),
        StageOutcome::Chained { revision } => {
            ("chained".to_owned(), Some(id.to_owned()), Some(revision))
        }
        StageOutcome::Dropped => ("dropped".to_owned(), None, None),
    };
    StageResultDto {
        outcome,
        id: id_out,
        path: path.to_owned(),
        revision,
    }
}

pub(crate) fn stage_document_inner(
    account: &str,
    root: &Path,
    journal_dir: &Path,
    id: &str,
    path: &str,
    after: Option<String>,
) -> CmdResult<StageResultDto> {
    require_account(account)?;
    let root = validate_root_dir(root)?;
    let mut handle =
        JournalHandle::open(journal_dir, account, &root).map_err(|e| e.to_string())?;
    let outcome =
        redchats_code_review::stage_document(&root, &mut handle, id, path, after)
            .map_err(|e| e.to_string())?;
    Ok(stage_result_dto(outcome, &handle, id, path))
}

#[derive(Clone, Copy)]
pub(crate) enum JournalOp {
    Apply,
    Undo,
    Forget,
}

pub(crate) fn journal_op_inner(
    account: &str,
    root: &Path,
    journal_dir: &Path,
    id: &str,
    revision: u64,
    op: JournalOp,
) -> CmdResult<files::RecordView> {
    require_account(account)?;
    let root = validate_root_dir(root)?;
    let mut handle =
        JournalHandle::open(journal_dir, account, &root).map_err(|e| e.to_string())?;
    let edit = match op {
        JournalOp::Apply => {
            redchats_code_review::apply(&root, &mut handle, id, revision)
        }
        JournalOp::Undo => redchats_code_review::undo(&root, &mut handle, id, revision),
        JournalOp::Forget => redchats_code_review::forget(&mut handle, id, revision),
    }
    .map_err(|e| e.to_string())?;
    let views = redchats_code_review::record_views(std::slice::from_ref(&edit));
    Ok(files::record_view(&views[0]))
}

#[tauri::command]
pub fn code_stage_document(
    app: AppHandle,
    account: String,
    root: String,
    id: String,
    path: String,
    after: Option<String>,
) -> CmdResult<StageResultDto> {
    let dir = files::journal_dir(&app)?;
    stage_document_inner(&account, Path::new(&root), &dir, &id, &path, after)
}

#[tauri::command]
pub fn code_review(
    app: AppHandle,
    account: String,
    root: String,
    id: String,
    revision: u64,
) -> CmdResult<files::RecordView> {
    let dir = files::journal_dir(&app)?;
    journal_op_inner(&account, Path::new(&root), &dir, &id, revision, JournalOp::Apply)
}

#[tauri::command]
pub fn code_undo(
    app: AppHandle,
    account: String,
    root: String,
    id: String,
    revision: u64,
) -> CmdResult<files::RecordView> {
    let dir = files::journal_dir(&app)?;
    journal_op_inner(&account, Path::new(&root), &dir, &id, revision, JournalOp::Undo)
}

#[tauri::command]
pub fn code_forget_edit(
    app: AppHandle,
    account: String,
    root: String,
    id: String,
    revision: u64,
) -> CmdResult<files::RecordView> {
    let dir = files::journal_dir(&app)?;
    journal_op_inner(&account, Path::new(&root), &dir, &id, revision, JournalOp::Forget)
}


// Per-hunk staging lives in `journal_hunks` (sibling module, size
// budget); the DTO is re-exported here for the journal_cmds surface.
pub use super::journal_hunks::StageHunksResultDto;
