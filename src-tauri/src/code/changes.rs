mod proposal;

use std::{fs, path::Path};

use tauri::State;

use super::{
    journal::{JournalTransaction, Phase},
    paths::{MAX_FILE_BYTES, atomic_write, resolve, root_of, snapshot},
    state::{ChangeView, CodeState, CodeStore, StagedChange},
};

fn change_view(change: &StagedChange, id: &str) -> ChangeView {
    ChangeView {
        id: id.to_string(),
        revision: change.revision,
        path: change.path.clone(),
        before: change.before.clone().unwrap_or_default(),
        after: change.after.clone(),
        created: change.before.is_none(),
        applied: change.phase == Phase::Applied,
        conflict: change.phase == Phase::Conflict,
    }
}

fn journal(state: &CodeState, root: &Path) -> Result<JournalTransaction, String> {
    state
        .journal
        .as_ref()
        .ok_or("Open a project folder first.")?
        .open(root)
}

#[tauri::command]
pub async fn code_stage_document(
    state: State<'_, CodeStore>,
    path: String,
    original: String,
    content: String,
) -> Result<ChangeView, String> {
    let state = state.lock().await;
    proposal::stage(&state, path, None, |_, disk| {
        if disk != Some(original.as_str()) {
            return Err("The file changed on disk. Reload it before staging your edit.".into());
        }
        Ok(content)
    })
}

pub(super) async fn stage_write(
    state: &CodeStore,
    task_id: &str,
    path: String,
    content: String,
) -> Result<ChangeView, String> {
    proposal::stage(&*state.lock().await, path, Some(task_id), |_, _| {
        Ok(content)
    })
}

pub(super) async fn stage_edit(
    state: &CodeStore,
    task_id: &str,
    path: String,
    old_text: String,
    new_text: String,
) -> Result<ChangeView, String> {
    if old_text.is_empty() || new_text.len() > MAX_FILE_BYTES {
        return Err("The edit is empty or too large.".into());
    }
    proposal::stage(&*state.lock().await, path, Some(task_id), |source, _| {
        let source = source.ok_or("The file does not exist.")?;
        if source.matches(&old_text).count() != 1 {
            return Err("The excerpt must occur exactly once. Read the current file or proposal and try again.".into());
        }
        Ok(source.replace(&old_text, &new_text))
    })
}

pub(super) async fn read_for_task(
    state: &CodeStore,
    task_id: &str,
    path: &str,
    start_line: Option<usize>,
    line_count: Option<usize>,
) -> Result<String, String> {
    let (root, target) = {
        let state = state.lock().await;
        if let Some(source) = proposal::read(&state, path, task_id)? {
            let lines = super::files::read_lines(&source, start_line, line_count)?;
            return Ok(format!(
                "Proposed version for this task. Working file is unchanged.\n{lines}"
            ));
        }
        let root = root_of(&state)?.to_path_buf();
        let target = resolve(&root, path)?;
        (root, target)
    };
    tauri::async_runtime::spawn_blocking(move || {
        super::search::read_range(&root, &target, start_line, line_count)
    })
    .await
    .map_err(|error| error.to_string())?
}

pub(super) fn task_overlay(
    state: &CodeState,
    task_id: &str,
) -> Result<std::collections::BTreeMap<std::path::PathBuf, String>, String> {
    proposal::overlay(state, task_id)
}

#[tauri::command]
pub async fn code_changes(state: State<'_, CodeStore>) -> Result<Vec<ChangeView>, String> {
    let state = state.lock().await;
    let tx = journal(&state, root_of(&state)?)?;
    let mut changes: Vec<_> = tx
        .data
        .edits
        .iter()
        .map(|(id, edit)| change_view(edit, id))
        .collect();
    changes.sort_by(|a, b| {
        a.applied
            .cmp(&b.applied)
            .then(a.path.cmp(&b.path))
            .then(a.id.cmp(&b.id))
    });
    Ok(changes)
}

