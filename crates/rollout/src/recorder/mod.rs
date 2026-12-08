//! Append-only rollout recording: writes one JSON event per line.

use std::fs::{File, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// One event in a session rollout log.
///
/// `seq` is assigned by [`RolloutWriter::append`] (starting at 1), so a
/// freshly constructed value may carry a placeholder `seq` of 0 until it
/// has been appended.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RolloutEvent {
    pub seq: u64,
    pub kind: String,
    pub payload: serde_json::Value,
}

/// Failures from opening, appending to, or reading a rollout file.
#[derive(Debug, thiserror::Error)]
pub enum RolloutError {
    #[error("rollout I/O error at {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("failed to serialize rollout event: {source}")]
    Serialize {
        #[source]
        source: serde_json::Error,
    },
    #[error("malformed rollout line {line}: {message}")]
    MalformedLine { line: usize, message: String },
}

/// Convenience alias for rollout results.
pub type Result<T> = std::result::Result<T, RolloutError>;

/// Append-only writer for a rollout (JSON Lines) file.
///
/// The in-memory sequence counter is seeded at [`RolloutWriter::open`]
/// from the number of lines already present in the file, so reopening an
/// existing rollout continues the sequence instead of restarting at 1.
#[derive(Debug)]
pub struct RolloutWriter {
    path: PathBuf,
    next_seq: u64,
    file: File,
}

impl RolloutWriter {
    /// Open (creating if needed) the rollout at `path` for appending.
    ///
    /// The next assigned sequence number is `existing_line_count + 1`.
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let path = path.as_ref().to_path_buf();
        let next_seq = if path.exists() {
            let file = File::open(&path).map_err(|source| RolloutError::Io {
                path: path.clone(),
                source,
            })?;
            let count = BufReader::new(file).lines().count();
            count as u64 + 1
        } else {
            1
        };
        let file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&path)
            .map_err(|source| RolloutError::Io {
                path: path.clone(),
                source,
            })?;
        Ok(Self {
            path,
            next_seq,
            file,
        })
    }

    /// Path this writer appends to.
    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Sequence number the next appended event will receive.
    pub fn next_seq(&self) -> u64 {
        self.next_seq
    }

    /// Append one event without a sequence number, returning its seq.
    ///
    /// The event is written as a single JSON line and flushed before the
    /// sequence number is returned, so a returned seq is on disk.
    pub fn append(&mut self, kind: impl Into<String>, payload: serde_json::Value) -> Result<u64> {
        let seq = self.next_seq;
        let event = RolloutEvent {
            seq,
            kind: kind.into(),
            payload,
        };
        let line =
            serde_json::to_string(&event).map_err(|source| RolloutError::Serialize { source })?;
        writeln!(self.file, "{line}").map_err(|source| RolloutError::Io {
            path: self.path.clone(),
            source,
        })?;
        self.file.flush().map_err(|source| RolloutError::Io {
            path: self.path.clone(),
            source,
        })?;
        self.next_seq += 1;
        Ok(seq)
    }
}
