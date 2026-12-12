//! Shell-tool handler tests: policy gating, direct execution,
//! and opt-in sandboxed execution (live when bwrap is present,
//! honest `SandboxUnavailable` branch when it is not).

use super::*;
use crate::guardian::Guardian;
use crate::tools::handlers::temp_root;
use redchats_config::AgentConfig;
use redchats_sandboxing::{NetworkAccess, SandboxPolicy, detect_backend};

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
fn sandbox_result_ok_maps_to_executed_with_child_output() {
    let status = Command::new("true")
        .status()
        .expect("true status for a sample exit status");
    let output = SandboxOutput {
        status,
        success: true,
        stdout: b"hello\n".to_vec(),
        stderr: b"warn".to_vec(),
    };
    assert_eq!(
        outcome_from_sandbox_result(Ok(output)),
        ShellOutcome::Executed {
            stdout: "hello\n".to_owned(),
            stderr: "warn".to_owned(),
            code: Some(0),
        }
    );
}

#[test]
fn sandbox_result_errors_all_map_to_unavailable() {
    // Every launcher error means the command did not run: the
    // mapping must never produce `Executed`, and must never
    // suggest a direct fallback happened.
    let cases: Vec<(SandboxError, &[&str])> = vec![
        (
            SandboxError::BackendMissing {
                program: "bwrap".to_owned(),
            },
            &["bwrap", "not found"],
        ),
        (
            SandboxError::InvalidPlan {
                reason: "plan program is not bwrap".to_owned(),
            },
            &["invalid sandbox plan", "plan program is not bwrap"],
        ),
        (
            SandboxError::Spawn {
                source: std::io::Error::new(std::io::ErrorKind::NotFound, "bwrap vanished"),
            },
            &["failed to spawn sandbox program", "bwrap vanished"],
        ),
    ];
    for (error, needles) in cases {
        match outcome_from_sandbox_result(Err(error)) {
            ShellOutcome::SandboxUnavailable { reason } => {
                for needle in needles {
                    assert!(reason.contains(needle), "{needle:?} in {reason:?}");
                }
            }
            other => panic!("expected SandboxUnavailable, got {other:?}"),
        }
    }
}

