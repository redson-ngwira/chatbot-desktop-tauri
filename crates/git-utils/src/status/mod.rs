//! Repository status and diff statistics, executed for real.
//!
//! [`SystemGitRunner`] is the execution layer code-vcs was missing:
//! it implements the upstream `GitRunner` trait by spawning
//! `spec.program` (the argv builders set it to `"git"`) with
//! `spec.args` in `spec.cwd` via [`std::process::Command`] — no
//! shell string is ever built. A spawn `NotFound` is reported with
//! the crate's not-found sentinel so [`SystemGitRunner::run_checked`]
//! can classify it as `GitUtilsError::GitNotFound`.
//!
//! [`repo_status`] wraps code-vcs `status_argv` + `parse_porcelain_z`
//! and [`diff_stat`] wraps `numstat_argv` + `parse_numstat_z`; the
//! upstream parsers are reused verbatim, not duplicated. Note the
//! upstream `GitOutput` carries stdout as a `String`, so non-UTF-8
//! paths in `-z` output arrive lossily decoded.

use crate::{GIT_NOT_FOUND_PREFIX, Result, run_checked};
use redchats_code_vcs::git::{numstat_argv, parse_numstat_z, parse_porcelain_z, status_argv};
use redchats_code_vcs::{CommandSpec, GitOutput, GitRunner, VcsError};
use std::path::Path;
use std::process::Command;

pub use redchats_code_vcs::git::{GitFileChange, NumstatEntry};

/// Real [`GitRunner`]: spawns the spec's program/argv/cwd directly.
#[derive(Debug, Clone, Copy, Default)]
pub struct SystemGitRunner;

impl SystemGitRunner {
    /// Run `spec` and classify failures into [`GitUtilsError`]
    /// (missing binary, not-a-repo, other non-zero exits).
    pub fn run_checked(&self, spec: &CommandSpec) -> Result<GitOutput> {
        run_checked(self, spec)
    }
}

impl GitRunner for SystemGitRunner {
    fn run(&self, spec: &CommandSpec) -> std::result::Result<GitOutput, VcsError> {
        if !spec.cwd.exists() {
            return Err(VcsError::Runner(format!(
                "cwd does not exist: {}",
                spec.cwd.display()
            )));
        }
        let spawned = Command::new(&spec.program)
            .args(&spec.args)
            .current_dir(&spec.cwd)
            .output();
        match spawned {
            Ok(out) => Ok(GitOutput {
                success: out.status.success(),
                stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
                stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
            }),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Err(VcsError::Runner(format!(
                "{GIT_NOT_FOUND_PREFIX}: {}: {e}",
                spec.program
            ))),
            Err(e) => Err(VcsError::Runner(format!(
                "failed to run {}: {e}",
                spec.program
            ))),
        }
    }
}

/// `git status --porcelain=v1 -z` for `root`, parsed upstream-style.
/// Untracked files are listed individually (`--untracked-files=all`
/// comes from code-vcs `status_argv`); added/deleted counts stay
/// `None` here — use [`diff_stat`] for those.
pub fn repo_status(root: &Path) -> Result<Vec<GitFileChange>> {
    repo_status_with_runner(&SystemGitRunner, root)
}

/// [`repo_status`] with an explicit runner (tests, host injection).
pub fn repo_status_with_runner<R: GitRunner>(
    runner: &R,
    root: &Path,
) -> Result<Vec<GitFileChange>> {
    let out = run_checked(runner, &status_argv(root))?;
    Ok(parse_porcelain_z(out.stdout.as_bytes())?)
}

/// `git diff --numstat -z [--cached] --` for `root`, parsed
/// upstream-style. Binary files carry `None` counts.
pub fn diff_stat(root: &Path, staged: bool) -> Result<Vec<NumstatEntry>> {
    diff_stat_with_runner(&SystemGitRunner, root, staged)
}

