//! Fenced writes: fence, create parent directories, re-fence, write.
//!
//! The fence and the write both delegate to `redchats-code-core`
//! (`paths::resolve` via [`super::fence`], and `paths::atomic_write`
//! for the mutation itself — temp sibling + sync + rename, rather
//! than a truncating `fs::write`). Parent creation happens between
//! the first resolve and a [`CheckedTarget::recheck`], so a symlink
//! swapped into the parent chain during directory creation still
//! fails closed before any bytes land ([`CheckedTarget::recheck`]).

use std::fs;
use std::path::{Path, PathBuf};

use redchats_code_core::paths::atomic_write;

use crate::fence::{FenceError, resolve_target};

/// Write `text` to `path` under `root`, creating parent directories.
///
/// The path is fenced exactly as in [`crate::fence::check_allowed`]
/// (escapes, absolute-outside paths and symlink components — including
/// a symlinked parent directory — are rejected before anything is
/// created). Parent directories of the checked path are then created,
/// the target is rechecked, and the write delegates to code-core's
/// `paths::atomic_write`.
///
/// Writing over an existing directory is [`FenceError::NotRegularFile`].
/// Returns the checked absolute path that was written.
pub fn write_text_allowed(root: &Path, path: &Path, text: &str) -> Result<PathBuf, FenceError> {
    let target = resolve_target(root, path)?;
    let checked = target.path().to_path_buf();
    if let Ok(meta) = fs::symlink_metadata(&checked)
        && !meta.is_file()
    {
        return Err(FenceError::NotRegularFile);
    }
    if let Some(parent) = checked.parent() {
        fs::create_dir_all(parent).map_err(FenceError::Io)?;
    }
    let fresh = target.recheck()?;
    atomic_write(&fresh, text)?;
    Ok(fresh.path().to_path_buf())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fence::read_text_allowed;
    use std::fs;

    struct TempRoot {
        dir: PathBuf,
    }

    impl TempRoot {
        fn new(tag: &str) -> Self {
            let dir = std::env::temp_dir().join(format!(
                "redchats-file-system-io-test-{}-{tag}",
                std::process::id()
            ));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            Self { dir }
        }
        fn root(&self) -> &Path {
            &self.dir
        }
    }

    impl Drop for TempRoot {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.dir);
        }
    }

    #[test]
    fn write_creates_parent_directories_and_round_trips() {
        let root = TempRoot::new("nested");
        let written = write_text_allowed(root.root(), Path::new("a/b/c.txt"), "hello\n").unwrap();
        assert!(written.ends_with("a/b/c.txt"));
        assert_eq!(
            read_text_allowed(root.root(), Path::new("a/b/c.txt"), 1024).unwrap(),
            "hello\n"
        );

        // Overwrite of an existing file works too.
        write_text_allowed(root.root(), Path::new("a/b/c.txt"), "again").unwrap();
        assert_eq!(
            fs::read_to_string(root.root().join("a/b/c.txt")).unwrap(),
            "again"
        );
    }

    #[test]
    fn write_accepts_absolute_inside_path() {
        let root = TempRoot::new("abs-inside");
        let target = root.root().join("x/y.txt");
        write_text_allowed(root.root(), &target, "abs").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "abs");
    }

    #[test]
    fn write_rejects_escapes_and_creates_nothing_outside() {
        let root = TempRoot::new("write-escape");
        let outside = TempRoot::new("write-escape-target");
        let outside_file = outside.root().join("evil.txt");

        assert!(write_text_allowed(root.root(), Path::new("../evil.txt"), "x").is_err());
        assert!(
            write_text_allowed(root.root(), &outside_file, "x").is_err(),
            "absolute path outside the root must be rejected"
        );
        assert!(!outside_file.exists());
    }

    #[cfg(unix)]
    #[test]
    fn write_rejects_symlinked_parent_escape() {
        let root = TempRoot::new("write-symlink");
        let outside = TempRoot::new("write-symlink-target");
        std::os::unix::fs::symlink(outside.root(), root.root().join("link")).unwrap();

        let err = write_text_allowed(root.root(), Path::new("link/evil.txt"), "x").unwrap_err();
        assert!(
            matches!(
                err,
                FenceError::Fence(redchats_code_core::paths::PathError::SymlinkComponent { .. })
            ),
            "got {err:?}"
        );
        assert!(!outside.root().join("evil.txt").exists());
    }

    #[test]
    fn write_over_directory_is_rejected() {
        let root = TempRoot::new("write-dir");
        fs::create_dir_all(root.root().join("adir")).unwrap();
        assert!(matches!(
            write_text_allowed(root.root(), Path::new("adir"), "x").unwrap_err(),
            FenceError::NotRegularFile
        ));
    }
}
