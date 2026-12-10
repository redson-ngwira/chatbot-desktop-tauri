//! Repo maps and line-range snippets.
//!
//! [`RepoMap::build`] walks a tree with its own small walker (deliberately
//! not depending on `redchats-file-search`, to avoid coupling): it skips
//! `.git`, `target`, `node_modules`, and any hidden (dot-prefixed) file or
//! directory, never follows symlinks, and lists only text files up to
//! [`MAX_TEXT_FILE_BYTES`] (binary = contains a NUL byte, or is not valid
//! UTF-8). Output paths are relative, `/`-separated, and sorted, so builds
//! are deterministic.
//!
//! [`snippet`] reads a 1-based inclusive line range. The range is clamped
//! to the file (start is clamped up to line 1, end down to the last line);
//! it errors if the raw `start > end`, or if `start` is beyond one past the
//! last line. `start == lines + 1` is the one-past-EOF position and yields
//! an empty fragment whose start/end are both `lines + 1`.

use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Largest file (in bytes) included in a [`RepoMap`] as a text file.
pub const MAX_TEXT_FILE_BYTES: u64 = 256 * 1024;

/// Hard cap on [`RepoMap::to_prompt_text`] length, in bytes.
pub const MAX_PROMPT_TEXT_CHARS: usize = 8192;

/// Directory names always skipped by [`RepoMap::build`] (in addition to any
/// hidden, dot-prefixed entry).
const SKIP_DIRS: [&str; 3] = [".git", "target", "node_modules"];

/// Errors from [`RepoMap::build`] and [`snippet`].
#[derive(Debug, Error)]
pub enum ContextError {
    #[error("invalid repo root {path}: {reason}")]
    InvalidRoot { path: PathBuf, reason: String },
    #[error("I/O error on {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("invalid line range: start_line {start} > end_line {end}")]
    InvalidRange { start: u64, end: u64 },
    #[error("start_line {start} is beyond end of file ({lines} lines)")]
    OutOfRange { start: u64, lines: u64 },
}

/// Result alias for [`ContextError`]-returning operations.
pub type Result<T> = std::result::Result<T, ContextError>;

/// A contiguous, addressed slice of a text file.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct Fragment {
    /// Deterministic id: `"{path}:{start_line}-{end_line}"`.
    pub id: String,
    /// Path as given to [`snippet`], lossy UTF-8.
    pub path: String,
    /// 1-based first line included in `content`.
    pub start_line: u64,
    /// 1-based last line included in `content` (inclusive).
    pub end_line: u64,
    /// The selected lines joined with `\n` (no trailing newline).
    pub content: String,
}

/// One text file in a [`RepoMap`].
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct FileEntry {
    /// Path relative to the repo root, `/`-separated.
    pub path: String,
    /// Number of lines (a final unterminated line still counts).
    pub lines: u64,
    /// Size in bytes.
    pub bytes: u64,
}

/// A deterministic inventory of the text files under a root.
#[derive(Clone, Debug, Default, Eq, PartialEq, Serialize, Deserialize)]
pub struct RepoMap {
    /// The root path as given to [`RepoMap::build`], lossy UTF-8.
    pub root: String,
    /// Text files under `root`, sorted by relative path.
    pub files: Vec<FileEntry>,
}

impl RepoMap {
    /// Walk `root` and inventory its text files.
    ///
    /// Skips `.git`/`target`/`node_modules`, hidden entries, symlinks,
    /// files over [`MAX_TEXT_FILE_BYTES`], and binary files (NUL byte or
    /// invalid UTF-8). Unreadable entries are skipped rather than failing
    /// the whole map. The sorted result is truncated to `max_files`
    /// entries (`0` yields an empty map). Line counts use `str::lines`
    /// semantics (CRLF tolerated).
    ///
    /// # Errors
    ///
    /// Returns [`ContextError::InvalidRoot`] if `root` is missing or is not
    /// a directory.
    pub fn build(root: impl AsRef<Path>, max_files: usize) -> Result<Self> {
        let root = root.as_ref();
        let metadata = std::fs::metadata(root).map_err(|e| ContextError::InvalidRoot {
            path: root.to_path_buf(),
            reason: e.to_string(),
        })?;
        if !metadata.is_dir() {
            return Err(ContextError::InvalidRoot {
                path: root.to_path_buf(),
                reason: "not a directory".to_string(),
            });
        }

        let mut files = Vec::new();
        walk(root, root, &mut files);
        files.sort_by(|a, b| a.path.cmp(&b.path));
        files.truncate(max_files);

        Ok(Self {
            root: root.to_string_lossy().into_owned(),
            files,
        })
    }

    /// Render the map as a bullet list for prompt inclusion, hard-capped at
    /// [`MAX_PROMPT_TEXT_CHARS`] bytes. When truncated, the text is cut at a
    /// line boundary and suffixed with `… (truncated)`.
    #[must_use]
    pub fn to_prompt_text(&self) -> String {
        let mut out = format!(
            "Repository map for {} ({} files):",
            self.root,
            self.files.len()
        );
        if self.files.is_empty() {
            out.push_str("\n- (no files)");
        }
        for file in &self.files {
            out.push_str(&format!(
                "\n- {} ({} lines, {} bytes)",
                file.path, file.lines, file.bytes
            ));
        }
        if out.len() <= MAX_PROMPT_TEXT_CHARS {
            return out;
        }
        const SUFFIX: &str = "\n… (truncated)";
        let budget = MAX_PROMPT_TEXT_CHARS - SUFFIX.len();
        let prefix = &out[..budget.min(out.len())];
        let cut = prefix.rfind('\n').unwrap_or(prefix.len());
        format!("{}{}", &prefix[..cut], SUFFIX)
    }
}

