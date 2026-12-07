//! The sealed review journal (RP-C2): format + lock guard. Pin:
//! `VERSION = 1`, file `<scope_digest(account\0root)>.json`, lock
//! `<root_digest(root)>.lock` (digests from `redchats-code-core` only),
//! `MAX_RECORDS = 120`, 12 MiB cap. Mismatch/oversize/over-record files
//! are rejected loudly at load; saving refuses cap breaches. No eviction.
//! Lock: taken in [`JournalHandle::open`], held for the handle's life;
//! contention fails immediately as [`JournalError::Locked`]. Unix uses
//! nonblocking `flock` (released by the OS on death, so a crashed apply
//! can reopen + reconcile); elsewhere exclusive creation (B-MAC/B-WIN).

use crate::proposal::kind_of;
use redchats_code_core::paths::PathError;
use redchats_code_core::{atomic_write_private, resolve, root_digest, scope_digest};
use serde::{Deserialize, Serialize};
use std::fmt;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read};
use std::path::{Path, PathBuf};
pub const VERSION: u32 = 1; // pinned journal format version
pub const MAX_RECORDS: usize = 120; // pinned hard cap; 121st refused, never evicted
pub const MAX_JOURNAL_BYTES: usize = 12 * 1024 * 1024; // pinned 12 MiB cap
/// Proposed → Applying → Applied, Undoing back, Conflict when disk
/// matches neither side.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    Proposed,
    Applying,
    Applied,
    Undoing,
    Conflict,
}
/// One journalled edit (`None` side = creation/deletion).
/// `before_digest` (RP-J3): legacy `None`; new records carry `before` SHA-256.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StagedChange {
    pub id: String,
    pub path: String,
    pub before: Option<String>,
    pub after: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub before_digest: Option<String>,
    pub phase: Phase,
    pub revision: u64,
}
/// The on-disk journal document.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditJournal {
    pub version: u32,
    pub edits: Vec<StagedChange>,
}
/// Every journal rejection, as a handleable enum (RP-A10 rule 6).
#[derive(Debug)]
pub enum JournalError {
    VersionMismatch {
        scope: String,
        found: u32,
    },
    Oversize {
        scope: String,
        bytes: u64,
    },
    TooManyRecords {
        count: usize,
    },
    Locked {
        lock_path: PathBuf,
    },
    NotFound {
        id: String,
    },
    DuplicateId {
        id: String,
    },
    AmbiguousId {
        id: String,
    },
    AmbiguousPath {
        path: String,
    },
    StaleRevision {
        id: String,
        expected: u64,
        actual: u64,
    },
    RevisionOverflow {
        id: String,
    },
    WrongPhase {
        id: String,
        expected: &'static str,
        actual: Phase,
    },
    StaleDisk {
        path: String,
    },
    Conflict {
        id: String,
    },
    Invalid {
        field: &'static str,
    },
    Parse {
        scope: String,
        message: String,
    },
    Serialize {
        message: String,
    },
    Io(io::Error),
    Path(PathError),
}
impl fmt::Display for JournalError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::VersionMismatch { scope, found } => {
                write!(f, "journal {scope} is version {found} (expected {VERSION})")
            }
            Self::Oversize { scope, bytes } => write!(
                f,
                "journal {scope} is {bytes} bytes (max {MAX_JOURNAL_BYTES})"
            ),
            Self::TooManyRecords { count } => {
                write!(f, "journal would hold {count} records (max {MAX_RECORDS})")
            }
            Self::Locked { lock_path } => {
                write!(f, "journal lock is held: {}", lock_path.display())
            }
            Self::NotFound { id } => write!(f, "no journalled edit {id:?}"),
            Self::DuplicateId { id } => write!(f, "duplicate edit id {id:?}"),
            Self::AmbiguousId { id } => write!(f, "edit id {id:?} matches multiple records"),
            Self::AmbiguousPath { path } => {
                write!(f, "path {path:?} has multiple pending proposals")
            }
            Self::StaleRevision {
                id,
                expected,
                actual,
            } => write!(f, "edit {id:?} is revision {actual} (expected {expected})"),
            Self::RevisionOverflow { id } => write!(f, "edit {id:?} revision overflow"),
            Self::WrongPhase {
                id,
                expected,
                actual,
            } => write!(f, "edit {id:?} is {actual:?} (expected {expected})"),
            Self::StaleDisk { path } => write!(f, "disk no longer matches baseline for {path:?}"),
            Self::Conflict { id } => write!(f, "edit {id:?} conflicts with disk"),
            Self::Invalid { field } => write!(f, "invalid {field}"),
            Self::Parse { scope, message } => write!(f, "journal {scope} is malformed: {message}"),
            Self::Serialize { message } => write!(f, "journal cannot be serialized: {message}"),
            Self::Io(e) => write!(f, "{e}"),
            Self::Path(e) => write!(f, "{e}"),
        }
    }
}
impl std::error::Error for JournalError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Io(e) => Some(e),
            Self::Path(e) => Some(e),
            _ => None,
        }
    }
}
impl From<io::Error> for JournalError {
    fn from(e: io::Error) -> Self {
        Self::Io(e)
    }
}
impl From<PathError> for JournalError {
    fn from(e: PathError) -> Self {
        Self::Path(e)
    }
}
impl Default for EditJournal {
    fn default() -> Self {
        Self::new()
    }
}
impl EditJournal {
    pub fn new() -> Self {
        Self {
            version: VERSION,
            edits: Vec::new(),
        }
    }

