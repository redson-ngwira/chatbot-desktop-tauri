//! Shell tool handler: policy-gated direct process execution.
//!
//! [`ToolHandlers::shell_tool`] splits the command with
//! `redchats-shell-command::split_words`, classifies it, and asks
//! the execpolicy [`Policy`] for a decision (with the caller's
//! classifier as the heuristics fallback). Only an `Allow` verdict
//! runs anything. Execution uses `std::process::Command` directly —
//! program plus arguments, no shell — with the workspace root as
//! the working directory and stdout/stderr captured.
//!
//! There is deliberately **no timeout**: the handler waits until
//! the process exits. Callers who need bounded waits must supervise
//! or wrap execution themselves; a command that never exits will
//! block the turn. Shell operators (`>`, `|`, `;`, ...) are not
//! interpreted — they are literal arguments (and redirection-shaped
//! commands classify as mutating, so they normally need approval).

use std::process::Command;

use redchats_execpolicy_rules::{Decision, Policy};
use redchats_shell_command::{CommandClass, classify, split_words};

use super::ToolHandlers;

/// Outcome of a shell-tool invocation.
///
/// `Prompt`/`PromptUser` policy verdicts map to `NeedsApproval` and
/// `Forbidden` verdicts map to `Forbidden`; neither runs the
/// command.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ShellOutcome {
    /// The command ran. `code` is the exit code, or `None` when the
    /// process was terminated by a signal — or could not be started
    /// at all, in which case `stderr` carries the spawn failure.
    Executed {
        /// Captured stdout (lossy UTF-8).
        stdout: String,
        /// Captured stderr (lossy UTF-8).
        stderr: String,
        /// Process exit code, if it exited normally.
        code: Option<i32>,
    },
    /// The command needs approval before it may run.
    NeedsApproval {
        /// The command as supplied.
        command: String,
        /// Why approval is needed.
        reason: String,
    },
    /// The command is forbidden and was not run.
    Forbidden {
        /// The command as supplied.
        command: String,
        /// Why the command is forbidden.
        reason: String,
    },
}

impl ToolHandlers {
    /// Run `command` under `policy` when — and only when — the
    /// policy verdict is `Allow`.
    ///
    /// `classifier` is the heuristics fallback handed to
    /// [`Policy::check`]: consulted only when no prefix rule
    /// matches, it maps a word list to a [`Decision`] (typically
    /// built from `redchats-shell-command::classify`, e.g. via
    /// `Guardian::classifier_decision`).
    ///
    /// See the module docs for the no-shell, no-timeout execution
    /// semantics.
    pub fn shell_tool<F>(&self, command: &str, policy: &Policy, classifier: F) -> ShellOutcome
    where
        F: Fn(&[String]) -> Decision,
    {
        let words = match split_words(command) {
            Ok(words) if !words.is_empty() => words,
            Ok(_) => {
                return ShellOutcome::Forbidden {
                    command: command.to_owned(),
                    reason: "empty command".to_owned(),
                };
            }
            Err(source) => {
                return ShellOutcome::Forbidden {
                    command: command.to_owned(),
                    reason: format!("unparseable shell command: {source}"),
                };
            }
        };
        let class = classify(&words);
        let evaluation = policy.check(&words, &classifier);
        match evaluation.decision {
            Decision::Allow => self.run(&words),
            Decision::Prompt | Decision::PromptUser => ShellOutcome::NeedsApproval {
                command: command.to_owned(),
                reason: format!("policy requires approval for {class:?} command; not executed"),
            },
            Decision::Forbidden => ShellOutcome::Forbidden {
                command: command.to_owned(),
                reason: policy_reason(&evaluation)
                    .unwrap_or_else(|| format!("policy forbids {class:?} command; not executed")),
            },
        }
    }

    /// Execute an allowed command with no shell, in the workspace
    /// root, capturing output. Spawn failures are reported as an
    /// `Executed` outcome with `code: None` and the failure in
    /// `stderr` (see [`ShellOutcome::Executed`]).
    fn run(&self, words: &[String]) -> ShellOutcome {
        let (program, args) = words.split_first().expect("non-empty words");
        match Command::new(program)
            .args(args)
            .current_dir(self.root())
            .output()
        {
            Ok(output) => ShellOutcome::Executed {
                stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
                stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
                code: output.status.code(),
            },
            Err(source) => ShellOutcome::Executed {
                stdout: String::new(),
                stderr: format!("failed to start command {program}: {source}"),
                code: None,
            },
        }
    }
}

/// First justification carried by a matching rule, if any.
fn policy_reason(evaluation: &redchats_execpolicy_rules::Evaluation) -> Option<String> {
    evaluation
        .matched_rules
        .iter()
        .find_map(|matched| match matched {
            redchats_execpolicy_rules::RuleMatch::PrefixRuleMatch {
                justification: Some(justification),
                ..
            } => Some(justification.clone()),
            _ => None,
        })
}

