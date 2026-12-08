//! Recent-commit listing.
//!
//! The one fresh parser in this crate: code-vcs has no `git log`
//! parser, so [`parse_log_output`] splits `git log --format=%H%x09%s`
//! lines on the first TAB, reusing code-vcs `parse_head_sha` to
//! validate each sha (40-hex sha1 or 64-hex sha256). Subjects are
//! kept verbatim — including any further TABs. A repository with no
//! commits yet makes `git log` fail, which surfaces as
//! `GitUtilsError::CommandFailed` from [`recent_commits`], not as an
//! empty list.

use crate::status::SystemGitRunner;
use crate::{GitUtilsError, Result, run_checked};
use redchats_code_vcs::GitRunner;
use redchats_code_vcs::git::CommandSpec;
use redchats_code_vcs::pull_request::parse_head_sha;
use serde::{Deserialize, Serialize};
use std::path::Path;

/// Smallest accepted [`recent_commits`] limit after clamping.
pub const MIN_LIMIT: usize = 1;
/// Largest accepted [`recent_commits`] limit after clamping.
pub const MAX_LIMIT: usize = 100;

/// Clamp a requested commit limit into `1..=100`.
pub fn clamp_limit(limit: usize) -> usize {
    limit.clamp(MIN_LIMIT, MAX_LIMIT)
}

/// One `git log` row: full sha plus one-line subject.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitInfo {
    pub sha: String,
    pub subject: String,
}

/// Parse `git log --format=%H%x09%s` output: one `sha<TAB>subject`
/// per line, sha validated via code-vcs `parse_head_sha`. Empty
/// input parses to an empty list; a line without a TAB, or with a
/// bad sha, is an error.
pub fn parse_log_output(output: &str) -> Result<Vec<CommitInfo>> {
    let mut out = Vec::new();
    for line in output.lines() {
        let Some((sha, subject)) = line.split_once('\t') else {
            return Err(GitUtilsError::Parse(format!(
                "log line missing TAB separator: {line:?}"
            )));
        };
        let sha = parse_head_sha(sha)?;
        out.push(CommitInfo {
            sha,
            subject: subject.to_owned(),
        });
    }
    Ok(out)
}

/// `git -C <root> log --format=%H%x09%s -n <clamped limit>`.
pub fn recent_commits_argv(root: &Path, limit: usize) -> CommandSpec {
    CommandSpec::git(
        root,
        vec![
            "-C".to_owned(),
            root.to_string_lossy().into_owned(),
            "log".to_owned(),
            "--format=%H%x09%s".to_owned(),
            "-n".to_owned(),
            clamp_limit(limit).to_string(),
        ],
    )
}

/// Most recent commits in `root`, newest first; `limit` is clamped
/// to `1..=100`.
pub fn recent_commits(root: &Path, limit: usize) -> Result<Vec<CommitInfo>> {
    recent_commits_with_runner(&SystemGitRunner, root, limit)
}

/// [`recent_commits`] with an explicit runner (tests, injection).
pub fn recent_commits_with_runner<R: GitRunner>(
    runner: &R,
    root: &Path,
    limit: usize,
) -> Result<Vec<CommitInfo>> {
    let out = run_checked(runner, &recent_commits_argv(root, limit))?;
    parse_log_output(&out.stdout)
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_code_vcs::{GitOutput, VcsError};
    use std::cell::RefCell;

    const SHA_A: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const SHA_B: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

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
    fn parses_log_fixture() {
        let fixture = format!("{SHA_A}\tinitial commit\n{SHA_B}\tsubject\twith tab\n");
        let got = parse_log_output(&fixture).unwrap();
        assert_eq!(
            got,
            vec![
                CommitInfo {
                    sha: SHA_A.into(),
                    subject: "initial commit".into(),
                },
                CommitInfo {
                    sha: SHA_B.into(),
                    subject: "subject\twith tab".into(),
                },
            ]
        );
        assert!(parse_log_output("").unwrap().is_empty());
    }

    #[test]
    fn rejects_bad_lines() {
        assert!(matches!(
            parse_log_output("no tab here\n"),
            Err(GitUtilsError::Parse(_))
        ));
        // Bad sha: wrapped upstream parse error, not a silent skip.
        assert!(parse_log_output("abc123\tsubject\n").is_err());
        let bad = format!("{}\n", "g".repeat(40));
        assert!(parse_log_output(&bad).is_err());
    }

    #[test]
    fn limit_is_clamped_in_argv() {
        let root = Path::new("/repo");
        let last = |limit: usize| recent_commits_argv(root, limit).args.pop().unwrap();
        assert_eq!(last(0), "1");
        assert_eq!(last(7), "7");
        assert_eq!(last(250), "100");
        let spec = recent_commits_argv(root, 5);
        assert_eq!(spec.program, "git");
        assert_eq!(spec.args.join(" "), "-C /repo log --format=%H%x09%s -n 5");
    }

    #[test]
    fn recent_commits_via_fake_runner() {
        let runner = FakeRunner {
            stdout: format!("{SHA_A}\tonly commit\n"),
            specs: RefCell::new(Vec::new()),
        };
        let got = recent_commits_with_runner(&runner, Path::new("/repo"), 0).unwrap();
        assert_eq!(got.len(), 1);
        assert_eq!(got[0].subject, "only commit");
        assert_eq!(runner.specs.borrow()[0].args.last().unwrap(), "1");
    }
}