#[test]
fn sandboxed_echo_executes_when_bwrap_present_else_unavailable() {
    let (_direct, root) = setup("shell-sandbox-echo");
    let handlers = ToolHandlers::sandboxed_from_config(
        root.clone(),
        &AgentConfig {
            sandbox: true,
            ..AgentConfig::default()
        },
        &[],
    );
    let outcome = handlers.shell_tool("echo hello", &Policy::empty(), classify_decision);
    if detect_backend().available {
        assert_eq!(
            outcome,
            ShellOutcome::Executed {
                stdout: "hello\n".to_owned(),
                stderr: String::new(),
                code: Some(0),
            }
        );
    } else {
        match outcome {
            ShellOutcome::SandboxUnavailable { reason } => {
                assert!(reason.contains("bwrap"), "{reason}");
            }
            other => panic!("expected SandboxUnavailable, got {other:?}"),
        }
    }
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn sandboxed_touch_in_writable_root_creates_host_visible_file() {
    let (_direct, root) = setup("shell-sandbox-touch");
    // Config-driven policy: network denied, root writable.
    let handlers = ToolHandlers::sandboxed_from_config(
        root.clone(),
        &AgentConfig {
            sandbox: true,
            ..AgentConfig::default()
        },
        &[],
    );
    let outcome = handlers.shell_tool("touch marker.txt", &Policy::empty(), |_| Decision::Allow);
    if detect_backend().available {
        assert_eq!(
            outcome,
            ShellOutcome::Executed {
                stdout: String::new(),
                stderr: String::new(),
                code: Some(0),
            }
        );
        assert!(
            root.join("marker.txt").exists(),
            "bind-mounted writable root must be host-visible"
        );
    } else {
        assert!(
            matches!(outcome, ShellOutcome::SandboxUnavailable { .. }),
            "{outcome:?}"
        );
        assert!(!root.join("marker.txt").exists());
    }
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn sandboxed_touch_in_read_only_root_fails_and_writes_nothing() {
    let (direct, root) = setup("shell-sandbox-readonly");
    let other = temp_root("shell-sandbox-readonly-other");
    // Root is NOT writable: only `other` is bound read-write, so
    // the implicit read-only `/` bind (plus the explicit
    // read-only root bind) must stop the write.
    let policy = SandboxPolicy {
        network: NetworkAccess::Denied,
        writable: vec![std::fs::canonicalize(&other).expect("canonical other")],
        read_only: vec![direct.root().to_path_buf()],
        home: None,
    };
    let handlers = direct.with_sandbox_policy(policy);
    let evil = handlers.root().join("evil.txt");
    let command = format!("touch {}", evil.display());
    let outcome = handlers.shell_tool(&command, &Policy::empty(), |_| Decision::Allow);
    if detect_backend().available {
        match outcome {
            ShellOutcome::Executed { code, .. } => {
                assert_ne!(code, Some(0), "touch in read-only root must fail: {code:?}");
            }
            other_outcome => panic!("expected Executed/failure, got {other_outcome:?}"),
        }
    } else {
        assert!(
            matches!(outcome, ShellOutcome::SandboxUnavailable { .. }),
            "{outcome:?}"
        );
    }
    assert!(!evil.exists(), "no file may appear in the read-only root");
    assert!(!root.join("evil.txt").exists());
    let _ = std::fs::remove_dir_all(&root);
    let _ = std::fs::remove_dir_all(&other);
}

#[test]
fn command_exceeding_timeout_is_killed_and_reported() {
    let (handlers, root) = setup("shell-command-timeout");
    let handlers = handlers.with_command_timeout(std::time::Duration::from_millis(250));
    let started = std::time::Instant::now();
    let outcome = handlers.shell_tool("sleep 30", &Policy::empty(), |_| Decision::Allow);
    assert!(
        started.elapsed() < std::time::Duration::from_secs(10),
        "timeout must bound the wait, took {:?}",
        started.elapsed()
    );
    match outcome {
        ShellOutcome::Executed { stderr, code, .. } => {
            assert_eq!(code, None, "killed child has no exit code");
            assert!(stderr.contains("timed out"), "{stderr}");
        }
        other => panic!("expected Executed timeout, got {other:?}"),
    }
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn explicit_background_returns_task_id_and_kill_stops_it() {
    let (handlers, root) = setup("shell-background");
    let log_dir = root.join("bg-logs");
    let handlers = handlers.with_background_dir(log_dir);
    let outcome = handlers.shell_tool_background("sleep 30", &Policy::empty(), |_| Decision::Allow, true, None);
    let ShellOutcome::Executed { stderr, code, .. } = &outcome else {
        panic!("expected Executed background start, got {outcome:?}");
    };
    assert_eq!(*code, None);
    assert!(stderr.contains("Started in background as bg-"), "{stderr}");
    let listed = handlers.background_tool("list", None).unwrap();
    assert!(listed.contains("sleep 30") && listed.contains("running"), "{listed}");
    let id = listed.split_whitespace().next().unwrap().to_owned();
    let read = handlers.background_tool("read", Some(&id)).unwrap();
    assert!(read.contains("running"), "{read}");
    let killed = handlers.background_tool("kill", Some(&id)).unwrap();
    assert!(killed.contains("killed"), "{killed}");
    let listed = handlers.background_tool("list", None).unwrap();
    assert!(listed.contains("finished"), "{listed}");
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn foreground_timeout_moves_to_background_instead_of_killing() {
    let (handlers, root) = setup("shell-background-timeout");
    let log_dir = root.join("bg-logs");
    let handlers = handlers
        .with_background_dir(log_dir)
        .with_command_timeout(std::time::Duration::from_millis(250));
    let outcome = handlers.shell_tool("sleep 30", &Policy::empty(), |_| Decision::Allow);
    let ShellOutcome::Executed { stderr, .. } = &outcome else {
        panic!("expected Executed timeout-to-background, got {outcome:?}");
    };
    assert!(stderr.contains("moved to the background"), "{stderr}");
    let listed = handlers.background_tool("list", None).unwrap();
    assert!(listed.contains("running"), "{listed}");
    let id = listed.split_whitespace().next().unwrap().to_owned();
    handlers.background_tool("kill", Some(&id)).unwrap();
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
