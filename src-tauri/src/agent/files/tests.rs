
use super::*;
use redchats_code_review::StagedChange;
use std::sync::atomic::{AtomicU64, Ordering};

fn temp(tag: &str) -> PathBuf {
    static N: AtomicU64 = AtomicU64::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-agent-files-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).expect("mkdir temp root");
    dir
}

fn fixture(tag: &str) -> PathBuf {
    let root = temp(tag);
    fs::write(root.join("a.txt"), "hello\n").expect("write a");
    fs::create_dir(root.join("sub")).expect("mkdir sub");
    fs::write(root.join("sub/b.txt"), "bee").expect("write b");
    root
}

#[test]
fn fence_rejects_escapes_absolute_and_excluded() {
    let root = fixture("fence");
    for bad in ["../etc/passwd", "..", "/etc/passwd", "sub/../../x"] {
        assert!(read_inner(&root, bad).is_err(), "{bad} must be refused");
    }
    fs::write(root.join(".env"), "SECRET=1").expect("write env");
    assert!(
        read_inner(&root, ".env").is_err(),
        "credential names refused"
    );
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn read_and_document_states_are_honest() {
    let root = fixture("read");
    let got = read_inner(&root, "a.txt").expect("read a");
    assert_eq!(got.text, "hello\n");
    assert_eq!(got.size_bytes, 6);
    assert!(
        read_inner(&root, "nope.txt").is_err(),
        "missing read errors"
    );
    let missing = read_document_inner(&root, "nope.txt").expect("missing state");
    assert!(missing.missing && missing.text.is_none() && missing.size_bytes.is_none());
    fs::write(root.join("bin.dat"), [0xff, 0xfe, 0x00]).expect("write bin");
    let binary = read_document_inner(&root, "bin.dat").expect("binary state");
    assert!(binary.binary && !binary.missing);
    fs::write(root.join("big.txt"), "y".repeat(70 * 1024)).expect("write big");
    let big = read_document_inner(&root, "big.txt").expect("oversized state");
    assert!(big.oversized && big.size_bytes == Some(70 * 1024));
    assert!(
        read_inner(&root, "big.txt").is_err(),
        "oversized read errors"
    );
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn list_is_recursive_relative_and_prunes_hidden() {
    let root = fixture("list");
    fs::write(root.join(".hidden"), "x").expect("write hidden");
    fs::create_dir(root.join("target")).expect("mkdir target");
    fs::write(root.join("target/t.txt"), "x").expect("write target");
    let listed = list_inner(&root, None).expect("list");
    let paths: Vec<&str> = listed.iter().map(|e| e.path.as_str()).collect();
    assert!(
        paths.contains(&"a.txt") && paths.contains(&"sub/b.txt"),
        "{paths:?}"
    );
    assert!(!paths.contains(&".hidden"), "hidden entries pruned");
    assert!(
        !paths.iter().any(|p| p.starts_with("target/")),
        "target pruned"
    );
    assert!(listed.iter().all(|e| e.kind == FileKind::File));
    let sub = list_inner(&root, Some("sub")).expect("list sub");
    assert_eq!(sub.len(), 1);
    assert_eq!(sub[0].path, "sub/b.txt");
    assert!(list_inner(&root, Some("../escape")).is_err());
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn changes_reports_journal_records_and_verdicts() {
    let root = fixture("changes");
    let jdir = temp("jdir");
    let empty = changes_inner("acct", &root, &jdir).expect("empty changes");
    assert!(empty.changes.is_empty() && empty.records.is_empty() && empty.verdicts.is_empty());
    {
        let mut journal = JournalHandle::open(&jdir, "acct", &root).expect("open journal");
        journal
            .append(StagedChange {
                id: "e1".into(),
                path: "a.txt".into(),
                before: Some("hello\n".into()),
                after: Some("bye\n".into()),
                before_digest: None,
                phase: Phase::Proposed,
                revision: 1,
            })
            .expect("append record");
    }
    let payload = changes_inner("acct", &root, &jdir).expect("changes");
    assert_eq!(payload.records.len(), 1);
    assert_eq!(payload.records[0].kind.as_deref(), Some("edit"));
    assert_eq!(payload.records[0].phase, "proposed");
    assert_eq!(payload.changes.len(), 1);
    assert_eq!(payload.changes[0].after.as_deref(), Some("bye\n"));
    assert_eq!(payload.verdicts.len(), 1);
    assert_eq!(payload.verdicts[0].verdict, "not-started");
    assert!(!payload.verdicts[0].scope.is_empty());
    let _ = fs::remove_dir_all(&root);
    let _ = fs::remove_dir_all(&jdir);
}
