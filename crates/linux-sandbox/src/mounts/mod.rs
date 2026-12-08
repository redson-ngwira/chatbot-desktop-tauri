//! Conversion from [`SandboxPolicy`] to explicit mount specifications.
//!
//! [`policy_mounts`] reflects only the mounts implied by the policy's own
//! `read_only`/`writable` lists. The implicit mounts every bwrap plan
//! starts with (`--ro-bind / /`, `--dev /dev`, `--proc /proc`) are added by
//! `redchats_sandboxing::plan_for` and are intentionally not represented
//! here — this conversion answers "what did the policy ask to mount?".

use std::collections::BTreeMap;
use std::path::PathBuf;

use redchats_sandboxing::SandboxPolicy;
use serde::{Deserialize, Serialize};

/// One bind mount: `source` mounted at `target` inside the sandbox,
/// read-only iff `read_only`.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct MountSpec {
    pub source: PathBuf,
    pub target: PathBuf,
    pub read_only: bool,
}

/// Flatten a policy's read-only and writable lists into mount specs,
/// de-duplicated and sorted by `(source, target)`.
///
/// Rules:
/// - read-only entries become `read_only: true`, writable entries
///   `read_only: false`, with `target == source` (bind over itself);
/// - if the same path is listed both ways, *writable wins* (one spec,
///   `read_only: false`), matching bwrap bind ordering in `plan_for`;
/// - duplicate entries collapse to one spec;
/// - empty paths are skipped (they would produce invalid `--bind` argv).
pub fn policy_mounts(policy: &SandboxPolicy) -> Vec<MountSpec> {
    // Keyed by (source, target); BTreeMap iteration gives sorted output.
    // `false < true`, so merge with `existing && incoming` keeps writable
    // (false) when a path appears in both lists.
    let mut mounts: BTreeMap<(PathBuf, PathBuf), bool> = BTreeMap::new();
    let mut merge = |path: &PathBuf, read_only: bool| {
        if path.as_os_str().is_empty() {
            return;
        }
        let key = (path.clone(), path.clone());
        let entry = mounts.entry(key).or_insert(read_only);
        *entry = *entry && read_only;
    };
    for path in &policy.read_only {
        merge(path, true);
    }
    for path in &policy.writable {
        merge(path, false);
    }
    mounts
        .into_iter()
        .map(|((source, target), read_only)| MountSpec {
            source,
            target,
            read_only,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use redchats_sandboxing::PolicyBuilder;

    fn spec(path: &str, read_only: bool) -> MountSpec {
        MountSpec {
            source: PathBuf::from(path),
            target: PathBuf::from(path),
            read_only,
        }
    }

    #[test]
    fn converts_read_only_and_writable_sorted() {
        let policy = PolicyBuilder::new()
            .writable("/tmp/work")
            .read_only("/srv/data")
            .read_only("/etc/conf")
            .build();
        assert_eq!(
            policy_mounts(&policy),
            vec![
                spec("/etc/conf", true),
                spec("/srv/data", true),
                spec("/tmp/work", false),
            ]
        );
    }

    #[test]
    fn dedups_and_writable_wins_over_read_only() {
        let policy = PolicyBuilder::new()
            .read_only("/tmp/work")
            .read_only("/tmp/work")
            .writable("/tmp/work")
            .writable("/tmp/work")
            .build();
        assert_eq!(policy_mounts(&policy), vec![spec("/tmp/work", false)]);
    }

    #[test]
    fn empty_policy_yields_no_mounts_and_empty_paths_are_skipped() {
        assert!(policy_mounts(&SandboxPolicy::default()).is_empty());
        let policy = PolicyBuilder::new()
            .writable(PathBuf::new())
            .read_only("/srv/data")
            .build();
        assert_eq!(policy_mounts(&policy), vec![spec("/srv/data", true)]);
    }
}
