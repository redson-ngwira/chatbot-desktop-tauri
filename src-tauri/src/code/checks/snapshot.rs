//! Before/after capture for writable checks (RP-M1 snapshot leg).
//!
//! Each captured file is fenced through `code-core` (`resolve` +
//! `recheck`: lexical + canonical + symlink-component rules), then read
//! as bytes bounded by code-core's editor snapshot cap (64 KiB). A
//! symlink component, a non-regular file, an excluded name, or a file
//! over the cap is a hard error — capturing fails closed, never skips.
//!
//! Honesty (RP-J3): change detection here is **plaintext byte equality**
//! over `before`/`after` within the cap; the SHA-256 hex digest via
//! code-core is evidence labelling only, never content CAS. Whole-tree
//! snapshot copying for the sandbox runner (fd anchors, tmpfs) belongs
//! to the deferred `sandbox.rs` runner wave, not this per-file capture.

use redchats_code_core::paths::{MAX_SNAPSHOT_BYTES, PathError, resolve, sha256_hex};
use std::fmt;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// Every capture rejection, as a handleable enum (RP-A10 rule 6).
#[derive(Debug)]
pub enum SnapshotError {
    Path(PathError),
    TooLarge {
        relative: PathBuf,
        bytes: u64,
    },
    NotRegularFile {
        relative: PathBuf,
    },
    /// `diff` inputs do not pair up by relative path.
    Unpaired {
        relative: PathBuf,
    },
    Io(io::Error),
}

impl fmt::Display for SnapshotError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Path(e) => write!(f, "{e}"),
            Self::TooLarge { relative, bytes } => write!(
                f,
                "snapshot file {} is {bytes} bytes (max {MAX_SNAPSHOT_BYTES})",
                relative.display()
            ),
            Self::NotRegularFile { relative } => {
                write!(
                    f,
                    "snapshot path {} is not a regular file",
                    relative.display()
                )
            }
            Self::Unpaired { relative } => {
                write!(f, "snapshot pair is missing path {}", relative.display())
            }
            Self::Io(e) => write!(f, "{e}"),
        }
    }
}

impl std::error::Error for SnapshotError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Path(e) => Some(e),
            Self::Io(e) => Some(e),
            _ => None,
        }
    }
}

impl From<PathError> for SnapshotError {
    fn from(e: PathError) -> Self {
        Self::Path(e)
    }
}

impl From<io::Error> for SnapshotError {
    fn from(e: io::Error) -> Self {
        Self::Io(e)
    }
}

/// One captured file: `contents: None` means absent at capture time.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileSnapshot {
    pub relative: PathBuf,
    pub contents: Option<Vec<u8>>,
}

impl FileSnapshot {
    /// SHA-256 hex of the captured bytes (evidence label, not CAS —
    /// RP-J3), or `None` when the file was absent.
    pub fn digest(&self) -> Option<String> {
        self.contents.as_deref().map(sha256_hex)
    }

    pub const fn is_present(&self) -> bool {
        self.contents.is_some()
    }
}

/// One before/after difference, labelled by digests only.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SnapshotChange {
    pub relative: PathBuf,
    pub before_digest: Option<String>,
    pub after_digest: Option<String>,
}

/// Capture one fenced file under `root`. Missing → absent snapshot;
/// directory/symlink/oversize/excluded → hard error.
pub fn capture(root: &Path, relative: &Path) -> Result<FileSnapshot, SnapshotError> {
    let target = resolve(root, relative)?;
    // Recheck immediately before reading: checked identity = mutated
    // identity (RP-J2), so a component swapped in since `resolve`
    // fails closed here.
    let fresh = target.recheck()?;
    let meta = match fs::symlink_metadata(fresh.path()) {
        Ok(meta) => meta,
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            return Ok(FileSnapshot {
                relative: relative.to_path_buf(),
                contents: None,
            });
        }
        Err(e) => return Err(SnapshotError::Io(e)),
    };
    if !meta.is_file() {
        return Err(SnapshotError::NotRegularFile {
            relative: relative.to_path_buf(),
        });
    }
    if meta.len() > MAX_SNAPSHOT_BYTES as u64 {
        return Err(SnapshotError::TooLarge {
            relative: relative.to_path_buf(),
            bytes: meta.len(),
        });
    }
    let bytes = fs::read(fresh.path())?;
    if bytes.len() > MAX_SNAPSHOT_BYTES {
        return Err(SnapshotError::TooLarge {
            relative: relative.to_path_buf(),
            bytes: bytes.len() as u64,
        });
    }
    Ok(FileSnapshot {
        relative: relative.to_path_buf(),
        contents: Some(bytes),
    })
}

