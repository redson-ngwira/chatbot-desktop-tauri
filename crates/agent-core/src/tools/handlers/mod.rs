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
//!
//! Shell execution sandboxing is **opt-in** and off by default:
//! [`ToolHandlers::new`] leaves `sandbox_policy` as `None`, and the
//! shell tool then runs commands directly on the host (no sandbox —
//! see [`shell`]). Hosts that honor `AgentConfig.sandbox` should
//! build handlers with [`ToolHandlers::sandboxed_from_config`] (or
//! [`ToolHandlers::with_sandbox_policy`]); once a policy is present
//! the shell tool runs fail-closed through the sandbox launcher and
//! never falls back to a direct host run.

pub mod fs;
mod source_page;
pub mod workspace;
mod spill;
pub mod shell;

use std::path::{Component, Path, PathBuf};

use redchats_config::AgentConfig;
use redchats_sandboxing::{NetworkAccess, SandboxPolicy};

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

pub use spill::MAX_TOOL_DETAIL_CHARS;

/// Built-in tool handlers rooted at one workspace directory.
#[derive(Clone)]
pub struct ToolHandlers {
    root: PathBuf,
    /// Sandbox policy for the shell tool. `None` (the default from
    /// [`ToolHandlers::new`]) means direct, unsandboxed execution —
    /// documented honestly in [`shell`]; `Some` means every allowed
    /// shell command runs through the sandbox launcher, fail-closed.
    sandbox_policy: Option<SandboxPolicy>,
    /// Optional whole-text spiller for over-cap tool outputs
    /// (host-owned store; returns the locator). `None` = plain
    /// truncation.
    spiller: Option<spill::Spiller>,
    worker_allocator: Option<WorkerAllocator>,
    agent_profiles: std::collections::BTreeMap<String, String>,
}

#[derive(Clone)]
pub struct WorkerWorkspace {
    pub root: PathBuf,
    pub review_id: String,
}

pub type WorkerAllocator = std::sync::Arc<
    dyn Fn(&Path, &str) -> Result<WorkerWorkspace, String> + Send + Sync,
>;

