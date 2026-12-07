//! Worktree-per-run factory planning (RP-U7, x4 F1): allocate/reuse a
//! managed worktree per run branch (`redchats/<run-slug>`), guarded
//! cleanup, and opt-in named-file setup copies. Creation delegates to
//! the P14-conditional RP-D7 [`plan_create`] **only** when the caller
//! passes `p14_ratified`; while the gate is open (decision record
//! `2026-12-06-worktree-creation-contract.md`, status: proposed) the
//! create path refuses by name and reuse/list/switch still work.

use crate::VcsError;
use crate::git::CommandSpec;
use crate::worktrees::{
    WorktreeCreatePlan, WorktreeCreateRequest, WorktreeInfo, guard_switch, plan_create,
    validate_worktree_name,
};
use std::fmt;
use std::path::Path;

/// P14 verdict (gate OPEN today): creation stays refused until a
/// ratified decision flips this. The factory takes it as a parameter
/// so tests can prove both branches without mutating global state.
pub const P14_RATIFIED: bool = false;

/// Per-repo managed-worktree cap (x4 F3 disk budget; UI-surfaced).
pub const PER_REPO_WORKTREE_CAP: usize = 8;

/// Factory refusals that `VcsError` has no variant for (named here so
/// the host/bridge can surface the exact leg that refused).
#[derive(Debug)]
pub enum WorktreeRunError {
    GateClosed,
    BoundRun(String),
    DirtyTree(String),
    UnpushedWork(String),
    SetupRefused(String),
    Vcs(VcsError),
}

impl fmt::Display for WorktreeRunError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::GateClosed => write!(
                f,
                "worktree create refused: P14 gate open (worktree creation \
                 contract unratified); list/switch/reuse still available"
            ),
            Self::BoundRun(p) => write!(f, "cleanup refused: run bound to {p:?}"),
            Self::DirtyTree(p) => write!(f, "cleanup refused: tree dirty at {p:?}"),
            Self::UnpushedWork(p) => write!(f, "cleanup refused: unpushed work at {p:?}"),
            Self::SetupRefused(m) => write!(f, "setup copy refused: {m}"),
            Self::Vcs(e) => write!(f, "{e}"),
        }
    }
}
impl std::error::Error for WorktreeRunError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Vcs(e) => Some(e),
            _ => None,
        }
    }
}
impl From<VcsError> for WorktreeRunError {
    fn from(e: VcsError) -> Self {
        Self::Vcs(e)
    }
}

/// Managed branch for a run slug: `redchats/<run-slug>` (RP-U7).
pub fn run_branch(run_slug: &str) -> Result<String, WorktreeRunError> {
    validate_worktree_name(run_slug)?;
    Ok(format!("redchats/{run_slug}"))
}

/// Planned allocation: either reuse of the run's existing managed
/// worktree, or a fresh RP-D7 creation plan (argv + result).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunWorktreePlan {
    pub reused: bool,
    pub path: String,
    pub branch: String,
    pub create: Option<WorktreeCreatePlan>,
}

/// Allocate-or-reuse the run worktree. Reuse is a list-side answer and
/// works while P14 is open; only creation is gated. When ratified,
/// creation goes through [`plan_create`] with the managed branch.
#[allow(clippy::too_many_arguments)]
pub fn plan_run_worktree(
    root: &str,
    run_slug: &str,
    candidate: &Path,
    base_ref: &str,
    existing: &[WorktreeInfo],
    source_dirty: bool,
    per_repo_cap: usize,
    p14_ratified: bool,
) -> Result<RunWorktreePlan, WorktreeRunError> {
    let branch = run_branch(run_slug)?;
    if let Some(hit) = existing
        .iter()
        .find(|e| e.branch.as_deref() == Some(branch.as_str()))
    {
        return Ok(RunWorktreePlan {
            reused: true,
            path: hit.path.clone(),
            branch,
            create: None,
        });
    }
    if !p14_ratified {
        return Err(WorktreeRunError::GateClosed);
    }
    let request = WorktreeCreateRequest {
        root: root.to_owned(),
        name: run_slug.to_owned(),
        branch: branch.clone(),
        base_ref: base_ref.to_owned(),
    };
    let create = plan_create(&request, candidate, existing, source_dirty, per_repo_cap)?;
    Ok(RunWorktreePlan {
        reused: false,
        path: create.result.path.clone(),
        branch,
        create: Some(create),
    })
}

