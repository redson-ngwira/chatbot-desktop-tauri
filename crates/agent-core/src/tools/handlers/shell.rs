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
        self.shell_tool_background(command, policy, classifier, false, None)
    }

    /// [`shell_tool`](Self::shell_tool) with an explicit background
    /// request: the command starts detached, returns immediately
    /// with its task id and log path, and keeps running — poll it
    /// with the `background_tasks` tool. Foreground runs that hit
    /// the timeout auto-background the same way (when a background
    /// log directory is configured) instead of being killed.
    pub fn shell_tool_background<F>(
        &self,
        command: &str,
        policy: &Policy,
        classifier: F,
        background: bool,
        cancel: Option<&crate::session::turn_loop::TurnCancel>,
    ) -> ShellOutcome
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
            Decision::Allow => self.run(&words, background, cancel),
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
    fn run(
        &self,
        words: &[String],
        background: bool,
        cancel: Option<&crate::session::turn_loop::TurnCancel>,
    ) -> ShellOutcome {
        if background && !self.background_enabled() {
            return ShellOutcome::Forbidden {
                command: words.join(" "),
                reason: "background execution is unavailable in this host (no background log directory configured); run the command in the foreground or start a dev server with start_dev_server".to_owned(),
            };
        }
        if self.background_enabled() {
            return self.run_logged(words, background, cancel);
        }
        self.run_bounded_paths(words)
    }

    /// Foreground run with piped capture (no background support):
    /// the pre-existing bounded paths.
    fn run_bounded_paths(&self, words: &[String]) -> ShellOutcome {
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

    /// Logged run (background configured): spawn in its own process
    /// group with output appended to a per-task log file. Explicit
    /// `background` returns immediately; a foreground run that hits
    /// the timeout is **moved to the background** (Claude Code /
    /// Cursor CLI semantics) instead of killed, and sits in the
    /// registry for `background_tasks` list/read/kill. Output is
    /// merged stdout+stderr in the log (the foreground piped paths
    /// keep the streams separate).
    fn run_logged(
        &self,
        words: &[String],
        background: bool,
        cancel: Option<&crate::session::turn_loop::TurnCancel>,
    ) -> ShellOutcome {
        let timeout = self.command_timeout();
        let sandboxed = self.sandbox_policy().is_some();
        let (program, args): (String, Vec<String>) = if let Some(policy) = self.sandbox_policy() {
            let plan = plan_for(policy, words, self.root());
            if !plan.applied || !redchats_sandboxing::detect_backend().available {
                let reason = if !plan.applied {
                    "invalid sandbox plan: plan is not marked applied".to_owned()
                } else {
                    format!("sandbox backend not found in PATH: {} (refusing to run unsandboxed)", plan.program)
                };
                return ShellOutcome::SandboxUnavailable { reason };
            }
            (plan.program, plan.args)
        } else {
            (words[0].clone(), words[1..].to_vec())
        };
        let dir = self.background_dir().expect("background_enabled checked");
        let _ = std::fs::create_dir_all(dir);
        let id = self.next_background_id();
        let log_path = dir.join(format!("{id}.log"));
        let log_file = match std::fs::File::create(&log_path) {
            Ok(file) => file,
            Err(source) => {
                return ShellOutcome::Executed {
                    stdout: String::new(),
                    stderr: format!("failed to create background log {}: {source}", log_path.display()),
                    code: None,
                };
            }
        };
        let err_file = match log_file.try_clone() {
            Ok(file) => file,
            Err(source) => {
                return ShellOutcome::Executed {
                    stdout: String::new(),
                    stderr: format!("failed to open background log: {source}"),
                    code: None,
                };
            }
        };
        let mut command = Command::new(&program);
        command
            .args(&args)
            .current_dir(self.root())
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::from(log_file))
            .stderr(std::process::Stdio::from(err_file));
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            command.process_group(0);
        }
        let mut child = match command.spawn() {
            Ok(child) => child,
            Err(source) => {
                return if sandboxed {
                    ShellOutcome::SandboxUnavailable {
                        reason: format!("failed to spawn sandbox program: {source}"),
                    }
                } else {
                    ShellOutcome::Executed {
                        stdout: String::new(),
                        stderr: format!("failed to start command {program}: {source}"),
                        code: None,
                    }
                };
            }
        };
        let pid = child.id();
        let command_text = words.join(" ");
        let read_tail = |from_start: bool| -> String {
            let Ok(bytes) = std::fs::read(&log_path) else { return String::new() };
            let cap = 512 * 1024;
            let slice = if from_start || bytes.len() <= cap {
                &bytes[..bytes.len().min(cap)]
            } else {
                &bytes[bytes.len() - cap..]
            };
            String::from_utf8_lossy(slice).into_owned()
        };
        if background {
            self.register_background(id.clone(), child, command_text, log_path.clone());
            return ShellOutcome::Executed {
                stdout: String::new(),
                stderr: format!(
                    "Started in background as {id} (pid {pid}). Output is written to {} — poll it with background_tasks read (task_id {id}) and stop it with background_tasks kill (task_id {id}).",
                    log_path.display()
                ),
                code: None,
            };
        }
        let started = std::time::Instant::now();
        // Cancel reaches the running command (not just turn seams):
        // on cancel the process group is killed and reported as
        // cancelled — never auto-backgrounded behind the user's back.
        enum WaitEnd {
            Exited(std::process::ExitStatus),
            TimedOut,
            Cancelled,
        }
        let end = loop {
            if cancel.is_some_and(|c| c.is_cancelled()) {
                redchats_linux_sandbox::kill_process_group(pid);
                let _ = child.wait();
                break WaitEnd::Cancelled;
            }
            match child.try_wait() {
                Ok(Some(status)) => break WaitEnd::Exited(status),
                Ok(None) if started.elapsed() >= timeout => break WaitEnd::TimedOut,
                Ok(None) => std::thread::sleep(std::time::Duration::from_millis(25)),
                Err(_) => break WaitEnd::Cancelled,
            }
        };
        let status = match end {
            WaitEnd::Exited(status) => Some(status),
            WaitEnd::Cancelled => {
                return ShellOutcome::Executed {
                    stdout: read_tail(false),
                    stderr: "cancelled by user while running; process group killed".to_owned(),
                    code: None,
                };
            }
            WaitEnd::TimedOut => None,
        };
        match status {
            Some(status) => ShellOutcome::Executed {
                stdout: read_tail(false),
                stderr: String::new(),
                code: status.code(),
            },
            None => {
                // Timed out: move to background instead of killing.
                let tail = read_tail(false);
                let id = self.register_background(id, child, command_text, log_path.clone());
                ShellOutcome::Executed {
                    stdout: tail,
                    stderr: format!(
                        "Command did not finish within {}s and was moved to the background as {id} (pid {pid}). It keeps running; poll output with background_tasks read (task_id {id}) and stop it with background_tasks kill (task_id {id}). Log: {}",
                        timeout.as_secs(),
                        log_path.display()
                    ),
                    code: None,
                }
            }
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
