//! `redchats-file-search` — path finding and content search over
//! a directory tree.
//!
//! Two entry points, sharing one walk ([`paths`]):
//!
//! - [`find_files`] / [`find_by_name`] list regular files under a
//!   root as sorted paths *relative to the root*, optionally
//!   filtered by a case-insensitive substring of the file name.
//! - [`grep`] returns one [`GrepMatch`] per matching line
//!   (literal substring or regex), sorted by (path, line number).
//!
//! Walk rules: `target`/`node_modules` and hidden entries (names
//! starting with `.`, including `.git`) are pruned/skipped,
//! symlinks are never followed, and results are sorted then
//! truncated to the caller's cap. Content search additionally
//! skips files over 1 MiB and files with a NUL byte in their first
//! 8 KiB. Full details live in [`paths`] and [`content`].
//!
//! # Why not wrap `redchats-code-search`?
//!
//! `crates/code-search` was read first (`scan`/`filter`/`search`/
//! `bm25`/`ast`) and deliberately not wrapped: its public
//! `find`/`find_paths` take a request struct carrying an overlay,
//! a caller-owned cancellation flag, a generation, an include
//! filter and byte/time/retention limits, and return bounded
//! *excerpts* (not whole lines), POSIX `String` paths, and ranked
//! (exact > prefix > contains) results capped at 80 — semantics
//! that conflict with this crate's contract (sorted relative
//! `PathBuf`s, whole lines, caller-sized caps, 1 MiB skip,
//! first-8-KiB NUL sniff). Depending on it would also pull
//! `ignore`, tree-sitter, `notify` and `redchats-code-core` into
//! this leaf crate. So this crate implements the walk/matching
//! fresh on `std` + `regex`; the legacy crate remains the owner
//! of overlay-aware, ranked, generation-stamped search.

pub mod content;
pub mod error;
pub mod paths;

pub use content::{
    BINARY_SNIFF_BYTES, DEFAULT_MAX_MATCHES, GrepMatch, GrepMode, MAX_FILE_BYTES, grep, grep_regex,
    grep_substring,
};
pub use error::{FileSearchError, Result};
pub use paths::{DEFAULT_MAX_RESULTS, find_by_name, find_files};
