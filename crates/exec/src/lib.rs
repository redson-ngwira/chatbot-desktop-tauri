//! Non-interactive exec runner and event processors.
//!
//! [`run_noninteractive`] executes an already-split word list with
//! no shell, gated by a `redchats-execpolicy-rules` [`Policy`]:
//! only an `Allow` verdict runs anything. `Prompt`, `PromptUser`,
//! and `Forbidden` verdicts fail closed with
//! [`ExecError::PolicyDenied`] — interactive approval is a host
//! concern handled elsewhere (the ticket/approval path), not here.
//!
//! The policy check uses the same heuristics fallback as the
//! agent-core shell handler: commands `redchats-shell-command`
//! classifies as read-only are allowed when no prefix rule matches,
//! and everything else (mutating or unknown) prompts — which here
//! means denied. Explicit prefix rules on the policy always win
//! over that fallback, in both directions.

pub mod cli;
pub mod events;
pub mod worktree;

use std::io;
use std::path::Path;
use std::process::Command;

use redchats_execpolicy_rules::{Decision, Policy};
use redchats_shell_command::{CommandClass, classify};

pub use events::ExecEvent;

/// Captured report of one [`run_noninteractive`] call.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExecReport {
    /// `Started`, any non-empty `Output`s, then `Completed`.
    pub events: Vec<ExecEvent>,
    /// Captured stdout (lossy UTF-8).
    pub stdout: String,
    /// Captured stderr (lossy UTF-8).
    pub stderr: String,
    /// Exit code, or `None` when terminated by a signal.
    pub code: Option<i32>,
}

