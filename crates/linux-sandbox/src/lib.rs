//! Linux sandbox launcher (bubblewrap execution over
//! `redchats-sandboxing` plans).
//!
//! **Capability honesty rule:** this crate never claims a run was
//! sandboxed unless `bwrap` was actually found in `PATH` and spawned.
//! [`run_sandboxed`] returns [`SandboxError::BackendMissing`] before any
//! spawn attempt when bwrap is unavailable, and refuses plans that are
//! not marked applied or whose program is not `bwrap`. There is
//! deliberately **no unsandboxed fallback**: a missing backend is an
//! error the caller sees, not a silent downgrade to running the command
//! directly on the host.
//!
//! Scope: Linux/bubblewrap only. The macOS (`crates/mxc-sandbox`) and
//! Windows (`crates/windows-sandbox-rs`) backend crates are separate,
//! untouched stubs; nothing here provides sandboxing on those platforms.

pub mod bwrap;
pub mod dns;
pub mod launcher;
pub mod mounts;

pub use bwrap::ensure_available;
pub use dns::{DNS_POLICY_DENIED, dns_access_for_plan, effective_dns_access};
pub use launcher::{
    BoundedOutput, SandboxError, SandboxOutput, kill_process_group, run_bounded,
    run_sandboxed, run_sandboxed_with_timeout,
};
pub use mounts::{MountSpec, policy_mounts};
