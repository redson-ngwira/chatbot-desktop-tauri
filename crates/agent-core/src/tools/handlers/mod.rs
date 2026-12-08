//! handlers — built-in tool implementations under a workspace root.
//!
//! [`ToolHandlers`] fences every filesystem operation to a canonical
//! workspace root: the root must exist when the handlers are built,
//! and each target is resolved through its nearest existing ancestor
//! (canonicalized) and rejected with [`ToolError::OutsideRoot`] when
//! it lands outside the root. This is a check at operation time, not
//! a claim against a concurrent attacker swapping path components
//! mid-operation.
//!
//! Filesystem tools ([`ToolHandlers::read_file`],
//! [`ToolHandlers::write_file`], [`ToolHandlers::edit_file`],
//! [`ToolHandlers::grep_tool`], [`ToolHandlers::glob_tool`]) live in
//! [`fs`]; the policy-gated [`ToolHandlers::shell_tool`] lives in
//! [`shell`].

pub mod fs;
pub mod shell;

use std::path::{Path, PathBuf};

pub use fs::MAX_READ_BYTES;
pub use shell::ShellOutcome;

/// Errors returned by the built-in tool handlers.
#[derive(Debug, thiserror::Error)]
pub enum ToolError {
    /// The target resolves outside the workspace root.
    #[error("path outside workspace root: {path}")]
    OutsideRoot {
        /// Target path as supplied by the caller.
        path: String,
    },
    /// A filesystem operation failed.
    #[error("I/O error on {path}: {source}")]
    Io {
        /// Path the operation was attempted on.
        path: String,
        /// Underlying OS error.
        #[source]
        source: std::io::Error,
    },
    /// The file exceeds the read cap.
    #[error("file too large: {path} is {size} bytes (cap {limit})")]
    TooLarge {
        /// Target path as supplied by the caller.
        path: String,
        /// Observed size in bytes.
        size: u64,
        /// The cap that was exceeded, in bytes.
        limit: u64,
    },
    /// The target does not exist.
    #[error("path not found: {path}")]
    NotFound {
        /// Target path as supplied by the caller.
        path: String,
    },
    /// Arguments are invalid (missing/empty fields, bad line range,
    /// a search text that does not occur exactly once, ...).
    #[error("invalid arguments: {detail}")]
    InvalidArgs {
        /// Human-readable description of the problem.
        detail: String,
    },
    /// The execution policy refused the command. Carried for
    /// callers that surface policy refusals as errors; the shell
    /// handler itself reports refusals as [`ShellOutcome`] values.
    #[error("policy refusal for {command}: {reason}")]
    Policy {
        /// The refused command.
        command: String,
        /// Why the policy refused it.
        reason: String,
    },
}

/// Built-in tool handlers rooted at one workspace directory.
#[derive(Debug, Clone)]
pub struct ToolHandlers {
    root: PathBuf,
}

impl ToolHandlers {
    /// Build handlers under `root`. The root must exist and be a
    /// directory; it is canonicalized once here so later fence
    /// checks compare canonical-to-canonical.
    pub fn new(root: PathBuf) -> Result<Self, ToolError> {
        let shown = root.display().to_string();
        let metadata = std::fs::metadata(&root).map_err(|source| {
            if source.kind() == std::io::ErrorKind::NotFound {
                ToolError::NotFound {
                    path: shown.clone(),
                }
            } else {
                ToolError::Io {
                    path: shown.clone(),
                    source,
                }
            }
        })?;
        if !metadata.is_dir() {
            return Err(ToolError::NotFound { path: shown });
        }
        let canonical = std::fs::canonicalize(&root).map_err(|source| ToolError::Io {
            path: shown,
            source,
        })?;
        Ok(Self { root: canonical })
    }