/// Failures of the non-interactive runner.
#[derive(Debug, thiserror::Error)]
pub enum ExecError {
    /// The word list was empty (or its first word was blank).
    #[error("empty command")]
    EmptyCommand,
    /// The policy verdict was not `Allow`; nothing was executed.
    #[error("policy denied ({decision:?}): {words:?}")]
    PolicyDenied {
        /// The verdict that stopped execution.
        decision: Decision,
        /// The words that were not executed.
        words: Vec<String>,
    },
    /// The program could not be spawned (missing binary, bad cwd…).
    #[error("failed to spawn {program:?}: {source}")]
    Spawn {
        /// The program word that failed to spawn.
        program: String,
        #[source]
        source: io::Error,
    },
    /// A path is not inside the required worktree root.
    #[error("outside worktree: {path} is not under {root}", path = .path.display(), root = .root.display())]
    OutsideWorktree {
        /// The worktree root the path was required to be under.
        root: std::path::PathBuf,
        /// The offending path.
        path: std::path::PathBuf,
    },
    /// The command string could not be split into words.
    #[error("invalid shell command: {0}")]
    Parse(#[from] redchats_shell_command::ParseError),
}

/// Heuristics fallback for [`Policy::check`]: `Allow` for read-only
/// commands, `Prompt` for everything else (mutating, unknown, or
/// empty). Mirrors the classifier decision used by the agent-core
/// shell tool handler.
pub fn classify_decision(words: &[String]) -> Decision {
    match classify(words) {
        CommandClass::ReadOnly { .. } => Decision::Allow,
        _ => Decision::Prompt,
    }
}

/// Run `words` (program first, no shell) in `cwd` when — and only
/// when — `policy` allows it.
///
/// `Allow` runs the command directly via [`Command`] with stdout
/// and stderr captured separately. Any other verdict returns
/// [`ExecError::PolicyDenied`] without executing anything
/// (fail-closed; host approval flow lives elsewhere). An empty
/// word list returns [`ExecError::EmptyCommand`], and a spawn
/// failure returns [`ExecError::Spawn`]. There is no timeout: the
/// caller supervises any command that might not exit.
pub fn run_noninteractive(
    words: &[String],
    cwd: &Path,
    policy: &Policy,
) -> Result<ExecReport, ExecError> {
    let Some(program) = words.first() else {
        return Err(ExecError::EmptyCommand);
    };
    if program.trim().is_empty() {
        return Err(ExecError::EmptyCommand);
    }

    let evaluation = policy.check(words, &classify_decision);
    if evaluation.decision != Decision::Allow {
        return Err(ExecError::PolicyDenied {
            decision: evaluation.decision,
            words: words.to_vec(),
        });
    }

    let mut events = vec![ExecEvent::Started {
        words: words.to_vec(),
        cwd: cwd.display().to_string(),
    }];

    let output = Command::new(program)
        .args(&words[1..])
        .current_dir(cwd)
        .output()
        .map_err(|source| ExecError::Spawn {
            program: program.clone(),
            source,
        })?;

    let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
    let stderr = String::from_utf8_lossy(&output.stderr).into_owned();
    if !stdout.is_empty() {
        events.push(ExecEvent::Output {
            stream: "stdout".to_owned(),
            text: stdout.clone(),
        });
    }
    if !stderr.is_empty() {
        events.push(ExecEvent::Output {
            stream: "stderr".to_owned(),
            text: stderr.clone(),
        });
    }
    events.push(ExecEvent::Completed {
        code: output.status.code(),
        success: output.status.success(),
    });

    Ok(ExecReport {
        events,
        code: output.status.code(),
        stdout,
        stderr,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_root(tag: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("redchats-exec-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).expect("create temp root");
        root
    }

    fn words(list: &[&str]) -> Vec<String> {
        list.iter().map(|word| (*word).to_owned()).collect()
    }

    fn policy_with(prefix: &[&str], decision: Decision) -> Policy {
        let mut policy = Policy::empty();
        policy
            .add_prefix_rule(&words(prefix), decision)
            .expect("add prefix rule");
        policy
    }

    #[test]
    fn echo_runs_with_started_output_completed_events() {
        let root = temp_root("echo");
        // Empty policy: no rule matches `echo`, so the classify
        // fallback (read-only -> Allow) is what permits the run.
        let report = run_noninteractive(&words(&["echo", "hello"]), &root, &Policy::empty())
            .expect("echo should run");
        assert_eq!(report.stdout, "hello\n");
        assert_eq!(report.stderr, "");
        assert_eq!(report.code, Some(0));
        assert_eq!(
            report.events,
            vec![
                ExecEvent::Started {
                    words: words(&["echo", "hello"]),
                    cwd: root.display().to_string(),
                },
                ExecEvent::Output {
                    stream: "stdout".to_owned(),
                    text: "hello\n".to_owned(),
                },
                ExecEvent::Completed {
                    code: Some(0),
                    success: true,
                },
            ]
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn explicit_forbidden_touch_never_executes() {
        let root = temp_root("forbidden-touch");
        let policy = policy_with(&["touch"], Decision::Forbidden);
        let result = run_noninteractive(&words(&["touch", "marker.txt"]), &root, &policy);
        assert!(matches!(
            result,
            Err(ExecError::PolicyDenied {
                decision: Decision::Forbidden,
                ..
            })
        ));
        assert!(!root.join("marker.txt").exists(), "touch must not have run");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn empty_policy_prompts_mutating_touch_and_never_executes() {
        let root = temp_root("prompt-touch");
        // Empty policy: no rule matches `touch`, so the classify
        // fallback decides — mutating -> Prompt -> denied here.
        let result = run_noninteractive(&words(&["touch", "marker.txt"]), &root, &Policy::empty());
        assert!(matches!(
            result,
            Err(ExecError::PolicyDenied {
                decision: Decision::Prompt,
                ..
            })
        ));
        assert!(!root.join("marker.txt").exists(), "touch must not have run");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn empty_words_is_empty_command() {
        let root = temp_root("empty");
        assert!(matches!(
            run_noninteractive(&[], &root, &Policy::empty()),
            Err(ExecError::EmptyCommand)
        ));
        assert!(matches!(
            run_noninteractive(&words(&[""]), &root, &Policy::empty()),
            Err(ExecError::EmptyCommand)
        ));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn missing_program_is_spawn_error() {
        let root = temp_root("spawn-missing");
        // Explicit Allow: an unknown program would otherwise fall
        // through to the classify fallback's Prompt verdict.
        let policy = policy_with(&["redchats-no-such-program-xyz"], Decision::Allow);
        let result = run_noninteractive(&words(&["redchats-no-such-program-xyz"]), &root, &policy);
        assert!(matches!(result, Err(ExecError::Spawn { .. })), "{result:?}");
        let _ = std::fs::remove_dir_all(&root);
    }
}
