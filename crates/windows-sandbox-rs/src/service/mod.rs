//! Windows execution service: Job Object confinement on Windows,
//! fail-closed everywhere else.
//!
//! On Windows ([`run_windows`]) the plan runs under a Job Object:
//! spawned suspended, assigned to the job, then resumed
//! ([`job`]). Assignment failure terminates the child — it is
//! never resumed unconfined. On every other OS `run_windows`
//! returns [`WinError::UnsupportedPlatform`] and spawns nothing:
//! there is deliberately no unsandboxed spawn dressed up as a
//! sandbox.
//!
//! [`supported`] is `true` only on Windows builds.

#[cfg(windows)]
mod job;

use crate::runner::WindowsPlan;

/// Re-exported so execution callers only need this module; the type is
/// defined with the plan layer it is shared with (see `crate::runner`).
pub use crate::runner::WinError;

/// Captured result of a confined run.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WinOutput {
    pub stdout: Vec<u8>,
    pub stderr: Vec<u8>,
    pub code: Option<i32>,
}

impl WinOutput {
    pub fn stdout_lossy(&self) -> String {
        String::from_utf8_lossy(&self.stdout).into_owned()
    }

    pub fn stderr_lossy(&self) -> String {
        String::from_utf8_lossy(&self.stderr).into_owned()
    }
}

/// Whether this build can execute Windows plans confined: only on
/// Windows targets (the Job Object runner is `cfg(windows)`).
pub const fn supported() -> bool {
    cfg!(windows)
}

/// Run `plan` confined: Job Object on Windows, fail-closed error
/// everywhere else. Nothing is ever spawned unconfined.
pub fn run_windows(plan: &WindowsPlan) -> Result<WinOutput, WinError> {
    #[cfg(windows)]
    {
        job::run(plan)
    }
    #[cfg(not(windows))]
    {
        let _ = plan;
        Err(WinError::UnsupportedPlatform {
            os: std::env::consts::OS,
            reason: "Windows Job Object confinement is only available on Windows",
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runner::{JobLimits, build_plan};
    #[cfg(not(windows))]
    use std::path::Path;

    #[test]
    fn supported_matches_target_os() {
        const SUPPORTED: bool = supported();
        assert_eq!(SUPPORTED, cfg!(windows));
    }

    #[cfg(not(windows))]
    #[test]
    fn run_windows_is_unsupported_off_windows() {
        let plan = build_plan(
            &["echo".to_owned(), "hello".to_owned()],
            Some(Path::new("/tmp/work")),
            &JobLimits::default(),
        )
        .expect("non-empty command must plan");
        match run_windows(&plan) {
            Err(WinError::UnsupportedPlatform { os, reason }) => {
                assert_eq!(os, std::env::consts::OS);
                assert!(
                    reason.contains("Job Object"),
                    "reason must name the missing confinement: {reason}"
                );
            }
            other => panic!("expected UnsupportedPlatform, got {other:?}"),
        }
    }

    #[cfg(windows)]
    #[test]
    fn run_windows_echoes_confined() {
        let plan = build_plan(
            &["cmd".to_owned(), "/c".to_owned(), "echo hello-sandbox".to_owned()],
            None,
            &JobLimits::default(),
        )
        .unwrap();
        let out = run_windows(&plan).expect("echo must run confined on Windows");
        assert_eq!(out.code, Some(0));
        assert!(out.stdout_lossy().contains("hello-sandbox"));
    }
}
