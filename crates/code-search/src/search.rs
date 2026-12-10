//! Content search, collection/retention split, and ranked path
//! finding (RP-S1…S4, SE-01…09; modes RP-U19/U20/U21 in F22).
//! Published literal semantics (SE-04): case-sensitive literal
//! substring — regex metacharacters are ordinary characters; one
//! hit per matching line, excerpts capped at [`MAX_EXCERPT_CHARS`].
//! Regex mode (SE-10/RP-U20) is explicit opt-in only, in-process
//! linear-time (`regex` crate, pattern ≤512 chars, compiled-size
//! and DFA-cache bounds 1 MiB each — Context7 `RegexBuilder`
//! consulted); an invalid pattern is the named
//! [`SearchError::InvalidRegexPattern`], never a literal fallback.
//! Structural mode (SE-11/RP-U21) runs the one pinned bash grammar
//! ([`crate::ast::STRUCTURAL_GRAMMAR`]); unsupported shapes are
//! named errors. BM25 mode (`Bm25`) is served by
//! [`crate::bm25::ranked_find`], not this stateless scan — `find`
//! rejects it with a named error rather than faking a ranking.
//! Collection (overlay first, sorted disk, entry/byte/time caps)
//! is separate from round-robin retention (SE-03) in
//! [`crate::filter`]; `omitted_count` counts every match beyond
//! the retained page, partial files are listed distinctly
//! (SE-02), and cancellation discards everything (SE-05).

use crate::ast::StructuralTemplate;
use crate::filter::{
    IncludeFilter, LimitReason, find_rank, prepare_overlay, retain_page,
    walk_candidates,
};
use crate::scan::{Collector, Matcher};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

pub const MAX_ENTRIES: usize = 64_000;
pub const MAX_TOTAL_BYTES: u64 = 192 * 1024 * 1024;
pub const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;
pub const MAX_SEARCH_DURATION: Duration = Duration::from_secs(10);
pub const FIND_PATHS_DURATION: Duration = Duration::from_secs(5);
pub const MAX_LITERAL_QUERY_CHARS: usize = 512;
/// Regex pattern bound (SE-10/RP-U20).
pub const MAX_REGEX_PATTERN_CHARS: usize = 512;
/// Compiled-regex size bound (`RegexBuilder::size_limit`, RP-U20).
pub const MAX_REGEX_COMPILED_BYTES: usize = 1024 * 1024;
/// Lazy-DFA cache bound (`RegexBuilder::dfa_size_limit`, RP-U20).
pub const MAX_REGEX_DFA_BYTES: usize = 1024 * 1024;
/// Named-error reason cap (regex/structural compile failures).
pub const MAX_PATTERN_ERROR_CHARS: usize = 256;
pub const MAX_EXCERPT_CHARS: usize = 280;
pub const EXCERPT_CONTEXT_CHARS: usize = 100;
pub const MAX_MATCHES_PER_FILE: usize = 25;
pub const DEFAULT_MAX_RETAINED_MATCHES: usize = 250;
pub const DEFAULT_MAX_RETAINED_BYTES: usize = 64 * 1024;
pub const MAX_FIND_PATHS_RESULTS: usize = 80;

/// Collection + retention caps; shrink fields to exercise omission.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SearchLimits {
    pub max_entries: usize,
    pub max_total_bytes: u64,
    pub max_file_bytes: u64,
    pub max_matches_per_file: usize,
    pub max_retained_matches: usize,
    pub max_retained_bytes: usize,
    pub timeout: Duration,
}

impl Default for SearchLimits {
    fn default() -> Self {
        Self {
            max_entries: MAX_ENTRIES,
            max_total_bytes: MAX_TOTAL_BYTES,
            max_file_bytes: MAX_FILE_BYTES,
            max_matches_per_file: MAX_MATCHES_PER_FILE,
            max_retained_matches: DEFAULT_MAX_RETAINED_MATCHES,
            max_retained_bytes: DEFAULT_MAX_RETAINED_BYTES,
            timeout: MAX_SEARCH_DURATION,
        }
    }
}