/// [`diff_stat`] with an explicit runner (tests, host injection).
pub fn diff_stat_with_runner<R: GitRunner>(
    runner: &R,
    root: &Path,
    staged: bool,
) -> Result<Vec<NumstatEntry>> {
    let out = run_checked(runner, &numstat_argv(root, staged))?;
    Ok(parse_numstat_z(out.stdout.as_bytes())?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::GitUtilsError;
    use std::cell::RefCell;
    use std::collections::VecDeque;

    struct FakeRunner {
        outputs: RefCell<VecDeque<GitOutput>>,
        specs: RefCell<Vec<CommandSpec>>,
    }

    impl FakeRunner {
        fn new(stdout: &str) -> Self {
            Self {
                outputs: RefCell::new(VecDeque::from([GitOutput {
                    success: true,
                    stdout: stdout.to_owned(),
                    stderr: String::new(),
                }])),
                specs: RefCell::new(Vec::new()),
            }
        }
    }

    impl GitRunner for FakeRunner {
        fn run(&self, spec: &CommandSpec) -> std::result::Result<GitOutput, VcsError> {
            self.specs.borrow_mut().push(spec.clone());
            self.outputs
                .borrow_mut()
                .pop_front()
                .ok_or_else(|| VcsError::Runner("no scripted output".into()))
        }
    }

    #[test]
    fn repo_status_parses_porcelain_via_fake_runner() {
        let runner = FakeRunner::new(" M a.rs\0?? b.txt\0");
        let got = repo_status_with_runner(&runner, Path::new("/repo")).unwrap();
        assert_eq!(got.len(), 2);
        assert_eq!(
            (got[0].path.as_str(), got[0].kind.as_str()),
            ("a.rs", "modified")
        );
        assert_eq!(
            (got[1].path.as_str(), got[1].kind.as_str()),
            ("b.txt", "untracked")
        );
        let spec = &runner.specs.borrow()[0];
        assert_eq!(spec.program, "git");
        assert_eq!(
            spec.args.join(" "),
            "-C /repo status --porcelain=v1 -z --untracked-files=all"
        );
    }

    #[test]
    fn diff_stat_parses_numstat_and_marks_staged() {
        let runner = FakeRunner::new("2\t1\tsrc.rs\0-\t-\timg.png\0");
        let got = diff_stat_with_runner(&runner, Path::new("/repo"), true).unwrap();
        assert_eq!(
            got[0],
            NumstatEntry {
                path: "src.rs".into(),
                added: Some(2),
                deleted: Some(1),
            }
        );
        assert_eq!((got[1].added, got[1].deleted), (None, None));
        assert!(
            runner.specs.borrow()[0]
                .args
                .iter()
                .any(|a| a == "--cached")
        );

        let runner = FakeRunner::new("");
        assert!(
            diff_stat_with_runner(&runner, Path::new("/repo"), false)
                .unwrap()
                .is_empty()
        );
        assert!(
            !runner.specs.borrow()[0]
                .args
                .iter()
                .any(|a| a == "--cached")
        );
    }

    #[test]
    fn system_runner_missing_binary_is_git_not_found() {
        let spec = CommandSpec {
            program: "redchats-no-such-git-binary-xyz".into(),
            args: vec!["--version".into()],
            cwd: std::env::temp_dir(),
        };
        let err = SystemGitRunner.run_checked(&spec).unwrap_err();
        assert!(matches!(err, GitUtilsError::GitNotFound { .. }), "{err:?}");
    }

    #[test]
    fn system_runner_missing_cwd_errors() {
        let cwd = std::env::temp_dir().join(format!(
            "redchats-git-utils-nope-{}-status",
            std::process::id()
        ));
        let spec = CommandSpec {
            program: "git".into(),
            args: vec!["--version".into()],
            cwd,
        };
        let err = SystemGitRunner.run_checked(&spec).unwrap_err();
        assert!(err.to_string().contains("cwd does not exist"), "{err}");
    }
}
