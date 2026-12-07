//! Host path-fence + journal fixtures (RP-A3): code-core fence cases
//! driven through the host file adapters, and crate-owned golden
//! journals (`crates/code-review/tests/fixtures/journals/`) opened by
//! workspace-relative path — including version-mismatch rejection.
//!
//! RP-A12 provenance: synthetic + hand-authored only (stamp: RP-A12
//! v1, 2026-12-06, F1 owner); temp dirs only, no network, no Tauri app.

#[allow(dead_code)]
mod common;

use common::{ACCOUNT, TempProject, code_review_journal_fixture};
use redchats_code_review::{EditJournal, JournalError, JournalHandle};
use redchats_desktop_tauri_lib::code::files::{apply_at, changes_at, list_at, read_at, undo_at};
use redchats_desktop_tauri_lib::code::protocol::ReconcileVerdictKind;
use std::fs;

fn open_fixture(t: &TempProject, name: &str) -> JournalHandle {
    fs::write(t.journal_file(), code_review_journal_fixture(name)).unwrap();
    JournalHandle::open(&t.journal_dir, ACCOUNT, &t.root).unwrap()
}

#[test]
fn host_fence_admits_inside_and_refuses_escape_excluded_and_oversize_names() {
    let t = TempProject::new("fence");
    t.write("a.txt", b"hello\n");
    t.write("sub/b.txt", b"bee\n");
    t.write(".gitignore", b"target\n");
    t.write(".env", b"SECRET=1\n");
    t.write("node_modules/pkg.js", b"vendored\n");

    // Host listing never renders excluded rows; the allowed dotfile
    // (`.gitignore`) does list and read.
    let listed = list_at(&t.root, None).unwrap();
    let paths: Vec<&str> = listed.iter().map(|e| e.path.as_str()).collect();
    assert!(paths.contains(&"a.txt") && paths.contains(&"sub") && paths.contains(&".gitignore"));
    assert!(!paths.contains(&".env"), "credential names never list");
    assert!(
        !paths.contains(&"node_modules"),
        "vendored trees never list"
    );
    assert_eq!(read_at(&t.root, "sub/b.txt").unwrap().text, "bee\n");
    assert_eq!(read_at(&t.root, ".gitignore").unwrap().text, "target\n");

    let deep = format!(
        "{}/x.txt",
        (0..33)
            .map(|i| format!("d{i}"))
            .collect::<Vec<_>>()
            .join("/")
    );
    let long = "a".repeat(1025);
    for bad in [
        "",
        "../escape.txt",
        "sub/../../escape.txt",
        "/etc/hostname",
        ".env",
        ".ssh/id_rsa",
        "node_modules/pkg.js",
        "CON.txt",
        "notes./a.txt",
        deep.as_str(),
        long.as_str(),
    ] {
        assert!(read_at(&t.root, bad).is_err(), "fence must refuse {bad:?}");
    }
}

#[test]
#[cfg(unix)]
fn host_fence_refuses_symlink_components() {
    let t = TempProject::new("symlink");
    t.write("a.txt", b"inside\n");
    let outside = t.base.join("outside");
    fs::create_dir_all(&outside).unwrap();
    fs::write(outside.join("secret.txt"), b"outside\n").unwrap();
    std::os::unix::fs::symlink(&outside, t.root.join("linkdir")).unwrap();
    std::os::unix::fs::symlink(outside.join("secret.txt"), t.root.join("linked.txt")).unwrap();
    assert!(read_at(&t.root, "linkdir/secret.txt").is_err());
    assert!(read_at(&t.root, "linked.txt").is_err());
    assert_eq!(read_at(&t.root, "a.txt").unwrap().text, "inside\n");
}

#[test]
fn crate_fixture_stage_apply_undo_by_workspace_path() {
    let t = TempProject::new("fixture-apply");
    let before = b"alpha line\r\nbravo line\r\n";
    let after = b"alpha line\r\nBRAVO synthetic\r\n";
    t.write("notes/synthetic.txt", before);
    let mut handle = open_fixture(&t, "stage-apply-undo.json");
    assert_eq!(handle.edits()[0].revision, 3);
    let applied = apply_at(&t.root, &mut handle, "synthetic-apply-1", 3).unwrap();
    assert_eq!(applied.phase, "applied");
    assert_eq!(t.read("notes/synthetic.txt"), after);
    undo_at(&t.root, &mut handle, "synthetic-apply-1", 3).unwrap();
    assert!(handle.edits().is_empty());
    assert_eq!(t.read("notes/synthetic.txt"), before);
}

#[test]
fn crate_fixture_version_mismatch_is_rejected_at_parse_and_open() {
    let text = code_review_journal_fixture("version-mismatch.json");
    let err = EditJournal::parse(&text, "synthetic-scope").unwrap_err();
    assert!(
        matches!(err, JournalError::VersionMismatch { found: 2, .. }),
        "{err}"
    );
    let t = TempProject::new("version");
    fs::write(t.journal_file(), &text).unwrap();
    let err = JournalHandle::open(&t.journal_dir, ACCOUNT, &t.root).unwrap_err();
    assert!(
        matches!(err, JournalError::VersionMismatch { found: 2, .. }),
        "{err}"
    );
}

#[test]
fn crate_fixture_crashed_journals_reconcile_through_host_changes() {
    // Applying-crashed with the `after` side on disk settles Applied.
    let t = TempProject::new("applying");
    t.write("src/synthetic.rs", b"fn synthetic_after() {}\n");
    let mut handle = open_fixture(&t, "applying-crashed.json");
    let payload = changes_at(ACCOUNT, &t.root, &mut handle).unwrap();
    assert_eq!(payload.records.len(), 1);
    assert_eq!(payload.records[0].phase, "applied");
    assert_eq!(payload.verdicts[0].verdict, ReconcileVerdictKind::Applied);

    // Undoing-crashed with the `before` side restored drops the record.
    let t2 = TempProject::new("undoing");
    t2.write("src/legacy-synthetic.rs", b"legacy synthetic text\n");
    let mut handle2 = open_fixture(&t2, "undoing-crashed.json");
    let payload2 = changes_at(ACCOUNT, &t2.root, &mut handle2).unwrap();
    assert!(payload2.records.is_empty(), "completed undo record dropped");
    assert!(payload2.verdicts.is_empty());
    assert_eq!(
        t2.read("src/legacy-synthetic.rs"),
        b"legacy synthetic text\n"
    );
}
