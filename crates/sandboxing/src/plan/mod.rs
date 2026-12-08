//! A constructed sandbox invocation ([`SandboxPlan`]) and honest backend
//! capability detection ([`Backend`]).
//!
//! Creating a plan is pure data construction: it does not imply that any
//! backend exists on this machine or that anything has run. `applied: true`
//! on a plan built by `crate::policies::plan_for` records the *intent* that
//! the invocation is a sandboxed one. Whether execution is actually
//! sandboxed is decided at launch time by checking [`detect_backend`] (see
//! `redchats-linux-sandbox`, which refuses to run anything unsandboxed).

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::policies::NetworkAccess;

/// A fully-resolved sandbox invocation: program plus argv, ready to spawn.
///
/// `program` is the sandbox launcher binary (bubblewrap: `"bwrap"` for
/// plans produced by `plan_for`), `args` is its complete argv (excluding
/// argv[0]), `network` mirrors the policy the plan was built from, and
/// `applied` records that this plan intends sandboxed execution. A plan
/// with `applied: false` must never be reported as sandboxed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SandboxPlan {
    pub program: String,
    pub args: Vec<String>,
    pub network: NetworkAccess,
    pub applied: bool,
}

impl SandboxPlan {
    /// Build a bubblewrap plan from already-assembled argv.
    pub fn bwrap(args: Vec<String>, network: NetworkAccess) -> Self {
        Self {
            program: "bwrap".to_owned(),
            args,
            network,
            applied: true,
        }
    }
}

/// Honest report of whether a sandbox backend binary is usable here.
///
/// `available` is only `true` when the program was actually found (and is
/// executable) in `PATH`. `reason` always explains the outcome; when the
/// backend is missing it says so plainly instead of implying a fallback.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Backend {
    pub available: bool,
    pub program: Option<String>,
    pub reason: String,
}

/// Locate `program` as an executable file in the directories of `PATH`.
///
/// Scans `std::env::var_os("PATH")` without any external `which` crate.
/// Returns `None` if `PATH` is unset/empty or no executable match exists.
pub fn find_in_path(program: &str) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    let dirs: Vec<PathBuf> = std::env::split_paths(&path_var).collect();
    find_in_dirs(program, &dirs)
}

fn find_in_dirs(program: &str, dirs: &[PathBuf]) -> Option<PathBuf> {
    if program.contains('/') {
        // A path-like program is checked directly, not via PATH.
        let candidate = PathBuf::from(program);
        return is_executable_file(&candidate).then_some(candidate);
    }
    dirs.iter()
        .map(|dir| dir.join(program))
        .find(|candidate| is_executable_file(candidate))
}

/// Detect the bubblewrap backend on this machine.
///
/// Never panics and never guesses: `available` reflects an actual
/// executable `bwrap` found in `PATH` at call time.
pub fn detect_backend() -> Backend {
    detect_in_dirs("bwrap", std::env::var_os("PATH").as_deref())
}

fn detect_in_dirs(program: &str, path_var: Option<&std::ffi::OsStr>) -> Backend {
    let Some(path_var) = path_var else {
        return Backend {
            available: false,
            program: None,
            reason: format!("{program} not found in PATH (PATH is not set)"),
        };
    };
    let dirs: Vec<PathBuf> = std::env::split_paths(path_var).collect();
    match find_in_dirs(program, &dirs) {
        Some(found) => Backend {
            available: true,
            program: Some(found.to_string_lossy().into_owned()),
            reason: format!("{program} available in PATH at {}", found.display()),
        },
        None => Backend {
            available: false,
            program: None,
            reason: format!("{program} not found in PATH"),
        },
    }
}

fn is_executable_file(path: &Path) -> bool {
    let Ok(metadata) = std::fs::metadata(path) else {
        return false;
    };
    if !metadata.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        metadata.permissions().mode() & 0o111 != 0
    }
    #[cfg(not(unix))]
    {
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detect_backend_never_panics_and_reason_is_honest() {
        let backend = detect_backend();
        assert!(!backend.reason.is_empty());
        if backend.available {
            let program = backend
                .program
                .expect("available backend must name its program");
            assert!(program.ends_with("bwrap"), "unexpected program: {program}");
            assert!(
                Path::new(&program).is_file(),
                "reported program does not exist: {program}"
            );
        } else {
            assert_eq!(backend.program, None);
            assert!(
                backend.reason.contains("not found"),
                "unavailable backend must say so: {}",
                backend.reason
            );
        }
    }

    #[test]
    fn detect_in_dirs_reports_missing_program() {
        let backend = detect_in_dirs("bwrap", Some(std::ffi::OsStr::new("/nonexistent-dir-xyz")));
        assert!(!backend.available);
        assert_eq!(backend.program, None);
        assert_eq!(backend.reason, "bwrap not found in PATH");
    }

    #[test]
    fn detect_in_dirs_finds_executable_in_given_dir() {
        // Use a directory guaranteed to exist on this host without assuming
        // bwrap specifically is installed there: search PATH dirs directly.
        let path_var = std::env::var_os("PATH").unwrap_or_default();
        let dirs: Vec<PathBuf> = std::env::split_paths(&path_var).collect();
        if let Some(found) = find_in_dirs("sh", &dirs) {
            let backend = detect_in_dirs("sh", Some(&path_var));
            assert!(backend.available);
            assert_eq!(
                backend.program.as_deref(),
                Some(found.to_string_lossy().as_ref())
            );
        }
    }
}