    /// The canonical workspace root every handler is fenced to.
    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Resolve `path` (relative to the root, or absolute) to an
    /// absolute path inside the root, for a target that need not
    /// exist yet (writes): canonicalize the nearest existing
    /// ancestor, fence-check it, then re-append the remaining
    /// components.
    pub(crate) fn resolve_for_write(&self, path: &str) -> Result<PathBuf, ToolError> {
        let candidate = self.candidate(path)?;
        let mut ancestor = candidate.as_path();
        loop {
            match std::fs::canonicalize(ancestor) {
                Ok(canonical) => {
                    if !canonical.starts_with(&self.root) {
                        return Err(ToolError::OutsideRoot {
                            path: path.to_owned(),
                        });
                    }
                    let remainder = candidate
                        .strip_prefix(ancestor)
                        .expect("ancestor is a prefix of candidate");
                    return Ok(if remainder.as_os_str().is_empty() {
                        canonical
                    } else {
                        canonical.join(remainder)
                    });
                }
                Err(source) if source.kind() == std::io::ErrorKind::NotFound => {
                    ancestor = ancestor.parent().ok_or_else(|| ToolError::OutsideRoot {
                        path: path.to_owned(),
                    })?;
                }
                Err(source) => {
                    return Err(ToolError::Io {
                        path: path.to_owned(),
                        source,
                    });
                }
            }
        }
    }

    /// Resolve `path` to an existing canonical path inside the root.
    /// A missing target is [`ToolError::NotFound`]; an existing
    /// target whose canonical form escapes the root (including via
    /// a symlinked file or parent) is [`ToolError::OutsideRoot`].
    pub(crate) fn resolve_existing(&self, path: &str) -> Result<PathBuf, ToolError> {
        // Fence-check through the nearest existing ancestor first,
        // so an escaping path is OutsideRoot even when its final
        // target does not exist; only then require full existence.
        let resolved = self.resolve_for_write(path)?;
        let canonical = std::fs::canonicalize(&resolved).map_err(|source| {
            if source.kind() == std::io::ErrorKind::NotFound {
                ToolError::NotFound {
                    path: path.to_owned(),
                }
            } else {
                ToolError::Io {
                    path: path.to_owned(),
                    source,
                }
            }
        })?;
        if !canonical.starts_with(&self.root) {
            return Err(ToolError::OutsideRoot {
                path: path.to_owned(),
            });
        }
        Ok(canonical)
    }

    /// Join `path` onto the root when relative; reject empty paths.
    fn candidate(&self, path: &str) -> Result<PathBuf, ToolError> {
        if path.is_empty() {
            return Err(ToolError::InvalidArgs {
                detail: "path must not be empty".to_owned(),
            });
        }
        let raw = Path::new(path);
        Ok(if raw.is_absolute() {
            raw.to_path_buf()
        } else {
            self.root.join(raw)
        })
    }
}

/// Unique empty temp directory for handler/turn tests.
#[cfg(test)]
pub(crate) fn temp_root(tag: &str) -> PathBuf {
    static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let root = std::env::temp_dir().join(format!(
        "redchats-agent-core-{tag}-{}-{n}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    ));
    std::fs::create_dir_all(&root).expect("create temp root");
    root
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_requires_an_existing_directory_root() {
        let missing = temp_root("missing-root-parent").join("does-not-exist");
        match ToolHandlers::new(missing.clone()) {
            Err(ToolError::NotFound { path }) => {
                assert_eq!(path, missing.display().to_string());
            }
            other => panic!("expected NotFound, got {other:?}"),
        }

        let root = temp_root("file-root");
        let file = root.join("a-file.txt");
        std::fs::write(&file, "x").expect("write file");
        assert!(matches!(
            ToolHandlers::new(file),
            Err(ToolError::NotFound { .. })
        ));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn root_is_canonicalized() {
        let root = temp_root("canonical-root");
        let handlers = ToolHandlers::new(root.clone()).expect("handlers");
        assert_eq!(
            handlers.root(),
            std::fs::canonicalize(&root).unwrap().as_path()
        );
        let _ = std::fs::remove_dir_all(&root);
    }
}
