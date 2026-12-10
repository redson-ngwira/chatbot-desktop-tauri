//! `redchats-code-search` — the search leaf (WS-S; F22 modes
//! RP-U19/U20/U21).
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
//! case-sensitive literal substring by default (regex metacharacters
//! are literal), excerpts are bounded, honest `omittedCount`/limit
//! reasons distinguish retention from collection caps, partial files
//! are listed distinctly, proposals are flagged only when a real
//! overlay supplied them, unreadable/binary sources are isolated,
//! and cancellation discards the whole result. Path finding is a
//! separate, disk-only, case-insensitive ranked control (SE-09).
//! Regex mode (RP-U20) is explicit opt-in in-process; structural
//! mode (RP-U21) is the one pinned bash grammar; BM25 ranking
//! (RP-U19) is experiment-gated local-index candidates verified by
//! exact re-read — see [`bm25::BM25_RANKING_AVAILABLE`].

pub mod ast;
pub mod bm25;
pub mod filter;
pub mod index;
pub(crate) mod scan;
pub mod search;

pub use ast::{
    MAX_STRUCTURAL_PATTERN_CHARS, STRUCTURAL_GRAMMAR, StructuralHit, StructuralTemplate,
    is_bash_path,
};
pub use bm25::{
    BM25_RANKING_AVAILABLE, MAX_RANKED_CANDIDATES, RankedRequest, delete_ranked_index, ranked_find,
};
pub use filter::{
    IncludeFilter, IncludeFilterError, LimitReason, MAX_INCLUDE_PATTERN_CHARS,
    MAX_INCLUDE_PATTERNS, is_excluded_name, is_excluded_path,
};
pub use index::{
    CoalescingInvalidator, INDEX_FILE_NAME, INDEX_FORMAT_VERSION, IndexError, IndexState,
    IndexWatcher, IndexedDoc, LocalIndex, MAX_INDEX_BYTES, build_index, delete_index,
    fingerprint_walk, load_index, quarantine_index, save_index, serialize_index, tokenize,
};
pub use search::{
    DEFAULT_MAX_RETAINED_BYTES, DEFAULT_MAX_RETAINED_MATCHES, EXCERPT_CONTEXT_CHARS,
    FIND_PATHS_DURATION, FindPathsOutcome, FindPathsRequest, MAX_ENTRIES, MAX_EXCERPT_CHARS,
    MAX_FILE_BYTES, MAX_FIND_PATHS_RESULTS, MAX_LITERAL_QUERY_CHARS, MAX_MATCHES_PER_FILE,
    MAX_REGEX_COMPILED_BYTES, MAX_REGEX_DFA_BYTES, MAX_REGEX_PATTERN_CHARS, MAX_SEARCH_DURATION,
    MAX_TOTAL_BYTES, SearchError, SearchLimits, SearchMatch, SearchMode, SearchOutcome,
    SearchRequest, find, find_paths, find_workspace_paths,
};
