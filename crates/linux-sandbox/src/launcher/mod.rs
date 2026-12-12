//! Sandboxed execution of a [`SandboxPlan`] via bubblewrap.
//!
//! **No unsandboxed fallback — ever.** [`run_sandboxed`] checks, in order:
//! 1. the plan claims to be applied (otherwise it refuses to run at all),
//! 2. the plan's program really is `bwrap` (any other program would run
//!    unsandboxed, so it is rejected rather than executed),
//! 3. `redchats_sandboxing::detect_backend()` finds an executable `bwrap`
//!    in `PATH` (otherwise [`SandboxError::BackendMissing`], before any
//!    spawn attempt).
//!
//! Only then is `bwrap` spawned with the plan's argv and output captured.
//! A non-zero exit from the sandboxed child is *not* an error: it is
//! returned as a successful [`SandboxOutput`] with `success: false` and
//! the child's exit status, so callers can inspect stdout/stderr.

use std::io::Read;
use std::path::Path;
use std::process::{Command, ExitStatus, Stdio};
use std::time::{Duration, Instant};

use redchats_sandboxing::{SandboxPlan, detect_backend};
use thiserror::Error;

/// Captured result of a sandboxed run.
#[derive(Debug, Clone)]
pub struct SandboxOutput {
    /// Raw exit status of the `bwrap` process (which propagates the
    /// sandboxed child's exit status).
    pub status: ExitStatus,
    /// `status.success()` at capture time; `false` for non-zero exits.
    pub success: bool,
    pub stdout: Vec<u8>,
    pub stderr: Vec<u8>,
}

impl SandboxOutput {
    pub fn exit_code(&self) -> Option<i32> {
        self.status.code()
    }

    pub fn stdout_lossy(&self) -> String {
        String::from_utf8_lossy(&self.stdout).into_owned()
    }

    pub fn stderr_lossy(&self) -> String {
        String::from_utf8_lossy(&self.stderr).into_owned()
    }
}

/// Why a sandboxed run did not happen. Every variant means *nothing was
/// executed unsandboxed on this call's behalf*.
#[derive(Debug, Error)]
pub enum SandboxError {
    /// The sandbox backend program was not found in `PATH`
    /// (`detect_backend()` reported it unavailable). Returned before any
    /// spawn attempt; there is deliberately no fallback path.
    #[error("sandbox backend not found in PATH: {program} (refusing to run unsandboxed)")]
    BackendMissing { program: String },

    /// The plan is not a bwrap plan this launcher may execute: it is not
    /// marked applied, or its program is not `bwrap` (running it directly
    /// would be unsandboxed execution under a sandbox claim).
    #[error("invalid sandbox plan: {reason}")]
    InvalidPlan { reason: String },

    /// `bwrap` was detected in `PATH` but spawning it failed.
    #[error("failed to spawn sandbox program: {source}")]
    Spawn {
        #[source]
        source: std::io::Error,
    },
}

/// Run `plan` sandboxed, capturing stdout/stderr.
///
/// See the module docs for the refusal rules. A non-zero child exit is
/// returned as `Ok` output with `success: false`, not as an `Err`.
pub fn run_sandboxed(plan: &SandboxPlan) -> Result<SandboxOutput, SandboxError> {
    if !plan.applied {
        return Err(SandboxError::InvalidPlan {
            reason: format!(
                "plan for '{}' is not marked applied; refusing to run it and \
                 call the result sandboxed",
                plan.program
            ),
        });
    }

    let program_name = Path::new(&plan.program)
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    if program_name != "bwrap" {
        return Err(SandboxError::InvalidPlan {
            reason: format!(
                "plan program '{}' is not bwrap; this launcher only executes \
                 bwrap plans and never runs commands unsandboxed",
                plan.program
            ),
        });
    }

    let backend = detect_backend();
    if !backend.available {
        return Err(SandboxError::BackendMissing {
            program: plan.program.clone(),
        });
    }

    let output = Command::new(&plan.program)
        .args(&plan.args)
        .output()
        .map_err(|source| SandboxError::Spawn { source })?;

    Ok(SandboxOutput {
        success: output.status.success(),
        status: output.status,
        stdout: output.stdout,
        stderr: output.stderr,
    })
}

