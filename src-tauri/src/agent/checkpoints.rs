//! Real pre-edit checkpoint store (host side).
//!
//! [`snapshot`] copies a fenced file's current bytes into the
//! checkpoints dir (`blobs/<id>.bin`) and appends a manifest entry
//! (id, workspace digest, project-relative path, sha256, size, created label);
//! [`restore`] writes the blob back under the same fence;
//! [`list`] reads the manifest; [`delete`] removes blob + entry.
//! All reads/writes of project files go through the
//! `redchats-code-core` fence (`resolve` + `recheck` under a
//! `validate_root_dir` root) — nothing outside the root is read
//! for project content and nothing outside the checkpoint dir is
//! written for blobs/manifest. Blob and manifest writes are
//! temp-file + rename in the destination directory (the `spill`
//! pattern). This is an *additional* snapshot layer: journal undo
//! stays `code_undo` (`tickets/journal_cmds.rs`) over the
//! `redchats-code-review` journal, untouched here.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use redchats_code_core::{atomic_write_bytes, atomic_write_bytes_private, resolve, root_digest};
use serde::{Deserialize, Serialize};
use tauri::Emitter;

use super::host::validate_root_dir;

type CmdResult<T> = Result<T, String>;

/// One checkpointed file state (manifest entry).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointInfo {
    pub id: String,
    /// Project-relative path of the checkpointed file (fenced).
    pub path: String,
    pub sha256: String,
    pub size_bytes: u64,
    /// Honest creation label (`unix-<secs since epoch>`).
    pub created: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    workspace: Option<String>,
}

static CHECKPOINT_SEQ: AtomicU64 = AtomicU64::new(0);

/// Serialises manifest load→mutate→save so concurrent turns cannot
/// lose an entry (last-writer-wins would orphan a blob).
static MANIFEST_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Sibling of the code-journals dir: `<app_data>/checkpoints`
/// (same derivation `spill::spill_dir_for` uses).
pub fn checkpoints_dir_for(journal_dir: &Path) -> PathBuf {
    match journal_dir.parent() {
        Some(app_data) => app_data.join("checkpoints"),
        None => journal_dir.join("checkpoints"),
    }
}

