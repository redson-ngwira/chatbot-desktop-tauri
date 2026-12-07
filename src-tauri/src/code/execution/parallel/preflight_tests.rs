//! Bundle preflight-all tests (RP-U9/R-23b host half), split from
//! cas_tests.rs by size: enumeration without writing, refusal
//! touching nothing, serial apply, mid-bundle failure honesty.

use super::preflight::{
    BundleStatus, PreflightItem, PreflightStatus, apply_bundle_preflighted, preflight_all,
    preflight_all_or_refuse,
};
use redchats_code_review::{JournalHandle, Phase, reconcile, stage_document};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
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

fn journal_with_three(root: &Path, jdir: &Path) -> (JournalHandle, Vec<PreflightItem>) {
    fs::write(root.join("a.txt"), "A0\n").unwrap();
    fs::write(root.join("z.txt"), "Z0\n").unwrap();
    fs::create_dir_all(root.join("m")).unwrap();
    fs::write(root.join("m").join("b.txt"), "B0\n").unwrap();
    let mut handle = JournalHandle::open(jdir, "acct", root).unwrap();
    stage_document(root, &mut handle, "e-a", "a.txt", Some("A1\n".into())).unwrap();
    stage_document(root, &mut handle, "e-b", "m/b.txt", Some("B1\n".into())).unwrap();
    stage_document(root, &mut handle, "e-z", "z.txt", Some("Z1\n".into())).unwrap();
    let items = handle
        .edits()
        .iter()
        .map(|e| PreflightItem::new(e.id.clone(), e.revision))
        .collect();
    (handle, items)
}

#[test]
fn preflight_enumerates_stale_without_writing_anywhere() {
    let root = temp("preflight-root");
    let jdir = temp("preflight-j");
    let (handle, items) = journal_with_three(&root, &jdir);
    // External tamper after staging: z.txt is stale, a/m-b current.
    fs::write(root.join("z.txt"), "tampered\n").unwrap();
    let before_root = tree_bytes(&root);
    let before_journal = tree_bytes(&jdir);
    let outcomes = preflight_all(&root, &handle, &items);
    assert_eq!(outcomes.len(), 3);
    let status_of = |id: &str| outcomes.iter().find(|o| o.id == id).unwrap().status.clone();
    assert_eq!(status_of("e-a"), PreflightStatus::Ready);
    assert_eq!(status_of("e-b"), PreflightStatus::Ready);
    assert_eq!(status_of("e-z"), PreflightStatus::StaleDisk);
    assert!(preflight_all_or_refuse(&root, &handle, &items).is_err());
    // Stale revision + not-found are named, still read-only.
    let bad = vec![
        PreflightItem::new("e-a", 999),
        PreflightItem::new("missing", 1),
    ];
    let bad_out = preflight_all(&root, &handle, &bad);
    assert!(
        matches!(bad_out[0].status, PreflightStatus::StaleRevision { .. })
            || matches!(bad_out[1].status, PreflightStatus::StaleRevision { .. })
    );
    assert!(
        bad_out
            .iter()
            .any(|o| o.status == PreflightStatus::NotFound)
    );
    assert_eq!(tree_bytes(&root), before_root, "preflight wrote the tree");
    assert_eq!(
        tree_bytes(&jdir),
        before_journal,
        "preflight wrote the journal"
    );
    // Bundle apply under a stale preflight touches nothing at all.
    let mut handle = handle;
    let bundle = apply_bundle_preflighted(&root, &mut handle, &items);
    assert!(
        bundle
            .iter()
            .all(|o| o.status == BundleStatus::RefusedPreflight),
        "{bundle:?}"
    );
    assert_eq!(tree_bytes(&root), before_root);
    assert!(handle.edits().iter().all(|e| e.phase == Phase::Proposed));
    drop(handle);
    let _ = fs::remove_dir_all(&root);
    let _ = fs::remove_dir_all(&jdir);
}

#[test]
fn bundle_apply_all_ready_serial_sorted_then_applied() {
    let root = temp("bundle-root");
    let jdir = temp("bundle-j");
    let (mut handle, items) = journal_with_three(&root, &jdir);
    let bundle = apply_bundle_preflighted(&root, &mut handle, &items);
    assert!(
        bundle.iter().all(|o| o.status == BundleStatus::Applied),
        "{bundle:?}"
    );
    assert_eq!(
        bundle.iter().map(|o| o.path.as_str()).collect::<Vec<_>>(),
        ["a.txt", "m/b.txt", "z.txt"]
    );
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "A1\n");
    assert_eq!(
        fs::read_to_string(root.join("m").join("b.txt")).unwrap(),
        "B1\n"
    );
    assert_eq!(fs::read_to_string(root.join("z.txt")).unwrap(), "Z1\n");
    assert!(handle.edits().iter().all(|e| e.phase == Phase::Applied));
    drop(handle);
    let _ = fs::remove_dir_all(&root);
    let _ = fs::remove_dir_all(&jdir);
}

#[cfg(unix)]
#[test]
fn bundle_mid_failure_earlier_files_stay_applied() {
    use std::os::unix::fs::PermissionsExt;
    let root = temp("bundle-mid-root");
    let jdir = temp("bundle-mid-j");
    let (mut handle, items) = journal_with_three(&root, &jdir);
    let mid = root.join("m");
    fs::set_permissions(&mid, fs::Permissions::from_mode(0o555)).unwrap();
    if fs::File::create(mid.join(".probe")).is_ok() {
        // Probe writable (e.g. running as root): perms cannot force the
        // failure here; restore and skip the forced-failure leg honestly.
        let _ = fs::remove_file(mid.join(".probe"));
        fs::set_permissions(&mid, fs::Permissions::from_mode(0o755)).unwrap();
        eprintln!("bundle mid-failure leg skipped: directory still writable under 0o555");
        drop(handle);
        let _ = fs::remove_dir_all(&root);
        let _ = fs::remove_dir_all(&jdir);
        return;
    }
    let bundle = apply_bundle_preflighted(&root, &mut handle, &items);
    fs::set_permissions(&mid, fs::Permissions::from_mode(0o755)).unwrap();
    let by_path: BTreeMap<&str, BundleStatus> =
        bundle.iter().map(|o| (o.path.as_str(), o.status)).collect();
    assert_eq!(by_path["a.txt"], BundleStatus::Applied, "{bundle:?}");
    assert_eq!(by_path["m/b.txt"], BundleStatus::Failed, "{bundle:?}");
    assert_eq!(by_path["z.txt"], BundleStatus::Applied, "{bundle:?}");
    assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "A1\n");
    assert_eq!(
        fs::read_to_string(root.join("m").join("b.txt")).unwrap(),
        "B0\n",
        "failed file untouched"
    );
    // Crash-settle repairs the interrupted record honestly to Proposed.
    reconcile(&root, &mut handle).unwrap();
    assert_eq!(
        handle.edits().iter().find(|e| e.id == "e-b").unwrap().phase,
        Phase::Proposed
    );
    drop(handle);
    let _ = fs::remove_dir_all(&root);
    let _ = fs::remove_dir_all(&jdir);
}
