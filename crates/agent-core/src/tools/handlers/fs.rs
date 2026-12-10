//! Filesystem tool handlers under the workspace root.
//!
//! All paths are fenced by [`super::ToolHandlers`]: relative paths
//! resolve under the root, and any target whose canonical form
//! escapes the root is [`ToolError::OutsideRoot`].

use std::borrow::Cow;
use std::path::{Path, PathBuf};

use redchats_apply_patch::{PatchError, apply_search_replace};
use redchats_code_core::{CheckedTarget, PathError, atomic_write, atomic_write_if_unchanged, resolve, snapshot_bounded};
use redchats_file_search::{FileSearchError, GrepMatch, GrepMode, find_files, grep};

use super::{ToolError, ToolHandlers};

/// Whole-file cap for [`ToolHandlers::read_file`] (256 KiB),
/// mirroring the context-fragments text-file cap.
pub const MAX_READ_BYTES: u64 = 256 * 1024;

/// Bound the text held while preparing a search-and-replace edit.
const MAX_PATCH_BYTES: u64 = 32 * 1024 * 1024;

/// Largest UTF-8 file captured for direct Agent review and undo.
pub const MAX_EDIT_SNAPSHOT_BYTES: u64 = 4 * 1024 * 1024;

pub(crate) struct AppliedTextEdit {
    pub(crate) path: PathBuf,
    pub(crate) before: Option<String>,
    pub(crate) after: String,
}

impl AppliedTextEdit {
    fn capture(target: &CheckedTarget, before: Option<String>, after: String) -> Option<Self> {
        let limit = MAX_EDIT_SNAPSHOT_BYTES as usize;
        if before.as_ref().is_some_and(|text| text.len() > limit) || after.len() > limit {
            return None;
        }
        Some(Self { path: target.relative().to_path_buf(), before, after })
    }
}

/// Match cap for [`ToolHandlers::grep_tool`].
pub const MAX_GREP_MATCHES: usize = 1_000;

/// Result cap for [`ToolHandlers::glob_tool`].
pub const MAX_GLOB_RESULTS: usize = 1_000;

impl ToolHandlers {
    /// Create one directory whose existing parent is in the workspace.
    /// Existing destinations are refused by the filesystem.
    pub fn create_directory(&self, path: &str) -> Result<(), ToolError> {
        use std::path::{Component, Path};

        let relative = Path::new(path);
        if path.trim().is_empty()
            || path.len() > 1024
            || relative.components().any(|part| !matches!(part, Component::Normal(_)))
        {
            return Err(ToolError::InvalidArgs {
                detail: "Use a project-relative folder path with an existing parent.".to_owned(),
            });
        }
        let name = relative.file_name().ok_or_else(|| ToolError::InvalidArgs {
            detail: "A folder name is required.".to_owned(),
        })?;
        let parent = match relative.parent().filter(|parent| !parent.as_os_str().is_empty()) {
            Some(parent) => self.resolve_existing(&parent.to_string_lossy())?,
            None => self.root().to_path_buf(),
        };
        std::fs::create_dir(parent.join(name)).map_err(|source| io_error(path, source))
    }

    /// Read a UTF-8 text file inside the root and return its content.
    ///
    /// `start`/`end` are an optional 1-based inclusive line range
    /// with the context-fragments `snippet` semantics: `start` is
    /// clamped up to line 1 and `end` down to the last line, a raw
    /// `start > end` is [`ToolError::InvalidArgs`], and a `start` of
    /// one past the last line yields an empty string while anything
    /// further is [`ToolError::InvalidArgs`]. With no range the
    /// whole file is returned. Files over [`MAX_READ_BYTES`] are
    /// rejected with [`ToolError::TooLarge`] before reading,
    /// regardless of any requested range.
    pub fn read_file(
        &self,
        path: &str,
        start: Option<u64>,
        end: Option<u64>,
    ) -> Result<String, ToolError> {
        if let (Some(start), Some(end)) = (start, end)
            && start > end
        {
            return Err(ToolError::InvalidArgs {
                detail: format!("invalid line range: start_line {start} > end_line {end}"),
            });
        }
        let resolved = self.resolve_existing(path)?;
        let size = std::fs::metadata(&resolved).map_err(|source| io_error(path, source))?;
        if size.len() > MAX_READ_BYTES {
            return Err(ToolError::TooLarge {
                path: path.to_owned(),
                size: size.len(),
                limit: MAX_READ_BYTES,
            });
        }
        let content = std::fs::read_to_string(&resolved).map_err(|source| {
            if source.kind() == std::io::ErrorKind::NotFound {
                ToolError::NotFound {
                    path: path.to_owned(),
                }
            } else {
                io_error(path, source)
            }
        })?;
        slice_lines(&content, start, end, path)
    }