impl std::fmt::Debug for ToolHandlers {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ToolHandlers")
            .field("root", &self.root)
            .field("sandbox_policy", &self.sandbox_policy)
            .field("spiller", &self.spiller.as_ref().map(|_| "<spiller>"))
            .finish()
    }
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
        // Direct shell execution by default: no sandbox policy.
        // Hosts opt in via `with_sandbox_policy` /
        // `sandboxed_from_config` (driven by `AgentConfig::sandbox`).
        Ok(Self {
            root: canonical,
            sandbox_policy: None,
            spiller: None,
            worker_allocator: None,
            agent_profiles: Default::default(),
        })
    }

    /// The canonical workspace root every handler is fenced to.
    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn with_agent_profiles(mut self, profiles: std::collections::BTreeMap<String, String>) -> Self {
        self.agent_profiles = profiles;
        self
    }

    pub(crate) fn agent_profile(&self, name: &str) -> Option<&str> {
        self.agent_profiles.get(name).map(String::as_str)
    }

    pub fn with_worker_allocator(mut self, allocator: WorkerAllocator) -> Self {
        self.worker_allocator = Some(allocator);
        self
    }

    pub fn allocate_worker_workspace(&self, parent_session: &str) -> Result<WorkerWorkspace, String> {
        let allocate = self.worker_allocator.as_ref().ok_or("This host does not create worker worktrees.")?;
        allocate(&self.root, parent_session)
    }

    /// The sandbox policy applied to allowed shell commands, if any.
    ///
    /// `None` (the [`ToolHandlers::new`] default) means the shell
    /// tool runs commands **directly on the host, unsandboxed**.
    /// `Some(_)` means allowed commands run through
    /// `redchats-linux-sandbox` under that policy, fail-closed: if
    /// the sandbox backend is unavailable the command does not run
    /// at all (see [`ShellOutcome::SandboxUnavailable`]).
    pub fn sandbox_policy(&self) -> Option<&SandboxPolicy> {
        self.sandbox_policy.as_ref()
    }

    /// Attach `policy` so [`ToolHandlers::shell_tool`] runs allowed
    /// commands sandboxed under it (fail-closed; never a direct
    /// fallback). Consuming builder: returns `self`.
    ///
    /// Paths in `policy` are used exactly as supplied (the planner
    /// does not canonicalize): supply absolute paths intended to be
    /// bind-mounted over themselves, e.g. [`ToolHandlers::root`].
    pub fn with_sandbox_policy(mut self, policy: SandboxPolicy) -> Self {
        self.sandbox_policy = Some(policy);
        self
    }

    /// Build handlers from `root` and `config`, applying a sandbox
    /// policy for the shell tool iff `config.sandbox` is `true`.
    ///
    /// When sandboxing is on, the policy is: network denied,
    /// writable mounts = the canonical workspace root (bind-mounted
    /// read-write over itself inside the sandbox, so sandboxed
    /// commands can work in the workspace) plus `writable_extra`
    /// (each canonicalized when it exists, used as supplied
    /// otherwise), no read-only mounts, and no explicit home. When
    /// `config.sandbox` is `false`, the handlers keep the direct
    /// (`None`) default. Same root precondition as
    /// [`ToolHandlers::new`].
    ///
    /// # Panics
    ///
    /// Panics if `root` does not exist or is not a directory.
    /// Callers that prefer to handle that as an error should use
    /// [`ToolHandlers::try_sandboxed_from_config`].
    pub fn sandboxed_from_config(
        root: PathBuf,
        config: &AgentConfig,
        writable_extra: &[PathBuf],
    ) -> Self {
        Self::try_sandboxed_from_config(root, config, writable_extra)
            .expect("root must exist and be a directory (same precondition as ToolHandlers::new)")
    }

    /// Fallible form of [`ToolHandlers::sandboxed_from_config`]:
    /// the same construction, but an invalid `root` is reported as
    /// a [`ToolError`] instead of panicking.
    pub fn try_sandboxed_from_config(
        root: PathBuf,
        config: &AgentConfig,
        writable_extra: &[PathBuf],
    ) -> Result<Self, ToolError> {
        let mut handlers = Self::new(root)?;
        if config.sandbox {
            let mut writable = vec![handlers.root.clone()];
            for extra in writable_extra {
                let path = std::fs::canonicalize(extra).unwrap_or_else(|_| extra.clone());
                if !writable.contains(&path) {
                    writable.push(path);
                }
            }
            handlers.sandbox_policy = Some(SandboxPolicy {
                network: NetworkAccess::Denied,
                writable,
                read_only: Vec::new(),
                home: None,
            });
        }
        Ok(handlers)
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
                    match std::fs::symlink_metadata(ancestor) {
                        // A dangling link can resolve outside the root after a write.
                        Ok(_) => return Err(ToolError::OutsideRoot { path: path.to_owned() }),
                        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                        Err(source) => return Err(ToolError::Io { path: path.to_owned(), source }),
                    }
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
        if raw.components().any(|component| matches!(component, Component::ParentDir))
            || (!raw.is_absolute()
                && raw.components().any(|part| matches!(part, Component::Prefix(_) | Component::RootDir)))
        {
            return Err(ToolError::OutsideRoot { path: path.to_owned() });
        }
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

    #[test]
    fn new_defaults_to_direct_execution_no_sandbox_policy() {
        let root = temp_root("sandbox-default");
        let handlers = ToolHandlers::new(root.clone()).expect("handlers");
        assert_eq!(handlers.sandbox_policy(), None);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn with_sandbox_policy_attaches_the_policy() {
        let root = temp_root("sandbox-with-policy");
        let policy = SandboxPolicy {
            network: NetworkAccess::Denied,
            writable: vec![root.clone()],
            read_only: Vec::new(),
            home: None,
        };
        let handlers = ToolHandlers::new(root.clone())
            .expect("handlers")
            .with_sandbox_policy(policy.clone());
        assert_eq!(handlers.sandbox_policy(), Some(&policy));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn sandboxed_from_config_sandbox_on_denies_network_and_writes_root_plus_extra() {
        let root = temp_root("sandbox-config-on");
        let extra = temp_root("sandbox-config-on-extra");
        let config = AgentConfig {
            sandbox: true,
            ..AgentConfig::default()
        };
        let handlers = ToolHandlers::sandboxed_from_config(
            root.clone(),
            &config,
            std::slice::from_ref(&extra),
        );
        let canonical_root = std::fs::canonicalize(&root).unwrap();
        let canonical_extra = std::fs::canonicalize(&extra).unwrap();
        assert_eq!(
            handlers.sandbox_policy(),
            Some(&SandboxPolicy {
                network: NetworkAccess::Denied,
                writable: vec![canonical_root, canonical_extra],
                read_only: Vec::new(),
                home: None,
            })
        );
        let _ = std::fs::remove_dir_all(&root);
        let _ = std::fs::remove_dir_all(&extra);
    }

    #[test]
    fn sandboxed_from_config_sandbox_off_keeps_direct_default() {
        let root = temp_root("sandbox-config-off");
        let config = AgentConfig {
            sandbox: false,
            ..AgentConfig::default()
        };
        let handlers = ToolHandlers::sandboxed_from_config(root.clone(), &config, &[]);
        assert_eq!(handlers.sandbox_policy(), None);
        // The fallible form agrees and reports a bad root as an error.
        assert!(matches!(
            ToolHandlers::try_sandboxed_from_config(root.join("does-not-exist"), &config, &[]),
            Err(ToolError::NotFound { .. })
        ));
        let _ = std::fs::remove_dir_all(&root);
    }
}
