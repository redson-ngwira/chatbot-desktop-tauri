//! Content search (`grep`) over the files found by the walk in
//! [`crate::paths`] (same skip rules: `target`/`node_modules`/
//! hidden entries pruned, symlinks not followed).
//!
//! Semantics:
//!
//! - [`GrepMode::Substring`] is a case-sensitive literal substring
//!   search (regex metacharacters are ordinary characters).
//!   [`GrepMode::Regex`] uses the `regex` crate; an invalid pattern
//!   is [`FileSearchError::InvalidRegex`], never a literal fallback.
//! - At most one match per line (the first). `line` in a
//!   [`GrepMatch`] is the whole matching line without its line
//!   terminator (`str::lines` also strips a trailing `\r`).
//! - An empty query matches every line (`""` is a substring of, and
//!   a valid regex matching, every line).
//! - Files larger than [`MAX_FILE_BYTES`] (1 MiB, checked by
//!   metadata before reading) are skipped entirely.
//! - Files whose first [`BINARY_SNIFF_BYTES`] (8 KiB) contain a NUL
//!   byte are treated as binary and skipped.
//! - Remaining files are decoded lossily as UTF-8
//!   (`String::from_utf8_lossy`); invalid sequences become U+FFFD
//!   rather than aborting the search.
//! - A file that cannot be read aborts the search with
//!   [`FileSearchError::Io`] carrying the path attempted (fail-fast).
//!
//! Results are produced in (relative path, line number) order —
//! the walk is sorted and lines are scanned top-to-bottom — and
//! truncated at `max_matches`, making a capped result the
//! deterministic sorted prefix. `max_matches == 0` returns an
//! empty vec after the root (and, in regex mode, the pattern) has
//! been validated.

use crate::error::{FileSearchError, Result};
use crate::paths::collect_relative_files;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

/// Files larger than this (1 MiB) are skipped by [`grep`].
pub const MAX_FILE_BYTES: u64 = 1024 * 1024;

/// Number of leading bytes sniffed for a NUL byte when deciding
/// whether a file is binary-ish (8 KiB).
pub const BINARY_SNIFF_BYTES: usize = 8 * 1024;

/// Default match cap for callers that pass
/// [`DEFAULT_MAX_MATCHES`] explicitly rather than sizing their own.
pub const DEFAULT_MAX_MATCHES: usize = 1_000;

/// How a query is matched against each line.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum GrepMode {
    /// Case-sensitive literal substring (the default).
    #[default]
    Substring,
    /// A `regex` pattern.
    Regex,
}

/// One matching line in one file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GrepMatch {
    /// Path of the file, relative to the search root.
    pub path: PathBuf,
    /// 1-based line number of the match.
    pub line_no: usize,
    /// The whole matching line, without its line terminator.
    pub line: String,
}

/// Search the contents of every walked file under `root` for
/// `query`; see the module docs for mode semantics and caps.
/// Returns at most `max_matches` matches, sorted by
/// (relative path, line number).
pub fn grep(
    root: &Path,
    query: &str,
    mode: GrepMode,
    max_matches: usize,
) -> Result<Vec<GrepMatch>> {
    grep_filtered(root, query, mode, max_matches, |_| true)
}

/// Search only paths accepted by the caller, before reading file contents.
pub fn grep_filtered(
    root: &Path,
    query: &str,
    mode: GrepMode,
    max_matches: usize,
    include: impl Fn(&Path) -> bool,
) -> Result<Vec<GrepMatch>> {
    let files = collect_relative_files(root)?;
    let regex = match mode {
        GrepMode::Regex => {
            Some(
                regex::Regex::new(query).map_err(|source| FileSearchError::InvalidRegex {
                    pattern: query.to_owned(),
                    source,
                })?,
            )
        }
        GrepMode::Substring => None,
    };
    if max_matches == 0 {
        return Ok(Vec::new());
    }
    let mut matches = Vec::new();
    'files: for relative in &files {
        if !include(relative) {
            continue;
        }
        let absolute = root.join(relative);
        let len = fs::metadata(&absolute).map_err(|source| FileSearchError::Io {
            path: absolute.clone(),
            source,
        })?;
        if len.len() > MAX_FILE_BYTES {
            continue;
        }
        let bytes = fs::read(&absolute).map_err(|source| FileSearchError::Io {
            path: absolute.clone(),
            source,
        })?;
        let sniff_len = bytes.len().min(BINARY_SNIFF_BYTES);
        if bytes[..sniff_len].contains(&0) {
            continue;
        }
        let text = String::from_utf8_lossy(&bytes);
        for (index, line) in text.lines().enumerate() {
            let matched = match &regex {
                Some(regex) => regex.is_match(line),
                None => line.contains(query),
            };
            if matched {
                matches.push(GrepMatch {
                    path: relative.clone(),
                    line_no: index + 1,
                    line: line.to_owned(),
                });
                if matches.len() >= max_matches {
                    break 'files;
                }
            }
        }
    }
    Ok(matches)
}

/// Convenience wrapper: [`grep`] in [`GrepMode::Substring`].
pub fn grep_substring(root: &Path, query: &str, max_matches: usize) -> Result<Vec<GrepMatch>> {
    grep(root, query, GrepMode::Substring, max_matches)
}

/// Convenience wrapper: [`grep`] in [`GrepMode::Regex`].
pub fn grep_regex(root: &Path, pattern: &str, max_matches: usize) -> Result<Vec<GrepMatch>> {
    grep(root, pattern, GrepMode::Regex, max_matches)
}
