//! Windows sandbox plan layer (Job Objects planned, not yet applied).
//!
//! This crate currently provides a pure plan layer only: [`runner`]
//! builds a [`WindowsPlan`] (command words, [`JobLimits`], optional
//! working directory) from caller input, with no I/O. Execution is
//! **fail-closed on every OS, including Windows**:
//! [`service::run_windows`] always returns
//! [`WinError::UnsupportedPlatform`] with the reason "Windows Job Object
//! confinement not yet implemented", and [`service::supported`] is
//! constantly `false`. Nothing in this crate executes a command, so
//! nothing here can be mistaken for a confined run — there is
//! deliberately no unsandboxed spawn dressed up as a sandbox.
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
//! - **Windows: implemented-unverified (plan layer only).** The Job
//!   Object execution path does not exist yet — `run_windows` fails
//!   closed by design — so there is no Windows confinement claim to
//!   verify. The crate must not be described as a working Windows
//!   sandbox until a Job Object implementation lands *and* is exercised
//!   on a Windows host with `cargo test -p redchats-windows-sandbox-rs`.
//! - **macOS: not applicable.** No macOS execution path exists here.

pub mod runner;
pub mod service;

pub use runner::{JobLimits, WinError, WindowsPlan, build_plan};
pub use service::{WinOutput, run_windows, supported};
