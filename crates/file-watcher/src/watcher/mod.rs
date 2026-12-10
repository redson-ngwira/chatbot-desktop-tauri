//! Live filesystem watching backed by the `notify` crate.
//!
//! Mechanism choice: `notify` 8 (`RecommendedWatcher` — inotify on Linux,
//! FSEvents on macOS, ReadDirectoryChanges on Windows, kqueue on the BSDs,
//! polling only where no native backend exists). It was already present in
//! the workspace lockfile as a transitive dependency (locked at 8.2.2), so
//! adopting it directly added no new crate to the tree. Its event kinds map
//! onto our three [`WatchKind`]s as documented on [`map_kind`]; access/open/
//! close noise is dropped, delivery is recursive for directory roots.
//!
//! Threading: we own no thread. `notify`'s backend thread feeds an
//! `mpsc` channel through the watcher callback; [`Watcher`] owns the
//! receiver and keeps the `RecommendedWatcher` alive. Dropping the
//! `RecommendedWatcher` (via [`Watcher::stop`] or `Drop`) stops the backend
//! and lets `notify` join its internal thread.

use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, RecvTimeoutError, channel};
use std::time::Duration;

use notify::event::{ModifyKind, RenameMode};
use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher as _};
use serde::{Deserialize, Serialize};
use thiserror::Error;

/// The coarse change classification this crate reports.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq, Serialize, Deserialize)]
pub enum WatchKind {
    /// A file or directory appeared at `path`.
    Created,
    /// The content or metadata of `path` changed.
    Modified,
    /// `path` was removed (or renamed away).
    Removed,
}

/// One observed filesystem change.
#[derive(Clone, Debug, Eq, Hash, PartialEq, Serialize, Deserialize)]
pub struct WatchEvent {
    pub path: PathBuf,
    pub kind: WatchKind,
}

/// Errors from starting a [`Watcher`].
#[derive(Debug, Error)]
pub enum WatchError {
    #[error("watch root does not exist: {0}")]
    MissingRoot(PathBuf),
    #[error("failed to stat watch root {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("notify watcher failed: {0}")]
    Notify(#[from] notify::Error),
}

/// Result alias for [`WatchError`]-returning watcher operations.
pub type Result<T> = std::result::Result<T, WatchError>;

/// Map a `notify` event kind onto [`WatchKind`].
///
/// `Create` → Created, `Remove` → Removed, data/metadata modification →
/// Modified, rename-away (`Name(From)`) → Removed, rename-to → Created, and
/// all access/other/unknown events are dropped (`None`).
fn map_kind(kind: &EventKind) -> Option<WatchKind> {
    match kind {
        EventKind::Create(_) => Some(WatchKind::Created),
        EventKind::Remove(_) => Some(WatchKind::Removed),
        EventKind::Modify(ModifyKind::Data(_)) => Some(WatchKind::Modified),
        EventKind::Modify(ModifyKind::Metadata(_)) => Some(WatchKind::Modified),
        EventKind::Modify(ModifyKind::Name(RenameMode::From)) => Some(WatchKind::Removed),
        EventKind::Modify(ModifyKind::Name(_)) => Some(WatchKind::Created),
        EventKind::Modify(_) => Some(WatchKind::Modified),
        EventKind::Access(_) | EventKind::Any | EventKind::Other => None,
    }
}

/// A live watcher over one root path (file or directory tree).
pub struct Watcher {
    root: PathBuf,
    watcher: Option<RecommendedWatcher>,
    receiver: Receiver<WatchEvent>,
}

impl Watcher {
    /// Start watching `root` recursively if it is a directory, or the single
    /// file if it is a file.
    ///
    /// # Errors
    ///
    /// Returns [`WatchError::MissingRoot`] if `root` does not exist,
    /// [`WatchError::Io`] if it cannot be statted, and
    /// [`WatchError::Notify`] if the platform backend cannot be created or
    /// the watch cannot be registered (e.g. no native backend available).
    pub fn start(root: impl AsRef<Path>) -> Result<Self> {
        let root = root.as_ref().to_path_buf();
        let metadata = std::fs::metadata(&root).map_err(|source| {
            if source.kind() == std::io::ErrorKind::NotFound {
                WatchError::MissingRoot(root.clone())
            } else {
                WatchError::Io {
                    path: root.clone(),
                    source,
                }
            }
        })?;
        let mode = if metadata.is_dir() {
            RecursiveMode::Recursive
        } else {
            RecursiveMode::NonRecursive
        };

        let (tx, receiver) = channel::<WatchEvent>();
        let mut watcher =
            notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
                if let Ok(event) = res
                    && let Some(kind) = map_kind(&event.kind)
                {
                    for path in event.paths {
                        // Receiver gone means the Watcher was dropped; the
                        // backend is being torn down, so just stop sending.
                        let _ = tx.send(WatchEvent { path, kind });
                    }
                }
            })?;
        watcher.watch(&root, mode)?;

        Ok(Self {
            root,
            watcher: Some(watcher),
            receiver,
        })
    }

    /// The root path being watched.
    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Whether the underlying backend is still registered.
    pub fn is_watching(&self) -> bool {
        self.watcher.is_some()
    }

    /// Block up to `timeout` for the first event, then drain everything
    /// already queued without blocking. Returns an empty vec on timeout or
    /// after [`stop`](Self::stop) once the queue is empty.
    pub fn poll(&mut self, timeout: Duration) -> Vec<WatchEvent> {
        match self.receiver.recv_timeout(timeout) {
            Ok(first) => {
                let mut events = vec![first];
                while let Ok(event) = self.receiver.try_recv() {
                    events.push(event);
                }
                events
            }
            Err(RecvTimeoutError::Timeout | RecvTimeoutError::Disconnected) => Vec::new(),
        }
    }

    /// Stop watching and release the backend. Safe to call repeatedly;
    /// dropping the `RecommendedWatcher` lets `notify` join its internal
    /// thread. Events already queued remain pollable until drained.
    pub fn stop(&mut self) {
        self.watcher = None;
    }
}

impl Drop for Watcher {
    fn drop(&mut self) {
        self.watcher = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_notify_kinds() {
        use notify::event::{AccessKind, CreateKind, DataChange, MetadataKind, RemoveKind};

        assert_eq!(
            map_kind(&EventKind::Create(CreateKind::File)),
            Some(WatchKind::Created)
        );
        assert_eq!(
            map_kind(&EventKind::Remove(RemoveKind::File)),
            Some(WatchKind::Removed)
        );
        assert_eq!(
            map_kind(&EventKind::Modify(ModifyKind::Data(DataChange::Content))),
            Some(WatchKind::Modified)
        );
        assert_eq!(
            map_kind(&EventKind::Modify(ModifyKind::Metadata(
                MetadataKind::WriteTime
            ))),
            Some(WatchKind::Modified)
        );
        assert_eq!(
            map_kind(&EventKind::Modify(ModifyKind::Name(RenameMode::From))),
            Some(WatchKind::Removed)
        );
        assert_eq!(
            map_kind(&EventKind::Modify(ModifyKind::Name(RenameMode::To))),
            Some(WatchKind::Created)
        );
        assert_eq!(map_kind(&EventKind::Access(AccessKind::Read)), None);
        assert_eq!(map_kind(&EventKind::Any), None);
    }
}
