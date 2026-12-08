//! Single-file diffs.
//!
//! [`file_diff`] validates `path` with code-vcs
//! `validate_repo_relative_path` (and, through code-vcs
//! `action_argv`, its pathspec fence rejecting a leading `-` or
//! `:`), then runs `git diff --no-color -- <path>` through the
//! checked runner and returns stdout verbatim (empty when the file
//! is unchanged).

use crate::status::SystemGitRunner;
use crate::{Result, run_checked};
use redchats_code_vcs::git::{GitAction, action_argv, validate_repo_relative_path};
use redchats_code_vcs::{CommandSpec, GitRunner};
use std::path::Path;

/// `git -C <root> diff --no-color -- <path>` after validation.
pub fn file_diff_argv(root: &Path, path: &str) -> Result<CommandSpec> {
    validate_repo_relative_path(path)?;
    Ok(action_argv(
        root,
        &GitAction::Diff {
            path: path.to_owned(),
            staged: false,
        },
    )?)
}

/// Unstaged diff of `path` in `root` (empty string when unchanged).
pub fn file_diff(root: &Path, path: &str) -> Result<String> {
    file_diff_with_runner(&SystemGitRunner, root, path)
}

/// [`file_diff`] with an explicit runner (tests, injection).
pub fn file_diff_with_runner<R: GitRunner>(runner: &R, root: &Path, path: &str) -> Result<String> {
    let out = run_checked(runner, &file_diff_argv(root, path)?)?;
    Ok(out.stdout)
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_code_vcs::{GitOutput, VcsError};
    use std::cell::RefCell;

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

    #[test]
    fn returns_diff_and_builds_expected_argv() {
        let diff = "diff --git a/a.rs b/a.rs\n+two\n";
        let runner = FakeRunner {
            stdout: diff.into(),
            specs: RefCell::new(Vec::new()),
        };
        let got = file_diff_with_runner(&runner, Path::new("/repo"), "src/a.rs").unwrap();
        assert_eq!(got, diff);
        assert_eq!(
            runner.specs.borrow()[0].args.join(" "),
            "-C /repo diff --no-color -- src/a.rs"
        );
        let spec = file_diff_argv(Path::new("/repo"), "a.rs").unwrap();
        assert_eq!(spec.program, "git");
        assert_eq!(spec.args.join(" "), "-C /repo diff --no-color -- a.rs");
    }

    #[test]
    fn rejects_unsafe_paths_without_running() {
        let runner = FakeRunner {
            stdout: String::new(),
            specs: RefCell::new(Vec::new()),
        };
        for bad in ["", "/abs.rs", "../x.rs", "a//b.rs", "-f", ":(magic)x.rs"] {
            assert!(
                file_diff_with_runner(&runner, Path::new("/repo"), bad).is_err(),
                "{bad:?}"
            );
        }
        assert!(runner.specs.borrow().is_empty());
    }
}