fn valid_id(id: &str) -> bool {
    id.len() <= 128
        && id.starts_with("checkpoint-")
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn manifest_path(dir: &Path) -> PathBuf {
    dir.join("manifest.json")
}

fn blob_path(dir: &Path, id: &str) -> PathBuf {
    dir.join("blobs").join(format!("{id}.bin"))
}

fn load_manifest(dir: &Path) -> CmdResult<Vec<CheckpointInfo>> {
    let path = manifest_path(dir);
    if !path.exists() {
        return Ok(Vec::new());
    }
    let text = std::fs::read_to_string(&path)
        .map_err(|e| format!("checkpoint manifest unavailable: {e}"))?;
    serde_json::from_str(&text)
        .map_err(|e| format!("checkpoint manifest unreadable: {e}"))
}

fn write_private(path: &Path, bytes: &[u8]) -> CmdResult<()> {
    let parent = path.parent().ok_or("checkpoint path has no parent")?;
    std::fs::create_dir_all(parent)
        .map_err(|e| format!("checkpoint dir unavailable: {e}"))?;
    let name = path.file_name().ok_or("checkpoint path has no file name")?;
    let target = resolve(parent, Path::new(name)).map_err(|error| error.to_string())?;
    atomic_write_bytes_private(&target, bytes).map_err(|error| error.to_string())
}

fn save_manifest(dir: &Path, entries: &[CheckpointInfo]) -> CmdResult<()> {
    let text = serde_json::to_string_pretty(entries)
        .map_err(|e| format!("checkpoint manifest serialise failed: {e}"))?;
    write_private(&manifest_path(dir), text.as_bytes())
}

/// Snapshot `relative` under `root` into `dir`; returns the entry.
pub fn snapshot(root: &Path, dir: &Path, relative: &str) -> CmdResult<CheckpointInfo> {
    let root = validate_root_dir(root)?;
    let target = resolve(&root, Path::new(relative)).map_err(|e| e.to_string())?;
    let fresh = target.recheck().map_err(|e| e.to_string())?;
    if !fresh.path().is_file() {
        return Err(format!("checkpoint source not found: {relative}"));
    }
    let bytes = std::fs::read(fresh.path())
        .map_err(|e| format!("checkpoint source unavailable: {e}"))?;
    let sha256 = redchats_code_core::paths::sha256_hex(&bytes);
    let seq = CHECKPOINT_SEQ.fetch_add(1, Ordering::Relaxed) + 1;
    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let id = format!("checkpoint-{}-{}-{seq}-{}", timestamp.as_nanos(), std::process::id(), &sha256[..16]);
    let entry = CheckpointInfo {
        id: id.clone(),
        path: fresh.relative().to_string_lossy().replace('\\', "/"),
        sha256,
        size_bytes: bytes.len() as u64,
        created: format!("unix-{}", timestamp.as_secs()),
        workspace: Some(root_digest(&root)),
    };
    let _guard = MANIFEST_LOCK.lock().map_err(|e| format!("checkpoint lock poisoned: {e}"))?;
    let mut entries = load_manifest(dir)?;
    let blob = blob_path(dir, &id);
    write_private(&blob, &bytes)?;
    entries.push(entry.clone());
    if let Err(error) = save_manifest(dir, &entries) {
        let _ = std::fs::remove_file(&blob);
        return Err(error);
    }
    Ok(entry)
}

/// Restore checkpoint `id` under `root` (blob sha256 verified first).
pub fn restore(root: &Path, dir: &Path, id: &str) -> CmdResult<CheckpointInfo> {
    if !valid_id(id) {
        return Err(format!("invalid checkpoint id: {id}"));
    }
    let root = validate_root_dir(root)?;
    let workspace = root_digest(&root);
    let _guard = MANIFEST_LOCK.lock().map_err(|e| format!("checkpoint lock poisoned: {e}"))?;
    let entry = load_manifest(dir)?
        .into_iter()
        .find(|entry| entry.id == id && entry.workspace.as_deref() == Some(workspace.as_str()))
        .ok_or_else(|| format!("checkpoint not found in this workspace: {id}"))?;
    let blob = resolve(dir, &Path::new("blobs").join(format!("{id}.bin")))
        .map_err(|error| error.to_string())?;
    let bytes = std::fs::read(blob.path())
        .map_err(|e| format!("checkpoint blob unavailable: {e}"))?;
    let actual = redchats_code_core::paths::sha256_hex(&bytes);
    if actual != entry.sha256 {
        return Err(format!("checkpoint blob corrupt (sha256 mismatch): {id}"));
    }
    let target = resolve(&root, Path::new(&entry.path))
        .map_err(|e| e.to_string())?;
    if let Some(parent) = target.path().parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    atomic_write_bytes(&target, &bytes).map_err(|error| error.to_string())?;
    Ok(entry)
}

/// Checkpoints belonging to this workspace, oldest first.
pub fn list(root: &Path, dir: &Path) -> CmdResult<Vec<CheckpointInfo>> {
    let workspace = root_digest(&validate_root_dir(root)?);
    Ok(load_manifest(dir)?.into_iter()
        .filter(|entry| entry.workspace.as_deref() == Some(workspace.as_str())).collect())
}

/// Delete checkpoint `id` (blob + manifest entry).
pub fn delete(root: &Path, dir: &Path, id: &str) -> CmdResult<()> {
    if !valid_id(id) {
        return Err(format!("invalid checkpoint id: {id}"));
    }
    let workspace = root_digest(&validate_root_dir(root)?);
    let _guard = MANIFEST_LOCK.lock().map_err(|e| format!("checkpoint lock poisoned: {e}"))?;
    let mut entries = load_manifest(dir)?;
    let before = entries.len();
    entries.retain(|entry| entry.id != id || entry.workspace.as_deref() != Some(workspace.as_str()));
    if entries.len() == before {
        return Err(format!("checkpoint not found in this workspace: {id}"));
    }
    let blob = blob_path(dir, id);
    save_manifest(dir, &entries)?;
    let _ = std::fs::remove_file(&blob);
    Ok(())
}

// --- Tauri commands (thin wrappers; `main`-webview gate in lib.rs) ---

fn checkpoint_dir(app: &tauri::AppHandle) -> CmdResult<PathBuf> {
    let journal = super::files::journal_dir(app)?;
    Ok(checkpoints_dir_for(&journal))
}

/// Snapshot `path` under `root` (pre-edit copy, fenced reads).
#[tauri::command]
pub async fn agent_checkpoint_snapshot(
    app: tauri::AppHandle,
    root: String,
    path: String,
) -> CmdResult<CheckpointInfo> {
    let dir = checkpoint_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || snapshot(Path::new(&root), &dir, &path))
        .await.map_err(|error| error.to_string())?
}

/// List checkpoints for the workspace requested by the Changes pane.
#[tauri::command]
pub async fn agent_checkpoint_list(app: tauri::AppHandle, root: String) -> CmdResult<Vec<CheckpointInfo>> {
    let dir = checkpoint_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || list(Path::new(&root), &dir))
        .await.map_err(|error| error.to_string())?
}

