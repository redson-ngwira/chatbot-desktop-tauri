//! transcripts — append-only JSONL session transcripts on disk.
//!
//! One file per thread: `<dir>/<thread_id>.jsonl`, one
//! [`TranscriptEntry`] JSON object per line. Thread ids are validated
//! before touching the filesystem (see [`validate_thread_id`]) so a
//! hostile id cannot escape `dir`.

use std::io::Write as _;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// One line of a session transcript.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TranscriptEntry {
    pub role: String,
    pub text: String,
    pub ts_ms: u64,
}

impl TranscriptEntry {
    pub fn new(role: impl Into<String>, text: impl Into<String>, ts_ms: u64) -> Self {
        Self {
            role: role.into(),
            text: text.into(),
            ts_ms,
        }
    }
}

/// A whole thread transcript loaded from disk.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Transcript {
    pub thread_id: String,
    pub entries: Vec<TranscriptEntry>,
}

impl Transcript {
    pub fn new(thread_id: impl Into<String>) -> Self {
        Self {
            thread_id: thread_id.into(),
            entries: Vec::new(),
        }
    }

    pub fn push(&mut self, entry: TranscriptEntry) {
        self.entries.push(entry);
    }
}

/// Failures from [`TranscriptStore`] operations.
#[derive(Debug, thiserror::Error)]
pub enum TranscriptError {
    #[error(
        "invalid thread_id `{thread_id}`: must be non-empty and contain no '/', '\\', '..' or NUL"
    )]
    InvalidThreadId { thread_id: String },
    #[error("failed to access transcript at {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("failed to parse transcript at {path} line {line_no}: {source}")]
    Parse {
        path: PathBuf,
        line_no: usize,
        #[source]
        source: serde_json::Error,
    },
    #[error("failed to serialize transcript entry: {source}")]
    Serialize {
        #[source]
        source: serde_json::Error,
    },
}

pub type Result<T> = std::result::Result<T, TranscriptError>;

/// Path-traversal guard: a thread id becomes `<id>.jsonl` inside the
/// store directory, so it must never contain a separator or parent
/// reference. Rejects empty ids, `/`, `\`, NUL, any `..` substring,
/// and a bare `.`.
fn validate_thread_id(thread_id: &str) -> Result<()> {
    let invalid = thread_id.is_empty()
        || thread_id == "."
        || thread_id.contains('/')
        || thread_id.contains('\\')
        || thread_id.contains('\0')
        || thread_id.contains("..");
    if invalid {
        return Err(TranscriptError::InvalidThreadId {
            thread_id: thread_id.to_owned(),
        });
    }
    Ok(())
}

/// Append-only JSONL transcript persistence rooted at one directory.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TranscriptStore {
    dir: PathBuf,
}

impl TranscriptStore {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self { dir: dir.into() }
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    fn file_path(&self, thread_id: &str) -> Result<PathBuf> {
        validate_thread_id(thread_id)?;
        Ok(self.dir.join(format!("{thread_id}.jsonl")))
    }

