//! Fail-closed Windows execution service.
//!
//! **This service never executes anything.** Windows Job Object
//! confinement is not yet implemented, so [`run_windows`] returns
//! [`WinError::UnsupportedPlatform`] (reason: "Windows Job Object
//! confinement not yet implemented") on *every* OS — including Windows —
//! and [`supported`] is constantly `false`. Spawning the command without
//! Job Object confinement (or any other confinement) so that a caller
//! could mistake it for a sandboxed run would be exactly the silent
//! downgrade this crate refuses: until the Job Object runner lands and
//! is exercised on a Windows host (see the crate docs' verification
//! status), every run is an honest error.
//!
//! The plan layer ([`crate::runner`]) is pure and usable today; only
//! execution is stubbed, and stubbed fail-closed.

use crate::runner::WindowsPlan;

/// Re-exported so execution callers only need this module; the type is
/// defined with the plan layer it is shared with (see `crate::runner`).
pub use crate::runner::WinError;

/// Captured result of a (future) confined run. Nothing produces this
/// yet — `run_windows` always returns `Err` — but the shape is fixed now
/// so callers do not have to change when the Job Object runner lands.
/// `code` will be the child's exit code, or `None` if terminated by a
/// signal.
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

/// Whether this build can execute Windows plans confined. Always
/// `false` until Job Object confinement is implemented — on every OS,
/// including Windows. Kept a `const fn` so callers can use it in
/// const contexts and so the answer cannot depend on runtime probing.
pub const fn supported() -> bool {
    false
}

/// Run `plan` confined under a Windows Job Object.
///
/// Not yet implemented — fail-closed by design: always returns
/// [`WinError::UnsupportedPlatform`] with reason "Windows Job Object
/// confinement not yet implemented", regardless of OS, and spawns
/// nothing. This is deliberate (see the module docs): running the
/// command without confinement would be an unsandboxed run wearing a
/// sandbox plan's clothes.
pub fn run_windows(_plan: &WindowsPlan) -> Result<WinOutput, WinError> {
    Err(WinError::UnsupportedPlatform {
        os: std::env::consts::OS,
        reason: "Windows Job Object confinement not yet implemented",
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runner::{JobLimits, build_plan};
    use std::path::Path;

    #[test]
    fn supported_is_const_false() {
        const SUPPORTED: bool = supported();
        const { assert!(!SUPPORTED) }
        assert!(!supported());
    }

    #[test]
    fn run_windows_is_unsupported_on_this_host() {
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
}
