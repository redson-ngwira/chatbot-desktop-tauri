//! Literal content search, collection/retention split, and ranked
//! path finding (RP-S1…S4, SE-01…09). Published semantics (SE-04):
//! case-sensitive literal substring — regex metacharacters are
//! ordinary characters; one hit per matching line, excerpts capped
//! at [`MAX_EXCERPT_CHARS`] chars. Collection (overlay first, sorted
//! disk, entry/byte/time caps) is separate from round-robin
//! retention (SE-03) in [`crate::filter`]; `omitted_count` counts
//! every match beyond the retained page (per-file-cap excess too),
//! partial files are listed distinctly (SE-02), and cancellation
//! discards everything (SE-05; generation echoed for RP-F7).

use crate::filter::{
    IncludeFilter, LimitReason, OverlayEntry, WalkedFile, collect_candidates, find_rank,
    prepare_overlay, retain_page,
};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

pub const MAX_ENTRIES: usize = 64_000;
pub const MAX_TOTAL_BYTES: u64 = 192 * 1024 * 1024;
pub const MAX_FILE_BYTES: u64 = 4 * 1024 * 1024;
pub const MAX_SEARCH_DURATION: Duration = Duration::from_secs(10);
pub const FIND_PATHS_DURATION: Duration = Duration::from_secs(5);
pub const MAX_LITERAL_QUERY_CHARS: usize = 512;
/// Regex pattern bound (SE-10); enforced at the entry point now.
pub const MAX_REGEX_PATTERN_CHARS: usize = 512;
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

/// Search mode. `Regex` (SE-10 entry): bound enforced now, engine
/// adoption is RP-U20/F22 — always a named error, never literal fallback.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum SearchMode {
    #[default]
    Literal,
    Regex,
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
    QueryTooLong { chars: usize, max: usize },
    InvalidQuery { reason: &'static str },
    RegexPatternTooLong { chars: usize, max: usize },
    RegexUnavailable,
    RootUnavailable { path: String },
    RootNotDirectory { path: String },
    InvalidOverlayPath { path: String },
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
            Self::RegexUnavailable => write!(f, "regex search unavailable (literal only)"),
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

fn at_last_newline(bytes: &[u8]) -> &[u8] {
    bytes
        .iter()
        .rposition(|byte| *byte == b'\n')
        .map_or(&[], |index| &bytes[..index])
}

fn make_excerpt(line: &str, match_byte: usize) -> String {
    let match_char = line[..match_byte].chars().count();
    let chars: Vec<char> = line.chars().collect();
    let start = match_char.saturating_sub(EXCERPT_CONTEXT_CHARS);
    let end = (start + MAX_EXCERPT_CHARS).min(chars.len());
    let text: String = chars[start..end].iter().collect();
    text.trim().to_owned()
}

struct Collector<'a> {
    query: &'a str,
    include: &'a IncludeFilter,
    limits: &'a SearchLimits,
    cancel: &'a AtomicBool,
    deadline: Instant,
    stored: Vec<SearchMatch>,
    total_matches: usize,
    total_bytes: u64,
    partial_files: BTreeSet<String>,
    reasons: BTreeSet<LimitReason>,
}

