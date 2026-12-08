//! Git CLI helpers: status, diff, branches, worktrees.
//!
//! Execution layer over the pure parsers in `redchats-code-vcs`.
//! This crate wraps those tested helpers via a path dependency
//! instead of duplicating them, and adds the missing piece — a real
//! [`SystemGitRunner`] backed by `std::process::Command` — plus
//! execution-facing helpers for status/diff-stat (`status`), recent
//! commits (`commits`), file diffs (`diff`), and worktree
//! listing/creation argv (`worktrees`).
//!
//! Wrap map (upstream → here):
//! - `CommandSpec`/`GitOutput`/`GitRunner` (code-vcs `git`) →
//!   [`SystemGitRunner`] implements the trait; specs are honoured
//!   verbatim (program, argv, cwd), never a shell string.
//! - `status_argv` + `parse_porcelain_z` → [`status::repo_status`].
//! - `numstat_argv` + `parse_numstat_z` → [`status::diff_stat`].
//! - `parse_worktree_list` + `worktree_list_argv` →
//!   [`worktrees::list_worktrees`].
//! - `validate_branch_name` (code-vcs `pull_request`) →
//!   [`worktrees::worktree_add_argv`] validation.
//! - `validate_repo_relative_path` + `action_argv(Diff)` (code-vcs
//!   `git`) → [`diff::file_diff`] validation/argv.
//! - `parse_head_sha` (code-vcs `pull_request`) → sha check in
//!   [`commits::parse_log_output`], the one fresh parser here
//!   (no upstream equivalent).
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).

pub mod commits;
pub mod diff;
pub mod status;
pub mod worktrees;

use redchats_code_vcs::git::{CommandSpec, GitOutput};
use redchats_code_vcs::{GitRunner, VcsError};
use std::io;
use std::path::PathBuf;
use thiserror::Error;

pub use commits::CommitInfo;
pub use redchats_code_vcs::git::{GitFileChange, NumstatEntry};
pub use status::SystemGitRunner;
pub use worktrees::WorktreeInfo;

/// Every failure this crate reports.
pub type Result<T> = std::result::Result<T, GitUtilsError>;

/// Sentinel prefix [`SystemGitRunner`] puts in its `VcsError::Runner`
/// message when spawning fails with `NotFound`, so [`run_checked`]
/// can classify it as [`GitUtilsError::GitNotFound`] instead of a
/// generic wrapped runner error.
pub(crate) const GIT_NOT_FOUND_PREFIX: &str = "git executable not found";

/// Stderr carried into errors is clipped to this many characters
/// (mirrors the bound code-vcs `run_checked` already applies).
const MAX_STDERR_CHARS: usize = 512;

/// Failures while running or parsing git output. Upstream parse and
/// validation failures stay wrapped as [`GitUtilsError::Vcs`];
/// spawn and exit failures get their own variants with stderr
/// clipped to [`MAX_STDERR_CHARS`] characters.
#[derive(Debug, Error)]
pub enum GitUtilsError {
    /// A `redchats-code-vcs` parse/validation/runner failure.
    #[error("code-vcs error: {0}")]
    Vcs(#[from] VcsError),
    /// The git executable (or the program named by the spec) could
    /// not be spawned because it was not found.
    #[error("git executable not found: {program}: {source}")]
    GitNotFound {
        program: String,
        #[source]
        source: io::Error,
    },
    /// Git ran and exited non-zero (stderr clipped).
    #[error("git command failed: {program} {args:?}: {stderr}")]
    CommandFailed {
        program: String,
        args: Vec<String>,
        stderr: String,
    },
    /// Git ran in `path` but reported it is not a git repository
    /// (stderr clipped).
    #[error("not a git repository: {path}: {stderr}")]
    NotARepo { path: PathBuf, stderr: String },
    /// Output did not match the expected git format.
    #[error("invalid git output: {0}")]
    Parse(String),
}

fn truncate_stderr(text: &str) -> String {
    text.chars().take(MAX_STDERR_CHARS).collect()
}

fn command_error(
    spec: &CommandSpec,
    program: String,
    args: Vec<String>,
    stderr: String,
) -> GitUtilsError {
    let stderr = truncate_stderr(&stderr);
    if stderr.to_lowercase().contains("not a git repository") {
        GitUtilsError::NotARepo {
            path: spec.cwd.clone(),
            stderr,
        }
    } else {
        GitUtilsError::CommandFailed {
            program,
            args,
            stderr,
        }
    }
}

/// Run `spec` through `runner` (code-vcs `run_checked` semantics:
/// non-zero exit is an error) and reclassify the failure: a
/// not-a-repo stderr becomes [`GitUtilsError::NotARepo`], a missing
/// executable becomes [`GitUtilsError::GitNotFound`], other exit
/// failures become [`GitUtilsError::CommandFailed`], and everything
/// else stays wrapped as [`GitUtilsError::Vcs`].
pub(crate) fn run_checked<R: GitRunner>(runner: &R, spec: &CommandSpec) -> Result<GitOutput> {
    match redchats_code_vcs::git::run_checked(runner, spec) {
        Ok(out) => Ok(out),
        Err(VcsError::CommandFailed {
            program,
            args,
            stderr,
        }) => Err(command_error(spec, program, args, stderr)),
        Err(VcsError::Runner(message)) if message.starts_with(GIT_NOT_FOUND_PREFIX) => {
            Err(GitUtilsError::GitNotFound {
                program: spec.program.clone(),
                source: io::Error::new(io::ErrorKind::NotFound, message),
            })
        }
        Err(e) => Err(e.into()),
    }
}
