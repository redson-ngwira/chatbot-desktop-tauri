//! `redchats-code-vcs` — git core for Code mode (Step 3, RP-D3/D6).
//!
//! Charter: pure parsers (`git`, `github`, `pull_request`,
//! `worktrees`), camelCase DTOs, and argv plans over a generic
//! [`GitRunner`]. No shell strings, no network calls, no host state:
//! the host spawns [`CommandSpec`]s, supplies probe outputs, and owns
//! current-root marking, common-dir checks, and command registration.
//! `worktrees` create types are the P14-conditional RP-D7 contract,
//! crate-side only while the P14 gate is open.

use redchats_code_core::paths::PathError;
use std::fmt;
use std::io;

pub mod git;
pub mod github;
pub mod pull_request;
pub mod worktree_runs;
pub mod worktrees;

/// Every handleable rejection (RP-A10 rule 6; error type is never `()`).
#[derive(Debug)]
pub enum VcsError {
    Parse(String, String),
    InvalidPath(String, &'static str),
    InvalidBranch(String),
    InvalidRef(String),
    InvalidName(String),
    InvalidRemote(String),
    MissingField(&'static str),
    CommandFailed {
        program: String,
        args: Vec<String>,
        stderr: String,
    },
    Runner(String),
    DirtyWorkspace(String),
    WorktreeDirty(String),
    EditorDirty(String),
    RunBusy(String),
    CapExceeded(usize, usize),
    ExistingWorktree(String),
    ExistingBranch(String),
    UnknownWorktree(String),
    AlreadyCurrent(String),
    PrunableWorktree(String),
    BareWorktree(String),
    Core(PathError),
    Io(io::Error),
}

/// Display is the Debug form (variant + fields): stable for logs and
/// tests; hosts map variants to user-facing reporting strings.
impl fmt::Display for VcsError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{self:?}")
    }
}
impl std::error::Error for VcsError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Core(e) => Some(e),
            Self::Io(e) => Some(e),
            _ => None,
        }
    }
}
impl From<PathError> for VcsError {
    fn from(e: PathError) -> Self {
        Self::Core(e)
    }
}
impl From<io::Error> for VcsError {
    fn from(e: io::Error) -> Self {
        Self::Io(e)
    }
}
pub(crate) fn parse_err(ctx: &str, msg: impl Into<String>) -> VcsError {
    VcsError::Parse(ctx.to_owned(), msg.into())
}

pub use git::{
    CommandSpec, GitAction, GitOutput, GitRunner, action_argv, parse_numstat_z, parse_porcelain_z,
};
pub use github::{
    PrUrl, RemoteEntry, RemoteRef, build_pr_url, parse_pr_url, parse_remote_url, parse_remote_v,
};
pub use pull_request::{
    PullRequestContext, build_context, build_open_url, context_from_outputs, parse_branch_header,
};
pub use worktree_runs::{
    P14_RATIFIED, PER_REPO_WORKTREE_CAP, RunWorktreePlan, SetupCopyPlan, WorktreeRunError,
    guard_cleanup, plan_run_switch, plan_run_worktree, plan_setup_copy, run_branch,
};
pub use worktrees::{
    WorktreeCreatePlan, WorktreeCreateRequest, WorktreeCreateResult, guard_switch,
    parse_worktree_list, plan_create,
};
