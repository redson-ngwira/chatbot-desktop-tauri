//! Pure unified-diff application on in-memory text.
//!
//! This crate is the edit-tool primitive: it never touches the
//! filesystem. Callers supply the target file's current content and a
//! unified diff, and receive the patched content (or a typed error).
//!
//! Two application styles are offered:
//!
//! * [`apply_unified_diff`] applies a standard unified diff
//!   (`---`/`+++` file headers plus `@@ -a[,n] +b[,n] @@` hunks) with
//!   **exact** context matching at the stated line offset. There is
//!   deliberately **no fuzz** / offset searching: if the context or
//!   removed lines do not match the content at the stated position,
//!   application fails with [`PatchError::ContextMismatch`]. Newline
//!   handling is LF-based; the `\ No newline at end of file` marker is
//!   treated as a line flag and preserves a missing trailing newline
//!   when it marks the final line.
//! * [`apply_search_replace`] mirrors agent edit-tooling semantics:
//!   the `find` text must occur **exactly once** in the content.
//!
//! Multi-file patches are rejected ([`PatchError::MultipleFiles`])
//! unless every file section names the same file, in which case their
//! hunks apply sequentially to the single target content.

mod diff;

pub use diff::apply_unified_diff;

/// Errors returned while parsing or applying a patch, or while doing
/// a search-and-replace edit.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum PatchError {
    /// Two or more possible starts, including overlapping matches.
    #[error("Ambiguous replacement. Include more context.")]
    AmbiguousEdit,
    /// The patch was empty, or contained file headers but no hunks.
    #[error("empty patch: no hunks to apply")]
    EmptyPatch,
    /// The patch `find` text was empty.
    #[error("empty find string")]
    EmptyFind,
    /// Search-and-replace: the `find` text did not occur in the content.
    #[error("find string not found")]
    NotFound,
    /// The patch named more than one distinct target file.
    #[error("patch contains multiple files: {first} and {second}")]
    MultipleFiles {
        /// Normalized path of the first file section.
        first: String,
        /// Normalized path of the conflicting later file section.
        second: String,
    },
    /// Search-and-replace: the `find` text occurred more than once.
    #[error("find string occurs {count} times, expected exactly once")]
    MultipleOccurrences {
        /// Number of (non-overlapping) occurrences found.
        count: usize,
    },
    /// A context or removed line did not match the content at the
    /// stated position. Matching is exact; there is no fuzz.
    #[error(
        "context mismatch in hunk {hunk} at original line {line}: expected {expected:?}, found {found:?}"
    )]
    ContextMismatch {
        /// 0-based index of the hunk within the patch.
        hunk: usize,
        /// 1-based line number in the original content.
        line: usize,
        /// Line text the patch expected at that position.
        expected: String,
        /// Line text actually present, or `None` at end of file.
        found: Option<String>,
    },
    /// A hunk addressed a position outside the content (or out of
    /// order / overlapping a previous hunk, or its `+start` did not
    /// agree with its `-start` plus the accumulated drift).
    #[error("hunk {hunk} at original line {line} is out of range")]
    HunkOutOfRange {
        /// 0-based index of the hunk within the patch.
        hunk: usize,
        /// 1-based `-start` line named by the offending hunk header.
        line: usize,
    },
    /// The patch text itself was not well-formed unified diff.
    #[error("malformed patch: {detail}")]
    MalformedPatch {
        /// Human-readable description of the parse failure.
        detail: String,
    },
}

/// Replace the single occurrence of `find` in `content` with `replace`.
///
/// `find` must be non-empty and occur exactly once (non-overlapping
/// occurrences are counted):
///
/// * empty `find` → [`PatchError::EmptyFind`]
/// * zero occurrences → [`PatchError::NotFound`]
/// * more than one occurrence → [`PatchError::MultipleOccurrences`]
pub fn apply_search_replace(
    content: &str,
    find: &str,
    replace: &str,
) -> Result<String, PatchError> {
    if find.is_empty() {
        return Err(PatchError::EmptyFind);
    }
    let count = content.matches(find).count();
    match count {
        0 => Err(PatchError::NotFound),
        1 => Ok(content.replacen(find, replace, 1).to_owned()),
        count => Err(PatchError::MultipleOccurrences { count }),
    }
}

pub mod line_diff;
pub mod review;
pub use diff::apply_review_patch;

fn crlf_only(text: &str) -> bool {
    text.contains("\r\n")
        && text
            .match_indices('\n')
            .all(|(index, _)| index > 0 && text.as_bytes()[index - 1] == b'\r')
}

/// Exact replacement for agent tools. On exclusively CRLF files, accept the
/// LF form sent by models. Mixed line endings always require exact bytes.
pub fn edit_text(content: &str, old: &str, new: &str) -> Result<String, PatchError> {
    if old.is_empty() {
        return Err(PatchError::EmptyFind);
    }
    let eol = |s: &str| s.replace("\r\n", "\n").replace('\n', "\r\n");
    let (old_windows, new_windows);
    let (old, new) = if crlf_only(content) {
        old_windows = eol(old);
        new_windows = eol(new);
        (old_windows.as_str(), new_windows.as_str())
    } else {
        (old, new)
    };
    let first = content.find(old).ok_or(PatchError::NotFound)?;
    if content.rfind(old) != Some(first) {
        // Non-overlapping matches undercount repeated prefixes ("aa" in
        // "aaa"). Two positions suffice to disqualify the edit.
        return Err(PatchError::AmbiguousEdit);
    }
    let mut result = String::with_capacity(content.len() - old.len() + new.len());
    result.push_str(&content[..first]);
    result.push_str(new);
    result.push_str(&content[first + old.len()..]);
    Ok(result)
}