/// Captured result of a bounded child run.
pub struct BoundedOutput {
    pub status: ExitStatus,
    pub stdout: Vec<u8>,
    pub stderr: Vec<u8>,
    /// The child exceeded the deadline and was killed.
    pub timed_out: bool,
}

/// Spawn `command` (stdout/stderr piped), wait bounded by `timeout`,
/// kill on expiry, and collect whatever the pipes produced. Reader
/// threads drain both pipes concurrently so a chatty child cannot
/// deadlock on a full pipe while we poll.
pub fn run_bounded(command: &mut Command, timeout: Duration) -> std::io::Result<BoundedOutput> {
    command.stdout(Stdio::piped()).stderr(Stdio::piped());
    // Own process group so a timeout kill takes the whole tree
    // (npm→node, sh→python) instead of orphaning grandchildren.
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    let mut child = command.spawn()?;
    let child_pid = child.id();
    let mut out_pipe = child.stdout.take().expect("stdout piped");
    let mut err_pipe = child.stderr.take().expect("stderr piped");
    let out_thread = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = out_pipe.read_to_end(&mut buf);
        buf
    });
    let err_thread = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = err_pipe.read_to_end(&mut buf);
        buf
    });
    let started = Instant::now();
    let mut timed_out = false;
    let status = loop {
        match child.try_wait()? {
            Some(status) => break status,
            None if started.elapsed() >= timeout => {
                timed_out = true;
                kill_process_group(child_pid);
                let _ = child.kill();
                break child.wait()?;
            }
            None => std::thread::sleep(Duration::from_millis(25)),
        }
    };
    let stdout = out_thread.join().unwrap_or_default();
    let stderr = err_thread.join().unwrap_or_default();
    Ok(BoundedOutput {
        status,
        stdout,
        stderr,
        timed_out,
    })
}