    /// Write `content` to `path` inside the root, creating parent
    /// directories as needed. An existing file is overwritten.
    pub fn write_file(&self, path: &str, content: &str) -> Result<(), ToolError> {
        let target = self.target_for_write(path)?;
        atomic_write(&target, content).map_err(|error| mutation_error(path, error))
    }

    pub(crate) fn write_file_recorded(&self, path: &str, content: String) -> Result<Option<AppliedTextEdit>, ToolError> {
        let target = self.target_for_write(path)?;
        let before = match snapshot_bounded(&target, MAX_EDIT_SNAPSHOT_BYTES) {
            Ok(before) => before,
            Err(PathError::SnapshotTooLarge { .. } | PathError::NotUtf8) => {
                atomic_write(&target, &content).map_err(|error| mutation_error(path, error))?;
                return Ok(None);
            }
            Err(error) => return Err(mutation_error(path, error)),
        };
        if before.as_deref() == Some(content.as_str()) {
            return Ok(None);
        }
        atomic_write_if_unchanged(&target, before.as_deref(), &content)
            .map_err(|error| mutation_error(path, error))?;
        Ok(AppliedTextEdit::capture(&target, before, content))
    }

    /// Replace the single occurrence of `find` in the file at `path`
    /// with `replace` (via `redchats-apply-patch`, exactly-once
    /// semantics) and write the result back.
    pub fn edit_file(&self, path: &str, find: &str, replace: &str) -> Result<(), ToolError> {
        self.edit_file_recorded(path, find, replace).map(drop)
    }

    pub(crate) fn edit_file_recorded(
        &self,
        path: &str,
        find: &str,
        replace: &str,
    ) -> Result<Option<AppliedTextEdit>, ToolError> {
        let target = self.mutation_target(path)?;
        let content = snapshot_bounded(&target, MAX_PATCH_BYTES)
            .map_err(|error| mutation_error(path, error))?
            .ok_or_else(|| ToolError::NotFound { path: path.to_owned() })?;
        let use_crlf = content.contains("\r\n")
            && content.match_indices('\n').all(|(index, _)| index > 0 && content.as_bytes()[index - 1] == b'\r');
        let find = patch_line_endings(find, use_crlf);
        let replace = patch_line_endings(replace, use_crlf);
        let patched = apply_search_replace(&content, &find, &replace).map_err(|source| {
            let detail = match source {
                PatchError::NotFound => {
                    format!("find text not found in {path}")
                }
                other => other.to_string(),
            };
            ToolError::InvalidArgs { detail }
        })?;
        if patched == content {
            return Ok(None);
        }
        atomic_write_if_unchanged(&target, Some(&content), &patched)
            .map_err(|error| mutation_error(path, error))?;
        Ok(AppliedTextEdit::capture(&target, Some(content), patched))
    }

    fn target_for_write(&self, path: &str) -> Result<CheckedTarget, ToolError> {
        let target = self.mutation_target(path)?;
        if let Some(parent) = target.path().parent() {
            std::fs::create_dir_all(parent).map_err(|source| io_error(path, source))?;
        }
        Ok(target)
    }

