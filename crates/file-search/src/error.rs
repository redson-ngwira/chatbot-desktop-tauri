//! Typed errors for path and content search.
//!
//! Exactly three failure shapes, so callers can match exhaustively:
//! the root is unusable, a filesystem operation failed (carrying the
//! path it was attempted on), or a regular expression did not
//! compile. Binary/oversize files and skipped directories are
//! *not* errors — see [`crate::paths`] and [`crate::content`].

use std::path::PathBuf;

/// Error returned by [`crate::paths`] and [`crate::content`].
#[derive(Debug, thiserror::Error)]
pub enum FileSearchError {
    /// The search root does not exist or is not a directory.
    #[error("search root missing or not a directory: {path:?}")]
    RootMissing {
        /// The root path exactly as supplied by the caller.
        path: PathBuf,
    },
    /// A filesystem operation failed on `path`.
    #[error("I/O error at {path:?}: {source}")]
    Io {
        /// Path the operation was attempted on.
        path: PathBuf,
        /// Underlying OS error.
        #[source]
        source: std::io::Error,
    },
    /// A pattern supplied for [`crate::content::GrepMode::Regex`]
    /// failed to compile.
    #[error("invalid regular expression {pattern:?}: {source}")]
    InvalidRegex {
        /// The pattern that failed to compile.
        pattern: String,
        /// Underlying `regex` error.
        #[source]
        source: regex::Error,
    },
}

/// Convenience alias for search operations in this crate.
pub type Result<T> = std::result::Result<T, FileSearchError>;
