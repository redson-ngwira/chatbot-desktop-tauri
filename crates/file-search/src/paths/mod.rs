//! Recursive file-path finding under a root directory.
//!
//! Walking rules (shared with [`crate::content`]):
//!
//! - The walk is recursive over subdirectories of `root`. `root`
//!   itself is always walked, whatever its name; its entries are
//!   returned as paths relative to `root`.
//! - Directories named `target` or `node_modules` are pruned.
//! - Hidden entries are skipped: hidden directories (any name
//!   starting with `.`, which includes `.git`) are pruned and hidden
//!   files are omitted. (`.`, `..` never appear as `read_dir`
//!   entry names.)
//! - Symlinks are never followed: a symlinked directory is not
//!   descended into and a symlinked file is not listed. The root
//!   itself may be a symlink to a directory.
//! - Non-regular entries (fifos, sockets, devices) are ignored.
//! - A failure to read a directory or an entry aborts the search
//!   with [`FileSearchError::Io`] (fail-fast; nothing is silently
//!   dropped beyond the documented skips above).
//!
//! Results are sorted ascending and then truncated to the caller's
//! `max_results` cap, so a capped result is the deterministic
//! sorted prefix of the full match set. `max_results == 0` returns
//! an empty vec (after the root is validated).

use crate::error::{FileSearchError, Result};
use std::ffi::OsStr;
use std::fs;
use std::path::{Path, PathBuf};

/// Default result cap for callers that pass
/// [`DEFAULT_MAX_RESULTS`] explicitly rather than sizing their own.
pub const DEFAULT_MAX_RESULTS: usize = 1_000;

/// Directory names pruned wherever they appear (hidden directories,
/// including `.git`, are pruned separately).
const SKIPPED_DIR_NAMES: &[&str] = &["target", "node_modules"];

/// Validate that `root` exists and is a directory.
///
/// A missing root (or a root that is a regular file) is
/// [`FileSearchError::RootMissing`]; other metadata failures are
/// [`FileSearchError::Io`].
pub(crate) fn validate_root(root: &Path) -> Result<()> {
    match fs::metadata(root) {
        Ok(metadata) if metadata.is_dir() => Ok(()),
        Ok(_) => Err(FileSearchError::RootMissing {
            path: root.to_path_buf(),
        }),
        Err(source) if source.kind() == std::io::ErrorKind::NotFound => {
            Err(FileSearchError::RootMissing {
                path: root.to_path_buf(),
            })
        }
        Err(source) => Err(FileSearchError::Io {
            path: root.to_path_buf(),
            source,
        }),
    }
}

fn is_hidden_name(name: &OsStr) -> bool {
    name.to_string_lossy().starts_with('.')
}

fn is_skipped_dir(name: &OsStr) -> bool {
    if is_hidden_name(name) {
        return true;
    }
    let lossy = name.to_string_lossy();
    SKIPPED_DIR_NAMES.contains(&lossy.as_ref())
}

/// Collect every regular file under `root` as a path relative to
/// `root`, sorted ascending. Shared by [`find_files`] and
/// [`crate::content::grep`]; see module docs for skip rules.
pub(crate) fn collect_relative_files(root: &Path) -> Result<Vec<PathBuf>> {
    validate_root(root)?;
    let mut files = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let entries = fs::read_dir(&dir).map_err(|source| FileSearchError::Io {
            path: dir.clone(),
            source,
        })?;
        for entry in entries {
            let entry = entry.map_err(|source| FileSearchError::Io {
                path: dir.clone(),
                source,
            })?;
            let file_type = entry.file_type().map_err(|source| FileSearchError::Io {
                path: entry.path(),
                source,
            })?;
            if file_type.is_symlink() {
                continue;
            }
            let name = entry.file_name();
            if file_type.is_dir() {
                if !is_skipped_dir(&name) {
                    stack.push(entry.path());
                }
            } else if file_type.is_file() && !is_hidden_name(&name) {
                let path = entry.path();
                let relative = path
                    .strip_prefix(root)
                    .map_err(|source| FileSearchError::Io {
                        path: path.clone(),
                        source: std::io::Error::new(
                            std::io::ErrorKind::InvalidInput,
                            format!("entry escapes walk root: {source}"),
                        ),
                    })?;
                files.push(relative.to_path_buf());
            }
        }
    }
    files.sort_unstable();
    files.dedup();
    Ok(files)
}

fn file_name_contains(path: &Path, needle_lower: &str) -> bool {
    path.file_name()
        .map(|name| name.to_string_lossy().to_lowercase())
        .is_some_and(|name| name.contains(needle_lower))
}

/// Find files under `root`, as paths relative to `root`, sorted.
///
/// `pattern` is an optional case-insensitive substring matched
/// against each file's *name only* (`None` — and `Some("")` —
/// match every file). At most `max_results` entries are returned;
/// see the module docs for the walk/skip rules.
pub fn find_files(root: &Path, pattern: Option<&str>, max_results: usize) -> Result<Vec<PathBuf>> {
    let mut files = collect_relative_files(root)?;
    if let Some(pattern) = pattern {
        let needle = pattern.to_lowercase();
        files.retain(|path| file_name_contains(path, &needle));
    }
    files.truncate(max_results);
    Ok(files)
}

/// Find files whose *file name* contains `query` as a
/// case-insensitive substring, as paths relative to `root`, sorted
/// and capped at `max_results`. An empty `query` matches every file
/// name. Directory names are not matched.
pub fn find_by_name(root: &Path, query: &str, max_results: usize) -> Result<Vec<PathBuf>> {
    find_files(root, Some(query), max_results)
}
