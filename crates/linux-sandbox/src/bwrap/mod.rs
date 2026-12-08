//! Bubblewrap backend location and argv construction.
//!
//! Argv construction is *not* duplicated here: [`build_argv`] delegates to
//! `redchats_sandboxing::plan_for`, the single pure plan builder. This
//! module adds only the execution-side concern — locating the `bwrap`
//! binary and failing honestly ([`SandboxError::BackendMissing`]) when it
//! is absent.

use std::path::{Path, PathBuf};

use redchats_sandboxing::{SandboxPlan, detect_backend};

use crate::launcher::SandboxError;

/// Build a bubblewrap [`SandboxPlan`] (delegates to
/// `redchats_sandboxing::plan_for`; no argv logic lives in this crate).
pub fn build_argv(
    policy: &redchats_sandboxing::SandboxPolicy,
    command_words: &[String],
    cwd: &Path,
) -> SandboxPlan {
    redchats_sandboxing::plan_for(policy, command_words, cwd)
}

/// Locate the `bwrap` binary via `PATH`.
///
/// Returns the resolved path only if `detect_backend()` reports an
/// executable `bwrap`; otherwise [`SandboxError::BackendMissing`]. Never
/// falls back to reporting some other program as the sandbox backend.
pub fn ensure_available() -> Result<PathBuf, SandboxError> {
    let backend = detect_backend();
    match backend.program.filter(|_| backend.available) {
        Some(program) => Ok(PathBuf::from(program)),
        None => Err(SandboxError::BackendMissing {
            program: "bwrap".to_owned(),
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_sandboxing::{NetworkAccess, PolicyBuilder};

    #[test]
    fn ensure_available_agrees_with_detection() {
        let backend = detect_backend();
        match (backend.available, ensure_available()) {
            (true, Ok(path)) => {
                assert!(path.is_file(), "resolved path must exist: {path:?}");
                assert_eq!(path.file_name().unwrap(), "bwrap");
            }
            (false, Err(SandboxError::BackendMissing { program })) => {
                assert_eq!(program, "bwrap");
            }
            (available, other) => {
                panic!(
                    "ensure_available disagrees with detect_backend (available={available}): {other:?}"
                )
            }
        }
    }

    #[test]
    fn build_argv_delegates_to_plan_for() {
        let policy = PolicyBuilder::new()
            .network(NetworkAccess::Denied)
            .writable("/tmp/work")
            .build();
        let command = ["echo".to_owned(), "hi".to_owned()];
        let via_module = build_argv(&policy, &command, Path::new("/tmp/work"));
        let direct = redchats_sandboxing::plan_for(&policy, &command, Path::new("/tmp/work"));
        assert_eq!(via_module, direct);
        assert_eq!(via_module.program, "bwrap");
        assert!(via_module.args.iter().any(|a| a == "--unshare-net"));
    }
}