/// Echo [`CommandClass`] for callers building classifier closures
/// from `classify` (read-only allows, everything else prompts) when
/// no guardian is in play.
pub fn classify_decision(words: &[String]) -> Decision {
    match classify(words) {
        CommandClass::ReadOnly { .. } => Decision::Allow,
        _ => Decision::Prompt,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::guardian::Guardian;
    use crate::tools::handlers::temp_root;
    use redchats_config::AgentConfig;

    fn setup(tag: &str) -> (ToolHandlers, std::path::PathBuf) {
        let root = temp_root(tag);
        let handlers = ToolHandlers::new(root.clone()).expect("handlers");
        (handlers, root)
    }

    #[test]
    fn allowlisted_echo_executes_and_captures() {
        let (handlers, root) = setup("shell-echo");
        let guardian = Guardian::from_config(&AgentConfig {
            allowlist: vec!["echo".to_owned()],
            ..AgentConfig::default()
        });
        let outcome = handlers.shell_tool("echo hello", &guardian.policy, |words: &[String]| {
            guardian.classifier_decision(words)
        });
        assert_eq!(
            outcome,
            ShellOutcome::Executed {
                stdout: "hello\n".to_owned(),
                stderr: String::new(),
                code: Some(0),
            }
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn mutating_touch_needs_approval_and_is_not_executed() {
        let (handlers, root) = setup("shell-touch");
        let guardian = Guardian::from_config(&AgentConfig {
            allowlist: vec!["echo".to_owned()],
            ..AgentConfig::default()
        });
        let outcome = handlers.shell_tool(
            "touch marker.txt",
            &guardian.policy,
            |words: &[String]| guardian.classifier_decision(words),
        );
        match outcome {
            ShellOutcome::NeedsApproval { command, reason } => {
                assert_eq!(command, "touch marker.txt");
                assert!(reason.contains("Mutating"), "{reason}");
            }
            other => panic!("expected NeedsApproval, got {other:?}"),
        }
        assert!(!root.join("marker.txt").exists(), "touch must not have run");
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn destructive_prefix_is_forbidden_and_not_executed() {
        let (handlers, root) = setup("shell-forbidden");
        let guardian = Guardian::from_config(&AgentConfig::default());
        let outcome = handlers.shell_tool("rm -rf /", &guardian.policy, |words: &[String]| {
            guardian.classifier_decision(words)
        });
        assert!(
            matches!(outcome, ShellOutcome::Forbidden { .. }),
            "{outcome:?}"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn prompt_user_and_forbidden_fallbacks_never_run() {
        // The fallback classifier itself can forbid/prompt; policy
        // rules aside, those verdicts must not execute either.
        let (handlers, root) = setup("shell-fallback");
        let prompted = handlers.shell_tool("touch marker.txt", &Policy::empty(), |_| {
            Decision::PromptUser
        });
        assert!(matches!(prompted, ShellOutcome::NeedsApproval { .. }));
        let forbidden = handlers.shell_tool("echo hi", &Policy::empty(), |_| Decision::Forbidden);
        assert!(matches!(forbidden, ShellOutcome::Forbidden { .. }));
        assert!(!root.join("marker.txt").exists());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn read_only_runs_under_plain_classifier_without_rules() {
        let (handlers, root) = setup("shell-readonly");
        let outcome = handlers.shell_tool("echo hi", &Policy::empty(), classify_decision);
        assert_eq!(
            outcome,
            ShellOutcome::Executed {
                stdout: "hi\n".to_owned(),
                stderr: String::new(),
                code: Some(0),
            }
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn unparseable_and_empty_commands_are_forbidden() {
        let (handlers, root) = setup("shell-unparseable");
        for command in ["", "   ", "echo \"unterminated"] {
            let outcome = handlers.shell_tool(command, &Policy::empty(), classify_decision);
            assert!(
                matches!(outcome, ShellOutcome::Forbidden { .. }),
                "{command:?}: {outcome:?}"
            );
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn nonzero_exit_is_reported_in_code() {
        let (handlers, root) = setup("shell-exit");
        let outcome = handlers.shell_tool("false", &Policy::empty(), |_| Decision::Allow);
        assert_eq!(
            outcome,
            ShellOutcome::Executed {
                stdout: String::new(),
                stderr: String::new(),
                code: Some(1),
            }
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn missing_program_is_executed_with_spawn_failure_on_stderr() {
        let (handlers, root) = setup("shell-missing-program");
        let outcome = handlers.shell_tool("redchats-no-such-program-xyz", &Policy::empty(), |_| {
            Decision::Allow
        });
        match outcome {
            ShellOutcome::Executed {
                stdout,
                stderr,
                code: None,
            } => {
                assert!(stdout.is_empty());
                assert!(stderr.contains("failed to start"), "{stderr}");
            }
            other => panic!("expected Executed/None, got {other:?}"),
        }
        let _ = std::fs::remove_dir_all(&root);
    }
}
