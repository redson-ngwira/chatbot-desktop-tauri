//! DNS policy for sandboxed runs — stated plainly, with no resolver magic.
//!
//! When the network is denied, the plan carries `--unshare-net`: the child
//! gets an empty network namespace with no routes and no reachability, so
//! DNS resolution is impossible regardless of any `resolv.conf` content.
//! When the network is allowed this crate does **not** synthesize or bind a
//! `resolv.conf`; the child simply inherits whatever the host filesystem
//! (read-only bind of `/`) provides. These helpers therefore only report
//! the plan's network policy back — they perform no resolution and must
//! not be read as claiming DNS works inside the sandbox.

use redchats_sandboxing::{NetworkAccess, SandboxPlan};

/// The network policy value that denies DNS (and all other network
/// access) inside the sandbox, via `--unshare-net` in the plan.
pub const DNS_POLICY_DENIED: NetworkAccess = NetworkAccess::Denied;

/// The effective DNS stance for a plan: exactly its network policy.
///
/// `Denied` means DNS is unreachable (empty network namespace);
/// `Allowed` means this crate has done nothing DNS-specific.
pub fn dns_access_for_plan(plan: &SandboxPlan) -> NetworkAccess {
    plan.network
}

/// The effective DNS stance for a network policy value (identity by
/// design: see module docs — there is no resolver layer here).
pub fn effective_dns_access(network: NetworkAccess) -> NetworkAccess {
    network
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_sandboxing::{PolicyBuilder, plan_for};
    use std::path::Path;

    #[test]
    fn denied_const_is_the_denied_policy() {
        assert_eq!(DNS_POLICY_DENIED, NetworkAccess::Denied);
        assert_eq!(
            effective_dns_access(DNS_POLICY_DENIED),
            NetworkAccess::Denied
        );
        assert_eq!(
            effective_dns_access(NetworkAccess::Allowed),
            NetworkAccess::Allowed
        );
    }

    #[test]
    fn dns_access_reflects_plan_network() {
        for network in [NetworkAccess::Denied, NetworkAccess::Allowed] {
            let policy = PolicyBuilder::new().network(network).build();
            let plan = plan_for(&policy, &["true".to_owned()], Path::new("/"));
            assert_eq!(dns_access_for_plan(&plan), network);
        }
    }
}
