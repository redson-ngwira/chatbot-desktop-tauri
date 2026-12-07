//! Dispatch of one parsed tool call (root/account come from the active
//! run, never from model arguments).

use super::super::super::checks;
use super::super::super::{context, files, git, search, state::CodeState};
use super::parse::{ParsedCall, ToolArgs};
use super::plan::{plan_check, run_check};
use std::path::Path;

fn to_value<T: serde::Serialize>(value: &T) -> Result<serde_json::Value, String> {
    serde_json::to_value(value).map_err(|e| e.to_string())
}

/// Dispatch one parsed call (root/account come from the active run, never args).
pub fn dispatch(
    state: &CodeState,
    journal_dir: &Path,
    catalog: &checks::programs::Catalog,
    root: &Path,
    account: &str,
    call: &ParsedCall,
    call_id: &str,
) -> Result<serde_json::Value, String> {
    match &call.args {
        ToolArgs::ListFiles(a) => to_value(&files::list_at(root, a.path.as_deref())?),
        ToolArgs::ReadFile(a) => to_value(&files::read_at(root, &a.path)?),
        ToolArgs::ReadDocument(a) => to_value(&files::read_document_at(root, &a.path)?),
        ToolArgs::FindPaths(a) => {
            let cancel = std::sync::atomic::AtomicBool::new(false);
            to_value(&search::find_paths_at(
                root,
                &a.query,
                a.include.as_ref(),
                &cancel,
                0,
            )?)
        }
        ToolArgs::SearchFiles(a) | ToolArgs::ProjectMatches(a) => {
            let cancel = std::sync::atomic::AtomicBool::new(false);
            let overlay = state.overlay_for(account, root);
            to_value(&search::search_at(
                root,
                &a.query,
                a.mode.as_deref(),
                a.include.as_ref(),
                &overlay,
                &cancel,
                0,
            )?)
        }
        ToolArgs::GitStatus(_) => to_value(&git::summary::status_at(root)?),
        ToolArgs::ProjectContext(_) => to_value(&context::context_at(root)?),
        ToolArgs::StageDocument(a) => {
            let result = state.with_journal(account, root, journal_dir, |h| {
                files::stage_at(root, h, call_id, &a.path, a.content.clone())
            })?;
            to_value(&result)
        }
        ToolArgs::RunProjectCommand(a) => to_value(&run_check(
            state,
            root,
            &plan_check(catalog, a)?,
            a.writable,
        )?),
    }
}
