//! Worktree listing and creation argv.
//!
//! Listing wraps the code-vcs parsers instead of duplicating them:
//! `worktree_list_argv` builds the spec and `parse_worktree_list`
//! (already fixture-tested upstream) parses it; this module's
//! [`parse_worktree_list_output`] is the thin crate-local entry
//! point over it. [`worktree_add_argv`] mirrors the argv shape of
//! code-vcs `plan_create` (`worktree add -b <branch> <path> [base]`)
//! with validation delegated to code-vcs `validate_branch_name` and
//! `validate_base_ref`.

use crate::status::SystemGitRunner;
use crate::{GitUtilsError, Result, run_checked};
use redchats_code_vcs::git::CommandSpec;
use redchats_code_vcs::pull_request::validate_branch_name;
use redchats_code_vcs::worktrees::{validate_base_ref, worktree_list_argv};
use redchats_code_vcs::{GitRunner, VcsError};
use std::path::Path;

pub use redchats_code_vcs::worktrees::WorktreeInfo;

/// Parse `git worktree list --porcelain` output by delegating to
/// code-vcs `parse_worktree_list` (quoted paths, locked/prunable
/// reasons, detached and bare entries).
pub fn parse_worktree_list_output(output: &str) -> Result<Vec<WorktreeInfo>> {
    Ok(redchats_code_vcs::parse_worktree_list(output)?)
}

/// All worktrees of the repository at `root`.
pub fn list_worktrees(root: &Path) -> Result<Vec<WorktreeInfo>> {
    list_worktrees_with_runner(&SystemGitRunner, root)
}

/// [`list_worktrees`] with an explicit runner (tests, injection).
pub fn list_worktrees_with_runner<R: GitRunner>(
    runner: &R,
    root: &Path,
) -> Result<Vec<WorktreeInfo>> {
    let out = run_checked(runner, &worktree_list_argv(root))?;
    parse_worktree_list_output(&out.stdout)
}

/// Build (but do not run) `git -C <root> worktree add -b <branch>
/// <path> [<base_ref>]`. `branch` is validated with code-vcs
/// `validate_branch_name` and `base_ref`, when given, with
/// code-vcs `validate_base_ref`; `path` must be non-empty, must not
/// start with `-` (option injection), and must not contain control
/// characters.
pub fn worktree_add_argv(
    root: &Path,
    path: &Path,
    branch: &str,
    base_ref: Option<&str>,
) -> Result<CommandSpec> {
    validate_branch_name(branch)?;
    if let Some(reference) = base_ref {
        validate_base_ref(reference)?;
    }
    if root.as_os_str().is_empty() {
        return Err(GitUtilsError::Vcs(VcsError::InvalidPath(
            String::new(),
            "empty root",
        )));
    }
    let path_text = path.to_string_lossy().into_owned();
    if path_text.is_empty()
        || path_text.starts_with('-')
        || path_text.chars().any(|c| c.is_control())
    {
        return Err(GitUtilsError::Vcs(VcsError::InvalidPath(
            path_text,
            "unsafe worktree path",
        )));
    }
    let mut args = vec![
        "-C".to_owned(),
        root.to_string_lossy().into_owned(),
        "worktree".to_owned(),
        "add".to_owned(),
        "-b".to_owned(),
        branch.to_owned(),
        path_text,
    ];
    if let Some(reference) = base_ref {
        args.push(reference.to_owned());
    }
    Ok(CommandSpec::git(root, args))
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_code_vcs::GitOutput;
    use std::cell::RefCell;

    const SHA: &str = "0123456789abcdef0123456789abcdef01234567";

    struct FakeRunner {
        stdout: String,
        specs: RefCell<Vec<CommandSpec>>,
    }

    impl GitRunner for FakeRunner {
        fn run(&self, spec: &CommandSpec) -> std::result::Result<GitOutput, VcsError> {
            self.specs.borrow_mut().push(spec.clone());
            Ok(GitOutput {
                success: true,
                stdout: self.stdout.clone(),
                stderr: String::new(),
            })
        }
    }

    fn fixture() -> String {
        format!(
            "worktree /repo/main\nHEAD {SHA}\nbranch refs/heads/main\n\n\
             worktree /repo/feat\nHEAD {SHA}\nbranch refs/heads/feat/x\nlocked reason text\n\n\
             worktree /repo/det\nHEAD {SHA}\ndetached\n"
        )
    }

    #[test]
    fn parses_worktree_porcelain_fixture() {
        let got = parse_worktree_list_output(&fixture()).unwrap();
        assert_eq!(got.len(), 3);
        assert_eq!(got[0].branch.as_deref(), Some("main"));
        assert_eq!(got[1].branch.as_deref(), Some("feat/x"));
        assert_eq!(got[1].locked.as_deref(), Some("reason text"));
        assert!(got[2].detached && got[2].branch.is_none());
        let bad = format!("worktree /x\nHEAD {SHA}\nmystery field\n");
        assert!(parse_worktree_list_output(&bad).is_err());
    }

    #[test]
    fn lists_worktrees_via_fake_runner() {
        let runner = FakeRunner {
            stdout: fixture(),
            specs: RefCell::new(Vec::new()),
        };
        let got = list_worktrees_with_runner(&runner, Path::new("/repo/main")).unwrap();
        assert_eq!(got.len(), 3);
        assert_eq!(
            runner.specs.borrow()[0].args.join(" "),
            "-C /repo/main worktree list --porcelain"
        );
    }

    #[test]
    fn worktree_add_argv_shape_and_validation() {
        let root = Path::new("/repo");
        let target = Path::new("/worktrees/feat-x");
        let spec = worktree_add_argv(root, target, "feat/x", Some("origin/main")).unwrap();
        assert_eq!(spec.program, "git");
        assert_eq!(
            spec.args.join(" "),
            "-C /repo worktree add -b feat/x /worktrees/feat-x origin/main"
        );
        let spec = worktree_add_argv(root, target, "feat/x", None).unwrap();
        assert_eq!(
            spec.args.join(" "),
            "-C /repo worktree add -b feat/x /worktrees/feat-x"
        );
        for bad_branch in ["", "a..b", "-bad", "a b", "a~b"] {
            assert!(
                worktree_add_argv(root, target, bad_branch, None).is_err(),
                "{bad_branch:?}"
            );
        }
        for bad_base in ["-x", "a b", "..", ""] {
            assert!(
                worktree_add_argv(root, target, "feat/x", Some(bad_base)).is_err(),
                "{bad_base:?}"
            );
        }
        assert!(worktree_add_argv(root, Path::new("-evil"), "feat/x", None).is_err());
        assert!(worktree_add_argv(root, Path::new(""), "feat/x", None).is_err());
        assert!(worktree_add_argv(Path::new(""), target, "feat/x", None).is_err());
    }
}
