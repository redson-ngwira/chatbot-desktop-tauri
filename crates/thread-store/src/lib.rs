//! Thread/session persistence: the on-disk record shapes and JSON I/O.
//!
//! This crate is the single home for the persisted DTO mirror. The shapes
//! mirror the frontend contract in `src/code-mode/app/data.ts`
//! (`SessionItem`, `ChatMessage`, `DiffLine`, `ChangedFile`) and the serde
//! shape of `src-tauri/src/agent/protocol.rs` (`SessionDto`, `MessageDto`):
//! camelCase fields, message kinds tagged `kind` in kebab-case, and
//! `None`/`false` optionals skipped on write. When the shared protocol
//! crate lands, the coordinator can repoint these records at it; nothing
//! here depends on that crate yet, by design.
//!
//! Missing optional fields on read default (`status`/`root` -> `None`,
//! `unread`/`pinned` -> `false`, `messages` -> empty), so files written
//! before a field existed still load.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// Current on-disk store format version.
pub const STORE_VERSION: u32 = 1;

fn default_store_version() -> u32 {
    STORE_VERSION
}

/// Failures from [`load`] / [`save`].
#[derive(Debug, thiserror::Error)]
pub enum ThreadStoreError {
    #[error("failed to access thread store at {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("failed to parse thread store at {path}: {source}")]
    Parse {
        path: PathBuf,
        #[source]
        source: serde_json::Error,
    },
    #[error("failed to serialize thread store: {source}")]
    Serialize {
        #[source]
        source: serde_json::Error,
    },
    #[error("unsupported thread store version {found} (supported: {supported})")]
    UnsupportedVersion { found: u32, supported: u32 },
}

pub type Result<T> = std::result::Result<T, ThreadStoreError>;

/// One persisted thread: a session plus its messages, newest-first order
/// is the store's (`threads[0]` is the most recently created session).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadRecord {
    pub id: String,
    pub title: String,
    pub updated_label: String,
    /// Epoch seconds of last activity (0 = unknown/legacy; labels
    /// fall back to `updated_label`). Display labels are derived
    /// from this at read time so sidebar times age correctly.
    #[serde(default, skip_serializing_if = "is_zero_i64")]
    pub updated_at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub unread: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub pinned: bool,
    /// Canonical workspace root this thread belongs to. Absent on
    /// stores written before sessions were folder-bound (those load
    /// as rootless / "No Repo").
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub root: Option<String>,
    #[serde(default)]
    pub messages: Vec<MessageRecord>,
}

impl ThreadRecord {
    /// A bare thread with no messages and no flags set.
    pub fn new(
        id: impl Into<String>,
        title: impl Into<String>,
        updated_label: impl Into<String>,
    ) -> Self {
        let updated_label: String = updated_label.into();
        let updated_at = if updated_label == "now" { epoch_now() } else { 0 };
        Self {
            id: id.into(),
            title: title.into(),
            updated_at,
            updated_label,
            status: None,
            unread: false,
            pinned: false,
            root: None,
            messages: Vec::new(),
        }
    }

    /// The sidebar-facing summary (all fields except `messages`).
    pub fn summary(&self) -> SessionSummary {
        SessionSummary::from(self)
    }
}

/// Sidebar-facing session metadata: [`ThreadRecord`] without messages.
/// Mirrors the frontend `SessionItem` / backend `SessionDto`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub id: String,
    pub title: String,
    pub updated_label: String,
    #[serde(default, skip_serializing_if = "is_zero_i64")]
    pub updated_at: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub unread: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub pinned: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub root: Option<String>,
}

impl From<&ThreadRecord> for SessionSummary {
    fn from(thread: &ThreadRecord) -> Self {
        Self {
            id: thread.id.clone(),
            title: thread.title.clone(),
            updated_label: thread.updated_label.clone(),
            updated_at: thread.updated_at,
            status: thread.status.clone(),
            unread: thread.unread,
            pinned: thread.pinned,
            root: thread.root.clone(),
        }
    }
}

/// One line of a tool-row diff. Mirrors frontend `DiffLine`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffLineRecord {
    pub kind: DiffLineKind,
    pub text: String,
    /// Gutter number (old-side for `del` lines).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub old_no: Option<u64>,
    /// Gutter number (new-side for `add`/`ctx` lines).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub new_no: Option<u64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiffLineKind {
    Add,
    Del,
    Ctx,
}

/// One file in a `files-changed` row. Mirrors frontend `ChangedFile`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangedFileRecord {
    pub path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stat: Option<String>,
}

/// One plan to-do inside a `Build` progress header.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildTodoRecord {
    pub text: String,
    pub status: String,
}