    fn mutation_target(&self, path: &str) -> Result<CheckedTarget, ToolError> {
        let checked = self.resolve_for_write(path)?;
        let relative = if Path::new(path).is_absolute() {
            checked.strip_prefix(self.root()).map_err(|_| ToolError::OutsideRoot { path: path.to_owned() })?
        } else {
            Path::new(path)
        };
        resolve(self.root(), relative).map_err(|error| mutation_error(path, error))
    }

    /// Substring-search file contents under the root for `query`,
    /// returning at most [`MAX_GREP_MATCHES`] matches in
    /// (path, line) order. See `redchats-file-search` for the walk
    /// rules (hidden/`target` pruning, binary and oversize skips).
    pub fn grep_tool(&self, query: &str) -> Result<Vec<GrepMatch>, ToolError> {
        grep(self.root(), query, GrepMode::Substring, MAX_GREP_MATCHES)
            .map_err(|source| search_error(query, source))
    }

    /// List files under the root whose file name contains `pattern`
    /// (case-insensitive substring, `redchats-file-search`
    /// `find_files` semantics), at most [`MAX_GLOB_RESULTS`]
    /// root-relative paths in sorted order.
    pub fn glob_tool(&self, pattern: &str) -> Result<Vec<PathBuf>, ToolError> {
        find_files(self.root(), Some(pattern), MAX_GLOB_RESULTS)
            .map_err(|source| search_error(pattern, source))
    }
}

fn patch_line_endings(text: &str, use_crlf: bool) -> Cow<'_, str> {
    if use_crlf && text.contains('\n') {
        Cow::Owned(text.replace("\r\n", "\n").replace('\n', "\r\n"))
    } else {
        Cow::Borrowed(text)
    }
}

fn mutation_error(path: &str, error: PathError) -> ToolError {
    match error {
        PathError::Io(source) => io_error(path, source),
        PathError::OutsideRoot | PathError::SymlinkComponent { .. } => ToolError::OutsideRoot { path: path.to_owned() },
        PathError::SnapshotTooLarge { bytes, limit } => ToolError::TooLarge { path: path.to_owned(), size: bytes, limit },
        other => ToolError::InvalidArgs { detail: other.to_string() },
    }
}

fn io_error(path: &str, source: std::io::Error) -> ToolError {
    ToolError::Io {
        path: path.to_owned(),
        source,
    }
}

fn search_error(query: &str, source: FileSearchError) -> ToolError {
    match source {
        FileSearchError::RootMissing { .. } => ToolError::NotFound {
            path: query.to_owned(),
        },
        FileSearchError::Io { path, source } => ToolError::Io {
            path: path.display().to_string(),
            source,
        },
        other => ToolError::InvalidArgs {
            detail: other.to_string(),
        },
    }
}

