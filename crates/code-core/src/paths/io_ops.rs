//! Checked-target IO: bounded snapshots and atomic writes.

use super::{CheckedTarget, PathError, MAX_SNAPSHOT_BYTES};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

/// Read a checked target as UTF-8 text: missing → `None`, directory →
/// error, >64 KiB → error, non-UTF-8 → error. Rechecks first (RP-J2);
/// bytes are returned exactly (CRLF preserved, RP-I11) — normalisation,
/// if any, is a comparison-side choice of the caller.
pub fn snapshot(target: &CheckedTarget) -> Result<Option<String>, PathError> {
    snapshot_bounded(target, MAX_SNAPSHOT_BYTES as u64)
}

/// Read a checked UTF-8 file with a caller-specified byte limit.
pub fn snapshot_bounded(target: &CheckedTarget, limit: u64) -> Result<Option<String>, PathError> {
    let fresh = target.recheck()?;
    let meta = match fs::symlink_metadata(fresh.path()) {
        Ok(meta) => meta,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(PathError::Io(e)),
    };
    if !meta.is_file() {
        return Err(PathError::NotRegularFile);
    }
    if meta.len() > limit {
        return Err(PathError::SnapshotTooLarge { bytes: meta.len(), limit });
    }
    let mut bytes = Vec::new();
    fs::File::open(fresh.path()).map_err(PathError::Io)?
        .take(limit.saturating_add(1)).read_to_end(&mut bytes).map_err(PathError::Io)?;
    if bytes.len() as u64 > limit {
        return Err(PathError::SnapshotTooLarge {
            bytes: bytes.len() as u64,
            limit,
        });
    }
    String::from_utf8(bytes)
        .map(Some)
        .map_err(|_| PathError::NotUtf8)
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum WriteMode {
    Preserve,
    Private,
}

enum ExpectedText<'a> {
    Any,
    Missing,
    Text(&'a str),
}

/// Atomic write (temp sibling + `sync_all` + rename). Preserves an
/// existing file's permissions; a new file gets the default umask.
pub fn atomic_write(target: &CheckedTarget, contents: &str) -> Result<(), PathError> {
    atomic_write_detailed(target, contents).map(|_| ())
}

/// Atomic write forcing `0o600` on unix (off-unix: mode distinction is a
/// no-op and Windows ACL proof stays B-WIN; the write itself is atomic).
pub fn atomic_write_private(target: &CheckedTarget, contents: &str) -> Result<(), PathError> {
    atomic_write_bytes_private(target, contents.as_bytes())
}

/// Atomically replace a file with raw bytes, preserving existing permissions on Unix.
pub fn atomic_write_bytes(target: &CheckedTarget, bytes: &[u8]) -> Result<(), PathError> {
    write_atomic(target, bytes, WriteMode::Preserve, ExpectedText::Any).map(|_| ())
}

/// Atomically write raw bytes with private permissions on Unix.
pub fn atomic_write_bytes_private(target: &CheckedTarget, bytes: &[u8]) -> Result<(), PathError> {
    write_atomic(target, bytes, WriteMode::Private, ExpectedText::Any).map(|_| ())
}

/// Write a text file if it still has the expected contents. `None` expects an absent file.
pub fn atomic_write_if_unchanged(
    target: &CheckedTarget,
    expected: Option<&str>,
    contents: &str,
) -> Result<(), PathError> {
    let expected = expected.map_or(ExpectedText::Missing, ExpectedText::Text);
    write_atomic(target, contents.as_bytes(), WriteMode::Preserve, expected).map(|_| ())
}

// RP-U14 outcome/platform/probe live in `durability` (kept out of
// this file's size budget); re-exported here so `paths::` stays the
// single import home for atomic-write callers.
use crate::durability::fullsync_after_sync;
pub use crate::durability::{DurabilityOutcome, fullsync_platform};

/// [`atomic_write`] with its named durability outcome (RP-U14).
pub fn atomic_write_detailed(
    target: &CheckedTarget,
    contents: &str,
) -> Result<DurabilityOutcome, PathError> {
    write_atomic(target, contents.as_bytes(), WriteMode::Preserve, ExpectedText::Any)
}

fn write_atomic(
    target: &CheckedTarget,
    bytes: &[u8],
    mode: WriteMode,
    expected: ExpectedText<'_>,
) -> Result<DurabilityOutcome, PathError> {
    let fresh = target.recheck()?;
    let path = fresh.path().to_path_buf();
    let tmp = temp_sibling(&path);
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    if mode == WriteMode::Private {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&tmp).map_err(PathError::Io)?;
    let result = (|| -> Result<DurabilityOutcome, PathError> {
        file.write_all(bytes).map_err(PathError::Io)?;
        apply_write_mode(&tmp, &path, mode)?;
        file.sync_all().map_err(PathError::Io)?;
        // RP-U14 (macOS only): fullfsync the still-open temp fd before
        // close+rename, so the flushed inode is the one being renamed.
        let outcome = fullsync_after_sync(&file);
        drop(file);
        let latest = target.recheck()?;
        if latest.path() != path.as_path() {
            return Err(PathError::ChangedDuringWrite);
        }
        check_expected_text(&latest, expected)?;
        fs::rename(&tmp, &path).map_err(PathError::Io)?;
        Ok(outcome)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

fn check_expected_text(target: &CheckedTarget, expected: ExpectedText<'_>) -> Result<(), PathError> {
    let expected = match expected {
        ExpectedText::Any => return Ok(()),
        ExpectedText::Missing => None,
        ExpectedText::Text(text) => Some(text),
    };
    match snapshot_bounded(target, expected.map_or(0, |text| text.len() as u64)) {
        Ok(current) if current.as_deref() == expected => Ok(()),
        Err(error @ PathError::Io(_)) => Err(error),
        _ => Err(PathError::ChangedDuringWrite),
    }
}

#[cfg(unix)]
fn apply_write_mode(tmp: &Path, existing: &Path, mode: WriteMode) -> Result<(), PathError> {
    use std::os::unix::fs::PermissionsExt;
    let permissions = match mode {
        WriteMode::Private => fs::Permissions::from_mode(0o600),
        WriteMode::Preserve => match fs::metadata(existing) {
            Ok(meta) => meta.permissions(),
            Err(_) => return Ok(()),
        },
    };
    fs::set_permissions(tmp, permissions).map_err(PathError::Io)
}

#[cfg(not(unix))]
fn apply_write_mode(_tmp: &Path, _existing: &Path, _mode: WriteMode) -> Result<(), PathError> {
    Ok(())
}

fn temp_sibling(path: &Path) -> PathBuf {
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    path.with_file_name(format!(".redchats-tmp-{}-{n}", std::process::id()))
}

/// Hex SHA-256 of `account + "\0" + root` — the journal scope-file name
/// (PIN). Consumers call this; never reimplement it.
pub fn scope_digest(account: &str, root: &Path) -> String {
    let root_text = root.to_string_lossy();
    let mut hasher = Sha256::new();
    hasher.update(account.as_bytes());
    hasher.update(b"\0");
    hasher.update(root_text.as_bytes());
    hex_encode(&hasher.finalize())
}

/// Hex SHA-256 of `root` — the journal lock-file base name (PIN).
pub fn root_digest(root: &Path) -> String {
    sha256_hex(root.to_string_lossy().as_bytes())
}

/// Lowercase hex SHA-256 of `data`.
pub fn sha256_hex(data: &[u8]) -> String {
    hex_encode(&Sha256::digest(data))
}

fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0x0f) as usize] as char);
    }
    out
}
