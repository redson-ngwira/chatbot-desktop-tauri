//! Sandbox policy ([`SandboxPolicy`]) and the pure conversion from a policy
//! plus a command to a bubblewrap [`SandboxPlan`](crate::SandboxPlan).
//!
//! [`plan_for`] is a pure function: same inputs, same argv, no filesystem
//! or environment access. Paths are used exactly as supplied (no
//! canonicalization), so callers are responsible for supplying absolute
//! paths they actually intend to expose inside the sandbox.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::plan::SandboxPlan;

/// Whether sandboxed code may reach the network.
///
/// `Denied` is the default (fail-closed): a plan built from it carries
/// `--unshare-net`, putting the child in an empty network namespace.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, Default)]
pub enum NetworkAccess {
    Allowed,
    #[default]
    Denied,
}

/// What a sandboxed run may touch.
///
/// `writable` paths are bind-mounted read-write over themselves inside the
/// sandbox; `read_only` paths are bind-mounted read-only over themselves
/// (the whole filesystem is already reachable read-only via the implicit
/// `--ro-bind / /`, so this is for emphasizing/overriding specific paths).
/// `home` only sets the child's `HOME` environment variable; it does not
/// by itself widen writability — list the home directory in `writable`
/// too if the child must write there.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
pub struct SandboxPolicy {
    pub network: NetworkAccess,
    pub writable: Vec<PathBuf>,
    pub read_only: Vec<PathBuf>,
    pub home: Option<PathBuf>,
}

/// Fluent builder for [`SandboxPolicy`]. Defaults to denied network, no
/// writable/read-only mounts, and no explicit home.
#[derive(Debug, Clone, Default)]
pub struct PolicyBuilder {
    policy: SandboxPolicy,
}

impl PolicyBuilder {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn network(mut self, network: NetworkAccess) -> Self {
        self.policy.network = network;
        self
    }

    pub fn writable(mut self, path: impl Into<PathBuf>) -> Self {
        self.policy.writable.push(path.into());
        self
    }

    pub fn writable_all(mut self, paths: impl IntoIterator<Item = impl Into<PathBuf>>) -> Self {
        self.policy
            .writable
            .extend(paths.into_iter().map(Into::into));
        self
    }

    pub fn read_only(mut self, path: impl Into<PathBuf>) -> Self {
        self.policy.read_only.push(path.into());
        self
    }

    pub fn read_only_all(mut self, paths: impl IntoIterator<Item = impl Into<PathBuf>>) -> Self {
        self.policy
            .read_only
            .extend(paths.into_iter().map(Into::into));
        self
    }

    pub fn home(mut self, path: impl Into<PathBuf>) -> Self {
        self.policy.home = Some(path.into());
        self
    }

    pub fn build(self) -> SandboxPolicy {
        self.policy
    }
}

impl SandboxPolicy {
    /// Convenience wrapper around [`plan_for`].
    pub fn plan_for(&self, command_words: &[String], cwd: &Path) -> SandboxPlan {
        plan_for(self, command_words, cwd)
    }
}

/// Build the bubblewrap plan for `command_words` under `policy`.
///
/// Argv shape (deterministic; mount lists are de-duplicated and sorted, and
/// empty paths are skipped rather than emitting broken binds):
///
/// `--ro-bind / / --dev /dev --proc /proc`
/// [`--ro-bind <p> <p>` for each read-only path]
/// [`--bind <p> <p>` for each writable path]
/// [`--unshare-net` iff network is denied]
/// `--die-with-parent`
/// [`--setenv HOME <home>` iff a home is set]
/// [`--chdir <cwd>` iff cwd is non-empty]
/// `-- <command words...>`
///
/// Read-only binds precede writable binds so that a path listed as both
/// ends up writable (the later bind overlays the earlier one). The
/// returned plan has `program: "bwrap"` and `applied: true`; that records
/// construction intent only — a launcher must still verify bwrap exists
/// before claiming any run was sandboxed.
pub fn plan_for(policy: &SandboxPolicy, command_words: &[String], cwd: &Path) -> SandboxPlan {
    let mut args: Vec<String> = vec![
        "--ro-bind".to_owned(),
        "/".to_owned(),
        "/".to_owned(),
        "--dev".to_owned(),
        "/dev".to_owned(),
        "--proc".to_owned(),
        "/proc".to_owned(),
    ];

    for path in dedup_sorted(&policy.read_only) {
        args.push("--ro-bind".to_owned());
        args.push(path.clone());
        args.push(path);
    }
    for path in dedup_sorted(&policy.writable) {
        args.push("--bind".to_owned());
        args.push(path.clone());
        args.push(path);
    }

    if policy.network == NetworkAccess::Denied {
        args.push("--unshare-net".to_owned());
    }
    args.push("--die-with-parent".to_owned());

    if let Some(home) = policy.home.as_ref().filter(|p| !p.as_os_str().is_empty()) {
        args.push("--setenv".to_owned());
        args.push("HOME".to_owned());
        args.push(home.to_string_lossy().into_owned());
    }

    if !cwd.as_os_str().is_empty() {
        args.push("--chdir".to_owned());
        args.push(cwd.to_string_lossy().into_owned());
    }

    args.push("--".to_owned());
    args.extend(command_words.iter().cloned());

    SandboxPlan::bwrap(args, policy.network)
}