/// Restore checkpoint `id` under `root` (sha256-verified blob).
#[tauri::command]
pub async fn agent_checkpoint_restore(
    app: tauri::AppHandle,
    state: tauri::State<'_, super::state::AgentState>,
    root: String,
    id: String,
) -> CmdResult<CheckpointInfo> {
    let dir = checkpoint_dir(&app)?;
    let state = state.inner().clone();
    let entry = tauri::async_runtime::spawn_blocking(move || {
        let _sessions = state.lock_sessions()?;
        restore(Path::new(&root), &dir, &id)
    }).await.map_err(|error| error.to_string())??;
    let _ = app.emit(super::protocol::FILES_CHANGED_EVENT, serde_json::json!({ "paths": [&entry.path] }));
    Ok(entry)
}

/// Delete checkpoint `id` (blob + manifest entry). Returns `true`
/// on success; unknown/invalid ids are honest errors.
#[tauri::command]
pub async fn agent_checkpoint_delete(app: tauri::AppHandle, root: String, id: String) -> CmdResult<bool> {
    let dir = checkpoint_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || delete(Path::new(&root), &dir, &id).map(|()| true))
        .await.map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicU64 as Seq64;

    fn temp_root(tag: &str) -> (PathBuf, PathBuf) {
        static N: Seq64 = Seq64::new(0);
        let base = std::env::temp_dir().join(format!(
            "redchats-checkpoints-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&base);
        let root = base.join("proj");
        let dir = base.join("ckpts");
        std::fs::create_dir_all(&root).expect("mkdir root");
        (root, dir)
    }

    #[test]
    fn snapshot_modify_restore_round_trip() {
        let (root, dir) = temp_root("rt");
        std::fs::create_dir_all(root.join("src")).expect("mkdir src");
        std::fs::write(root.join("src/a.txt"), "original\n").expect("write");

        let entry = snapshot(&root, &dir, "src/a.txt").expect("snapshot");
        assert_eq!(entry.path, "src/a.txt");
        assert_eq!(entry.size_bytes, 9);
        assert!(!entry.created.is_empty());
        assert_eq!(list(&root, &dir).expect("list"), vec![entry.clone()]);

        std::fs::write(root.join("src/a.txt"), "edited\n").expect("rewrite");
        let restored = restore(&root, &dir, &entry.id).expect("restore");
        assert_eq!(restored, entry);
        assert_eq!(
            std::fs::read_to_string(root.join("src/a.txt")).expect("read back"),
            "original\n"
        );
        let _ = std::fs::remove_dir_all(root.parent().expect("base"));
    }

    #[test]
    fn refuses_escape_paths_and_missing_files() {
        let (root, dir) = temp_root("bad");
        std::fs::write(root.join("a.txt"), "x").expect("write");
        for bad in ["../outside.txt", "/abs/path.txt", ""] {
            assert!(snapshot(&root, &dir, bad).is_err(), "{bad:?} must refuse");
        }
        let missing = snapshot(&root, &dir, "missing.txt")
            .expect_err("missing source must error honestly");
        assert!(missing.contains("not found"), "{missing}");
        for bad_id in ["", "../x", "other-1", "checkpoint-../x"] {
            assert!(restore(&root, &dir, bad_id).is_err(), "{bad_id:?}");
            assert!(delete(&root, &dir, bad_id).is_err(), "{bad_id:?}");
        }
        assert!(restore(&root, &dir, "checkpoint-999-deadbeef").is_err());
        let _ = std::fs::remove_dir_all(root.parent().expect("base"));
    }

    #[test]
    fn delete_removes_blob_and_manifest_entry() {
        let (root, dir) = temp_root("del");
        std::fs::write(root.join("a.txt"), "data").expect("write");
        let entry = snapshot(&root, &dir, "a.txt").expect("snapshot");
        let blob = blob_path(&dir, &entry.id);
        assert!(blob.exists());
        delete(&root, &dir, &entry.id).expect("delete");
        assert!(!blob.exists());
        assert!(list(&root, &dir).expect("list").is_empty());
        assert!(delete(&root, &dir, &entry.id).is_err(), "second delete errors");
        let _ = std::fs::remove_dir_all(root.parent().expect("base"));
    }

    #[test]
    fn checkpoint_isolated_from_other_workspaces_with_the_same_path() {
        let (root, dir) = temp_root("scope");
        let other = root.with_file_name("other");
        std::fs::create_dir_all(&other).unwrap();
        std::fs::write(root.join("a.txt"), b"one").unwrap();
        std::fs::write(other.join("a.txt"), b"two").unwrap();
        let first = snapshot(&root, &dir, "a.txt").unwrap();
        let second = snapshot(&other, &dir, "a.txt").unwrap();
        assert_eq!(list(&other, &dir).unwrap(), vec![second]);
        assert!(restore(&other, &dir, &first.id).is_err());
        assert!(delete(&other, &dir, &first.id).is_err());
        assert_eq!(std::fs::read(other.join("a.txt")).unwrap(), b"two");
        assert_eq!(list(&root, &dir).unwrap(), vec![first]);
        let _ = std::fs::remove_dir_all(root.parent().unwrap());
    }
}