/// Guarded switch for a run worktree: the crate `guard_switch` verbatim
/// (unknown/current/busy/editor-dirty/target-dirty/prunable/bare).
#[allow(clippy::too_many_arguments)]
pub fn plan_run_switch(
    entries: &[WorktreeInfo],
    target: &str,
    current: &Path,
    run_busy: bool,
    editor_dirty: bool,
    target_dirty: bool,
) -> Result<String, WorktreeRunError> {
    Ok(guard_switch(
        entries,
        target,
        current,
        run_busy,
        editor_dirty,
        target_dirty,
    )?)
}

/// Cleanup guard (x4 F3): refuse removal while a run is bound, the
/// tree is dirty, or work is unpushed. Returns the exact remove argv.
pub fn guard_cleanup(
    root: &Path,
    entries: &[WorktreeInfo],
    target: &str,
    run_bound: bool,
    dirty: bool,
    unpushed: bool,
) -> Result<CommandSpec, WorktreeRunError> {
    let hit = entries
        .iter()
        .find(|e| e.path == target)
        .ok_or_else(|| VcsError::UnknownWorktree(target.to_owned()))?;
    if run_bound {
        return Err(WorktreeRunError::BoundRun(target.to_owned()));
    }
    if dirty {
        return Err(WorktreeRunError::DirtyTree(target.to_owned()));
    }
    if unpushed {
        return Err(WorktreeRunError::UnpushedWork(target.to_owned()));
    }
    if hit.prunable.is_some() {
        return Err(VcsError::PrunableWorktree(hit.path.clone()).into());
    }
    if hit.bare {
        return Err(VcsError::BareWorktree(hit.path.clone()).into());
    }
    let r = root.to_string_lossy().into_owned();
    let args: Vec<String> = ["-C", r.as_str(), "worktree", "remove", target]
        .iter()
        .map(|s| s.to_string())
        .collect();
    Ok(CommandSpec::git(root, args))
}

/// Opt-in setup copy plan (RP-U7): only explicitly *named* relative
/// files — no globs, no parent escapes; env-class files (`.env`,
/// `.env.*`) refused unless the caller opts in by name (credential
/// decision stays in host config, never a default copy).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SetupCopyPlan {
    pub files: Vec<String>,
}

fn env_class(name: &str) -> bool {
    let file = Path::new(name)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(name);
    file == ".env" || file.starts_with(".env.")
}

