// Unit tests for `super` (per-hunk staging over a temp journal).
use super::super::journal_cmds::stage_document_inner;
use super::*;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};

fn temp(tag: &str) -> PathBuf {
    static N: AtomicU64 = AtomicU64::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-agent-hunks-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).expect("mkdir temp");
    dir
}

fn staged_two_hunk(root: &Path, jdir: &Path) -> (String, u64) {
    let before = "top\none-a\nmid1\nmid2\nmid3\nmid4\nmid5\nmid6\nmid7\nmid8\nnine-a\nbot\n";
    let after = "top\none-b\nmid1\nmid2\nmid3\nmid4\nmid5\nmid6\nmid7\nmid8\nnine-b\nbot\n";
    fs::write(root.join("a.txt"), before).expect("write base");
    let staged =
        stage_document_inner("acct", root, jdir, "e1", "a.txt", Some(after.to_owned()))
            .expect("stage two-hunk");
    assert_eq!(staged.outcome, "created");
    (staged.id.expect("id"), staged.revision.expect("revision"))
}

#[test]
fn keep_first_hunk_only_stages_partial_and_bumps_revision() {
    let root = temp("root1");
    let jdir = temp("jdir1");
    let (id, revision) = staged_two_hunk(&root, &jdir);
    assert_eq!(revision, 1);

    let out = stage_hunks_inner("acct", &root, &jdir, &id, revision, &[0]).expect("stage hunks");
    assert_eq!(out.id, id);
    assert_eq!(out.revision, 2, "revision bumped");

    let payload = crate::agent::files::changes_inner("acct", &root, &jdir).expect("changes");
    assert_eq!(payload.records.len(), 1);
    let after = payload.records[0].after.as_deref().expect("after");
    assert!(after.contains("one-b"), "hunk 0 kept: {after}");
    assert!(after.contains("nine-a"), "hunk 1 rejected: {after}");
    assert!(!after.contains("nine-b"), "hunk 1 rejected: {after}");
    // Staging never touches the working file.
    let disk = fs::read_to_string(root.join("a.txt")).expect("disk");
    assert!(disk.contains("one-a") && disk.contains("nine-a"), "disk untouched: {disk}");
    let _ = fs::remove_dir_all(&root);
    let _ = fs::remove_dir_all(&jdir);
}

#[test]
fn keep_none_drops_record_and_out_of_range_is_honest_error() {
    let root = temp("root2");
    let jdir = temp("jdir2");
    let (id, revision) = staged_two_hunk(&root, &jdir);

    let out = stage_hunks_inner("acct", &root, &jdir, &id, revision, &[]).expect("stage none");
    assert_eq!(out.revision, 2, "would-be revision reported");
    let payload = crate::agent::files::changes_inner("acct", &root, &jdir).expect("changes");
    assert!(payload.records.is_empty(), "record dropped: {:?}", payload.records);

    // Out-of-range keep index on a fresh record is refused.
    let (id2, revision2) = staged_two_hunk(&root, &jdir);
    let err = stage_hunks_inner("acct", &root, &jdir, &id2, revision2, &[7]).unwrap_err();
    assert!(err.contains("out of range"), "{err}");
    // Unknown id / stale revision mirror the journal error strings.
    let err = stage_hunks_inner("acct", &root, &jdir, "nope", 1, &[0]).unwrap_err();
    assert_eq!(err, "no journalled edit \"nope\"");
    let err = stage_hunks_inner("acct", &root, &jdir, &id2, 99, &[0]).unwrap_err();
    assert_eq!(err, format!("edit {id2:?} is revision {revision2} (expected 99)"));
    let _ = fs::remove_dir_all(&root);
    let _ = fs::remove_dir_all(&jdir);
}