    /// Size checked before parsing; version + record count after, so a
    /// foreign/oversize file is named precisely, never repaired.
    pub fn parse(text: &str, scope: &str) -> Result<Self, JournalError> {
        if text.len() > MAX_JOURNAL_BYTES {
            return Err(JournalError::Oversize {
                scope: scope.into(),
                bytes: text.len() as u64,
            });
        }
        let data: EditJournal = serde_json::from_str(text).map_err(|e| JournalError::Parse {
            scope: scope.into(),
            message: e.to_string(),
        })?;
        if data.version != VERSION {
            return Err(JournalError::VersionMismatch {
                scope: scope.into(),
                found: data.version,
            });
        }
        if data.edits.len() > MAX_RECORDS {
            return Err(JournalError::TooManyRecords {
                count: data.edits.len(),
            });
        }
        // RP-J3: malformed present digest = corruption; absent = legacy.
        for edit in &data.edits {
            crate::digest::validate_record_digest(edit.before_digest.as_deref())?;
        }
        Ok(data)
    }

    pub fn to_json(&self) -> Result<String, JournalError> {
        serde_json::to_string_pretty(self).map_err(|e| JournalError::Serialize {
            message: e.to_string(),
        })
    }
}
/// Holds the per-root lock for a handle's lifetime.
struct LockGuard {
    _path: PathBuf,
    file: File,
}
impl LockGuard {
    fn acquire(path: &Path) -> Result<Self, JournalError> {
        let locked = || JournalError::Locked {
            lock_path: path.to_path_buf(),
        };
        #[cfg(unix)]
        let file = {
            let f = OpenOptions::new()
                .write(true)
                .create(true)
                .truncate(false)
                .open(path)?;
            lock_sys::try_lock(&f).map_err(|e| {
                if e.kind() == io::ErrorKind::WouldBlock {
                    locked()
                } else {
                    JournalError::Io(e)
                }
            })?;
            f
        };
        #[cfg(not(unix))]
        let file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(path)
            .map_err(|e| {
                if e.kind() == io::ErrorKind::AlreadyExists {
                    locked()
                } else {
                    JournalError::Io(e)
                }
            })?;
        Ok(Self {
            _path: path.to_path_buf(),
            file,
        })
    }
}
impl Drop for LockGuard {
    fn drop(&mut self) {
        #[cfg(unix)]
        lock_sys::unlock(&self.file); // .lock file stays; flock is the lock
        #[cfg(not(unix))]
        {
            let _ = &self.file;
            let _ = fs::remove_file(&self._path);
        }
    }
}
#[cfg(unix)]
mod lock_sys {
    use std::fs::File;
    use std::io;
    use std::os::unix::io::AsRawFd;
    const LOCK_EX: i32 = 2;
    const LOCK_NB: i32 = 4;
    const LOCK_UN: i32 = 8;
    unsafe extern "C" {
        fn flock(fd: i32, operation: i32) -> i32;
    }
    pub(super) fn try_lock(file: &File) -> io::Result<()> {
        // SAFETY: `file` is a live caller-owned fd for this call.
        if unsafe { flock(file.as_raw_fd(), LOCK_EX | LOCK_NB) } == 0 {
            Ok(())
        } else {
            Err(io::Error::last_os_error())
        }
    }
    pub(super) fn unlock(file: &File) {
        // SAFETY: same live-fd argument; failure is not actionable.
        let _ = unsafe { flock(file.as_raw_fd(), LOCK_UN) };
    }
}
fn load(path: &Path, scope: &str) -> Result<(EditJournal, Option<String>), JournalError> {
    let file = match File::open(path) {
        Ok(f) => f,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok((EditJournal::new(), None)),
        Err(e) => return Err(e.into()),
    };
    let oversize = |bytes: u64| JournalError::Oversize {
        scope: scope.into(),
        bytes,
    };
    let meta_len = file.metadata()?.len();
    if meta_len > MAX_JOURNAL_BYTES as u64 {
        return Err(oversize(meta_len));
    }
    let mut buf = Vec::new();
    file.take(MAX_JOURNAL_BYTES as u64 + 1)
        .read_to_end(&mut buf)?;
    if buf.len() > MAX_JOURNAL_BYTES {
        return Err(oversize(buf.len() as u64));
    }
    let text = String::from_utf8(buf).map_err(|e| JournalError::Parse {
        scope: scope.into(),
        message: format!("journal is not UTF-8: {e}"),
    })?;
    Ok((EditJournal::parse(&text, scope)?, Some(text)))
}
/// An open journal: lock held, records loaded, saves atomic-private via
/// `code-core`. `dir` is host-owned (outside the project tree).
pub struct JournalHandle {
    scope: String,
    dir: PathBuf,
    file_name: String,
    data: EditJournal,
    saved_text: Option<String>,
    _lock: LockGuard,
}

