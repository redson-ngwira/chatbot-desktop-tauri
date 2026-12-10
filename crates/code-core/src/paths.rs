//! Path fence: lexical rejection plus canonical containment (RP-B2,
//! RP-J1/J2, RP-I6). Written fresh from the pinned limits.
//!
//! [`resolve`] returns a [`CheckedTarget`]; consumers mutate only a fresh
//! target from [`CheckedTarget::recheck`] (checked identity = mutated
//! identity). Every lexical rejection (empty / >1024 B / absolute /
//! non-`Normal` component / depth >32 / excluded / symlink component /
//! reserved or banned component spelling) stays on top of canonical
//! containment — canonicalisation adds a fence, never replaces one.
//!
//! Honesty notes (RP-J1/J3): `scope_digest` is a *naming* digest, not
//! content CAS; edit CAS is plaintext snapshot equality at ≤64 KiB,
//! plus — on records that carry one — the additive content digest
//! checked by `redchats-code-review` (RP-J3 there). A residual
//! check→rename race against external writers remains: recheck
//! narrows it, rename-over-symlink replaces the link itself on unix, and
//! no claim stronger than that is made. macOS `/tmp`→`/private/tmp`
//! equivalence and Windows rules are implemented as pure functions here
//! and stay implemented-unverified off their home OS (B-MAC/B-WIN).
//! Durability (RP-U14): [`atomic_write_detailed`] names the sync
//! outcome; on macOS it additionally attempts `F_FULLFSYNC` after
//! `sync_all` (behind the RP-I13 macOS leg — B-MAC unverified here).

use crate::excluded;
use sha2::{Digest, Sha256};
use std::ffi::OsStr;
use std::fmt;
use std::fs;
use std::io::{self, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

/// Pinned maximum relative-path length in bytes.
pub const MAX_PATH_BYTES: usize = 1024;
/// Pinned maximum component depth.
pub const MAX_DEPTH: usize = 32;
/// Pinned editor snapshot limit (64 KiB).
pub const MAX_SNAPSHOT_BYTES: usize = 64 * 1024;

/// Every fence/IO rejection, as a handleable enum (RP-A10 rule 6).
#[derive(Debug)]
pub enum PathError {
    EmptyPath,
    PathTooLong { bytes: usize },
    AbsolutePath,
    NonNormalComponent { component: String },
    TooDeep { depth: usize },
    ExcludedName { path: String },
    SymlinkComponent { component: String },
    ReservedName { component: String },
    InvalidCharacter { component: String },
    TrailingDotOrSpace { component: String },
    OutsideRoot,
    RootUnavailable,
    NotRegularFile,
    SnapshotTooLarge { bytes: u64, limit: u64 },
    NotUtf8,
    ChangedDuringWrite,
    Io(io::Error),
}

impl fmt::Display for PathError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::EmptyPath => write!(f, "path is empty"),
            Self::PathTooLong { bytes } => {
                write!(f, "path is {bytes} bytes (max {MAX_PATH_BYTES})")
            }
            Self::AbsolutePath => write!(f, "path must be relative"),
            Self::NonNormalComponent { component } => {
                write!(f, "path component {component:?} is not a plain name")
            }
            Self::TooDeep { depth } => write!(f, "path depth {depth} exceeds {MAX_DEPTH}"),
            Self::ExcludedName { path } => write!(f, "path {path:?} is excluded"),
            Self::SymlinkComponent { component } => {
                write!(f, "path component {component:?} is a symlink")
            }
            Self::ReservedName { component } => {
                write!(f, "path component {component:?} is a reserved name")
            }
            Self::InvalidCharacter { component } => {
                write!(
                    f,
                    "path component {component:?} contains a banned character"
                )
            }
            Self::TrailingDotOrSpace { component } => {
                write!(f, "path component {component:?} ends in a dot or space")
            }
            Self::OutsideRoot => write!(f, "path escapes the project root"),
            Self::RootUnavailable => write!(f, "project root is unavailable"),
            Self::NotRegularFile => write!(f, "path is not a regular file"),
            Self::SnapshotTooLarge { bytes, limit } => {
                write!(f, "file is {bytes} bytes (max {limit})")
            }
            Self::NotUtf8 => write!(f, "file is not valid UTF-8"),
            Self::ChangedDuringWrite => write!(f, "file changed while preparing the edit; read it again before retrying"),
            Self::Io(e) => write!(f, "{e}"),
        }
    }
}

impl std::error::Error for PathError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Io(e) => Some(e),
            _ => None,
        }
    }
}

/// A resolved, checked target: original root, the relative path as
/// supplied, and the checked absolute path to mutate.
#[derive(Debug, Clone)]
pub struct CheckedTarget {
    root: PathBuf,
    relative: PathBuf,
    path: PathBuf,
}

impl CheckedTarget {
    /// The checked absolute path. Mutate only a fresh [`Self::recheck`].
    pub fn path(&self) -> &Path {
        &self.path
    }
    /// The root as supplied to [`resolve`].
    pub fn root(&self) -> &Path {
        &self.root
    }
    /// The relative path as supplied to [`resolve`].
    pub fn relative(&self) -> &Path {
        &self.relative
    }
    /// Re-resolve immediately before mutation (RP-J2): a symlink swapped
    /// in after the first resolve fails closed here.
    pub fn recheck(&self) -> Result<CheckedTarget, PathError> {
        resolve(&self.root, &self.relative)
    }
}

