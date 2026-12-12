//! Shell tool handler: policy-gated process execution — direct by
//! default, sandboxable on opt-in.
//!
//! [`ToolHandlers::shell_tool`] splits the command with
//! `redchats-shell-command::split_words`, classifies it, and asks
//! the execpolicy [`Policy`] for a decision (with the caller's
//! classifier as the heuristics fallback). Only an `Allow` verdict
//! runs anything.
//!
//! How an allowed command runs depends on the handlers'
//! `sandbox_policy`:
//!
//! - `None` (the default — see [`ToolHandlers::new`]): **direct
//!   execution** via `std::process::Command` — program plus
//!   arguments, no shell — with the workspace root as the working
//!   directory and stdout/stderr captured. There is no sandbox in
//!   this mode; this is documented honestly rather than implied
//!   away.
//! - `Some(policy)`: the command is planned with
//!   `redchats_sandboxing::plan_for` and run through
//!   `redchats_linux_sandbox::run_sandboxed` (bubblewrap), with the
//!   workspace root as the working directory. This path is
//!   **fail-closed**: if the sandbox backend is missing, the plan
//!   is invalid, or the launcher cannot even be spawned, the
//!   outcome is [`ShellOutcome::SandboxUnavailable`] and *nothing
//!   runs* — the handler never falls back to a direct host run
//!   when sandboxing was requested. Hosts opt in by passing
//!   `AgentConfig::sandbox` through
//!   [`ToolHandlers::sandboxed_from_config`]; this handler does not
//!   read config itself.
//!
//! Every run is **bounded** by the handlers' command timeout
//! (default 60s, the bound the tool descriptions promise): a child
//! that outlives it is killed and reported as an `Executed` outcome
//! with partial output, a timeout note on stderr, and no exit code
//! — never an indefinite block on the turn. Shell operators (`>`,
//! `|`, `;`, ...) are not interpreted — they are literal arguments
//! (and redirection-shaped commands classify as mutating, so they
//! normally need approval).

use std::process::Command;

use redchats_execpolicy_rules::{Decision, Policy};
use redchats_linux_sandbox::{
    SandboxError, SandboxOutput, run_bounded, run_sandboxed_with_timeout,
};
use redchats_sandboxing::plan_for;
use redchats_shell_command::{CommandClass, classify, split_words};

use super::ToolHandlers;

/// Outcome of a shell-tool invocation.
///
/// `Prompt`/`PromptUser` policy verdicts map to `NeedsApproval` and
/// `Forbidden` verdicts map to `Forbidden`; neither runs the
/// command. A sandbox-requested run that could not be executed
/// sandboxed maps to `SandboxUnavailable` — again without running
/// anything (in particular, never directly on the host).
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
    /// The handlers carry a sandbox policy, but the command was not
    /// executed sandboxed: the sandbox backend (bwrap) is missing,
    /// the sandbox plan was invalid, or the launcher could not be
    /// spawned. Nothing was run — there is deliberately no fallback
    /// to direct execution when sandboxing was requested.
    SandboxUnavailable {
        /// Why no sandboxed execution happened.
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
    /// An `Allow` verdict runs the command sandboxed when these
    /// handlers carry a sandbox policy, and directly on the host
    /// otherwise (the default). See the module docs for the
    /// no-shell, bounded-timeout, and fail-closed semantics.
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
    /// root, capturing output.
    ///
    /// Sandboxed handlers plan the command and run it through the
    /// fail-closed sandbox launcher (see the module docs); direct
    /// handlers spawn it themselves. Both paths are bounded by the
    /// handlers' command timeout. Direct spawn failures are
    /// reported as an `Executed` outcome with `code: None` and the
    /// failure in `stderr` (see [`ShellOutcome::Executed`]) — kept
    /// for backward compatibility; the sandboxed path instead maps
    /// every launcher error to
    /// [`ShellOutcome::SandboxUnavailable`] because there the
    /// command definitely did not run.
    fn run(&self, words: &[String]) -> ShellOutcome {
        let timeout = self.command_timeout();
        if let Some(policy) = self.sandbox_policy() {
            let plan = plan_for(policy, words, self.root());
            return outcome_from_sandbox_result(run_sandboxed_with_timeout(&plan, timeout));
        }
        let (program, args) = words.split_first().expect("non-empty words");
        match run_bounded(
            Command::new(program).args(args).current_dir(self.root()),
            timeout,
        ) {
            Ok(output) => {
                let mut stderr = String::from_utf8_lossy(&output.stderr).into_owned();
                if output.timed_out {
                    stderr.push_str(&format!(
                        "\n[redchats] command timed out after {}s and was killed",
                        timeout.as_secs()
                    ));
                }
                ShellOutcome::Executed {
                    stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
                    stderr,
                    code: output.status.code(),
                }
            }
            Err(source) => ShellOutcome::Executed {
                stdout: String::new(),
                stderr: format!("failed to start command {program}: {source}"),
                code: None,
            },
        }
    }
}

/// Map a sandbox-launcher result to a [`ShellOutcome`].
///
/// `Ok` becomes `Executed` with the sandboxed child's captured
/// output and exit code (including non-zero exits — the child ran).
/// **Every** `Err` becomes `SandboxUnavailable`: `BackendMissing`
/// (no bwrap in `PATH`), `InvalidPlan` (the plan was not an
/// applicable bwrap plan), and `Spawn` (bwrap could not be started)
/// all mean the command did not run, so claiming `Executed` — or
/// quietly running the command directly instead — would be false.
/// The caller must never fall back to direct execution on this
/// outcome; that fail-closed rule is the point of the variant.
fn outcome_from_sandbox_result(result: Result<SandboxOutput, SandboxError>) -> ShellOutcome {
    match result {
        Ok(output) => ShellOutcome::Executed {
            stdout: output.stdout_lossy(),
            stderr: output.stderr_lossy(),
            code: output.exit_code(),
        },
        Err(source) => ShellOutcome::SandboxUnavailable {
            reason: source.to_string(),
        },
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
mod tests;
