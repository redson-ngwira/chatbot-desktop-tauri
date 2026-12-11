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
use std::ffi::OsStr;
use std::fmt;
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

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

mod io_ops;

pub use io_ops::{
    atomic_write, atomic_write_bytes, atomic_write_bytes_private, atomic_write_detailed,
    atomic_write_if_unchanged, atomic_write_private, root_digest, scope_digest, sha256_hex,
    snapshot, snapshot_bounded, DurabilityOutcome, fullsync_platform,
};
