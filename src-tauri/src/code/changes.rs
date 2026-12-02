use std::fs;

use tauri::State;

use super::paths::{MAX_FILE_BYTES, atomic_write, id, resolve, root_of, snapshot, text};
use super::state::{ChangeView, CodeState, CodeStore, StagedChange};

pub(crate) fn change_view(change: &StagedChange, id: &str) -> ChangeView {
    ChangeView {
        id: id.to_string(),
        path: change.path.clone(),
        before: change
            .before
            .as_deref()
            .and_then(|bytes| std::str::from_utf8(bytes).ok())
            .unwrap_or_default()
            .to_string(),
        after: std::str::from_utf8(&change.after)
            .unwrap_or_default()
            .to_string(),
        created: change.created,
        applied: change.applied,
    }
}

fn stage(
    state: &mut CodeState,
    path: String,
    before: Option<Vec<u8>>,
    after: Vec<u8>,
) -> Result<ChangeView, String> {
    if after.len() > MAX_FILE_BYTES {
        return Err("This file is too large for Code (64 KiB limit).".into());
    }
    if let Some(bytes) = &before {
        if text(bytes)?.contains('\0') {
            return Err("This file is not editable text.".into());
        }
    }
    if after.contains(&0) {
        return Err("This file is not editable text.".into());
    }
    if before.as_deref() == Some(after.as_slice()) {
        return Err("No changes to stage.".into());
    }
    let change = StagedChange {
        path,
        created: before.is_none(),
        before,
        after,
        applied: false,
    };
    let view = change_view(&change, &id());
    state.changes.insert(view.id.clone(), change);
    Ok(view)
}

#[tauri::command]
pub async fn code_stage_document(
    state: State<'_, CodeStore>,
    path: String,
    original: String,
    content: String,
) -> Result<ChangeView, String> {
    let mut state = state.lock().await;
    let target = resolve(root_of(&state)?, &path)?;
    let before = snapshot(&target)?;
    if before.as_deref() != Some(original.as_bytes()) {
        return Err("The file changed on disk. Reload it before staging your edit.".into());
    }
    stage(&mut state, path, before, content.into_bytes())
}

#[tauri::command]
pub async fn code_stage_write(
    state: State<'_, CodeStore>,
    path: String,
    content: String,
) -> Result<ChangeView, String> {
    if content.len() > MAX_FILE_BYTES {
        return Err("This file is too large for Code (64 KiB limit).".into());
    }
    let mut state = state.lock().await;
    let root = root_of(&state)?.to_path_buf();
    let before = snapshot(&resolve(&root, &path)?)?;
    stage(&mut state, path, before, content.into_bytes())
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
    let mut state = state.lock().await;
    let root = root_of(&state)?.to_path_buf();
    let before =
        snapshot(&resolve(&root, &path)?)?.ok_or_else(|| "The file does not exist.".to_string())?;
    let source = text(&before)?;
    if source.matches(&old_text).count() != 1 {
        return Err("The excerpt must occur exactly once. Read the file and try again.".into());
    }
    let after = source.replace(&old_text, &new_text).into_bytes();
    stage(&mut state, path, Some(before), after)
}

#[tauri::command]
pub async fn code_changes(state: State<'_, CodeStore>) -> Result<Vec<ChangeView>, String> {
    let state = state.lock().await;
    let mut changes: Vec<_> = state
        .changes
        .iter()
        .map(|(id, change)| change_view(change, id))
        .collect();
    changes.sort_by(|a, b| {
        a.applied
            .cmp(&b.applied)
            .then(a.path.cmp(&b.path))
            .then(a.id.cmp(&b.id))
    });
    Ok(changes)
}

#[tauri::command]
pub async fn code_review(
    state: State<'_, CodeStore>,
    id: String,
    approve: bool,
) -> Result<(), String> {
    let mut state = state.lock().await;
    let root = root_of(&state)?.to_path_buf();
    let Some(change) = state.changes.get_mut(&id) else {
        return Err("That edit is no longer staged.".into());
    };
    if change.applied {
        return Err("That edit was already applied.".into());
    }
    if approve {
        let path = resolve(&root, &change.path)?;
        if snapshot(&path)? != change.before {
            return Err("The file changed since the review. Restage the edit.".into());
        }
        atomic_write(&path, &change.after)?;
        change.applied = true;
    } else {
        state.changes.remove(&id);
    }
    Ok(())
}

#[tauri::command]
pub async fn code_undo(state: State<'_, CodeStore>, id: String) -> Result<(), String> {
    let mut state = state.lock().await;
    let root = root_of(&state)?.to_path_buf();
    let Some(change) = state.changes.get(&id) else {
        return Err("That edit is not available.".into());
    };
    if !change.applied {
        return Err("Only applied edits can be undone.".into());
    }
    let path = resolve(&root, &change.path)?;
    if snapshot(&path)?.as_deref() != Some(change.after.as_slice()) {
        return Err("The file changed after the edit. Undo is unavailable.".into());
    }
    match &change.before {
        Some(bytes) => atomic_write(&path, bytes)?,
        None => fs::remove_file(&path).map_err(|error| error.to_string())?,
    }
    state.changes.remove(&id);
    Ok(())
}
