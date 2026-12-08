//! Execution: run configured hook commands for one event, fail-closed.
//!
//! See the crate-level contract in `lib.rs`. In short: hooks run
//! sequentially via `sh -c`, payload JSON goes to stdin verbatim, and any
//! deny/invalid output/non-zero exit/timeout denies (stopping later
//! hooks). Only spawn/wait IO failures surface as [`HookError`].

use std::io::{self, Read, Write};
use std::process::{Command, ExitStatus, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use serde_json::{Map, Value};

use crate::discovery::{HookConfig, HookEvent};

/// Overall decision for one event's hook chain.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HookDecision {
    /// Every hook allowed (or no hooks configured).
    Allow,
    /// A hook denied, failed, timed out, or answered invalidly.
    Deny,
}

/// Outcome of running all hooks for one event.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HookOutcome {
    pub decision: HookDecision,
    /// Command string of the hook that denied, if any.
    pub denied_by: Option<String>,
    /// `user_message`/`agent_message` strings, hook stderr diagnostics,
    /// and fail-closed explanations, in the order encountered.
    pub messages: Vec<String>,
}

impl HookOutcome {
    pub const fn is_allowed(&self) -> bool {
        matches!(self.decision, HookDecision::Allow)
    }

    pub const fn is_denied(&self) -> bool {
        matches!(self.decision, HookDecision::Deny)
    }
}

/// Infrastructure failures while running a hook. Hook-reported failures
/// (deny JSON, non-zero exit, invalid stdout, timeout) are *not* errors:
/// they return `Ok(HookOutcome{decision: Deny, ..})`. Callers should treat
/// `Err` as deny as well (fail-closed at the integration point).
#[derive(Debug, thiserror::Error)]
pub enum HookError {
    #[error("failed to spawn hook command `{command}` via sh -c: {source}")]
    Spawn {
        command: String,
        #[source]
        source: io::Error,
    },
    #[error("failed to wait for hook command `{command}`: {source}")]
    Wait {
        command: String,
        #[source]
        source: io::Error,
    },
}

/// Runs hook command chains with a per-hook timeout.
#[derive(Debug, Clone)]
pub struct HookRunner {
    timeout: Duration,
}

impl Default for HookRunner {
    fn default() -> Self {
        HookRunner::new()
    }
}

impl HookRunner {
    /// Default per-hook timeout when none is specified: 10s.
    pub const DEFAULT_TIMEOUT: Duration = Duration::from_secs(10);

    pub fn new() -> Self {
        HookRunner {
            timeout: HookRunner::DEFAULT_TIMEOUT,
        }
    }

    pub fn with_timeout(timeout: Duration) -> Self {
        HookRunner { timeout }
    }

    pub const fn timeout(&self) -> Duration {
        self.timeout
    }

    /// Run every hook configured for `event`, in order, stopping at the
    /// first deny. `payload_json` is written to each hook's stdin verbatim.
    pub fn run_hooks(
        &self,
        config: &HookConfig,
        event: HookEvent,
        payload_json: &str,
    ) -> Result<HookOutcome, HookError> {
        self.run_hooks_with_timeout(config, event, payload_json, self.timeout)
    }

    /// [`HookRunner::run_hooks`] with an explicit per-hook timeout.
    pub fn run_hooks_with_timeout(
        &self,
        config: &HookConfig,
        event: HookEvent,
        payload_json: &str,
        timeout: Duration,
    ) -> Result<HookOutcome, HookError> {
        let mut messages: Vec<String> = Vec::new();
        for hook in config.hooks_for_event(event) {
            let run = run_one(&hook.command, payload_json, timeout)?;
            messages.extend(run.messages);
            if run.decision == HookDecision::Deny {
                return Ok(HookOutcome {
                    decision: HookDecision::Deny,
                    denied_by: Some(hook.command.clone()),
                    messages,
                });
            }
        }
        Ok(HookOutcome {
            decision: HookDecision::Allow,
            denied_by: None,
            messages,
        })
    }
}

/// Run hooks for `event` with the default 10s per-hook timeout.
pub fn run_hooks(
    config: &HookConfig,
    event: HookEvent,
    payload_json: &str,
) -> Result<HookOutcome, HookError> {
    HookRunner::new().run_hooks(config, event, payload_json)
}

/// Run hooks for `event` with an explicit per-hook `timeout`.
pub fn run_hooks_with_timeout(
    config: &HookConfig,
    event: HookEvent,
    payload_json: &str,
    timeout: Duration,
) -> Result<HookOutcome, HookError> {
    HookRunner::with_timeout(timeout).run_hooks_with_timeout(config, event, payload_json, timeout)
}

/// Result of one hook process, before chain-level `denied_by` is attached.
struct SingleRun {
    decision: HookDecision,
    messages: Vec<String>,
}

fn single(decision: HookDecision, messages: Vec<String>) -> SingleRun {
    SingleRun { decision, messages }
}

