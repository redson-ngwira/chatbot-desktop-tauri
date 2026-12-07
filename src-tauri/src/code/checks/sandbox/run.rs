//! Fail-closed sandbox runner (RP-I1/I4): detection and execution.

use super::super::denial::{self, RunFailure};
use super::super::output::{self, OutputCapture};
use super::super::programs::{self, PlannedCommand};
use super::super::seatbelt;
use super::super::{Backend, EnforcementReport, OsClass, enforcement_for};
use super::error::{SandboxError, unavailable};
use super::plan::{Invocation, plan_bwrap};
use super::probe::{probe_bwrap, probe_seatbelt};
use super::stream::{CheckOutputSink, OutputChunk, PROGRESS_CAP, RunOutcome, Stream, spawn_reader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::{Duration, Instant};
/// Default per-run timeout.
pub const DEFAULT_TIMEOUT: Duration = Duration::from_secs(120);
/// Fail-closed sandbox runner (RP-I1/I4).
#[derive(Debug)]
pub struct SandboxRunner {
    enforcement: EnforcementReport,
    pub(super) bwrap: Option<PathBuf>,
}
impl SandboxRunner {
    /// Probe this host (RP-I2): Linux `full` only on a passing real
    /// bwrap run; macOS `unavailable-by-policy` (B-MAC) regardless;
    /// Windows `unavailable` by policy (RP-I7/B-WIN).
    pub fn detect() -> Self {
        match super::super::os_class() {
            OsClass::Linux => {
                let resolved = programs::resolve_program(
                    "bwrap",
                    &programs::system_prefixes(),
                    &programs::is_executable_file,
                )
                .ok();
                let passed = resolved.as_ref().is_some_and(|p| probe_bwrap(p).passed);
                Self {
                    enforcement: enforcement_for(OsClass::Linux, passed),
                    bwrap: resolved,
                }
            }
            OsClass::Macos => {
                let passed =
                    probe_seatbelt(Path::new(seatbelt::SANDBOX_EXEC), &std::env::temp_dir()).passed;
                Self {
                    enforcement: enforcement_for(OsClass::Macos, passed),
                    bwrap: None,
                }
            }
            os => Self {
                enforcement: enforcement_for(os, false),
                bwrap: None,
            },
        }
    }
    pub fn with_enforcement(enforcement: EnforcementReport, bwrap: Option<PathBuf>) -> Self {
        Self { enforcement, bwrap }
    }
    pub const fn enforcement(&self) -> &EnforcementReport {
        &self.enforcement
    }
    /// `Some(reason)` refuses every run (RP-I4 fail-closed).
    pub fn refusal(&self) -> Option<String> {
        denial::check_refusal(&self.enforcement)
    }
    fn plan_argv(
        &self,
        invocation: &Invocation,
        command: &PlannedCommand,
    ) -> Result<Vec<String>, SandboxError> {
        match self.enforcement.backend {
            Backend::Bwrap => plan_bwrap(
                self.bwrap.as_deref().unwrap_or(Path::new("/usr/bin/bwrap")),
                invocation,
                command,
            ),
            Backend::Seatbelt => Err(unavailable(
                Backend::Seatbelt,
                self.enforcement.reason.clone(),
            )),
            Backend::WindowsAcl => Err(unavailable(
                Backend::WindowsAcl,
                "Windows runner unavailable by policy (RP-I7/B-WIN); no checks run".to_owned(),
            )),
            Backend::None => Err(unavailable(Backend::None, self.enforcement.reason.clone())),
        }
    }
    /// Run `command` confined per `invocation`, streaming to `sink`.
    /// Refuses before any spawn unless enforcement is `full`.
    pub fn run<S: CheckOutputSink>(
        &self,
        invocation: &Invocation,
        command: &PlannedCommand,
        timeout: Duration,
        cancel: Option<&AtomicBool>,
        sink: &mut S,
    ) -> Result<RunOutcome, SandboxError> {
        if let Some(reason) = self.refusal() {
            return Err(unavailable(self.enforcement.backend, reason));
        }
        let argv = self.plan_argv(invocation, command)?;
        self.execute(&argv, timeout, cancel, sink)
    }
    fn execute<S: CheckOutputSink>(
        &self,
        argv: &[String],
        timeout: Duration,
        cancel: Option<&AtomicBool>,
        sink: &mut S,
    ) -> Result<RunOutcome, SandboxError> {
        let never_ran = || {
            denial::classify(&RunFailure {
                backend: self.enforcement.backend,
                runner_started: false,
                exit_code: None,
                stdout: String::new(),
                stderr: String::new(),
            })
        };
        let mut child = Command::new(&argv[0])
            .args(&argv[1..])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .env_clear()
            .spawn()
            .map_err(|source| SandboxError::Spawn {
                source,
                verdict: never_ran(),
            })?;
        let dropped = std::sync::Arc::new(AtomicUsize::new(0));
        let (tx, rx) = std::sync::mpsc::sync_channel::<OutputChunk>(PROGRESS_CAP);
        let out_handle = spawn_reader(
            child.stdout.take().expect("piped stdout"),
            Stream::Stdout,
            tx.clone(),
            dropped.clone(),
        );
        let err_handle = spawn_reader(
            child.stderr.take().expect("piped stderr"),
            Stream::Stderr,
            tx,
            dropped.clone(),
        );
        let deadline = Instant::now() + timeout;
        let (mut timed_out, mut cancelled, mut exit_code) = (false, false, None);
        loop {
            match child.try_wait() {
                Ok(Some(status)) => {
                    exit_code = status.code();
                    break;
                }
                Ok(None) => {}
                Err(_) => break,
            }
            let kill = |child: &mut std::process::Child| {
                let _ = child.kill();
                child.wait().ok().and_then(|s| s.code())
            };
            if cancel.is_some_and(|f| f.load(Ordering::Relaxed)) {
                cancelled = true;
                exit_code = kill(&mut child);
                break;
            }
            if Instant::now() >= deadline {
                timed_out = true;
                exit_code = kill(&mut child);
                break;
            }
            match rx.recv_timeout(Duration::from_millis(10)) {
                Ok(chunk) => sink.on_output(&chunk),
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
                Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                    exit_code = child.wait().ok().and_then(|s| s.code());
                    break;
                }
            }
        }
        while let Ok(chunk) = rx.try_recv() {
            sink.on_output(&chunk);
        }
        let (stdout, stdout_omitted) = out_handle.join().unwrap_or_default();
        let (stderr, stderr_omitted) = err_handle.join().unwrap_or_default();
        let capture = OutputCapture {
            exit_code,
            stdout,
            stderr,
            stdout_omitted,
            stderr_omitted,
            timed_out,
            cancelled,
        };
        let class = output::classify(&capture);
        let verdict = match exit_code {
            Some(code) if code != 0 => Some(denial::classify(&RunFailure {
                backend: self.enforcement.backend,
                runner_started: true,
                exit_code,
                stdout: capture.stdout_text(),
                stderr: capture.stderr_text(),
            })),
            _ => None,
        };
        Ok(RunOutcome {
            capture,
            class,
            verdict,
            dropped_progress_chunks: dropped.load(Ordering::Relaxed),
        })
    }
}