fn finish(tx: &mut JournalTransaction, id: &str, phase: Phase) -> Result<(), String> {
    tx.data
        .edits
        .get_mut(id)
        .ok_or("That edit is no longer available.")?
        .phase = phase;
    tx.save()
}

#[tauri::command]
pub async fn code_review(
    state: State<'_, CodeStore>,
    id: String,
    approve: bool,
    revision: u64,
) -> Result<(), String> {
    let state = state.lock().await;
    let root = root_of(&state)?;
    let mut tx = journal(&state, root)?;
    let edit = tx
        .data
        .edits
        .get(&id)
        .ok_or("That edit is no longer staged.")?;
    if edit.revision != revision {
        return Err(
            "The proposal changed. Review the updated diff before applying or discarding.".into(),
        );
    }
    if edit.phase != Phase::Proposed {
        return Err("This edit is unavailable for approval.".into());
    }
    if !approve {
        tx.data.edits.remove(&id);
        return tx.save();
    }
    let path = resolve(root, &edit.path)?;
    let before = edit.before.clone();
    let after = edit.after.clone();
    if snapshot(&path)?.as_deref() != before.as_deref().map(str::as_bytes) {
        return Err("The file changed since review. Open it and stage a fresh edit.".into());
    }
    finish(&mut tx, &id, Phase::Applying)?;
    if snapshot(&path)?.as_deref() != before.as_deref().map(str::as_bytes) {
        return Err("The file changed while saving review state. Inspect the current file.".into());
    }
    atomic_write(&path, after.as_bytes())?;
    finish(&mut tx, &id, Phase::Applied)
}

#[tauri::command]
pub async fn code_undo(state: State<'_, CodeStore>, id: String) -> Result<(), String> {
    let state = state.lock().await;
    let root = root_of(&state)?;
    let mut tx = journal(&state, root)?;
    let edit = tx
        .data
        .edits
        .get(&id)
        .ok_or("That edit is not available.")?;
    if edit.phase != Phase::Applied {
        return Err("Only applied edits can be undone.".into());
    }
    let path = resolve(root, &edit.path)?;
    let before = edit.before.clone();
    let after = edit.after.clone();
    if snapshot(&path)?.as_deref() != Some(after.as_bytes()) {
        return Err("The file changed after the edit. Undo is unavailable.".into());
    }
    finish(&mut tx, &id, Phase::Undoing)?;
    if snapshot(&path)?.as_deref() != Some(after.as_bytes()) {
        return Err("The file changed while saving undo state. Inspect the current file.".into());
    }
    match before {
        Some(source) => atomic_write(&path, source.as_bytes())?,
        None => fs::remove_file(&path).map_err(|error| error.to_string())?,
    }
    tx.data.edits.remove(&id);
    tx.save()
}

#[tauri::command]
pub async fn code_forget_edit(state: State<'_, CodeStore>, id: String) -> Result<(), String> {
    let state = state.lock().await;
    let mut tx = journal(&state, root_of(&state)?)?;
    let edit = tx
        .data
        .edits
        .get(&id)
        .ok_or("That edit is not available.")?;
    if !matches!(edit.phase, Phase::Applied | Phase::Conflict) {
        return Err("Discard a pending proposal from the review list.".into());
    }
    tx.data.edits.remove(&id);
    tx.save()
}

#[cfg(target_os = "linux")]
pub(crate) fn proposed_files(
    state: &CodeState,
    root: &Path,
    task_id: &str,
) -> Result<Vec<(String, Option<String>, String)>, String> {
    let tx = journal(state, root)?;
    let mut paths = std::collections::BTreeSet::new();
    let mut proposals = Vec::new();
    for edit in
        tx.data.edits.values().filter(|edit| {
            edit.phase == Phase::Proposed && edit.task_id.as_deref() == Some(task_id)
        })
    {
        let path = resolve(root, &edit.path)?;
        if !paths.insert(path) {
            return Err(
                "Several proposals target the same file. Resolve them before checking proposals."
                    .into(),
            );
        }
        proposals.push((edit.path.clone(), edit.before.clone(), edit.after.clone()));
    }
    Ok(proposals)
}