impl fmt::Debug for JournalHandle {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "JournalHandle(scope={})", self.scope)
    }
}
impl JournalHandle {
    /// Create `dir` if needed, take the per-root lock, then load
    /// (missing file = empty journal). Load failures release the lock.
    pub fn open(dir: &Path, account: &str, root: &Path) -> Result<Self, JournalError> {
        fs::create_dir_all(dir)?;
        let scope = scope_digest(account, root);
        let lock_path = dir.join(format!("{}.lock", root_digest(root)));
        let _lock = LockGuard::acquire(&lock_path)?;
        let file_name = format!("{scope}.json");
        let (data, saved_text) = load(&dir.join(&file_name), &scope)?;
        Ok(Self {
            scope,
            dir: dir.to_path_buf(),
            file_name,
            data,
            saved_text,
            _lock,
        })
    }

    pub fn data(&self) -> &EditJournal {
        &self.data
    }
    pub fn edits(&self) -> &[StagedChange] {
        &self.data.edits
    }
    pub(crate) fn edits_mut(&mut self) -> &mut Vec<StagedChange> {
        &mut self.data.edits
    }
    pub(crate) fn restore_data(&mut self, data: EditJournal) {
        self.data = data;
    }

    fn serialize_checked(&self) -> Result<String, JournalError> {
        if self.data.edits.len() > MAX_RECORDS {
            return Err(JournalError::TooManyRecords {
                count: self.data.edits.len(),
            });
        }
        let text = self.data.to_json()?;
        if text.len() > MAX_JOURNAL_BYTES {
            return Err(JournalError::Oversize {
                scope: self.scope.clone(),
                bytes: text.len() as u64,
            });
        }
        Ok(text)
    }

    /// Persist only when the serialized form differs from the last
    /// loaded/saved text (save-iff-changed). Returns whether it wrote.
    pub fn save_if_changed(&mut self) -> Result<bool, JournalError> {
        let text = self.serialize_checked()?;
        if self.saved_text.as_deref() == Some(text.as_str()) {
            return Ok(false);
        }
        let target = resolve(&self.dir, Path::new(&self.file_name))?;
        atomic_write_private(&target, &text)?;
        self.saved_text = Some(text);
        Ok(true)
    }

    /// Append one record and persist; rolls back on save error so memory
    /// never diverges from disk. The 121st record is refused, not evicted.
    /// RP-J3: a missing digest is filled from `before`; malformed refused.
    pub fn append(&mut self, mut change: StagedChange) -> Result<(), JournalError> {
        crate::digest::validate_record_digest(change.before_digest.as_deref())?;
        if change.before_digest.is_none() {
            change.before_digest = crate::digest::before_digest_of(change.before.as_deref());
        }
        if change.id.is_empty() {
            return Err(JournalError::Invalid { field: "id" });
        }
        if change.path.is_empty() {
            return Err(JournalError::Invalid { field: "path" });
        }
        if kind_of(change.before.as_deref(), change.after.as_deref()).is_none() {
            return Err(JournalError::Invalid {
                field: "before/after",
            });
        }
        if self.data.edits.iter().any(|e| e.id == change.id) {
            return Err(JournalError::DuplicateId { id: change.id });
        }
        if self.data.edits.len() >= MAX_RECORDS {
            return Err(JournalError::TooManyRecords {
                count: self.data.edits.len() + 1,
            });
        }
        self.data.edits.push(change);
        if let Err(e) = self.save_if_changed() {
            self.data.edits.pop();
            return Err(e);
        }
        Ok(())
    }
}
