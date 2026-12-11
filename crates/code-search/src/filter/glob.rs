//! Glob pattern validation/tokenizing/matching for include filters.

use std::ffi::OsStr;
use std::path::{Component, Path};

use super::{IncludeFilterError, MAX_INCLUDE_PATTERN_CHARS};

pub(super) fn validate_pattern(pattern: &str) -> Result<(), IncludeFilterError> {
    if pattern.trim().is_empty() {
        return Err(IncludeFilterError::EmptyPattern);
    }
    let chars = pattern.chars().count();
    if chars > MAX_INCLUDE_PATTERN_CHARS {
        return Err(IncludeFilterError::PatternTooLong {
            chars,
            max: MAX_INCLUDE_PATTERN_CHARS,
        });
    }
    let invalid = |reason: &'static str| IncludeFilterError::InvalidPattern {
        pattern: pattern.to_owned(),
        reason,
    };
    if pattern.contains('\0') || pattern.contains('\n') || pattern.contains('\r') {
        return Err(invalid("control characters are not allowed"));
    }
    if pattern.contains('\\') {
        return Err(invalid("backslash is not a separator; use '/'"));
    }
    if pattern.starts_with('/') {
        return Err(invalid("pattern must be project-relative"));
    }
    if pattern.split('/').any(|part| part == "..") {
        return Err(invalid("'..' segments are not allowed"));
    }
    Ok(())
}

/// Search-side exclusion for one path component: the core predicate
/// (single call site) plus the stricter hidden-name rule above.
pub fn is_excluded_name(name: &OsStr) -> bool {
    // Single call site for the code-core predicate — do not duplicate
    // its generated/credential lists here (spec §0 reversal).
    if redchats_code_core::excluded::is_excluded_name(name) {
        return true;
    }
    let text = name.to_string_lossy();
    text.len() > 1 && text.starts_with('.')
}

/// Any excluded or non-`Normal` component excludes the whole path.
pub fn is_excluded_path(path: &Path) -> bool {
    path.components().any(|component| match component {
        Component::Normal(name) => is_excluded_name(name),
        _ => true,
    })
}

/// POSIX rendering of all-`Normal` UTF-8 components, else `None` —
/// non-UTF-8 names are never lossily rendered into results.
pub(crate) fn relative_posix(relative: &Path) -> Option<String> {
    let mut parts = Vec::new();
    for component in relative.components() {
        match component {
            Component::Normal(name) => parts.push(name.to_str()?),
            _ => return None,
        }
    }
    Some(parts.join("/"))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum GlobToken {
    Literal(char),
    Question,
    /// Bool is `cross_slash`: true for `**`, false for a single `*`.
    Star(bool),
}

pub(super) fn tokenize(pattern: &str) -> Vec<GlobToken> {
    let mut tokens = Vec::new();
    let mut chars = pattern.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '*' => {
                let mut run = 1usize;
                while chars.peek() == Some(&'*') {
                    chars.next();
                    run += 1;
                }
                tokens.push(GlobToken::Star(run >= 2));
            }
            '?' => tokens.push(GlobToken::Question),
            other => tokens.push(GlobToken::Literal(other)),
        }
    }
    tokens
}

/// Dynamic-programming glob match (bounded by the pattern/path caps),
/// so adversarial star runs cannot blow up exponentially.
pub(super) fn glob_match(pattern: &str, text: &str) -> bool {
    let tokens = tokenize(pattern);
    let chars: Vec<char> = text.chars().collect();
    let mut dp = vec![vec![false; chars.len() + 1]; tokens.len() + 1];
    dp[0][0] = true;
    for (i, token) in tokens.iter().enumerate() {
        for j in 0..=chars.len() {
            dp[i + 1][j] = match token {
                GlobToken::Literal(c) => j > 0 && dp[i][j - 1] && chars[j - 1] == *c,
                GlobToken::Question => j > 0 && dp[i][j - 1] && chars[j - 1] != '/',
                GlobToken::Star(cross) => {
                    dp[i][j] || (j > 0 && dp[i + 1][j - 1] && (*cross || chars[j - 1] != '/'))
                }
            };
        }
    }
    dp[tokens.len()][chars.len()]
}
