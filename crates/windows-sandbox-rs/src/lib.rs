//! Windows sandbox: pure plan layer + Job Object runner.
//!
//! [`runner`] builds a [`WindowsPlan`] (command words,
//! [`JobLimits`], optional working directory) from caller input,
//! plus the pure helpers the runner needs (command-line quoting,
//! effective limit mapping). On Windows, [`service::run_windows`]
//! executes the plan confined in a Job Object (suspended spawn,
//! assign, resume — assignment failure terminates the child, it
//! is never resumed unconfined). On every other OS execution is
//! **fail-closed**: [`service::run_windows`] returns
//! [`WinError::UnsupportedPlatform`] and spawns nothing, and
//! [`service::supported`] is `false`. There is deliberately no
//! unsandboxed spawn dressed up as a sandbox.
//!
//! # Verification status (per-OS honesty)
//!
//! Following the repo evidence definitions (a claim is *verified* on an
//! OS column only where the named probe actually executed on that OS):
//!
//! - **Linux: not applicable / unverified for this crate's execution.**
//!   The pure plan builder (`build_plan`) is implemented and exercised
//!   by tests on this Linux host; that proves plan construction only,
//!   not Windows execution or confinement of any kind.
//! - **Windows: implemented-unverified (runner landed).** The `cfg(windows)`
//!   Job Object runner is implemented and compile-checked against
//!   `x86_64-pc-windows-gnu`, but it has not yet been exercised on a
//!   real Windows host (`cargo test -p redchats-windows-sandbox-rs`
//!   on Windows) — confinement claims stay unverified until then.
//!   (Wine runs, if any, are recorded in the commit that adds them;
//!   Wine's Job Object support is not evidence of real-Windows
//!   confinement.)
//! - **macOS: not applicable.** No macOS execution path exists here.

pub mod runner;
pub mod service;

pub use runner::{
    JobLimits, WinError, WindowsPlan, build_plan, effective_active_process_limit,
    quote_command_line,
};
pub use service::{WinOutput, run_windows, supported};
