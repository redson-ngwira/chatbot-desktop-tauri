//! Sandbox seam for project checks (RP-A10/RP-I4): request/output types,
//! the `CheckSandbox` trait, the fail-closed default, and the production
//! adapter over the sibling `checks::sandbox` runner.

use super::super::super::checks::{self, programs::PlannedCommand};
use std::path::PathBuf;

/// One sandboxed check invocation (argv only, never a shell string).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SandboxRequest {
    pub root: PathBuf,
    pub program: PathBuf,
    pub args: Vec<String>,
    pub writable: bool,
}
/// Raw runner output; dispatch bounds/classifies it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SandboxOutput {
    pub exit_code: Option<i32>,
    pub stdout: Vec<u8>,
    pub stderr: Vec<u8>,
    pub timed_out: bool,
    pub cancelled: bool,
    pub runner_started: bool,
}
/// Sandbox seam (RP-A10): one host slot may hold a heterogeneous runner.
pub trait CheckSandbox: Send + Sync {
    /// Functional probe only (real runner execution, RP-I2).
    fn probe(&self) -> bool;
    fn run(&self, request: &SandboxRequest) -> Result<SandboxOutput, String>;
}
/// Fail-closed runner: probe never passes, so enforcement reports
/// `unavailable` and no check runs (RP-I4). Honest refusal, not a stub run.
#[derive(Debug, Default)]
pub struct UnavailableCheckSandbox;
impl CheckSandbox for UnavailableCheckSandbox {
    fn probe(&self) -> bool {
        false
    }
    fn run(&self, _request: &SandboxRequest) -> Result<SandboxOutput, String> {
        Err("check enforcement unavailable; no checks run".to_owned())
    }
}
/// Production adapter over sibling `SandboxRunner` (probe at detect).
pub struct HostSandboxRunner {
    runner: checks::sandbox::SandboxRunner,
}
impl HostSandboxRunner {
    pub fn detect() -> Self {
        Self {
            runner: checks::sandbox::SandboxRunner::detect(),
        }
    }
}
impl CheckSandbox for HostSandboxRunner {
    fn probe(&self) -> bool {
        self.runner.enforcement().level == checks::EnforcementLevel::Full
    }
    fn run(&self, request: &SandboxRequest) -> Result<SandboxOutput, String> {
        let scratch = std::env::temp_dir();
        let invocation = if request.writable {
            checks::sandbox::Invocation::writable(request.root.clone(), scratch)
        } else {
            checks::sandbox::Invocation::readonly(request.root.clone(), scratch)
        };
        let planned = PlannedCommand {
            program: request.program.clone(),
            args: request.args.clone(),
        };
        let mut sink = checks::sandbox::NullSink;
        let outcome = self
            .runner
            .run(
                &invocation,
                &planned,
                checks::sandbox::DEFAULT_TIMEOUT,
                None,
                &mut sink,
            )
            .map_err(|e| e.to_string())?;
        Ok(SandboxOutput {
            exit_code: outcome.capture.exit_code,
            stdout: outcome.capture.stdout,
            stderr: outcome.capture.stderr,
            timed_out: outcome.capture.timed_out,
            cancelled: outcome.capture.cancelled,
            runner_started: true,
        })
    }
}
