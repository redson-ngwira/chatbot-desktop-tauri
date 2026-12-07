//! Host file watcher (Cursor-style live tree refresh): a `notify`
//! watcher on the current project root, debounce 300 ms after the
//! last event, paths filtered host-side through the `code-core`
//! exclusion predicate, emitted as the Tauri event
//! `code:files-changed` with `{paths: [<relative>, ..]}` (sorted,
//! deduped, ≤100). Lifecycle is tied to current-root changes: the
//! project command wrappers call [`attach`] after the root changes,
//! replacing any previous watch (dropping the old watcher closes its
//! channel and its debounce thread exits).
//!
//! Watch failure never breaks project open: `attach` failures are
//! named errors the wrappers intentionally ignore (the tree still
//! refreshes on explicit list calls); the watcher is an accelerator,
//! not a correctness path.

use crate::code::state::CodeState;
use redchats_code_core::excluded::is_excluded;
use serde::Serialize;
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

/// Tauri event name for file-change batches (bridge `onFilesChanged`).
pub const FILES_CHANGED_EVENT: &str = "code:files-changed";
/// Debounce window after the last filesystem event.
pub const DEBOUNCE: Duration = Duration::from_millis(300);
/// Max paths per emitted batch.
pub const MAX_CHANGED_PATHS: usize = 100;

/// `code:files-changed` payload: project-relative paths.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FilesChanged {
    pub paths: Vec<String>,
}

/// Live watch handle: dropping it stops the watch (guard field) and
/// closes the channel feeding the debounce thread.
pub struct WatchHandle {
    pub root: PathBuf,
    #[allow(dead_code)]
    watcher: notify::RecommendedWatcher,
}

/// Relative, exclusion-filtered, sorted+deduped paths for one batch.
/// Paths outside `root` (or `root` itself) never enter the payload.
pub fn changed_relative_paths(root: &Path, paths: &[PathBuf]) -> Vec<String> {
    let mut set: BTreeSet<String> = BTreeSet::new();
    for path in paths {
        let Ok(rel) = path.strip_prefix(root) else {
            continue;
        };
        if rel.as_os_str().is_empty() || is_excluded(rel) {
            continue;
        }
        set.insert(rel.to_string_lossy().replace('\\', "/"));
    }
    set.into_iter().take(MAX_CHANGED_PATHS).collect()
}

fn emit_batch(root: &Path, batch: &[PathBuf], sink: &dyn Fn(Vec<String>)) {
    let paths = changed_relative_paths(root, batch);
    if !paths.is_empty() {
        sink(paths);
    }
}

/// Debounce loop: block for a first event, then keep extending a
/// 300 ms deadline on every further event; emit the filtered batch.
/// Channel disconnect (watch replaced/dropped) emits any pending
/// batch, then exits.
fn debounce_loop(
    root: PathBuf,
    rx: Receiver<PathBuf>,
    sink: Arc<dyn Fn(Vec<String>) + Send + Sync>,
) {
    loop {
        let Ok(first) = rx.recv() else { return };
        let mut batch = vec![first];
        let mut deadline = Instant::now() + DEBOUNCE;
        let mut disconnected = false;
        loop {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                break;
            }
            match rx.recv_timeout(remaining) {
                Ok(path) => {
                    batch.push(path);
                    deadline = Instant::now() + DEBOUNCE;
                }
                Err(RecvTimeoutError::Timeout) => break,
                Err(RecvTimeoutError::Disconnected) => {
                    disconnected = true;
                    break;
                }
            }
        }
        emit_batch(&root, &batch, sink.as_ref());
        if disconnected {
            return;
        }
    }
}

/// Spawn a watcher on `root` feeding `sink` debounced batches of
/// relative paths. Named errors on watcher/watch failure.
pub fn spawn(
    root: PathBuf,
    sink: Arc<dyn Fn(Vec<String>) + Send + Sync>,
) -> Result<WatchHandle, String> {
    use notify::{RecursiveMode, Watcher as _};
    let (tx, rx) = std::sync::mpsc::channel::<PathBuf>();
    let mut watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
        if let Ok(event) = event {
            for path in event.paths {
                let _ = tx.send(path);
            }
        }
    })
    .map_err(|e| format!("file watcher unavailable: {e}"))?;
    watcher
        .watch(&root, RecursiveMode::Recursive)
        .map_err(|e| format!("file watcher failed on {}: {e}", root.display()))?;
    let thread_root = root.clone();
    std::thread::spawn(move || debounce_loop(thread_root, rx, sink));
    Ok(WatchHandle { root, watcher })
}