/// One chat message. Mirrors frontend `ChatMessage` and backend
/// `MessageDto`: `kind` tag in kebab-case, camelCase fields.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum MessageRecord {
    User {
        id: String,
        text: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        mode: Option<String>,
    },
    Assistant {
        id: String,
        text: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        thought_label: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        thought_body: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        worked_label: Option<String>,
    },
    Tool {
        id: String,
        verb: String,
        target: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        stat: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        detail: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        diff: Option<Vec<DiffLineRecord>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        files: Option<Vec<String>>,
        /// Additive (2026-12-09): originating call identity (id,
        /// original tool name, arguments JSON) for `/api/agent/turn`
        /// transcript rebuilds; mirrors `redchats-protocol`'s Tool
        /// fields. Old stores without them load as `None`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        call_id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        name: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        args_json: Option<String>,
    },
    Plan {
        id: String,
        title: String,
        summary: String,
    },
    ModeSwitch {
        id: String,
        state: String,
        reason: String,
        target: String,
    },
    Build {
        id: String,
        plan_id: String,
        title: String,
        todos: Vec<BuildTodoRecord>,
    },
    FilesChanged {
        id: String,
        files: Vec<ChangedFileRecord>,
    },
    CanvasArtifact {
        id: String,
        title: String,
        file: String,
    },
    BrowserArtifact {
        id: String,
        title: String,
        url: String,
    },
}

impl MessageRecord {
    pub fn id(&self) -> &str {
        match self {
            Self::User { id, .. }
            | Self::Assistant { id, .. }
            | Self::Tool { id, .. }
            | Self::Plan { id, .. }
            | Self::ModeSwitch { id, .. }
            | Self::Build { id, .. }
            | Self::FilesChanged { id, .. }
            | Self::CanvasArtifact { id, .. }
            | Self::BrowserArtifact { id, .. } => id,
        }
    }
}

/// The whole persisted store: every thread, newest-first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadStoreFile {
    #[serde(default = "default_store_version")]
    pub version: u32,
    #[serde(default)]
    pub threads: Vec<ThreadRecord>,
}

impl ThreadStoreFile {
    pub fn new() -> Self {
        Self {
            version: STORE_VERSION,
            threads: Vec::new(),
        }
    }
}

impl Default for ThreadStoreFile {
    fn default() -> Self {
        Self::new()
    }
}

/// Load the store at `path` (pretty JSON).
///
/// A missing file is an empty store, not an error. Invalid JSON and a
/// `version` other than [`STORE_VERSION`] are errors.
pub fn load(path: &Path) -> Result<ThreadStoreFile> {
    let bytes = match std::fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(ThreadStoreFile::new());
        }
        Err(source) => {
            return Err(ThreadStoreError::Io {
                path: path.to_path_buf(),
                source,
            });
        }
    };
    let file: ThreadStoreFile =
        serde_json::from_slice(&bytes).map_err(|source| ThreadStoreError::Parse {
            path: path.to_path_buf(),
            source,
        })?;
    if file.version != STORE_VERSION {
        return Err(ThreadStoreError::UnsupportedVersion {
            found: file.version,
            supported: STORE_VERSION,
        });
    }
    Ok(file)
}

/// Save the store at `path` as pretty JSON, "atomic-ish": the JSON is
/// written to a temporary sibling file and then renamed over `path`, so
/// readers never see a half-written store. No fsync/durability claim is
/// made. Parent directories are created when missing.
pub fn save(path: &Path, file: &ThreadStoreFile) -> Result<()> {
    let json = serde_json::to_string_pretty(file)
        .map_err(|source| ThreadStoreError::Serialize { source })?;
    if let Some(parent) = path.parent()
        && !parent.as_os_str().is_empty()
    {
        std::fs::create_dir_all(parent).map_err(|source| ThreadStoreError::Io {
            path: parent.to_path_buf(),
            source,
        })?;
    }
    let tmp = temp_sibling(path);
    std::fs::write(&tmp, json).map_err(|source| ThreadStoreError::Io {
        path: tmp.clone(),
        source,
    })?;
    std::fs::rename(&tmp, path).map_err(|source| {
        let _ = std::fs::remove_file(&tmp);
        ThreadStoreError::Io {
            path: path.to_path_buf(),
            source,
        }
    })
}

fn temp_sibling(path: &Path) -> PathBuf {
    let mut name = path
        .file_name()
        .map(|name| name.to_os_string())
        .unwrap_or_default();
    name.push(format!(".tmp-{}", std::process::id()));
    match path.parent() {
        Some(parent) => parent.join(name),
        None => PathBuf::from(name),
    }
}

#[cfg(test)]
mod tests;

fn is_zero_i64(value: &i64) -> bool {
    *value == 0
}

/// Current epoch seconds (0 when the clock is unavailable).
pub fn epoch_now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}
