//! Include/exclude filtering over the `code-core` predicate (RP-S1,
//! SE-06, SE-08). Two tiers, stated so "not found" is never misread
//! as "absent from disk": (1) the core tier — generated/vendored
//! trees, credential names/extensions — is **not reimplemented**; it
//! comes from `redchats_code_core::excluded::is_excluded_name`, the
//! single call site here (§0 reversal; code-core solely owns the list);
//! (2) the search tier is stricter on hidden paths: any `.`-component
//! (len > 1) is excluded, including dot names core allows (`.github`,
//! `.gitignore`, `.env.example`) — openable yet never searched. The
//! walker also prunes hidden entries; this predicate re-checks all
//! candidates and overlay keys regardless of walker settings.

use std::collections::{BTreeMap, BTreeSet};
use std::ffi::OsStr;
use std::fmt;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::time::Instant;

pub const MAX_INCLUDE_PATTERN_CHARS: usize = 256;
pub const MAX_INCLUDE_PATTERNS: usize = 32;
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum IncludeFilterError {
    EmptyPattern,
    TooManyPatterns {
        count: usize,
        max: usize,
    },
    PatternTooLong {
        chars: usize,
        max: usize,
    },
    InvalidPattern {
        pattern: String,
        reason: &'static str,
    },
}

impl fmt::Display for IncludeFilterError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::EmptyPattern => write!(f, "include pattern is empty"),
            Self::TooManyPatterns { count, max } => write!(f, "too many patterns: {count}>{max}"),
            Self::PatternTooLong { chars, max } => write!(f, "pattern too long: {chars}>{max}"),
            Self::InvalidPattern { pattern, reason } => {
                write!(f, "invalid pattern {pattern:?}: {reason}")
            }
        }
    }
}

impl std::error::Error for IncludeFilterError {}

/// Additive include filter (SE-06); empty matches everything.
/// Patterns with `/` match the project-relative POSIX path, patterns
/// without match the file name. `*` = run except `/`, `**` = any run,
/// `?` = one char except `/`; all else literal. No index is implied.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct IncludeFilter {
    patterns: Vec<String>,
}

impl IncludeFilter {
    /// Build a filter from patterns; an empty slice allows everything.
    pub fn new(patterns: &[&str]) -> Result<Self, IncludeFilterError> {
        if patterns.len() > MAX_INCLUDE_PATTERNS {
            return Err(IncludeFilterError::TooManyPatterns {
                count: patterns.len(),
                max: MAX_INCLUDE_PATTERNS,
            });
        }
        let validated = patterns
            .iter()
            .map(|pattern| validate_pattern(pattern).map(|()| (*pattern).to_owned()))
            .collect::<Result<Vec<_>, _>>()?;
        Ok(Self {
            patterns: validated,
        })
    }

    pub fn allow_all() -> Self {
        Self::default()
    }

    pub fn is_allow_all(&self) -> bool {
        self.patterns.is_empty()
    }

    pub fn patterns(&self) -> &[String] {
        &self.patterns
    }

    /// True when `relative` (a project-relative path) passes the filter.
    pub fn matches(&self, relative: &Path) -> bool {
        if self.patterns.is_empty() {
            return true;
        }
        let Some(posix) = relative_posix(relative) else {
            return false;
        };
        let name = relative
            .file_name()
            .and_then(OsStr::to_str)
            .unwrap_or_default();
        self.patterns.iter().any(|pattern| {
            if pattern.contains('/') {
                glob_match(pattern, &posix)
            } else {
                glob_match(pattern, name)
            }
        })
    }
}