/// Search mode. `Literal` is the default and stays byte-identical
/// (SE-04/B5). `Regex` (RP-U20) and `Structural` (RP-U21) are
/// opt-in with identical gates/caps. `Bm25` (RP-U19) is served by
/// [`crate::bm25::ranked_find`]; [`find`] rejects it by name.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum SearchMode {
    #[default]
    Literal,
    Regex,
    Structural,
    Bm25,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SearchMatch {
    pub path: String,
    pub line: usize,
    pub column: usize,
    pub excerpt: String,
    pub proposed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SearchOutcome {
    pub generation: u64,
    pub matches: Vec<SearchMatch>,
    pub omitted_count: usize,
    pub total_matches: usize,
    pub limited: bool,
    pub limit_reasons: Vec<LimitReason>,
    pub partial_files: Vec<String>,
    /// Ranked-mode index freshness (`None` off the BM25 path).
    pub index_state: Option<crate::index::IndexState>,
}

/// Disk-only ranked paths (SE-09): no `proposed` field exists.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FindPathsOutcome {
    pub generation: u64,
    pub paths: Vec<String>,
    pub omitted_count: usize,
    pub limited: bool,
    pub limit_reasons: Vec<LimitReason>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SearchError {
    Cancelled,
    EmptyQuery,
    QueryTooLong {
        chars: usize,
        max: usize,
    },
    InvalidQuery {
        reason: &'static str,
    },
    RegexPatternTooLong {
        chars: usize,
        max: usize,
    },
    /// RP-U20 named invalid-pattern state (never literal fallback).
    InvalidRegexPattern {
        reason: String,
    },
    StructuralPatternTooLong {
        chars: usize,
        max: usize,
    },
    /// RP-U21 named structural-pattern state.
    InvalidStructuralPattern {
        reason: String,
    },
    /// `find` was handed BM25 mode; the ranked entry owns it.
    Bm25RequiresIndex,
    /// BM25 experiment-refuted state (RP-U19 decision rule).
    RankedUnavailable,
    RootUnavailable {
        path: String,
    },
    RootNotDirectory {
        path: String,
    },
    InvalidOverlayPath {
        path: String,
    },
}

impl fmt::Display for SearchError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Cancelled => write!(f, "search cancelled"),
            Self::EmptyQuery => write!(f, "query is empty"),
            Self::QueryTooLong { chars, max } => write!(f, "query too long: {chars} > {max}"),
            Self::InvalidQuery { reason } => write!(f, "invalid query: {reason}"),
            Self::RegexPatternTooLong { chars, max } => {
                write!(f, "pattern too long: {chars}>{max}")
            }
            Self::InvalidRegexPattern { reason } => {
                write!(f, "invalid regex pattern: {reason}")
            }
            Self::StructuralPatternTooLong { chars, max } => {
                write!(f, "structural pattern too long: {chars}>{max}")
            }
            Self::InvalidStructuralPattern { reason } => {
                write!(f, "invalid structural pattern: {reason}")
            }
            Self::Bm25RequiresIndex => {
                write!(f, "bm25 mode requires the local ranked index entry point")
            }
            Self::RankedUnavailable => {
                write!(
                    f,
                    "bm25 ranking unavailable (experiment did not prove the occasion)"
                )
            }
            Self::RootUnavailable { path } => write!(f, "root unavailable: {path}"),
            Self::RootNotDirectory { path } => write!(f, "root is not a directory: {path}"),
            Self::InvalidOverlayPath { path } => write!(f, "invalid overlay path: {path}"),
        }
    }
}

impl std::error::Error for SearchError {}

#[derive(Clone, Copy)]
pub struct SearchRequest<'a> {
    pub root: &'a Path,
    pub query: &'a str,
    pub mode: SearchMode,
    pub overlay: &'a BTreeMap<PathBuf, String>,
    pub include: &'a IncludeFilter,
    pub limits: &'a SearchLimits,
    pub cancel: &'a AtomicBool,
    pub generation: u64,
}

#[derive(Clone, Copy)]
pub struct FindPathsRequest<'a> {
    pub root: &'a Path,
    pub query: &'a str,
    pub include: &'a IncludeFilter,
    pub limits: &'a SearchLimits,
    pub cancel: &'a AtomicBool,
    pub generation: u64,
}

pub(crate) fn check_cancel(cancel: &AtomicBool) -> Result<(), SearchError> {
    if cancel.load(Ordering::Relaxed) {
        Err(SearchError::Cancelled)
    } else {
        Ok(())
    }
}

fn validate_literal(query: &str) -> Result<(), SearchError> {
    if query.is_empty() {
        return Err(SearchError::EmptyQuery);
    }
    let chars = query.chars().count();
    if chars > MAX_LITERAL_QUERY_CHARS {
        return Err(SearchError::QueryTooLong {
            chars,
            max: MAX_LITERAL_QUERY_CHARS,
        });
    }
    if query.contains(['\n', '\r']) {
        return Err(SearchError::InvalidQuery {
            reason: "line breaks cannot match within a line",
        });
    }
    Ok(())
}

fn bounded_reason(message: String) -> String {
    message.chars().take(MAX_PATTERN_ERROR_CHARS).collect()
}

/// RP-U20 compile: pattern ≤512 chars, 1 MiB compiled-size and
/// 1 MiB DFA-cache bounds, linear-time engine (no backtracking
/// blow-up is expressible). Every failure is the named
/// [`SearchError::InvalidRegexPattern`] (oversize compiles included).
fn compile_regex(pattern: &str) -> Result<regex::Regex, SearchError> {
    if pattern.is_empty() {
        return Err(SearchError::EmptyQuery);
    }
    let chars = pattern.chars().count();
    if chars > MAX_REGEX_PATTERN_CHARS {
        return Err(SearchError::RegexPatternTooLong {
            chars,
            max: MAX_REGEX_PATTERN_CHARS,
        });
    }
    if pattern.contains(['\n', '\r']) {
        return Err(SearchError::InvalidQuery {
            reason: "line breaks cannot match within a line",
        });
    }
    regex::RegexBuilder::new(pattern)
        .size_limit(MAX_REGEX_COMPILED_BYTES)
        .dfa_size_limit(MAX_REGEX_DFA_BYTES)
        .build()
        .map_err(|e| SearchError::InvalidRegexPattern {
            reason: bounded_reason(e.to_string()),
        })
}