fn push_stderr(messages: &mut Vec<String>, stderr_trimmed: &str) {
    if !stderr_trimmed.is_empty() {
        messages.push(stderr_trimmed.to_owned());
    }
}

/// Spawn `sh -c <command>`, feed payload on a writer thread (avoids pipe
/// deadlock when stdin/stdout both fill), drain stdout/stderr on reader
/// threads, and poll `try_wait` until exit or the timeout deadline.
fn run_one(command: &str, payload_json: &str, timeout: Duration) -> Result<SingleRun, HookError> {
    let mut child = Command::new("sh")
        .arg("-c")
        .arg(command)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|source| HookError::Spawn {
            command: command.to_owned(),
            source,
        })?;

    if let Some(mut stdin) = child.stdin.take() {
        let payload = payload_json.as_bytes().to_owned();
        std::thread::spawn(move || {
            // Broken pipe (hook exited without reading) is fine.
            let _ = stdin.write_all(&payload);
            let _ = stdin.flush();
        });
    }
    let stdout_rx = child.stdout.take().map(spawn_reader);
    let stderr_rx = child.stderr.take().map(spawn_reader);

    let deadline = Instant::now() + timeout;
    let mut timed_out = false;
    let status: Option<ExitStatus> = loop {
        match child.try_wait() {
            Ok(Some(exited)) => break Some(exited),
            Ok(None) if Instant::now() >= deadline => {
                timed_out = true;
                let _ = child.kill();
                let _ = child.wait();
                break None;
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(5)),
            Err(source) => {
                return Err(HookError::Wait {
                    command: command.to_owned(),
                    source,
                });
            }
        }
    };

    // Bound the reader wait so a grandchild holding a pipe cannot hang us.
    let grace = Duration::from_millis(500);
    let stdout = collect(stdout_rx.as_ref(), grace);
    let stderr = collect(stderr_rx.as_ref(), grace);
    Ok(interpret(
        command, status, timed_out, timeout, &stdout, &stderr,
    ))
}

fn spawn_reader<R: Read + Send + 'static>(mut pipe: R) -> mpsc::Receiver<Vec<u8>> {
    let (tx, rx) = mpsc::channel::<Vec<u8>>();
    std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = pipe.read_to_end(&mut buf);
        let _ = tx.send(buf);
    });
    rx
}

fn collect(rx: Option<&mpsc::Receiver<Vec<u8>>>, grace: Duration) -> Vec<u8> {
    match rx {
        Some(rx) => rx.recv_timeout(grace).unwrap_or_default(),
        None => Vec::new(),
    }
}

/// Apply the crate contract to one finished (or killed) hook process.
fn interpret(
    command: &str,
    status: Option<ExitStatus>,
    timed_out: bool,
    timeout: Duration,
    stdout: &[u8],
    stderr: &[u8],
) -> SingleRun {
    let stdout_text = String::from_utf8_lossy(stdout);
    let stderr_trimmed = String::from_utf8_lossy(stderr).trim_end().to_owned();
    let mut messages: Vec<String> = Vec::new();

    if timed_out {
        messages.push(format!(
            "hook `{command}` timed out after {timeout:?}; killed, denying"
        ));
        push_stderr(&mut messages, &stderr_trimmed);
        return single(HookDecision::Deny, messages);
    }
    if !status.is_some_and(|s| s.success()) {
        match status.and_then(|s| s.code()) {
            Some(code) => messages.push(format!("hook `{command}` exited with status {code}")),
            None => messages.push(format!("hook `{command}` terminated without an exit code")),
        }
        push_stderr(&mut messages, &stderr_trimmed);
        return single(HookDecision::Deny, messages);
    }

    push_stderr(&mut messages, &stderr_trimmed);
    let trimmed = stdout_text.trim();
    if trimmed.is_empty() {
        return single(HookDecision::Allow, messages);
    }
    let value: Value = match serde_json::from_str(trimmed) {
        Ok(value) => value,
        Err(err) => {
            messages.push(format!(
                "hook `{command}` gave bad stdout JSON ({err}); denying"
            ));
            return single(HookDecision::Deny, messages);
        }
    };
    let Some(object) = value.as_object() else {
        messages.push(format!(
            "hook `{command}` stdout not a JSON object; denying"
        ));
        return single(HookDecision::Deny, messages);
    };
    interpret_stdout_object(command, object, messages)
}