pub fn plan_setup_copy(names: &[&str], allow_env: bool) -> Result<SetupCopyPlan, WorktreeRunError> {
    let refuse = |m: String| WorktreeRunError::SetupRefused(m);
    let mut files: Vec<String> = Vec::new();
    for name in names {
        let name: &str = name;
        let path = Path::new(name);
        if name.is_empty()
            || path.is_absolute()
            || name.contains(['*', '?', '[', ']', '\0'])
            || name.chars().any(|c| c.is_control())
            || path
                .components()
                .any(|c| matches!(c, std::path::Component::ParentDir))
        {
            return Err(refuse(format!("{name:?} is not a named relative file")));
        }
        if env_class(name) && !allow_env {
            return Err(refuse(format!(
                "{name:?} is env-class; copy requires explicit opt-in"
            )));
        }
        if !files.iter().any(|f| f == name) {
            files.push(name.to_owned());
        }
    }
    files.sort();
    Ok(SetupCopyPlan { files })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn info(path: &str, branch: Option<&str>) -> WorktreeInfo {
        WorktreeInfo {
            path: path.to_owned(),
            head_sha: None,
            branch: branch.map(str::to_owned),
            detached: branch.is_none(),
            bare: false,
            locked: None,
            prunable: None,
        }
    }

    #[test]
    fn create_refuses_by_name_while_p14_open_and_reuse_still_works() {
        let candidate = PathBuf::from("/tmp/managed/run-7");
        let err = plan_run_worktree(
            "/tmp/repo",
            "run-7",
            &candidate,
            "HEAD",
            &[info("/tmp/repo", Some("main"))],
            false,
            PER_REPO_WORKTREE_CAP,
            P14_RATIFIED,
        )
        .unwrap_err();
        assert!(matches!(err, WorktreeRunError::GateClosed), "{err:?}");
        assert!(err.to_string().contains("P14"), "{err}");
        // Reuse is list-side: the run's existing tree answers closed-gate.
        let existing = vec![
            info("/tmp/repo", Some("main")),
            info("/tmp/managed/run-7", Some("redchats/run-7")),
        ];
        let plan = plan_run_worktree(
            "/tmp/repo",
            "run-7",
            &candidate,
            "HEAD",
            &existing,
            false,
            PER_REPO_WORKTREE_CAP,
            P14_RATIFIED,
        )
        .unwrap();
        assert!(plan.reused && plan.create.is_none());
        assert_eq!(plan.branch, "redchats/run-7");
    }

    #[test]
    fn ratified_create_delegates_to_plan_create_and_cap_is_named() {
        let candidate = PathBuf::from("/tmp/managed/run-9");
        let existing = vec![info("/tmp/repo", Some("main"))];
        let plan = plan_run_worktree(
            "/tmp/repo",
            "run-9",
            &candidate,
            "HEAD",
            &existing,
            false,
            8,
            true,
        )
        .unwrap();
        let create = plan.create.expect("fresh allocation plans creation");
        assert_eq!(create.result.branch, "redchats/run-9");
        assert!(create.argv.args.iter().any(|a| a == "redchats/run-9"));
        let err = plan_run_worktree(
            "/tmp/repo",
            "run-9",
            &candidate,
            "HEAD",
            &existing,
            false,
            1,
            true,
        )
        .unwrap_err();
        assert!(err.to_string().contains("CapExceeded"), "{err}");
    }

    #[test]
    fn cleanup_refuses_bound_dirty_and_unpushed_by_name() {
        let entries = vec![info("/tmp/managed/run-1", Some("redchats/run-1"))];
        let root = Path::new("/tmp/repo");
        let bound =
            guard_cleanup(root, &entries, "/tmp/managed/run-1", true, false, false).unwrap_err();
        assert!(matches!(bound, WorktreeRunError::BoundRun(_)), "{bound:?}");
        let dirty =
            guard_cleanup(root, &entries, "/tmp/managed/run-1", false, true, false).unwrap_err();
        assert!(matches!(dirty, WorktreeRunError::DirtyTree(_)), "{dirty:?}");
        let unpushed =
            guard_cleanup(root, &entries, "/tmp/managed/run-1", false, false, true).unwrap_err();
        assert!(
            matches!(unpushed, WorktreeRunError::UnpushedWork(_)),
            "{unpushed:?}"
        );
        let spec =
            guard_cleanup(root, &entries, "/tmp/managed/run-1", false, false, false).unwrap();
        assert_eq!(
            spec.args,
            vec![
                "-C",
                "/tmp/repo",
                "worktree",
                "remove",
                "/tmp/managed/run-1"
            ]
        );
        let unknown =
            guard_cleanup(root, &entries, "/tmp/managed/ghost", false, false, false).unwrap_err();
        assert!(unknown.to_string().contains("UnknownWorktree"), "{unknown}");
    }

    #[test]
    fn setup_copy_names_only_and_never_env_by_default() {
        let ok = plan_setup_copy(&["notes.txt", "cfg/local.toml", "notes.txt"], false).unwrap();
        assert_eq!(ok.files, vec!["cfg/local.toml", "notes.txt"]);
        for bad in [".env", ".env.local", "*.env", "../secret", "/abs/path"] {
            let err = plan_setup_copy(&[bad], false).unwrap_err();
            assert!(
                matches!(err, WorktreeRunError::SetupRefused(_)),
                "{bad}: {err:?}"
            );
        }
        assert!(plan_setup_copy(&[".env"], true).is_ok(), "explicit opt-in");
    }
}
