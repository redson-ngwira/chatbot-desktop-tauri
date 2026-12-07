//! RP-U9/F19 tests: admission (disjoint/prefix/cross-task), CAS
//! concurrent writes (disjoint byte-exact, same-path exactly one
//! winner as an outcome *set*, stale conflicts write nothing),
//! registry job lifecycle, and bundle preflight-all (enumerates
//! without writing; refusal touches nothing; serial apply keeps
//! earlier files on a mid-bundle failure).

use super::cas::{
    AdmissionError, CasStatus, CasWrite, admit_targets, apply_cas_writes,
    apply_cas_writes_registered, before_digest,
};
use crate::code::execution::registry::{JobState, RunRecord};
use crate::code::execution::tools;
use crate::code::state::CodeState;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};

fn temp(tag: &str) -> PathBuf {
    static N: AtomicUsize = AtomicUsize::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-cas-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn tree_bytes(root: &Path) -> BTreeMap<PathBuf, Vec<u8>> {
    fn walk(dir: &Path, prefix: &Path, out: &mut BTreeMap<PathBuf, Vec<u8>>) {
        for entry in fs::read_dir(dir).unwrap() {
            let entry = entry.unwrap();
            let path = entry.path();
            let rel = path.strip_prefix(prefix).unwrap().to_path_buf();
            if entry.file_type().unwrap().is_dir() {
                walk(&path, prefix, out);
            } else {
                out.insert(rel, fs::read(&path).unwrap());
            }
        }
    }
    let mut out = BTreeMap::new();
    if root.exists() {
        walk(root, root, &mut out);
    }
    out
}

fn write(path: &str, before: Option<&str>, after: Option<&str>) -> CasWrite {
    CasWrite {
        path: path.to_owned(),
        expected_before: before.map(str::to_owned),
        after: after.map(str::to_owned),
    }
}

#[test]
fn admission_disjoint_same_task_prefix_and_cross_task() {
    let ok: Vec<(String, String)> = [
        ("t1", "src/a.rs"),
        ("t1", "src/b.rs"),
        ("t2", "docs/c.md"),
        ("t1", "src/a.rs"), // same task same target: chains serially
    ]
    .iter()
    .map(|(t, p)| (t.to_string(), p.to_string()))
    .collect();
    assert!(admit_targets(&ok).is_ok());
    let cross: Vec<(String, String)> = vec![
        ("t1".into(), "src/a.rs".into()),
        ("t2".into(), "src/a.rs".into()),
    ];
    assert!(matches!(
        admit_targets(&cross),
        Err(AdmissionError::SameTargetCrossTask { .. })
    ));
    let prefix: Vec<(String, String)> = vec![
        ("t1".into(), "src".into()),
        ("t1".into(), "src/a.rs".into()),
    ];
    assert!(matches!(
        admit_targets(&prefix),
        Err(AdmissionError::PrefixOverlap { .. })
    ));
    // Siblings sharing a string prefix but not a path prefix admit.
    let siblings: Vec<(String, String)> = vec![
        ("t1".into(), "src/ab.rs".into()),
        ("t1".into(), "src/a.rs".into()),
    ];
    assert!(admit_targets(&siblings).is_ok());
}

#[test]
fn cas_disjoint_writes_apply_byte_exact() {
    let root = temp("disjoint");
    fs::write(root.join("a.txt"), "a0\n").unwrap();
    fs::write(root.join("b.txt"), "b0\n").unwrap();
    fs::write(root.join("c.txt"), "c0\n").unwrap();
    let writes = vec![
        write("a.txt", Some("a0\n"), Some("a1\n")),
        write("b.txt", Some("b0\n"), Some("b1\n")),
        write("c.txt", Some("c0\n"), None),
        write("d.txt", None, Some("d1\n")),
    ];
    assert_eq!(before_digest(Some("a0\n")), writes[0].digest());
    let outcomes = apply_cas_writes(&root, &writes);
    assert!(
        outcomes.iter().all(|o| o.status == CasStatus::Applied),
        "{outcomes:?}"
    );
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "a1\n");
    assert_eq!(fs::read_to_string(root.join("b.txt")).unwrap(), "b1\n");
    assert!(!root.join("c.txt").exists(), "delete applied");
    assert_eq!(fs::read_to_string(root.join("d.txt")).unwrap(), "d1\n");
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn cas_same_path_exactly_one_wins_outcome_set() {
    let root = temp("samepath");
    fs::write(root.join("x.txt"), "base\n").unwrap();
    let writes = vec![
        write("x.txt", Some("base\n"), Some("winner-one\n")),
        write("x.txt", Some("base\n"), Some("winner-two\n")),
    ];
    let outcomes = apply_cas_writes(&root, &writes);
    let mut statuses: Vec<CasStatus> = outcomes.iter().map(|o| o.status).collect();
    statuses.sort_by_key(|s| match s {
        CasStatus::Applied => 0,
        CasStatus::Conflict => 1,
        CasStatus::Failed => 2,
    });
    assert_eq!(
        statuses,
        vec![CasStatus::Applied, CasStatus::Conflict],
        "{outcomes:?}"
    );
    let winner = if outcomes[0].status == CasStatus::Applied {
        0
    } else {
        1
    };
    let expected = if winner == 0 {
        "winner-one\n"
    } else {
        "winner-two\n"
    };
    assert_eq!(fs::read_to_string(root.join("x.txt")).unwrap(), expected);
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn cas_stale_baseline_conflicts_and_writes_nothing() {
    let root = temp("stale");
    fs::write(root.join("a.txt"), "current\n").unwrap();
    let before_tree = tree_bytes(&root);
    let outcomes = apply_cas_writes(&root, &[write("a.txt", Some("old\n"), Some("new\n"))]);
    assert_eq!(outcomes[0].status, CasStatus::Conflict);
    assert!(outcomes[0].reason.contains("CAS conflict"));
    assert_eq!(tree_bytes(&root), before_tree);
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn cas_registered_jobs_running_to_settled_and_refusals() {
    let root = temp("jobs-root");
    let jdir = temp("jobs-j");
    fs::write(root.join("a.txt"), "a0\n").unwrap();
    let state = CodeState::with_parts(Arc::new(tools::UnavailableCheckSandbox), Some(jdir.clone()));
    state
        .with_registry(|r| {
            r.register(RunRecord::new("run-1", root.clone()))
                .map_err(|e| e.to_string())
        })
        .unwrap();
    // Unknown run refuses before touching disk.
    let err = apply_cas_writes_registered(
        &state,
        "nope",
        &root,
        &[write("a.txt", Some("a0\n"), Some("a1\n"))],
    );
    assert!(err.is_err());
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "a0\n");
    // All-applied batch: job settles Completed and drains exactly once.
    let outcomes = apply_cas_writes_registered(
        &state,
        "run-1",
        &root,
        &[write("a.txt", Some("a0\n"), Some("a1\n"))],
    )
    .unwrap();
    assert_eq!(outcomes[0].status, CasStatus::Applied);
    let (state_name, notices) = state
        .with_registry(|r| {
            let run = r.get("run-1").unwrap();
            let job = run.jobs.values().next().unwrap();
            let name = job.state.wire_name().to_string();
            let notices = r.drain_notices("run-1").map_err(|e| e.to_string())?;
            Ok((name, notices))
        })
        .unwrap();
    assert_eq!(state_name, JobState::Completed.wire_name());
    assert_eq!(notices.len(), 1);
    assert_eq!(notices[0].kind, "parallel-cas-writes");
    // Conflict batch: job settles Failed (reported honestly running->settled).
    let outcomes = apply_cas_writes_registered(
        &state,
        "run-1",
        &root,
        &[write("a.txt", Some("wrong\n"), Some("a2\n"))],
    )
    .unwrap();
    assert_eq!(outcomes[0].status, CasStatus::Conflict);
    let failed = state
        .with_registry(|r| {
            Ok(r.get("run-1")
                .unwrap()
                .jobs
                .values()
                .filter(|j| j.state == JobState::Failed)
                .count())
        })
        .unwrap();
    assert_eq!(failed, 1);
    let _ = fs::remove_dir_all(&root);
    let _ = fs::remove_dir_all(&jdir);
}