/// Decide allow/deny from a parsed stdout JSON object, collecting
/// `user_message` (first) and `agent_message` strings into `messages`.
fn interpret_stdout_object(
    command: &str,
    object: &Map<String, Value>,
    mut messages: Vec<String>,
) -> SingleRun {
    let mut schema_breach = false;
    for field in ["user_message", "agent_message"] {
        match object.get(field) {
            None => {}
            Some(Value::String(text)) if text.is_empty() => {}
            Some(Value::String(text)) => messages.push(text.clone()),
            Some(_) => {
                schema_breach = true;
                messages.push(format!("hook `{command}` non-string `{field}`; denying"));
            }
        }
    }
    if schema_breach {
        return single(HookDecision::Deny, messages);
    }
    match object.get("permission") {
        None => single(HookDecision::Allow, messages),
        Some(Value::String(permission)) if permission == "allow" => {
            single(HookDecision::Allow, messages)
        }
        Some(Value::String(permission)) if permission == "deny" => {
            single(HookDecision::Deny, messages)
        }
        Some(Value::String(permission)) => {
            messages.push(format!(
                "hook `{command}` bad permission {permission:?}; denying"
            ));
            single(HookDecision::Deny, messages)
        }
        Some(_) => {
            messages.push(format!("hook `{command}` non-string permission; denying"));
            single(HookDecision::Deny, messages)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::discovery::parse_hooks_json;

    const EVENT: HookEvent = HookEvent::PreToolUse;

    fn config_for(event: HookEvent, commands: &[&str]) -> HookConfig {
        let entries: Vec<String> = commands
            .iter()
            .map(|c| format!("{{\"command\": {}}}", serde_json::json!(c)))
            .collect();
        let text = format!(
            "{{\"version\":1,\"hooks\":{{\"{}\": [{}]}}}}",
            event.as_str(),
            entries.join(",")
        );
        parse_hooks_json(&text).expect("test config parses")
    }

    fn run(commands: &[&str], payload: &str) -> HookOutcome {
        let config = config_for(EVENT, commands);
        run_hooks(&config, EVENT, payload).expect("runs")
    }

    fn run1(command: &str, payload: &str) -> HookOutcome {
        run(&[command], payload)
    }

    #[test]
    #[cfg(unix)]
    fn cat_and_true_allow() {
        // `cat` echoes payload JSON (no permission field), exit 0 → allow.
        let outcome = run1("cat", "{\"marker\":1}");
        assert!(outcome.is_allowed() && outcome.denied_by.is_none());
        assert!(outcome.messages.is_empty());
        assert!(run1("true", "{}").is_allowed());
    }

    #[test]
    #[cfg(unix)]
    fn deny_json_denies_with_user_message() {
        let command = r#"echo '{"permission":"deny","user_message":"blocked"}'"#;
        let outcome = run1(command, "{}");
        assert!(outcome.is_denied());
        assert_eq!(outcome.denied_by, Some(command.to_owned()));
        assert!(outcome.messages.iter().any(|m| m == "blocked"));
    }

    #[test]
    #[cfg(unix)]
    fn nonzero_exit_denies_fail_closed_with_stderr() {
        let outcome = run1("echo boom >&2; exit 3", "{}");
        assert!(outcome.is_denied());
        assert_eq!(outcome.denied_by, Some("echo boom >&2; exit 3".to_owned()));
        assert!(outcome.messages.iter().any(|m| m.contains("boom")));
    }

    #[test]
    #[cfg(unix)]
    fn payload_is_delivered_to_stdin() {
        assert!(run1("cat | grep -q marker", "{\"marker\":true}").is_allowed());
        assert!(run1("cat | grep -q marker", "{\"other\":true}").is_denied());
    }

    #[test]
    #[cfg(unix)]
    fn stdout_edges_and_no_hooks() {
        // Unparseable non-empty stdout denies fail-closed.
        assert!(run1("echo not-json", "{}").is_denied());
        let outcome = run(
            &[
                r#"echo '{"permission":"allow","agent_message":"hi"}'"#,
                "true",
            ],
            "{}",
        );
        assert!(outcome.is_allowed(), "{outcome:?}");
        assert_eq!(outcome.messages, ["hi"]);
        let config = config_for(HookEvent::Stop, &["exit 3"]);
        let outcome = run_hooks(&config, EVENT, "{}").expect("runs");
        assert!(outcome.is_allowed() && outcome.messages.is_empty());
    }

    #[test]
    #[cfg(unix)]
    fn first_deny_short_circuits_later_hooks() {
        let marker = std::env::temp_dir().join(format!(
            "redchats-hooks-exec-shortcircuit-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&marker);
        let touch = format!("touch {}", marker.display());
        let outcome = run(&[r#"echo '{"permission":"deny"}'"#, &touch], "{}");
        assert!(outcome.is_denied(), "{outcome:?}");
        assert!(!marker.exists(), "later hook must not run after a deny");
    }

    #[test]
    #[cfg(unix)]
    fn timeout_kills_and_denies() {
        let config = config_for(EVENT, &["sleep 5"]);
        let started = Instant::now();
        let outcome =
            run_hooks_with_timeout(&config, EVENT, "{}", Duration::from_millis(100)).expect("runs");
        assert!(outcome.is_denied());
        assert!(outcome.messages.iter().any(|m| m.contains("timed out")));
        assert!(started.elapsed() < Duration::from_secs(3));
    }
}