/// 1-based inclusive line slicing with snippet semantics (see
/// [`ToolHandlers::read_file`]). Lines join with `\n`, no trailing
/// newline is added.
fn slice_lines(
    content: &str,
    start: Option<u64>,
    end: Option<u64>,
    path: &str,
) -> Result<String, ToolError> {
    let lines: Vec<&str> = content.lines().collect();
    let total = u64::try_from(lines.len()).unwrap_or(u64::MAX);
    let raw_start = start.unwrap_or(1);
    let raw_end = end.unwrap_or(total);
    let clamped_start = raw_start.max(1);
    if clamped_start > total + 1 {
        return Err(ToolError::InvalidArgs {
            detail: format!("start_line {clamped_start} is beyond end of {path} ({total} lines)"),
        });
    }
    // Invalid when the (defaulted) range is backwards, except for
    // the one-past-EOF position, which is a valid empty slice.
    if clamped_start > raw_end && clamped_start != total + 1 {
        return Err(ToolError::InvalidArgs {
            detail: format!("invalid line range: start_line {raw_start} > end_line {raw_end}"),
        });
    }
    if clamped_start == total + 1 {
        return Ok(String::new());
    }
    let last = raw_end.min(total).max(clamped_start);
    let selected = &lines[(clamped_start - 1) as usize..last as usize];
    Ok(selected.join("\n"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tools::handlers::temp_root;

    fn handlers_with_file(tag: &str, rel: &str, content: &str) -> (ToolHandlers, PathBuf) {
        let root = temp_root(tag);
        let file = root.join(rel);
        if let Some(parent) = file.parent() {
            std::fs::create_dir_all(parent).expect("create parent");
        }
        std::fs::write(&file, content).expect("write fixture");
        let handlers = ToolHandlers::new(root.clone()).expect("handlers");
        (handlers, root)
    }

    #[test]
    fn read_file_whole_and_ranged() {
        let (handlers, root) = handlers_with_file("read", "a/b.txt", "one\ntwo\nthree\n");
        assert_eq!(
            handlers.read_file("a/b.txt", None, None).unwrap(),
            "one\ntwo\nthree"
        );
        assert_eq!(
            handlers.read_file("a/b.txt", Some(2), Some(3)).unwrap(),
            "two\nthree"
        );
        assert_eq!(
            handlers.read_file("a/b.txt", Some(2), None).unwrap(),
            "two\nthree"
        );
        assert_eq!(handlers.read_file("a/b.txt", None, Some(1)).unwrap(), "one");
        // End clamped to the last line; start 0 clamped up to 1.
        assert_eq!(
            handlers.read_file("a/b.txt", Some(0), Some(99)).unwrap(),
            "one\ntwo\nthree"
        );
        // One past EOF yields an empty slice.
        assert_eq!(handlers.read_file("a/b.txt", Some(4), None).unwrap(), "");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn read_file_invalid_ranges_are_invalid_args() {
        let (handlers, root) = handlers_with_file("read-ranges", "f.txt", "one\ntwo\n");
        assert!(matches!(
            handlers.read_file("f.txt", Some(2), Some(1)),
            Err(ToolError::InvalidArgs { .. })
        ));
        assert!(matches!(
            handlers.read_file("f.txt", Some(4), None),
            Err(ToolError::InvalidArgs { .. })
        ));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn read_file_missing_is_not_found_and_too_large_is_typed() {
        let (handlers, root) = handlers_with_file("read-errors", "small.txt", "x\n");
        assert!(matches!(
            handlers.read_file("missing.txt", None, None),
            Err(ToolError::NotFound { .. })
        ));
        let big = "x".repeat((MAX_READ_BYTES + 1) as usize);
        handlers.write_file("big.txt", &big).unwrap();
        assert!(matches!(
            handlers.read_file("big.txt", None, None),
            Err(ToolError::TooLarge { limit, .. }) if limit == MAX_READ_BYTES
        ));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn outside_root_is_rejected_for_read_write_and_edit() {
        let (handlers, root) = handlers_with_file("outside", "inside.txt", "data\n");
        for target in ["../outside.txt", "../../etc/passwd"] {
            assert!(
                matches!(
                    handlers.read_file(target, None, None),
                    Err(ToolError::OutsideRoot { .. })
                ),
                "read {target}"
            );
            assert!(
                matches!(
                    handlers.write_file(target, "nope"),
                    Err(ToolError::OutsideRoot { .. })
                ),
                "write {target}"
            );
            assert!(
                matches!(
                    handlers.edit_file(target, "a", "b"),
                    Err(ToolError::OutsideRoot { .. })
                ),
                "edit {target}"
            );
        }
        // Nothing was written outside the root.
        assert!(!root.parent().unwrap().join("outside.txt").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn write_file_creates_parents_and_overwrites() {
        let root = temp_root("write");
        let handlers = ToolHandlers::new(root.clone()).unwrap();
        handlers
            .write_file("deep/nested/file.txt", "hello")
            .unwrap();
        assert_eq!(
            std::fs::read_to_string(root.join("deep/nested/file.txt")).unwrap(),
            "hello"
        );
        handlers
            .write_file("deep/nested/file.txt", "again")
            .unwrap();
        assert_eq!(
            handlers
                .read_file("deep/nested/file.txt", None, None)
                .unwrap(),
            "again"
        );
        assert!(matches!(
            handlers.write_file("", "x"),
            Err(ToolError::InvalidArgs { .. })
        ));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn edit_file_replaces_exactly_once() {
        let (handlers, root) = handlers_with_file("edit", "code.rs", "let a = 1;\nlet b = 2;\n");
        handlers
            .edit_file("code.rs", "let a = 1;", "let a = 10;")
            .unwrap();
        assert_eq!(
            std::fs::read_to_string(root.join("code.rs")).unwrap(),
            "let a = 10;\nlet b = 2;\n"
        );
        // Absent find text and duplicated find text both fail and
        // leave the file untouched.
        assert!(matches!(
            handlers.edit_file("code.rs", "nope", "x"),
            Err(ToolError::InvalidArgs { .. })
        ));
        handlers.write_file("dup.txt", "same\nsame\n").unwrap();
        assert!(matches!(
            handlers.edit_file("dup.txt", "same", "other"),
            Err(ToolError::InvalidArgs { .. })
        ));
        assert_eq!(
            std::fs::read_to_string(root.join("dup.txt")).unwrap(),
            "same\nsame\n"
        );
        assert!(matches!(
            handlers.edit_file("missing.rs", "a", "b"),
            Err(ToolError::NotFound { .. })
        ));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn recorded_writes_keep_the_committed_pair_and_skip_noops() {
        let root = temp_root("recorded-writes");
        let handlers = ToolHandlers::new(root.clone()).unwrap();
        let created = handlers.write_file_recorded("code.rs", "one".to_owned()).unwrap().unwrap();
        assert_eq!(created.path, Path::new("code.rs"));
        assert_eq!(created.before, None);
        assert_eq!(created.after, "one");
        assert!(handlers.write_file_recorded("code.rs", "one".to_owned()).unwrap().is_none());
        let edited = handlers.edit_file_recorded("code.rs", "one", "two").unwrap().unwrap();
        std::fs::write(root.join("code.rs"), "independent write").unwrap();
        assert_eq!(edited.before.as_deref(), Some("one"));
        assert_eq!(edited.after, "two");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn edit_file_accepts_model_line_endings_for_crlf_sources() {
        let (handlers, root) = handlers_with_file("edit-crlf", "code.rs", "one\r\ntwo\r\nthree\r\n");
        handlers.edit_file("code.rs", "one\ntwo", "edited\nsecond").unwrap();
        assert_eq!(
            std::fs::read_to_string(root.join("code.rs")).unwrap(),
            "edited\r\nsecond\r\nthree\r\n"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn grep_tool_finds_substring_matches_capped() {
        let (handlers, root) =
            handlers_with_file("grep", "src/main.rs", "fn needle() {}\nfn other() {}\n");
        handlers
            .write_file("src/lib.rs", "let x = needle;\n")
            .unwrap();
        let matches = handlers.grep_tool("needle").unwrap();
        assert_eq!(matches.len(), 2);
        assert_eq!(matches[0].path, PathBuf::from("src/lib.rs"));
        assert_eq!(matches[0].line_no, 1);
        assert_eq!(matches[0].line, "let x = needle;");
        assert_eq!(matches[1].path, PathBuf::from("src/main.rs"));
        assert!(handlers.grep_tool("absent-text").unwrap().is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn glob_tool_lists_by_name_substring() {
        let (handlers, root) = handlers_with_file("glob", "src/main.rs", "");
        handlers.write_file("src/lib.rs", "").unwrap();
        handlers.write_file("notes.txt", "").unwrap();
        let rs = handlers.glob_tool(".rs").unwrap();
        assert_eq!(
            rs,
            vec![PathBuf::from("src/lib.rs"), PathBuf::from("src/main.rs")]
        );
        assert_eq!(
            handlers.glob_tool("notes").unwrap(),
            vec![PathBuf::from("notes.txt")]
        );
        assert_eq!(handlers.glob_tool("").unwrap().len(), 3);
        let _ = std::fs::remove_dir_all(&root);
    }
}