fn dedup_sorted(paths: &[PathBuf]) -> Vec<String> {
    paths
        .iter()
        .filter(|p| !p.as_os_str().is_empty())
        .map(|p| p.to_string_lossy().into_owned())
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn policy(network: NetworkAccess) -> SandboxPolicy {
        PolicyBuilder::new()
            .network(network)
            .writable("/tmp/work")
            .read_only("/srv/data")
            .home("/tmp/work")
            .build()
    }

    fn pair_positions(args: &[String], flag: &str, value: &str) -> Vec<usize> {
        args.windows(3)
            .enumerate()
            .filter(|(_, w)| w[0] == flag && w[1] == value && w[2] == value)
            .map(|(i, _)| i)
            .collect()
    }

    #[test]
    fn denied_network_unshares_net() {
        let plan = plan_for(
            &policy(NetworkAccess::Denied),
            &["echo".to_owned(), "hello".to_owned()],
            Path::new("/tmp/work"),
        );
        assert_eq!(plan.program, "bwrap");
        assert!(plan.applied);
        assert_eq!(plan.network, NetworkAccess::Denied);
        assert!(plan.args.iter().any(|a| a == "--unshare-net"));
    }

    #[test]
    fn allowed_network_does_not_unshare_net() {
        let plan = plan_for(
            &policy(NetworkAccess::Allowed),
            &["echo".to_owned()],
            Path::new("/tmp/work"),
        );
        assert_eq!(plan.network, NetworkAccess::Allowed);
        assert!(!plan.args.iter().any(|a| a == "--unshare-net"));
    }

    #[test]
    fn writable_and_read_only_binds_present() {
        let plan = plan_for(
            &policy(NetworkAccess::Denied),
            &["sh".to_owned()],
            Path::new("/"),
        );
        // Writable paths use --bind <p> <p>; read-only paths use --ro-bind.
        assert_eq!(pair_positions(&plan.args, "--bind", "/tmp/work").len(), 1);
        assert_eq!(
            pair_positions(&plan.args, "--ro-bind", "/srv/data").len(),
            1
        );
        // Implicit root mount is present exactly once as its own triple.
        assert_eq!(pair_positions(&plan.args, "--ro-bind", "/").len(), 1);
    }

    #[test]
    fn argv_shape_core_flags_and_separator() {
        let plan = plan_for(
            &policy(NetworkAccess::Denied),
            &["echo".to_owned(), "hello".to_owned()],
            Path::new("/tmp/work"),
        );
        let args = &plan.args;
        assert_eq!(&args[0..3], ["--ro-bind", "/", "/"]);
        assert!(args.windows(2).any(|w| w == ["--dev", "/dev"]));
        assert!(args.windows(2).any(|w| w == ["--proc", "/proc"]));
        assert!(args.iter().any(|a| a == "--die-with-parent"));
        // --unshare-net precedes --die-with-parent.
        let net = args.iter().position(|a| a == "--unshare-net").unwrap();
        let die = args.iter().position(|a| a == "--die-with-parent").unwrap();
        assert!(net < die);
        // Command words appear verbatim after the "--" separator.
        let sep = args.iter().position(|a| a == "--").unwrap();
        assert_eq!(&args[sep + 1..], ["echo", "hello"]);
    }

    #[test]
    fn home_and_cwd_are_reflected() {
        let plan = plan_for(
            &policy(NetworkAccess::Allowed),
            &["sh".to_owned()],
            Path::new("/tmp/work"),
        );
        assert!(
            plan.args
                .windows(3)
                .any(|w| w == ["--setenv", "HOME", "/tmp/work"])
        );
        assert!(plan.args.windows(2).any(|w| w == ["--chdir", "/tmp/work"]));
    }

    #[test]
    fn duplicate_mounts_are_deduped() {
        let policy = PolicyBuilder::new()
            .writable("/tmp/work")
            .writable("/tmp/work")
            .writable_all([PathBuf::from("/tmp/work")])
            .build();
        let plan = plan_for(&policy, &["true".to_owned()], Path::new("/"));
        assert_eq!(pair_positions(&plan.args, "--bind", "/tmp/work").len(), 1);
    }

    #[test]
    fn builder_defaults_fail_closed() {
        let policy = PolicyBuilder::new().build();
        assert_eq!(policy.network, NetworkAccess::Denied);
        assert!(policy.writable.is_empty());
        assert!(policy.read_only.is_empty());
        assert_eq!(policy.home, None);
        assert_eq!(SandboxPolicy::default(), policy);
    }

    #[test]
    fn empty_command_still_plans_with_separator_last() {
        let plan = plan_for(&SandboxPolicy::default(), &[], Path::new("/"));
        assert_eq!(plan.args.last().map(String::as_str), Some("--"));
        assert!(plan.applied);
    }
}
