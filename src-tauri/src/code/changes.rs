use std::{fs, path::Path};

use tauri::State;

use super::{
    journal::{JournalTransaction, MAX_RECORDS, Phase},
    paths::{MAX_FILE_BYTES, atomic_write, id, resolve, root_of, snapshot, text},
    state::{ChangeView, CodeState, CodeStore, StagedChange},
};

fn change_view(change: &StagedChange, id: &str) -> ChangeView {
    ChangeView {
        id: id.to_string(),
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

fn stage(
    state: &CodeState,
    path: String,
    before: Option<Vec<u8>>,
    after: String,
) -> Result<ChangeView, String> {
    if after.len() > MAX_FILE_BYTES {
        return Err("This file is too large for Code (64 KiB limit).".into());
    }
    let before = before.as_deref().map(text).transpose()?;
    if before.as_deref().is_some_and(|value| value.contains('\0')) || after.contains('\0') {
        return Err("This file is not editable text.".into());
    }
    if before.as_deref() == Some(after.as_str()) {
        return Err("No changes to stage.".into());
    }
    let mut tx = journal(state, root_of(state)?)?;
    for (key, edit) in &tx.data.edits {
        if edit.phase == Phase::Proposed
            && edit.path == path
            && edit.before == before
            && edit.after == after
        {
            return Ok(change_view(edit, key));
        }
    }
    if tx.data.edits.len() >= MAX_RECORDS {
        return Err("Review history is full. Remove an undo record or discard a proposal before staging another edit.".into());
    }
    let change = StagedChange {
        path,
        before,
        after,
        phase: Phase::Proposed,
    };
    let mut key = id();
    while tx.data.edits.contains_key(&key) {
        key = id();
    }
    let view = change_view(&change, &key);
    tx.data.edits.insert(key, change);
    tx.save()?;
    Ok(view)
}

#[tauri::command]
pub async fn code_stage_document(
    state: State<'_, CodeStore>,
    path: String,
    original: String,
    content: String,
) -> Result<ChangeView, String> {
    let state = state.lock().await;
    let target = resolve(root_of(&state)?, &path)?;
    let before = snapshot(&target)?;
    if before.as_deref() != Some(original.as_bytes()) {
        return Err("The file changed on disk. Reload it before staging your edit.".into());
    }
    stage(&state, path, before, content)
}

#[tauri::command]
pub async fn code_stage_write(
    state: State<'_, CodeStore>,
    path: String,
    content: String,
) -> Result<ChangeView, String> {
    let state = state.lock().await;
    let before = snapshot(&resolve(root_of(&state)?, &path)?)?;
    stage(&state, path, before, content)
}

#[tauri::command]
pub async fn code_stage_edit(
    state: State<'_, CodeStore>,
    path: String,
    old_text: String,
    new_text: String,
) -> Result<ChangeView, String> {
    if old_text.is_empty() || new_text.len() > MAX_FILE_BYTES {
        return Err("The edit is empty or too large.".into());
    }
    let state = state.lock().await;
    let before = snapshot(&resolve(root_of(&state)?, &path)?)?.ok_or("The file does not exist.")?;
    let source = text(&before)?;
    if source.matches(&old_text).count() != 1 {
        return Err("The excerpt must occur exactly once. Read the file and try again.".into());
    }
    stage(
        &state,
        path,
        Some(before),
        source.replace(&old_text, &new_text),
    )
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
) -> Result<(), String> {
    let state = state.lock().await;
    let root = root_of(&state)?;
    let mut tx = journal(&state, root)?;
    let edit = tx
        .data
        .edits
        .get(&id)
        .ok_or("That edit is no longer staged.")?;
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
) -> Result<Vec<(String, Option<String>, String)>, String> {
    let tx = journal(state, root)?;
    let mut paths = std::collections::BTreeSet::new();
    let mut proposals = Vec::new();
    for edit in tx
        .data
        .edits
        .values()
        .filter(|edit| edit.phase == Phase::Proposed)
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