/// Capture several files; the first rejection fails the whole capture.
pub fn capture_many(
    root: &Path,
    relatives: &[PathBuf],
) -> Result<Vec<FileSnapshot>, SnapshotError> {
    relatives.iter().map(|rel| capture(root, rel)).collect()
}

/// Plaintext-equality diff (RP-J3): a pair changed iff its bytes differ
/// (including created/deleted). Unpaired paths are an error, never a
/// silent skip.
pub fn diff(
    before: &[FileSnapshot],
    after: &[FileSnapshot],
) -> Result<Vec<SnapshotChange>, SnapshotError> {
    let mut changes = Vec::new();
    for prev in before {
        let next = after
            .iter()
            .find(|s| s.relative == prev.relative)
            .ok_or_else(|| SnapshotError::Unpaired {
                relative: prev.relative.clone(),
            })?;
        if prev.contents != next.contents {
            changes.push(SnapshotChange {
                relative: prev.relative.clone(),
                before_digest: prev.digest(),
                after_digest: next.digest(),
            });
        }
    }
    for next in after {
        if !before.iter().any(|s| s.relative == next.relative) {
            return Err(SnapshotError::Unpaired {
                relative: next.relative.clone(),
            });
        }
    }
    Ok(changes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    fn temp_root(tag: &str) -> PathBuf {
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        let n = COUNTER.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!(
            "redchats-checks-snapshot-{tag}-{}-{n}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn capture_diff_reports_created_modified_and_deleted() {
        let root = temp_root("diff");
        fs::write(root.join("a.txt"), b"before").unwrap();
        fs::write(root.join("b.txt"), b"same").unwrap();
        let before = capture_many(
            &root,
            &[
                PathBuf::from("a.txt"),
                PathBuf::from("b.txt"),
                PathBuf::from("c.txt"),
            ],
        )
        .unwrap();
        assert!(!before[2].is_present());
        assert_eq!(
            before[0].digest(),
            Some(sha256_hex(b"before")),
            "digest labels evidence bytes via code-core"
        );
        assert!(
            diff(&before, &before).unwrap().is_empty(),
            "unchanged pairs"
        );
        fs::write(root.join("a.txt"), b"after!").unwrap();
        fs::write(root.join("c.txt"), b"new").unwrap();
        fs::remove_file(root.join("b.txt")).unwrap();
        let after = capture_many(
            &root,
            &[
                PathBuf::from("a.txt"),
                PathBuf::from("b.txt"),
                PathBuf::from("c.txt"),
            ],
        )
        .unwrap();
        let changes = diff(&before, &after).unwrap();
        assert_eq!(changes.len(), 3);
        let a = &changes[0];
        assert_eq!(a.before_digest, Some(sha256_hex(b"before")));
        assert_eq!(a.after_digest, Some(sha256_hex(b"after!")));
        assert_eq!(changes[1].after_digest, None, "b.txt deleted");
        assert_eq!(changes[2].before_digest, None, "c.txt created");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn unpaired_diff_is_an_error_not_a_skip() {
        let root = temp_root("unpaired");
        let before = capture_many(&root, &[PathBuf::from("a.txt")]).unwrap();
        let after = capture_many(&root, &[PathBuf::from("b.txt")]).unwrap();
        assert!(matches!(
            diff(&before, &after),
            Err(SnapshotError::Unpaired { .. })
        ));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn excluded_and_oversize_and_directory_fail_closed() {
        let root = temp_root("fail");
        assert!(matches!(
            capture(&root, Path::new("node_modules/x.js")),
            Err(SnapshotError::Path(_))
        ));
        let big = vec![b'x'; MAX_SNAPSHOT_BYTES + 1];
        fs::write(root.join("big.bin"), big).unwrap();
        assert!(matches!(
            capture(&root, Path::new("big.bin")),
            Err(SnapshotError::TooLarge { .. })
        ));
        fs::create_dir(root.join("adir")).unwrap();
        assert!(capture(&root, Path::new("adir")).is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[cfg(unix)]
    #[test]
    fn symlink_component_is_rejected() {
        let root = temp_root("link");
        fs::write(root.join("real.txt"), b"data").unwrap();
        std::os::unix::fs::symlink(root.join("real.txt"), root.join("link.txt")).unwrap();
        assert!(matches!(
            capture(&root, Path::new("link.txt")),
            Err(SnapshotError::Path(PathError::SymlinkComponent { .. }))
        ));
        let _ = fs::remove_dir_all(&root);
    }
}