/// Fence + canonical containment. `root` must exist; `relative` must be a
/// relative, all-`Normal`, non-excluded path within the pinned limits.
pub fn resolve(root: &Path, relative: &Path) -> Result<CheckedTarget, PathError> {
    validate_relative(relative)?;
    let canonical_root = root
        .canonicalize()
        .map_err(|_| PathError::RootUnavailable)?;
    reject_symlink_components(&canonical_root, relative)?;
    let candidate = canonical_root.join(relative);
    let path = checked_absolute(&canonical_root, &candidate)?;
    Ok(CheckedTarget {
        root: root.to_path_buf(),
        relative: relative.to_path_buf(),
        path,
    })
}

fn validate_relative(relative: &Path) -> Result<(), PathError> {
    if relative.as_os_str().is_empty() {
        return Err(PathError::EmptyPath);
    }
    let bytes = path_byte_len(relative);
    if bytes > MAX_PATH_BYTES {
        return Err(PathError::PathTooLong { bytes });
    }
    if relative.is_absolute() {
        return Err(PathError::AbsolutePath);
    }
    let mut depth = 0usize;
    for component in relative.components() {
        match component {
            Component::Normal(name) => {
                depth += 1;
                validate_component(name)?;
            }
            other => {
                return Err(PathError::NonNormalComponent {
                    component: other.as_os_str().to_string_lossy().into_owned(),
                });
            }
        }
    }
    if depth == 0 {
        return Err(PathError::EmptyPath);
    }
    if depth > MAX_DEPTH {
        return Err(PathError::TooDeep { depth });
    }
    if excluded::is_excluded(relative) {
        return Err(PathError::ExcludedName {
            path: relative.to_string_lossy().into_owned(),
        });
    }
    Ok(())
}

/// Pure lexical component rules (RP-I6), applied on every host so the
/// fence is identical cross-platform: no trailing dot/space, no banned
/// or control characters, no Windows reserved device stem.
fn validate_component(name: &OsStr) -> Result<(), PathError> {
    let text = name.to_string_lossy();
    let shown = || (*text).to_owned();
    if text.ends_with('.') || text.ends_with(' ') {
        return Err(PathError::TrailingDotOrSpace { component: shown() });
    }
    if text
        .chars()
        .any(|c| c.is_control() || "<>:\"/\\|?*".contains(c))
    {
        return Err(PathError::InvalidCharacter { component: shown() });
    }
    let stem = text.split('.').next().unwrap_or("");
    let folded = stem.trim_end_matches(['.', ' ']).to_uppercase();
    if is_reserved_stem(&folded) {
        return Err(PathError::ReservedName { component: shown() });
    }
    Ok(())
}

fn is_reserved_stem(stem: &str) -> bool {
    const RESERVED: [&str; 15] = [
        "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
        "COM9", "LPT1", "LPT2",
    ];
    // LPT3..LPT9 complete the range without a second table.
    RESERVED.contains(&stem)
        || (stem.len() == 4
            && stem.starts_with("LPT")
            && stem[3..].chars().all(|c| ('3'..='9').contains(&c)))
}

#[cfg(unix)]
fn path_byte_len(path: &Path) -> usize {
    use std::os::unix::ffi::OsStrExt;
    path.as_os_str().as_bytes().len()
}

#[cfg(not(unix))]
fn path_byte_len(path: &Path) -> usize {
    path.to_string_lossy().len()
}

fn reject_symlink_components(canonical_root: &Path, relative: &Path) -> Result<(), PathError> {
    let mut prefix = canonical_root.to_path_buf();
    for component in relative.components() {
        let Component::Normal(name) = component else {
            return Err(PathError::NonNormalComponent {
                component: component.as_os_str().to_string_lossy().into_owned(),
            });
        };
        prefix.push(name);
        match fs::symlink_metadata(&prefix) {
            Ok(meta) if meta.file_type().is_symlink() => {
                return Err(PathError::SymlinkComponent {
                    component: name.to_string_lossy().into_owned(),
                });
            }
            Ok(_) => {}
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            Err(e) => return Err(PathError::Io(e)),
        }
    }
    Ok(())
}

/// Canonical containment: canonicalise the deepest existing ancestor of
/// `candidate` (the candidate itself when it exists), require it inside
/// the canonical root, then re-append the not-yet-existing suffix.
fn checked_absolute(canonical_root: &Path, candidate: &Path) -> Result<PathBuf, PathError> {
    let mut existing = candidate.to_path_buf();
    let mut suffix: Vec<std::ffi::OsString> = Vec::new();
    loop {
        if fs::symlink_metadata(&existing).is_ok() {
            let canon = existing.canonicalize().map_err(PathError::Io)?;
            if !canon.starts_with(canonical_root) {
                return Err(PathError::OutsideRoot);
            }
            let mut out = canon;
            for part in suffix.iter().rev() {
                out.push(part);
            }
            return Ok(out);
        }
        let parent = existing
            .parent()
            .ok_or(PathError::OutsideRoot)?
            .to_path_buf();
        let name = existing
            .file_name()
            .ok_or(PathError::OutsideRoot)?
            .to_os_string();
        suffix.push(name);
        existing = parent;
    }
}

/// Case-folded comparison key for duplicate detection (RP-I6/RP-J4):
/// `Src/Foo.RS` and `src/foo.rs` fold to the same key. Consumers compare
/// keys; this leaf never decides sameness on a case-sensitive host.
pub fn case_fold_key(path: &Path) -> String {
    path.components()
        .filter_map(|c| match c {
            Component::Normal(name) => Some(name.to_string_lossy().to_lowercase()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("/")
}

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
