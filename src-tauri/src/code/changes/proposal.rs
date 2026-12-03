use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
};

use super::{change_view, journal};
use crate::code::{
    journal::{JournalTransaction, MAX_RECORDS, Phase},
    paths::{MAX_FILE_BYTES, id, resolve, root_of, snapshot, text},
    state::{ChangeView, CodeState, StagedChange},
};

fn pending_id(
    tx: &JournalTransaction,
    root: &Path,
    target: &Path,
) -> Result<Option<String>, String> {
    let mut matching = tx.data.edits.iter().filter(|(_, edit)| {
        edit.phase == Phase::Proposed && resolve(root, &edit.path).ok().as_deref() == Some(target)
    });
    let first = matching.next().map(|(id, _)| id.clone());
    if matching.next().is_some() {
        return Err("Several proposals target this path. Resolve them in Review first.".into());
    }
    Ok(first)
}

fn current_disk(root: &Path, path: &str) -> Result<Option<String>, String> {
    let bytes = snapshot(&resolve(root, path)?)?;
    match bytes {
        Some(bytes) => {
            let source = text(&bytes)?;
            if source.contains('\0') {
                return Err("This file is not editable text.".into());
            }
            Ok(Some(source))
        }
        None => Ok(None),
    }
}

fn matches_disk(edit: &StagedChange, disk: Option<&str>) -> Result<(), String> {
    if edit.before.as_deref() != disk {
        return Err(
            "The working file changed after this proposal. Inspect it in Review first.".into(),
        );
    }
    Ok(())
}

pub(super) fn stage(
    state: &CodeState,
    path: String,
    owner: Option<&str>,
    build: impl FnOnce(Option<&str>, Option<&str>) -> Result<String, String>,
) -> Result<ChangeView, String> {
    let root = root_of(state)?;
    let target = resolve(root, &path)?;
    let mut tx = journal(state, root)?;
    let disk = current_disk(root, &path)?;
    let path = relative_path(root, &target)?;
    let existing = pending_id(&tx, root, &target)?;
    let previous = existing.as_ref().and_then(|id| tx.data.edits.get(id));
    if tx.data.edits.values().any(|edit| {
        edit.phase == Phase::Proposed
            && resolve(root, &edit.path).is_ok_and(|path| {
                path != target && (path.starts_with(&target) || target.starts_with(path))
            })
    }) {
        return Err("A pending proposal uses this path as both a file and a directory. Resolve it in Review first.".into());
    }
    if let Some(edit) = previous {
        if edit.task_id.as_deref() != owner {
            return Err("A proposal from another task or the editor already targets this file. Resolve it in Review first.".into());
        }
        matches_disk(edit, disk.as_deref())?;
    }
    let source = previous.map(|edit| edit.after.as_str()).or(disk.as_deref());
    let after = build(source, disk.as_deref())?;
    if after.len() > MAX_FILE_BYTES || after.contains('\0') {
        return Err("The proposed file exceeds 64 KiB or contains non-text data.".into());
    }
    if let Some(id) = existing {
        let previous = tx
            .data
            .edits
            .get_mut(&id)
            .ok_or("This proposal is unavailable.")?;
        if previous.after == after {
            return Ok(change_view(previous, &id));
        }
        if disk.as_deref() == Some(after.as_str()) {
            return Err("This would restore the working file. Discard the pending proposal in Review to keep that version.".into());
        }
        // Manual editor drafts use the working file as their base. Preserve the
        // existing proposal until the user explicitly resolves it.
        if owner.is_none() {
            return Err(
                "The editor already has a proposal for this file. Resolve it in Review first."
                    .into(),
            );
        }
        previous.after = after;
        previous.revision = previous
            .revision
            .checked_add(1)
            .ok_or("This proposal has too many revisions.")?;
        let view = change_view(previous, &id);
        tx.save()?;
        return Ok(view);
    }
    if disk.as_deref() == Some(after.as_str()) {
        return Err("No changes to stage.".into());
    }
    if tx.data.edits.len() >= MAX_RECORDS {
        return Err("Review history is full. Remove an undo record or discard a proposal before staging another edit.".into());
    }
    let change = StagedChange {
        path,
        before: disk,
        after,
        phase: Phase::Proposed,
        task_id: owner.map(str::to_owned),
        revision: 0,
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

pub(super) fn read(state: &CodeState, path: &str, owner: &str) -> Result<(String, bool), String> {
    let root = root_of(state)?;
    let target = resolve(root, path)?;
    let tx = journal(state, root)?;
    let disk = current_disk(root, path)?;
    if let Some(id) = pending_id(&tx, root, &target)?
        && let Some(edit) = tx.data.edits.get(&id)
        && edit.task_id.as_deref() == Some(owner)
    {
        matches_disk(edit, disk.as_deref())?;
        return Ok((edit.after.clone(), true));
    }
    Ok((disk.ok_or("The file does not exist.")?, false))
}

pub(super) fn overlay(state: &CodeState, owner: &str) -> Result<BTreeMap<PathBuf, String>, String> {
    let root = root_of(state)?;
    let tx = journal(state, root)?;
    let mut files = BTreeMap::new();
    for edit in tx.data.edits.values() {
        if edit.phase != Phase::Proposed || edit.task_id.as_deref() != Some(owner) {
            continue;
        }
        if let Ok(path) = resolve(root, &edit.path)
            && let Ok(disk) = current_disk(root, &edit.path)
            && matches_disk(edit, disk.as_deref()).is_ok()
        {
            files.insert(path, edit.after.clone());
        }
    }
    Ok(files)
}

fn relative_path(root: &Path, path: &Path) -> Result<String, String> {
    let relative = path
        .strip_prefix(root)
        .map_err(|_| "Choose a path inside the project.")?;
    let mut components = Vec::new();
    for part in relative {
        components.push(part.to_str().ok_or("The file path is not valid UTF-8.")?);
    }
    Ok(components.join("/"))
}