fn validate_pattern(pattern: &str) -> Result<(), IncludeFilterError> {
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

fn tokenize(pattern: &str) -> Vec<GlobToken> {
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
fn glob_match(pattern: &str, text: &str) -> bool {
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

/// Why a result set is incomplete (SE-02; host maps these strings).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum LimitReason {
    EntryCap,
    TotalBytesCap,
    FileBytesCap,
    PerFileCap,
    RetainedPage,
    Timeout,
    PartialFiles,
}

pub struct WalkedFile {
    pub(crate) relative: PathBuf,
    pub(crate) absolute: PathBuf,
    pub(crate) posix: String,
}

pub(crate) struct WalkResult {
    pub(crate) files: Vec<WalkedFile>,
    pub(crate) reasons: BTreeSet<LimitReason>,
}

/// Bounded ignore-aware walk (RP-S1): `.ignore`/`.gitignore`/local
/// exclude even outside git (`require_git(false)`), no global/parent
/// ignores, no link following, depth ≤ core `MAX_DEPTH`, canonical
/// containment required. The entry cap counts here (bounds walk
/// work); the include filter separately bounds files read (SE-06).
pub(crate) fn collect_candidates(
    canonical_root: &Path,
    cancel: &AtomicBool,
    deadline: Instant,
    max_entries: usize,
) -> Result<WalkResult, crate::search::SearchError> {
    let mut files = Vec::new();
    let reasons = walk_candidates(canonical_root, cancel, deadline, max_entries, |file| {
        files.push(file);
        Ok(false)
    })?;
    Ok(WalkResult { files, reasons })
}

/// Visit each candidate during the walk. Returning true stops traversal.
pub(crate) fn walk_candidates(
    canonical_root: &Path,
    cancel: &AtomicBool,
    deadline: Instant,
    max_entries: usize,
    mut visit: impl FnMut(WalkedFile) -> Result<bool, crate::search::SearchError>,
) -> Result<BTreeSet<LimitReason>, crate::search::SearchError> {
    let max_depth = redchats_code_core::MAX_DEPTH;
    let mut builder = ignore::WalkBuilder::new(canonical_root);
    builder
        .hidden(true)
        .git_ignore(true)
        .git_global(false)
        .git_exclude(true)
        .ignore(true)
        .parents(false)
        .require_git(false)
        .follow_links(false)
        .max_depth(Some(max_depth))
        .sort_by_file_path(|a, b| a.cmp(b))
        .filter_entry(move |entry| {
            entry.depth() == 0
                || (entry.depth() <= max_depth && !is_excluded_name(entry.file_name()))
        });
    let mut visited = 0;
    let mut reasons = BTreeSet::new();
    for entry in builder.build() {
        crate::search::check_cancel(cancel)?;
        if Instant::now() >= deadline {
            reasons.insert(LimitReason::Timeout);
            break;
        }
        let Ok(entry) = entry else { continue };
        let Some(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_symlink() || !file_type.is_file() {
            continue;
        }
        let Ok(relative) = entry.path().strip_prefix(canonical_root) else {
            continue;
        };
        if relative.components().count() > max_depth || is_excluded_path(relative) {
            continue;
        }
        let Some(posix) = relative_posix(relative) else {
            continue;
        };
        let Ok(canonical) = entry.path().canonicalize() else {
            continue;
        };
        if !canonical.starts_with(canonical_root) {
            continue;
        }
        if visited >= max_entries {
            reasons.insert(LimitReason::EntryCap);
            break;
        }
        visited += 1;
        if visit(WalkedFile {
            relative: relative.to_path_buf(),
            absolute: canonical,
            posix,
        })? {
            break;
        }
    }
    Ok(reasons)
}

/// One admitted proposed-content overlay entry.
pub(crate) struct OverlayEntry {
    pub(crate) relative: PathBuf,
    pub(crate) posix: String,
    pub(crate) content: String,
}

/// Traversal/non-UTF-8/oversize overlay keys fail closed; excluded
/// (search-tier) proposal paths are simply never searched.
pub(crate) fn prepare_overlay(
    overlay: &BTreeMap<PathBuf, String>,
) -> Result<Vec<OverlayEntry>, crate::search::SearchError> {
    let mut entries = Vec::new();
    for (key, content) in overlay {
        let invalid = || crate::search::SearchError::InvalidOverlayPath {
            path: key.to_string_lossy().into_owned(),
        };
        if key.as_os_str().is_empty()
            || key.is_absolute()
            || key.components().any(|c| !matches!(c, Component::Normal(_)))
        {
            return Err(invalid());
        }
        let posix = relative_posix(key).ok_or_else(invalid)?;
        if posix.split('/').count() > redchats_code_core::MAX_DEPTH
            || posix.len() > redchats_code_core::MAX_PATH_BYTES
        {
            return Err(invalid());
        }
        if is_excluded_path(key) {
            continue;
        }
        entries.push(OverlayEntry {
            relative: key.clone(),
            posix,
            content: content.clone(),
        });
    }
    Ok(entries)
}

const RETAINED_OVERHEAD_BYTES: usize = 32;

fn retained_cost(hit: &crate::search::SearchMatch) -> usize {
    hit.path.len() + hit.excerpt.len() + RETAINED_OVERHEAD_BYTES
}

/// Retention pass (SE-03): round-robin selection across top-level
/// directories, presented in collection order; byte budget trims tail.
pub(crate) fn retain_page(
    stored: Vec<crate::search::SearchMatch>,
    limits: &crate::search::SearchLimits,
    reasons: &mut BTreeSet<LimitReason>,
) -> Vec<crate::search::SearchMatch> {
    if stored.is_empty() {
        return Vec::new();
    }
    if limits.max_retained_matches == 0 || limits.max_retained_bytes == 0 {
        reasons.insert(LimitReason::RetainedPage);
        return Vec::new();
    }
    let mut groups: BTreeMap<&str, Vec<usize>> = BTreeMap::new();
    for (index, hit) in stored.iter().enumerate() {
        groups
            .entry(hit.path.split('/').next().unwrap_or(&hit.path))
            .or_default()
            .push(index);
    }
    let mut pointers: BTreeMap<&str, usize> = BTreeMap::new();
    let mut selected: Vec<usize> = Vec::new();
    'rounds: loop {
        let mut progressed = false;
        for (group, indices) in &groups {
            if selected.len() >= limits.max_retained_matches {
                break 'rounds;
            }
            let pointer = pointers.entry(*group).or_default();
            if *pointer < indices.len() {
                selected.push(indices[*pointer]);
                *pointer += 1;
                progressed = true;
            }
        }
        if !progressed {
            break;
        }
    }
    selected.sort_unstable();
    let mut bytes: usize = selected
        .iter()
        .map(|index| retained_cost(&stored[*index]))
        .sum();
    while bytes > limits.max_retained_bytes {
        let Some(index) = selected.pop() else { break };
        bytes -= retained_cost(&stored[index]);
    }
    if selected.len() < stored.len() {
        reasons.insert(LimitReason::RetainedPage);
    }
    let keep: BTreeSet<usize> = selected.into_iter().collect();
    stored
        .into_iter()
        .enumerate()
        .filter(|(index, _)| keep.contains(index))
        .map(|(_, hit)| hit)
        .collect()
}

/// Path-finder rank: exact name > prefix > name-contains > path.
pub(crate) fn find_rank(posix: &str, query_lower: &str) -> Option<u8> {
    let name = posix.rsplit('/').next().unwrap_or(posix).to_lowercase();
    if name == query_lower {
        Some(0)
    } else if name.starts_with(query_lower) {
        Some(1)
    } else if name.contains(query_lower) {
        Some(2)
    } else if posix.to_lowercase().contains(query_lower) {
        Some(3)
    } else {
        None
    }
}