fn canonical_root(root: &Path) -> Result<PathBuf, SearchError> {
    let shown = root.to_string_lossy().into_owned();
    let canonical = root
        .canonicalize()
        .map_err(|_| SearchError::RootUnavailable {
            path: shown.clone(),
        })?;
    if !canonical.is_dir() {
        return Err(SearchError::RootNotDirectory { path: shown });
    }
    Ok(canonical)
}

/// Content search over overlay-first sources (see module docs).
/// Modes `Literal`/`Regex`/`Structural` share collection,
/// exclusion, containment, caps, and retention exactly.
pub fn find(request: &SearchRequest<'_>) -> Result<SearchOutcome, SearchError> {
    let matcher = match request.mode {
        SearchMode::Literal => {
            validate_literal(request.query)?;
            Matcher::Literal
        }
        SearchMode::Regex => Matcher::Regex(compile_regex(request.query)?),
        SearchMode::Structural => Matcher::Structural(StructuralTemplate::parse(request.query)?),
        SearchMode::Bm25 => return Err(SearchError::Bm25RequiresIndex),
    };
    check_cancel(request.cancel)?;
    let root = canonical_root(request.root)?;
    let deadline = Instant::now() + request.limits.timeout;
    let overlay = prepare_overlay(request.overlay)?;
    let shadowed: BTreeSet<String> = overlay.iter().map(|entry| entry.posix.clone()).collect();
    let mut collector = Collector {
        query: request.query,
        matcher,
        include: request.include,
        limits: request.limits,
        cancel: request.cancel,
        deadline,
        stored: Vec::new(),
        total_matches: 0,
        total_bytes: 0,
        partial_files: BTreeSet::new(),
        reasons: BTreeSet::new(),
    };
    let mut stop = false;
    for entry in &overlay {
        if collector.scan_overlay(entry)? {
            stop = true;
            break;
        }
    }
    if !stop {
        let reasons = walk_candidates(
            &root,
            request.cancel,
            deadline,
            request.limits.max_entries,
            |file| collector.scan_disk(&root, &file, &shadowed),
        )?;
        collector.reasons.extend(reasons);
    }
    check_cancel(request.cancel)?;
    let mut reasons = collector.reasons;
    let retained = retain_page(collector.stored, request.limits, &mut reasons);
    let omitted_count = collector.total_matches.saturating_sub(retained.len());
    Ok(SearchOutcome {
        generation: request.generation,
        limited: !reasons.is_empty(),
        limit_reasons: reasons.into_iter().collect(),
        matches: retained,
        omitted_count,
        total_matches: collector.total_matches,
        partial_files: collector.partial_files.into_iter().collect(),
        index_state: None,
    })
}

/// Ranked path finding over disk files only (RP-S2/SE-09): case-
/// insensitive exact > prefix > name-contains > path-contains, ties
/// by shorter path then path. No contents are read; ranking is over
/// the walked (possibly cap-bounded) prefix of a huge tree — stated.
pub fn find_paths(request: &FindPathsRequest<'_>) -> Result<FindPathsOutcome, SearchError> {
    if request.query.is_empty() {
        return Err(SearchError::EmptyQuery);
    }
    find_workspace_paths(request, MAX_FIND_PATHS_RESULTS)
}

/// List or rank paths for a workspace view. An empty query lists paths that
/// match the include filter, ordered by path.
pub fn find_workspace_paths(
    request: &FindPathsRequest<'_>,
    page_cap: usize,
) -> Result<FindPathsOutcome, SearchError> {
    if !request.query.is_empty() {
        validate_literal(request.query)?;
    }
    check_cancel(request.cancel)?;
    let root = canonical_root(request.root)?;
    let deadline = Instant::now() + request.limits.timeout;
    let query_lower = request.query.to_lowercase();
    let listing = query_lower.is_empty();
    let mut ranked: Vec<(u8, usize, String)> = Vec::new();
    let mut reasons = walk_candidates(
        &root, request.cancel, deadline, request.limits.max_entries, |file| {
            if request.include.matches(&file.relative) {
                if listing {
                    ranked.push((0, 0, file.posix));
                } else if let Some(rank) = find_rank(&file.posix, &query_lower) {
                    ranked.push((rank, file.posix.len(), file.posix));
                }
            }
            Ok(false)
        }
    )?;
    check_cancel(request.cancel)?;
    ranked.sort();
    let total_matches = ranked.len();
    let page = request
        .limits
        .max_retained_matches
        .min(page_cap);
    ranked.truncate(page);
    let paths: Vec<String> = ranked.into_iter().map(|(_, _, posix)| posix).collect();
    let omitted_count = total_matches.saturating_sub(paths.len());
    if omitted_count > 0 {
        reasons.insert(LimitReason::RetainedPage);
    }
    Ok(FindPathsOutcome {
        generation: request.generation,
        limited: !reasons.is_empty(),
        limit_reasons: reasons.into_iter().collect(),
        paths,
        omitted_count,
    })
}