fn is_skipped_name(name: &str) -> bool {
    name.starts_with('.') || SKIP_DIRS.contains(&name)
}

/// Relative path of `path` under `root`, `/`-separated and lossy.
fn relative_string(root: &Path, path: &Path) -> String {
    let rel = path.strip_prefix(root).unwrap_or(path);
    rel.components()
        .filter_map(|c| match c {
            Component::Normal(part) => Some(part.to_string_lossy().into_owned()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("/")
}

fn walk(dir: &Path, root: &Path, out: &mut Vec<FileEntry>) {
    let Ok(read_dir) = std::fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<_> = read_dir.filter_map(std::result::Result::ok).collect();
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_symlink() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        if is_skipped_name(&name) {
            continue;
        }
        let path = entry.path();
        if file_type.is_dir() {
            walk(&path, root, out);
        } else if file_type.is_file()
            && let Some(file) = text_file_entry(root, &path)
        {
            out.push(file);
        }
    }
}

/// Build a [`FileEntry`] for `path`, or `None` if it is oversized, binary,
/// non-UTF-8, or unreadable.
fn text_file_entry(root: &Path, path: &Path) -> Option<FileEntry> {
    let metadata = std::fs::metadata(path).ok()?;
    if metadata.len() > MAX_TEXT_FILE_BYTES {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    if bytes.contains(&0) {
        return None;
    }
    let text = std::str::from_utf8(&bytes).ok()?;
    Some(FileEntry {
        path: relative_string(root, path),
        lines: u64::try_from(text.lines().count()).ok()?,
        bytes: u64::try_from(bytes.len()).ok()?,
    })
}

/// Read the 1-based inclusive line range `start..=end` from `path`.
///
/// Both ends are clamped into the file; see the module docs for the exact
/// error and clamping rules. The returned [`Fragment::id`] is
/// `"{path}:{start}-{end}"` over the *clamped* range.
///
/// # Errors
///
/// * [`ContextError::InvalidRange`] if `start > end` (checked on the raw
///   inputs, before clamping).
/// * [`ContextError::OutOfRange`] if `start` lies beyond one past the last
///   line.
/// * [`ContextError::Io`] if the file cannot be read as UTF-8 text.
pub fn snippet(path: impl AsRef<Path>, start: u64, end: u64) -> Result<Fragment> {
    let path = path.as_ref();
    if start > end {
        return Err(ContextError::InvalidRange { start, end });
    }
    let content = std::fs::read_to_string(path).map_err(|source| ContextError::Io {
        path: path.to_path_buf(),
        source,
    })?;
    let lines: Vec<&str> = content.lines().collect();
    let total = u64::try_from(lines.len()).unwrap_or(u64::MAX);

    let clamped_start = start.max(1);
    if clamped_start > total + 1 {
        return Err(ContextError::OutOfRange {
            start: clamped_start,
            lines: total,
        });
    }
    // One-past-EOF start: empty fragment addressed at total + 1.
    let (first, last) = if clamped_start == total + 1 {
        (total + 1, total + 1)
    } else {
        (clamped_start, end.min(total).max(clamped_start))
    };

    let selected: Vec<&str> = if first <= total {
        lines[(first - 1) as usize..usize::try_from(last).unwrap_or(lines.len())].to_vec()
    } else {
        Vec::new()
    };
    let path_string = path.to_string_lossy().into_owned();
    Ok(Fragment {
        id: format!("{path_string}:{first}-{last}"),
        path: path_string,
        start_line: first,
        end_line: last,
        content: selected.join("\n"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prompt_text_under_cap_is_full() {
        let map = RepoMap {
            root: "repo".to_string(),
            files: vec![FileEntry {
                path: "src/main.rs".to_string(),
                lines: 3,
                bytes: 42,
            }],
        };
        assert_eq!(
            map.to_prompt_text(),
            "Repository map for repo (1 files):\n- src/main.rs (3 lines, 42 bytes)"
        );
    }

    #[test]
    fn prompt_text_empty_map() {
        let map = RepoMap::default();
        assert!(map.to_prompt_text().contains("(no files)"));
    }

    #[test]
    fn prompt_text_is_capped() {
        let files = (0..500)
            .map(|i| FileEntry {
                path: format!("very/long/path/to/module_{i}_with_extra_padding.rs"),
                lines: 10,
                bytes: 100,
            })
            .collect();
        let map = RepoMap {
            root: "r".to_string(),
            files,
        };
        let text = map.to_prompt_text();
        assert!(text.len() <= MAX_PROMPT_TEXT_CHARS, "len = {}", text.len());
        assert!(text.ends_with("… (truncated)"));
    }

    #[test]
    fn relative_string_uses_slashes() {
        let root = Path::new("/repo");
        assert_eq!(
            relative_string(root, Path::new("/repo/src/lib.rs")),
            "src/lib.rs"
        );
    }
}
