//! Listing the files inside a plugin directory.
//!
//! Walks the tree with an own recursive walker (no `walkdir` dependency),
//! skipping `target/` and `.git/` directories at any depth, and returns
//! sorted paths relative to the plugin directory. Directory symlinks are
//! not followed, so symlink cycles cannot loop the walk.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

/// Maximum number of files returned by [`list_plugin_files`].
pub const MAX_PLUGIN_FILES: usize = 4096;

/// Directory names skipped at any depth while walking a plugin.
const SKIPPED_DIRS: [&str; 2] = ["target", ".git"];

/// Errors while listing plugin files.
#[derive(Debug, thiserror::Error)]
pub enum ArchiveError {
    /// The plugin directory does not exist.
    #[error("plugin directory not found: {path}")]
    MissingDir {
        /// Missing path.
        path: PathBuf,
    },
    /// The plugin path exists but is not a directory.
    #[error("plugin path is not a directory: {path}")]
    NotADirectory {
        /// Offending path.
        path: PathBuf,
    },
    /// A directory could not be read during the walk.
    #[error("failed to read plugin directory {path}: {source}")]
    Io {
        /// Directory that could not be read.
        path: PathBuf,
        /// Underlying I/O error.
        #[source]
        source: io::Error,
    },
}

/// Result alias for archive listing.
pub type Result<T> = std::result::Result<T, ArchiveError>;

/// List files under `dir` as sorted paths relative to `dir`.
///
/// Only files are returned. `target/` and `.git/` directories are skipped
/// at any depth. The result is capped at [`MAX_PLUGIN_FILES`] entries;
/// traversal visits directory entries in name order, so a capped result
/// is deterministic.
pub fn list_plugin_files(dir: &Path) -> Result<Vec<PathBuf>> {
    if !dir.exists() {
        return Err(ArchiveError::MissingDir {
            path: dir.to_path_buf(),
        });
    }
    if !dir.is_dir() {
        return Err(ArchiveError::NotADirectory {
            path: dir.to_path_buf(),
        });
    }
    collect(dir, dir, MAX_PLUGIN_FILES)
}

fn collect(root: &Path, dir: &Path, max: usize) -> Result<Vec<PathBuf>> {
    let mut out = Vec::new();
    walk(root, dir, &mut out, max)?;
    out.sort();
    Ok(out)
}

fn walk(root: &Path, dir: &Path, out: &mut Vec<PathBuf>, max: usize) -> Result<()> {
    if out.len() >= max {
        return Ok(());
    }
    let read = fs::read_dir(dir).map_err(|source| ArchiveError::Io {
        path: dir.to_path_buf(),
        source,
    })?;
    let mut entries: Vec<fs::DirEntry> = Vec::new();
    for entry in read {
        let entry = entry.map_err(|source| ArchiveError::Io {
            path: dir.to_path_buf(),
            source,
        })?;
        entries.push(entry);
    }
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        if out.len() >= max {
            return Ok(());
        }
        let path = entry.path();
        let file_type = entry.file_type().map_err(|source| ArchiveError::Io {
            path: dir.to_path_buf(),
            source,
        })?;
        if file_type.is_dir() {
            let name = entry.file_name();
            if SKIPPED_DIRS.iter().any(|d| name == *d) {
                continue;
            }
            walk(root, &path, out, max)?;
        } else if file_type.is_file() {
            out.push(
                path.strip_prefix(root)
                    .expect("walker stays under root")
                    .to_path_buf(),
            );
        } else if entry.path().is_file() {
            // Symlink to a file: include it. Symlinks to directories are
            // skipped so cycles cannot loop the walk.
            out.push(
                path.strip_prefix(root)
                    .expect("walker stays under root")
                    .to_path_buf(),
            );
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn touch(base: &Path, relative: &str) {
        let path = base.join(relative);
        fs::create_dir_all(path.parent().expect("parent")).expect("mkdirs");
        fs::write(&path, "x").expect("write file");
    }

    #[test]
    fn lists_sorted_relative_files_skipping_target_and_git() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let root = tmp.path();
        touch(root, "plugin.json");
        touch(root, "src/main.rs");
        touch(root, "src/nested/tool.rs");
        touch(root, "target/build/junk.bin");
        touch(root, ".git/config");
        touch(root, "src/target/deep/junk.bin");

        let files = list_plugin_files(root).expect("list files");
        assert_eq!(
            files,
            [
                PathBuf::from("plugin.json"),
                PathBuf::from("src/main.rs"),
                PathBuf::from("src/nested/tool.rs"),
            ]
        );
    }

    #[test]
    fn cap_limits_results_and_missing_dir_errors() {
        let tmp = tempfile::tempdir().expect("tempdir");
        for name in ["a.txt", "b.txt", "c.txt"] {
            touch(tmp.path(), name);
        }
        assert_eq!(
            collect(tmp.path(), tmp.path(), 2).expect("collect").len(),
            2
        );

        let missing = tmp.path().join("absent");
        assert!(matches!(
            list_plugin_files(&missing),
            Err(ArchiveError::MissingDir { .. })
        ));
    }
}