impl Collector<'_> {
    fn check_timeout(&mut self) -> Result<bool, SearchError> {
        check_cancel(self.cancel)?;
        if Instant::now() >= self.deadline {
            self.reasons.insert(LimitReason::Timeout);
            return Ok(true);
        }
        Ok(false)
    }

    fn charge(&mut self, bytes: u64) -> bool {
        if bytes > self.limits.max_total_bytes.saturating_sub(self.total_bytes) {
            self.reasons.insert(LimitReason::TotalBytesCap);
            return false;
        }
        self.total_bytes += bytes;
        true
    }

    fn scan(&mut self, posix: &str, text: &str, proposed: bool) {
        let mut stored_here = 0usize;
        for (index, line) in text.lines().enumerate() {
            let Some(byte_pos) = line.find(self.query) else {
                continue;
            };
            self.total_matches += 1;
            if stored_here < self.limits.max_matches_per_file {
                stored_here += 1;
                self.stored.push(SearchMatch {
                    path: posix.to_owned(),
                    line: index + 1,
                    column: line[..byte_pos].chars().count() + 1,
                    excerpt: make_excerpt(line, byte_pos),
                    proposed,
                });
            } else {
                self.reasons.insert(LimitReason::PerFileCap);
            }
        }
    }

    /// True = stop all remaining collection.
    fn scan_overlay(&mut self, entry: &OverlayEntry) -> Result<bool, SearchError> {
        if self.check_timeout()? {
            return Ok(true);
        }
        if !self.include.matches(&entry.relative) {
            return Ok(false);
        }
        if !self.charge(entry.content.len() as u64) {
            return Ok(true);
        }
        let text: &str = if entry.content.len() as u64 > self.limits.max_file_bytes {
            self.reasons.insert(LimitReason::FileBytesCap);
            self.reasons.insert(LimitReason::PartialFiles);
            self.partial_files.insert(entry.posix.clone());
            std::str::from_utf8(at_last_newline(entry.content.as_bytes())).unwrap_or_default()
        } else {
            &entry.content
        };
        self.scan(&entry.posix, text, true);
        Ok(false)
    }

    /// True = stop all remaining collection.
    fn scan_disk(
        &mut self,
        file: &WalkedFile,
        shadowed: &BTreeSet<String>,
    ) -> Result<bool, SearchError> {
        if shadowed.contains(&file.posix)
            || self.check_timeout()?
            || !self.include.matches(&file.relative)
        {
            return Ok(
                self.reasons.contains(&LimitReason::Timeout) && !shadowed.contains(&file.posix)
            );
        }
        let Ok(metadata) = fs::metadata(&file.absolute) else {
            return Ok(false);
        };
        let take = metadata.len().min(self.limits.max_file_bytes);
        if !self.charge(take) {
            return Ok(true);
        }
        let Ok(handle) = fs::File::open(&file.absolute) else {
            return Ok(false);
        };
        let mut bytes = Vec::new();
        if handle.take(take).read_to_end(&mut bytes).is_err() {
            return Ok(false);
        }
        let slice: &[u8] = if metadata.len() > take {
            self.partial_files.insert(file.posix.clone());
            self.reasons.insert(LimitReason::PartialFiles);
            if metadata.len() > self.limits.max_file_bytes {
                self.reasons.insert(LimitReason::FileBytesCap);
            }
            at_last_newline(&bytes)
        } else {
            &bytes
        };
        // Binary isolation: any NUL or non-UTF-8 content skips the
        // whole source; no other file is affected.
        if slice.contains(&0) {
            return Ok(false);
        }
        let Ok(text) = std::str::from_utf8(slice) else {
            return Ok(false);
        };
        self.scan(&file.posix, text, false);
        Ok(false)
    }
}

/// Content search over overlay-first sources (see module docs).
pub fn find(request: &SearchRequest<'_>) -> Result<SearchOutcome, SearchError> {
    match request.mode {
        SearchMode::Regex => {
            let chars = request.query.chars().count();
            if chars > MAX_REGEX_PATTERN_CHARS {
                return Err(SearchError::RegexPatternTooLong {
                    chars,
                    max: MAX_REGEX_PATTERN_CHARS,
                });
            }
            return Err(SearchError::RegexUnavailable);
        }
        SearchMode::Literal => validate_literal(request.query)?,
    }
    check_cancel(request.cancel)?;
    let root = canonical_root(request.root)?;
    let deadline = Instant::now() + request.limits.timeout;
    let overlay = prepare_overlay(request.overlay)?;
    let shadowed: BTreeSet<String> = overlay.iter().map(|entry| entry.posix.clone()).collect();
    let walk = collect_candidates(&root, request.cancel, deadline, request.limits.max_entries)?;
    let mut collector = Collector {
        query: request.query,
        include: request.include,
        limits: request.limits,
        cancel: request.cancel,
        deadline,
        stored: Vec::new(),
        total_matches: 0,
        total_bytes: 0,
        partial_files: BTreeSet::new(),
        reasons: walk.reasons,
    };
    let mut stop = false;
    for entry in &overlay {
        if collector.scan_overlay(entry)? {
            stop = true;
            break;
        }
    }
    if !stop {
        for file in &walk.files {
            if collector.scan_disk(file, &shadowed)? {
                break;
            }
        }
    }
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
    })
}

/// Ranked path finding over disk files only (RP-S2/SE-09): case-
/// insensitive exact > prefix > name-contains > path-contains, ties
/// by shorter path then path. No contents are read; ranking is over
/// the walked (possibly cap-bounded) prefix of a huge tree — stated.
pub fn find_paths(request: &FindPathsRequest<'_>) -> Result<FindPathsOutcome, SearchError> {
    validate_literal(request.query)?;
    check_cancel(request.cancel)?;
    let root = canonical_root(request.root)?;
    let deadline = Instant::now() + request.limits.timeout;
    let walk = collect_candidates(&root, request.cancel, deadline, request.limits.max_entries)?;
    let mut reasons = walk.reasons;
    let query_lower = request.query.to_lowercase();
    let mut ranked: Vec<(u8, usize, String)> = Vec::new();
    for file in &walk.files {
        check_cancel(request.cancel)?;
        if Instant::now() >= deadline {
            reasons.insert(LimitReason::Timeout);
            break;
        }
        if request.include.matches(&file.relative)
            && let Some(rank) = find_rank(&file.posix, &query_lower)
        {
            ranked.push((rank, file.posix.len(), file.posix.clone()));
        }
    }
    ranked.sort();
    let total_matches = ranked.len();
    let page = request
        .limits
        .max_retained_matches
        .min(MAX_FIND_PATHS_RESULTS);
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