/// Attach (or replace) the `CodeState` file watcher for `root`,
/// emitting `code:files-changed` through `app`. Re-attaching the
/// same root is a no-op. Callers (project command wrappers) ignore
/// `Err` — see module docs.
pub fn attach(state: &CodeState, app: AppHandle, root: &Path) -> Result<(), String> {
    {
        let slot: &Mutex<Option<WatchHandle>> = state.file_watcher_slot();
        let guard = slot.lock().map_err(|_| "state lock poisoned")?;
        if guard.as_ref().is_some_and(|h| h.root == root) {
            return Ok(());
        }
    }
    let app_sink = app.clone();
    let sink: Arc<dyn Fn(Vec<String>) + Send + Sync> = Arc::new(move |paths| {
        let _ = app_sink.emit(FILES_CHANGED_EVENT, FilesChanged { paths });
    });
    let handle = spawn(root.to_path_buf(), sink)?;
    let slot: &Mutex<Option<WatchHandle>> = state.file_watcher_slot();
    let mut guard = slot.lock().map_err(|_| "state lock poisoned")?;
    *guard = Some(handle);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp(tag: &str) -> PathBuf {
        static N: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-watcher-{tag}-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn relative_paths_filter_excluded_and_outside() {
        let root = PathBuf::from("/proj");
        let paths = vec![
            PathBuf::from("/proj/src/a.rs"),
            PathBuf::from("/proj/node_modules/x.js"),
            PathBuf::from("/proj/.env"),
            PathBuf::from("/other/b.rs"),
            PathBuf::from("/proj/src/a.rs"),
            PathBuf::from("/proj"),
        ];
        assert_eq!(changed_relative_paths(&root, &paths), ["src/a.rs"]);
    }

    #[cfg(unix)]
    #[test]
    fn watcher_emits_create_modify_delete_and_skips_excluded() {
        let root = temp("root");
        let batches: Arc<Mutex<Vec<Vec<String>>>> = Arc::new(Mutex::new(Vec::new()));
        let sink_batches = Arc::clone(&batches);
        let sink: Arc<dyn Fn(Vec<String>) + Send + Sync> =
            Arc::new(move |paths| sink_batches.lock().unwrap().push(paths));
        let handle = spawn(root.clone(), sink).unwrap();
        let deadline = Instant::now() + Duration::from_secs(5);
        let saw = |needle: &str| {
            batches
                .lock()
                .unwrap()
                .iter()
                .any(|b| b.iter().any(|p| p == needle))
        };
        std::fs::write(root.join("a.txt"), "one").unwrap();
        while !saw("a.txt") && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(25));
        }
        assert!(saw("a.txt"), "create event reaches the sink");
        std::fs::write(root.join("a.txt"), "two").unwrap();
        std::fs::create_dir_all(root.join("node_modules")).unwrap();
        std::fs::write(root.join("node_modules/x.js"), "x").unwrap();
        let settle = Instant::now() + Duration::from_secs(5);
        while Instant::now() < settle {
            std::thread::sleep(Duration::from_millis(100));
            if saw("a.txt") && batches.lock().unwrap().len() >= 2 {
                break;
            }
        }
        let all: Vec<String> = batches.lock().unwrap().concat();
        assert!(
            all.iter().all(|p| p == "a.txt"),
            "excluded paths filtered: {all:?}"
        );
        let count = batches.lock().unwrap().len();
        std::fs::remove_file(root.join("a.txt")).unwrap();
        let delete_deadline = Instant::now() + Duration::from_secs(5);
        while batches.lock().unwrap().len() <= count && Instant::now() < delete_deadline {
            std::thread::sleep(Duration::from_millis(25));
        }
        assert!(
            batches.lock().unwrap().len() > count,
            "delete event reaches the sink"
        );
        drop(handle);
        let _ = std::fs::remove_dir_all(&root);
    }
}