    /// Append one entry as a JSON line, creating the directory and
    /// file on first use.
    pub fn append(&self, thread_id: &str, entry: &TranscriptEntry) -> Result<()> {
        let path = self.file_path(thread_id)?;
        std::fs::create_dir_all(&self.dir).map_err(|source| TranscriptError::Io {
            path: self.dir.clone(),
            source,
        })?;
        let line =
            serde_json::to_string(entry).map_err(|source| TranscriptError::Serialize { source })?;
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&path)
            .map_err(|source| TranscriptError::Io {
                path: path.clone(),
                source,
            })?;
        writeln!(file, "{line}").map_err(|source| TranscriptError::Io {
            path: path.clone(),
            source,
        })
    }

    /// Load every entry for a thread in file order. A missing file (or
    /// directory) is an empty transcript, not an error; a malformed
    /// line is a [`TranscriptError::Parse`] with its line number.
    pub fn load(&self, thread_id: &str) -> Result<Vec<TranscriptEntry>> {
        let path = self.file_path(thread_id)?;
        let content = match std::fs::read_to_string(&path) {
            Ok(content) => content,
            Err(source) if source.kind() == std::io::ErrorKind::NotFound => {
                return Ok(Vec::new());
            }
            Err(source) => {
                return Err(TranscriptError::Io { path, source });
            }
        };
        let mut entries = Vec::new();
        for (index, line) in content.lines().enumerate() {
            if line.trim().is_empty() {
                continue;
            }
            let entry: TranscriptEntry =
                serde_json::from_str(line).map_err(|source| TranscriptError::Parse {
                    path: path.clone(),
                    line_no: index + 1,
                    source,
                })?;
            entries.push(entry);
        }
        Ok(entries)
    }

    /// Load as a [`Transcript`] (thread id plus entries).
    pub fn load_transcript(&self, thread_id: &str) -> Result<Transcript> {
        Ok(Transcript {
            thread_id: thread_id.to_owned(),
            entries: self.load(thread_id)?,
        })
    }

    /// Sorted ids of all `*.jsonl` threads in the directory. A missing
    /// directory yields an empty list.
    pub fn list_threads(&self) -> Result<Vec<String>> {
        let read_dir = match std::fs::read_dir(&self.dir) {
            Ok(read_dir) => read_dir,
            Err(source) if source.kind() == std::io::ErrorKind::NotFound => {
                return Ok(Vec::new());
            }
            Err(source) => {
                return Err(TranscriptError::Io {
                    path: self.dir.clone(),
                    source,
                });
            }
        };
        let mut ids = Vec::new();
        for entry in read_dir {
            let entry = entry.map_err(|source| TranscriptError::Io {
                path: self.dir.clone(),
                source,
            })?;
            let path = entry.path();
            if path.extension().is_some_and(|ext| ext == "jsonl")
                && let Some(stem) = path.file_stem()
                && !stem.is_empty()
            {
                ids.push(stem.to_string_lossy().into_owned());
            }
        }
        ids.sort();
        Ok(ids)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(test: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "redchats-history-{test}-{}-{nanos}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn append_load_roundtrip() {
        let root = temp_dir("roundtrip");
        let store = TranscriptStore::new(root.join("transcripts"));
        let first = TranscriptEntry::new("user", "hello", 1_000);
        let second = TranscriptEntry::new("assistant", "hi there", 2_000);
        store.append("thread-1", &first).unwrap();
        store.append("thread-1", &second).unwrap();

        assert_eq!(store.load("thread-1").unwrap(), vec![first, second]);
        let transcript = store.load_transcript("thread-1").unwrap();
        assert_eq!(transcript.thread_id, "thread-1");
        assert_eq!(transcript.entries.len(), 2);

        // On disk: one JSON object per line.
        let on_disk = std::fs::read_to_string(root.join("transcripts/thread-1.jsonl")).unwrap();
        assert_eq!(on_disk.lines().count(), 2);

        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn missing_thread_loads_empty_and_missing_dir_lists_empty() {
        let root = temp_dir("missing");
        let store = TranscriptStore::new(root.join("nope"));
        assert!(store.load("ghost").unwrap().is_empty());
        assert!(store.list_threads().unwrap().is_empty());
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn list_threads_sorted_and_only_jsonl() {
        let root = temp_dir("list");
        let store = TranscriptStore::new(&root);
        for id in ["charlie", "alpha", "bravo"] {
            store
                .append(id, &TranscriptEntry::new("user", "x", 1))
                .unwrap();
        }
        std::fs::write(root.join("notes.txt"), "ignore me").unwrap();
        assert_eq!(
            store.list_threads().unwrap(),
            vec!["alpha".to_owned(), "bravo".to_owned(), "charlie".to_owned()]
        );
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn traversal_thread_ids_rejected() {
        let root = temp_dir("traversal");
        let store = TranscriptStore::new(root.join("store"));
        let entry = TranscriptEntry::new("user", "x", 1);
        for bad in [
            "",
            ".",
            "..",
            "../evil",
            "a/b",
            "a\\b",
            "a/../b",
            "with\0nul",
        ] {
            let append_err = store.append(bad, &entry).unwrap_err();
            assert!(
                matches!(append_err, TranscriptError::InvalidThreadId { .. }),
                "{bad:?}: {append_err:?}"
            );
            assert!(matches!(
                store.load(bad),
                Err(TranscriptError::InvalidThreadId { .. })
            ));
        }
        // Nothing was created outside (or inside) the store directory.
        assert!(!root.join("evil.jsonl").exists());
        assert!(store.list_threads().unwrap().is_empty());
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn dotted_but_safe_ids_allowed() {
        let root = temp_dir("dotted");
        let store = TranscriptStore::new(&root);
        store
            .append("thread.1", &TranscriptEntry::new("user", "x", 1))
            .unwrap();
        assert_eq!(store.list_threads().unwrap(), vec!["thread.1".to_owned()]);
        std::fs::remove_dir_all(&root).ok();
    }
}