/// SIGKILL a whole process group (leader pid == pgid when spawned
/// with `process_group(0)`), so grandchildren die with the child
/// instead of orphaning. Best-effort via the system `kill` binary;
/// non-unix falls back to nothing (caller kills the child itself).
#[cfg(unix)]
pub fn kill_process_group(pgid: u32) {
    let _ = Command::new("kill")
        .args(["-KILL", &format!("-{pgid}")])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

#[cfg(not(unix))]
pub fn kill_process_group(_pgid: u32) {}

/// [`run_sandboxed`] with a wall-clock bound: a child that outlives
/// `timeout` is killed and reported as unsuccessful output whose
/// stderr ends with a timeout note (never an `Err` — the command
/// ran, then was stopped).
pub fn run_sandboxed_with_timeout(
    plan: &SandboxPlan,
    timeout: Duration,
) -> Result<SandboxOutput, SandboxError> {
    // Reuse the refusal checks by attempting the unbounded spawn path
    // is wasteful; instead validate here identically: applied plan,
    // bwrap program, available backend — same order as run_sandboxed.
    if !plan.applied {
        return Err(SandboxError::InvalidPlan {
            reason: format!(
                "plan for '{}' is not marked applied; refusing to run it and \
                 call the result sandboxed",
                plan.program
            ),
        });
    }
    let program_name = Path::new(&plan.program)
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    if program_name != "bwrap" {
        return Err(SandboxError::InvalidPlan {
            reason: format!(
                "plan program '{}' is not bwrap; this launcher only executes \
                 bwrap plans and never runs commands unsandboxed",
                plan.program
            ),
        });
    }
    if !detect_backend().available {
        return Err(SandboxError::BackendMissing {
            program: plan.program.clone(),
        });
    }
    let bounded = run_bounded(Command::new(&plan.program).args(&plan.args), timeout)
        .map_err(|source| SandboxError::Spawn { source })?;
    let mut stderr = bounded.stderr;
    if bounded.timed_out {
        stderr.extend_from_slice(
            format!("\n[sandbox] command timed out after {}s and was killed", timeout.as_secs())
                .as_bytes(),
        );
    }
    Ok(SandboxOutput {
        success: bounded.status.success() && !bounded.timed_out,
        status: bounded.status,
        stdout: bounded.stdout,
        stderr,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_sandboxing::{NetworkAccess, PolicyBuilder, detect_backend, plan_for};
    use std::path::Path;

    fn denied_policy() -> redchats_sandboxing::SandboxPolicy {
        PolicyBuilder::new().network(NetworkAccess::Denied).build()
    }

    #[test]
    fn refuses_unapplied_plan_without_spawning() {
        let mut plan = plan_for(&denied_policy(), &["echo".to_owned()], Path::new("/"));
        plan.applied = false;
        match run_sandboxed(&plan) {
            Err(SandboxError::InvalidPlan { reason }) => {
                assert!(reason.contains("not marked applied"))
            }
            other => panic!("expected InvalidPlan, got {other:?}"),
        }
    }

    #[test]
    fn refuses_non_bwrap_program_without_spawning() {
        let plan = SandboxPlan {
            program: "echo".to_owned(),
            args: vec!["hello".to_owned()],
            network: NetworkAccess::Denied,
            applied: true,
        };
        match run_sandboxed(&plan) {
            Err(SandboxError::InvalidPlan { reason }) => assert!(reason.contains("not bwrap")),
            other => panic!("expected InvalidPlan, got {other:?}"),
        }
    }

    /// Live test, honest on any machine: branches on actual backend
    /// detection instead of assuming bwrap is installed.
    #[test]
    fn live_echo_or_backend_missing() {
        let plan = plan_for(
            &denied_policy(),
            &["echo".to_owned(), "hello".to_owned()],
            Path::new("/"),
        );
        let result = run_sandboxed(&plan);
        if detect_backend().available {
            let output = result.expect("bwrap detected, so the sandboxed echo must run");
            assert!(output.success, "stderr: {}", output.stderr_lossy());
            assert_eq!(output.exit_code(), Some(0));
            assert!(
                output.stdout_lossy().contains("hello"),
                "stdout: {}",
                output.stdout_lossy()
            );
        } else {
            match result {
                Err(SandboxError::BackendMissing { program }) => {
                    assert_eq!(program, "bwrap");
                }
                other => panic!("expected BackendMissing, got {other:?}"),
            }
        }
    }

    #[test]
    fn live_nonzero_exit_is_output_not_error() {
        if !detect_backend().available {
            return;
        }
        let plan = plan_for(
            &denied_policy(),
            &["sh".to_owned(), "-c".to_owned(), "exit 3".to_owned()],
            Path::new("/"),
        );
        let output = run_sandboxed(&plan).expect("bwrap detected, run must be attempted");
        assert!(!output.success);
        assert_eq!(output.exit_code(), Some(3));
    }

    #[test]
    fn live_writable_dir_write_succeeds_when_bwrap_present() {
        if !detect_backend().available {
            return;
        }
        let unique = format!(
            "redchats-sandbox-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or_default()
        );
        let dir = std::env::temp_dir().join(unique);
        std::fs::create_dir_all(&dir).expect("create writable test dir");

        let policy = PolicyBuilder::new()
            .network(NetworkAccess::Denied)
            .writable(dir.clone())
            .build();
        let proof = dir.join("proof.txt");
        let script = format!("printf sandboxed > {}", proof.display());
        let plan = plan_for(
            &policy,
            &["sh".to_owned(), "-c".to_owned(), script],
            Path::new("/"),
        );
        let run_result = run_sandboxed(&plan);
        let written = std::fs::read_to_string(&proof);

        let _ = std::fs::remove_dir_all(&dir);

        let output = run_result.expect("bwrap detected, run must be attempted");
        assert!(output.success, "stderr: {}", output.stderr_lossy());
        assert_eq!(
            written.expect("proof file written inside sandbox"),
            "sandboxed"
        );
    }
}
