//! `redchats-code-search` — the fresh literal search leaf (WS-S).
//!
//! Charter: bounded, ignore-aware walking and honest content/path
//! search over a project root, consuming the exclusion predicate from
//! `redchats-code-core` (single call site in [`filter`]). No Tauri, no
//! host state, no channel types: inputs are `&Path`, plain DTOs, an
//! explicit proposed-content overlay supplied by the host wrapper
//! (RP-F7), and a caller-owned `AtomicBool` cancel flag the host keys
//! by generation. The host owns wire shapes and generation staleness;
//! this crate owns collection, retention, exclusion, and ranking.
//!
//! Semantics the host publishes verbatim (SE-04): content search is
//! case-sensitive literal substring (regex metacharacters are
//! literal), excerpts are bounded, honest `omittedCount`/limit
//! reasons distinguish retention from collection caps, partial files
//! are listed distinctly, proposals are flagged only when a real
//! overlay supplied them, unreadable/binary sources are isolated,
//! and cancellation discards the whole result. Path finding is a
//! separate, disk-only, case-insensitive ranked control (SE-09).
//! Regex mode is an entry point only until RP-U20/F22 (see
//! [`search::SearchMode`]).

pub mod filter;
pub mod search;

pub use filter::{
    IncludeFilter, IncludeFilterError, LimitReason, MAX_INCLUDE_PATTERN_CHARS,
    MAX_INCLUDE_PATTERNS, is_excluded_name, is_excluded_path,
};
pub use search::{
    DEFAULT_MAX_RETAINED_BYTES, DEFAULT_MAX_RETAINED_MATCHES, EXCERPT_CONTEXT_CHARS,
    FIND_PATHS_DURATION, FindPathsOutcome, FindPathsRequest, MAX_ENTRIES, MAX_EXCERPT_CHARS,
    MAX_FILE_BYTES, MAX_FIND_PATHS_RESULTS, MAX_LITERAL_QUERY_CHARS, MAX_MATCHES_PER_FILE,
    MAX_REGEX_PATTERN_CHARS, MAX_SEARCH_DURATION, MAX_TOTAL_BYTES, SearchError, SearchLimits,
    SearchMatch, SearchMode, SearchOutcome, SearchRequest, find, find_paths,
};
