//! Sandbox plan types and policy shared across OS backends.
//!
//! This crate is pure planning and capability reporting: it builds
//! bubblewrap argv from a [`SandboxPolicy`] ([`plan_for`]) and reports
//! honestly whether a `bwrap` binary is actually present
//! ([`detect_backend`]). It never executes anything.
//!
//! Honesty rule: a [`SandboxPlan`] with `applied: true` records that the
//! plan *intends* sandboxed execution. It is not evidence that a run was
//! sandboxed — only a launcher that verified the backend and actually
//! spawned it (see `redchats-linux-sandbox`) may claim that, and it must
//! fail rather than fall back to an unsandboxed run when bwrap is missing.

pub mod plan;
pub mod policies;

pub use plan::{Backend, SandboxPlan, detect_backend, find_in_path};
pub use policies::{NetworkAccess, PolicyBuilder, SandboxPolicy, plan_for};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn policy_and_plan_round_trip_through_json() {
        let policy = PolicyBuilder::new()
            .network(NetworkAccess::Denied)
            .writable("/tmp/work")
            .home("/tmp/work")
            .build();
        let json = serde_json::to_string(&policy).unwrap();
        let back: SandboxPolicy = serde_json::from_str(&json).unwrap();
        assert_eq!(back, policy);

        let plan = policy.plan_for(&["echo".to_owned()], std::path::Path::new("/tmp/work"));
        let json = serde_json::to_string(&plan).unwrap();
        let back: SandboxPlan = serde_json::from_str(&json).unwrap();
        assert_eq!(back, plan);
    }
}
