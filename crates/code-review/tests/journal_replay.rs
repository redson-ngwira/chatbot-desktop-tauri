//! Journal replay + gate tests (RP-C2..C5, RP-M5/M9, RP-I11).
//!
//! RP-A12 provenance manifest: every fixture in `tests/fixtures/journals/`
//! is synthetic + hand-authored (stamp: RP-A12 v1, 2026-12-06, F1 owner) —
//! invented ids/paths/text, no real paths/hosts/secrets, nothing recorded.
//! Planted-secret proof leg is F11's (V-26 scanner); no scanner claim here.
//! Fixtures: stage-apply-undo (CRLF, rev 3, legacy no-digest),
//! stage-apply-undo-digest (RP-J3 recorded digest), stage-apply-undo-bad-digest
//! (well-formed wrong digest), version-mismatch (v2), applying-crashed,
//! undoing-crashed, create-delete-kinds.

use redchats_code_core::{root_digest, scope_digest};
use redchats_code_review::{
    EditJournal, JournalError, JournalHandle, Phase, ProposalKind, StageOutcome, StagedChange,
    apply, forget, kind_of, net_changes, reconcile_edits, stage, stage_document, undo,
};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};

const ACCOUNT: &str = "synthetic-account";
static COUNTER: AtomicUsize = AtomicUsize::new(0);

struct Temp {
    base: PathBuf,
    project: PathBuf,
    journal_dir: PathBuf,
}

impl Temp {
    fn new(tag: &str) -> Self {
        let n = COUNTER.fetch_add(1, Ordering::Relaxed);
        let base = std::env::temp_dir().join(format!(
            "redchats-code-review-{tag}-{}-{n}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        let project = base.join("project");
        let journal_dir = base.join("journal");
        fs::create_dir_all(&project).unwrap();
        fs::create_dir_all(&journal_dir).unwrap();
        Self {
            base,
            project,
            journal_dir,
        }
    }
    fn root(&self) -> &Path {
        &self.project
    }
    fn write(&self, rel: &str, contents: &[u8]) -> PathBuf {
        let path = self.project.join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, contents).unwrap();
        path
    }
    fn read(&self, rel: &str) -> Vec<u8> {
        fs::read(self.project.join(rel)).unwrap()
    }
    fn open(&self) -> JournalHandle {
        JournalHandle::open(&self.journal_dir, ACCOUNT, &self.project).unwrap()
    }
    fn journal_file(&self) -> PathBuf {
        self.journal_dir
            .join(format!("{}.json", scope_digest(ACCOUNT, &self.project)))
    }
    fn open_fixture(&self, name: &str) -> JournalHandle {
        fs::write(self.journal_file(), fixture(name)).unwrap();
        self.open()
    }
}

impl Drop for Temp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.base);
    }
}

fn fixture(name: &str) -> String {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures/journals")
        .join(name);
    fs::read_to_string(&path).unwrap_or_else(|e| panic!("fixture {name} unreadable: {e}"))
}

fn change(id: &str, path: &str, before: Option<&str>, after: Option<&str>) -> StagedChange {
    StagedChange {
        id: id.into(),
        path: path.into(),
        before: before.map(str::to_owned),
        after: after.map(str::to_owned),
        before_digest: None,
        phase: Phase::Proposed,
        revision: 1,
    }
}

#[test]
fn replay_stage_apply_undo_restores_crlf_bytes() {
    let t = Temp::new("replay");
    let before = b"alpha line\r\nbravo line\r\n";
    let after = b"alpha line\r\nBRAVO synthetic\r\n";
    t.write("notes/synthetic.txt", before);
    let mut j = t.open_fixture("stage-apply-undo.json");
    assert_eq!(j.edits()[0].revision, 3);
    let applied = apply(t.root(), &mut j, "synthetic-apply-1", 3).unwrap();
    assert_eq!(applied.phase, Phase::Applied);
    assert_eq!(t.read("notes/synthetic.txt"), after);
    undo(t.root(), &mut j, "synthetic-apply-1", 3).unwrap();
    assert!(j.edits().is_empty());
    assert_eq!(t.read("notes/synthetic.txt"), before);
}

#[test]
fn stale_proposal_conflicts_and_external_edit_is_untouched() {
    let t = Temp::new("stale-disk");
    t.write("notes/synthetic.txt", b"alpha line\r\nbravo line\r\n");
    let mut j = t.open_fixture("stage-apply-undo.json");
    t.write("notes/synthetic.txt", b"external synthetic edit\n");
    let err = apply(t.root(), &mut j, "synthetic-apply-1", 3).unwrap_err();
    assert!(matches!(err, JournalError::Conflict { .. }), "{err}");
    assert_eq!(j.edits()[0].phase, Phase::Conflict);
    assert_eq!(t.read("notes/synthetic.txt"), b"external synthetic edit\n");
}

#[test]
fn stale_revision_is_refused_without_touching_anything() {
    let t = Temp::new("stale-rev");
    t.write("notes/synthetic.txt", b"alpha line\r\nbravo line\r\n");
    let mut j = t.open_fixture("stage-apply-undo.json");
    let err = apply(t.root(), &mut j, "synthetic-apply-1", 99).unwrap_err();
    assert!(matches!(
        err,
        JournalError::StaleRevision {
            expected: 99,
            actual: 3,
            ..
        }
    ));
    assert_eq!(j.edits()[0].phase, Phase::Proposed);
    assert_eq!(
        t.read("notes/synthetic.txt"),
        b"alpha line\r\nbravo line\r\n"
    );
}
#[test]
fn version_mismatch_fixture_is_rejected_at_parse_and_open() {
    let err = EditJournal::parse(&fixture("version-mismatch.json"), "synthetic-scope").unwrap_err();
    assert!(
        matches!(err, JournalError::VersionMismatch { found: 2, .. }),
        "{err}"
    );
    let t = Temp::new("version");
    fs::write(t.journal_file(), fixture("version-mismatch.json")).unwrap();
    let err = JournalHandle::open(&t.journal_dir, ACCOUNT, &t.project).unwrap_err();
    assert!(
        matches!(err, JournalError::VersionMismatch { found: 2, .. }),
        "{err}"
    );
}
#[test]
fn oversize_journal_is_rejected_loudly_never_truncated() {
    let t = Temp::new("oversize");
    fs::File::create(t.journal_file())
        .unwrap()
        .set_len(redchats_code_review::MAX_JOURNAL_BYTES as u64 + 1)
        .unwrap();
    let err = JournalHandle::open(&t.journal_dir, ACCOUNT, &t.project).unwrap_err();
    assert!(
        matches!(err, JournalError::Oversize { bytes, .. } if bytes > 12 * 1024 * 1024),
        "{err}"
    );
    assert_eq!(
        fs::metadata(t.journal_file()).unwrap().len(),
        12 * 1024 * 1024 + 1
    );
}

#[test]
fn over_record_journal_and_121st_stage_are_refused() {
    let mut text = String::from("{\"version\":1,\"edits\":[");
    for i in 0..121 {
        if i > 0 {
            text.push(',');
        }
        text.push_str(&format!(
            "{{\"id\":\"e{i}\",\"path\":\"p{i}.txt\",\"before\":\"a\",\"after\":\"b\",\"phase\":\"proposed\",\"revision\":1}}"
        ));
    }
    text.push_str("]}");
    let err = EditJournal::parse(&text, "synthetic-scope").unwrap_err();
    assert!(
        matches!(err, JournalError::TooManyRecords { count: 121 }),
        "{err}"
    );
    let mut edits: Vec<StagedChange> = (0..120)
        .map(|i| change(&format!("e{i}"), &format!("p{i}.txt"), Some("a"), Some("b")))
        .collect();
    let err = stage(&mut edits, "e120", "p120.txt", None, Some("b".into())).unwrap_err();
    assert!(
        matches!(err, JournalError::TooManyRecords { count: 121 }),
        "{err}"
    );
    assert_eq!(edits.len(), 120);
}

#[test]
fn lock_is_per_root_held_until_drop_and_names_are_digest_pins() {
    let t = Temp::new("lock");
    let first = t.open();
    let err =
        JournalHandle::open(&t.journal_dir, "other-synthetic-account", &t.project).unwrap_err();
    assert!(matches!(err, JournalError::Locked { .. }), "{err}");
    assert!(
        t.journal_dir
            .join(format!("{}.lock", root_digest(&t.project)))
            .exists()
    );
    drop(first);
    let second = JournalHandle::open(&t.journal_dir, ACCOUNT, &t.project).unwrap();
    assert!(second.edits().is_empty());
}

#[test]
fn reconcile_settles_applying_and_drops_completed_undo() {
    let mut crashed = EditJournal::parse(&fixture("applying-crashed.json"), "s").unwrap();
    let after = crashed.edits[0].after.clone();
    let changed = reconcile_edits(&mut crashed.edits, &|_| Ok(after.clone())).unwrap();
    assert!(changed);
    assert_eq!(crashed.edits[0].phase, Phase::Applied);
    let before = crashed.edits[0].before.clone();
    let again = reconcile_edits(&mut crashed.edits, &|_| Ok(before.clone())).unwrap();
    assert!(again); // Applied vs before-side disk now conflicts
    assert_eq!(crashed.edits[0].phase, Phase::Conflict);
    let mut undoing = EditJournal::parse(&fixture("undoing-crashed.json"), "s").unwrap();
    let restored = undoing.edits[0].before.clone();
    assert!(reconcile_edits(&mut undoing.edits, &|_| Ok(restored.clone())).unwrap());
    assert!(undoing.edits.is_empty()); // completed undo record removed
}

#[test]
fn reconcile_applying_to_proposed_and_conflict_paths() {
    let mut e = vec![change("x", "a.txt", Some("before\n"), Some("after\n"))];
    e[0].phase = Phase::Applying;
    reconcile_edits(&mut e, &|_| Ok(Some("before\n".into()))).unwrap();
    assert_eq!(e[0].phase, Phase::Proposed);
    e[0].phase = Phase::Applying;
    reconcile_edits(&mut e, &|_| Ok(Some("neither\n".into()))).unwrap();
    assert_eq!(e[0].phase, Phase::Conflict);
    e[0].phase = Phase::Proposed;
    reconcile_edits(&mut e, &|_| Ok(Some("after\n".into()))).unwrap();
    assert_eq!(e[0].phase, Phase::Conflict);
}

#[test]
fn kinds_fixture_derives_create_and_delete_and_applies() {
    let parsed = EditJournal::parse(&fixture("create-delete-kinds.json"), "s").unwrap();
    assert_eq!(parsed.edits[0].kind(), Some(ProposalKind::Create));
    assert_eq!(parsed.edits[1].kind(), Some(ProposalKind::Delete));
    assert_eq!(kind_of(None, Some("x")), Some(ProposalKind::Create));
    let t = Temp::new("kinds");
    t.write("docs/synthetic-old.md", b"synthetic old doc\n");
    let mut j = t.open_fixture("create-delete-kinds.json");
    apply(t.root(), &mut j, "synthetic-create-1", 1).unwrap();
    assert_eq!(t.read("docs/synthetic-new.md"), b"# Synthetic new doc\n");
    apply(t.root(), &mut j, "synthetic-delete-1", 1).unwrap();
    assert!(!t.project.join("docs/synthetic-old.md").exists());
    undo(t.root(), &mut j, "synthetic-delete-1", 1).unwrap();
    assert_eq!(t.read("docs/synthetic-old.md"), b"synthetic old doc\n");
    undo(t.root(), &mut j, "synthetic-create-1", 1).unwrap();
    assert!(!t.project.join("docs/synthetic-new.md").exists());
}

#[test]
fn chaining_stage_document_bumps_revision_then_empty_net_drops() {
    let t = Temp::new("chain");
    t.write("a.txt", b"base\n");
    let mut j = t.open();
    assert_eq!(
        stage_document(t.root(), &mut j, "e1", "a.txt", Some("v1\n".into())).unwrap(),
        StageOutcome::Created
    );
    let out = stage_document(t.root(), &mut j, "e2", "a.txt", Some("v2\n".into())).unwrap();
    assert_eq!(out, StageOutcome::Chained { revision: 2 });
    assert_eq!(j.edits().len(), 1);
    assert_eq!(j.edits()[0].before.as_deref(), Some("base\n"));
    assert_eq!(j.edits()[0].after.as_deref(), Some("v2\n"));
    assert_eq!(
        stage_document(t.root(), &mut j, "e3", "a.txt", Some("base\n".into())).unwrap(),
        StageOutcome::Dropped
    );
    assert!(j.edits().is_empty());
    assert_eq!(t.read("a.txt"), b"base\n");
}

#[test]
fn net_changes_collapse_repeated_edits_per_path() {
    let mut applied = change("e1", "x.txt", Some("base\n"), Some("v1\n"));
    applied.phase = Phase::Applied;
    let edits = vec![
        applied,
        change("e2", "x.txt", Some("v1\n"), Some("v2\n")),
        change("e3", "y.txt", Some("same\n"), Some("same\n")),
    ];
    let nets = net_changes(&edits);
    assert_eq!(nets.len(), 1);
    assert_eq!(nets[0].path, "x.txt");
    assert_eq!(nets[0].before.as_deref(), Some("base\n"));
    assert_eq!(nets[0].after.as_deref(), Some("v2\n"));
}

#[test]
fn append_persists_and_save_if_changed_is_false_when_clean() {
    let t = Temp::new("append");
    let mut j = t.open();
    j.append(change("e1", "a.txt", Some("base\n"), Some("next\n")))
        .unwrap();
    assert!(t.journal_file().exists());
    assert!(!j.save_if_changed().unwrap());
    drop(j);
    let reopened = t.open();
    assert_eq!(reopened.edits().len(), 1);
    assert_eq!(reopened.edits()[0].id, "e1");
}

#[test]
fn forget_removes_settled_records_but_refuses_in_flight() {
    let t = Temp::new("forget");
    {
        let mut j = t.open_fixture("applying-crashed.json");
        let err = forget(&mut j, "synthetic-applying-1", 1).unwrap_err();
        assert!(matches!(err, JournalError::WrongPhase { .. }), "{err}");
    }
    t.write("notes/synthetic.txt", b"alpha line\r\nbravo line\r\n");
    let mut j2 = t.open_fixture("stage-apply-undo.json");
    let forgotten = forget(&mut j2, "synthetic-apply-1", 3).unwrap();
    assert_eq!(forgotten.id, "synthetic-apply-1");
    assert!(j2.edits().is_empty());
    assert_eq!(
        t.read("notes/synthetic.txt"),
        b"alpha line\r\nbravo line\r\n"
    );
}

#[test]
fn digest_fixture_applies_and_undoes_and_legacy_fixture_has_no_digest() {
    // RP-J3: the recorded-digest fixture replays exactly like legacy.
    let legacy = EditJournal::parse(&fixture("stage-apply-undo.json"), "s").unwrap();
    assert_eq!(legacy.edits[0].before_digest, None);
    let t = Temp::new("digest-ok");
    let before = b"alpha line\r\nbravo line\r\n";
    t.write("notes/synthetic.txt", before);
    let mut j = t.open_fixture("stage-apply-undo-digest.json");
    assert_eq!(
        j.edits()[0].before_digest.as_deref(),
        Some("814433f95e69cf5b7ebcebe081833b3c92a52e903f9ed018c3280f7f7cc8d833")
    );
    apply(t.root(), &mut j, "synthetic-apply-1", 3).unwrap();
    assert_eq!(
        t.read("notes/synthetic.txt"),
        b"alpha line\r\nBRAVO synthetic\r\n"
    );
    undo(t.root(), &mut j, "synthetic-apply-1", 3).unwrap();
    assert_eq!(t.read("notes/synthetic.txt"), before);
}

#[test]
fn digest_mismatch_fails_closed_and_leaves_disk_untouched() {
    // RP-J3: well-formed but wrong digest ⇒ Conflict, external bytes kept.
    let t = Temp::new("digest-bad");
    t.write("notes/synthetic.txt", b"alpha line\r\nbravo line\r\n");
    let mut j = t.open_fixture("stage-apply-undo-bad-digest.json");
    let err = apply(t.root(), &mut j, "synthetic-apply-1", 3).unwrap_err();
    assert!(matches!(err, JournalError::Conflict { .. }), "{err}");
    assert_eq!(j.edits()[0].phase, Phase::Conflict);
    assert_eq!(
        t.read("notes/synthetic.txt"),
        b"alpha line\r\nbravo line\r\n"
    );
}

#[test]
fn malformed_before_digest_is_rejected_at_parse() {
    let text = "{\"version\":1,\"edits\":[{\"id\":\"e\",\"path\":\"p.txt\",\
        \"before\":\"a\",\"after\":\"b\",\"beforeDigest\":\"xyz\",\
        \"phase\":\"proposed\",\"revision\":1}]}";
    let err = EditJournal::parse(text, "synthetic-scope").unwrap_err();
    assert!(
        matches!(
            err,
            JournalError::Invalid {
                field: "beforeDigest"
            }
        ),
        "{err}"
    );
}

#[test]
fn stage_document_writes_before_digest_into_the_journal_file() {
    let t = Temp::new("digest-write");
    t.write("a.txt", b"base\n");
    let mut j = t.open();
    stage_document(t.root(), &mut j, "e1", "a.txt", Some("next\n".into())).unwrap();
    let expected = redchats_code_review::before_digest_of(Some("base\n")).unwrap();
    assert_eq!(
        j.edits()[0].before_digest.as_deref(),
        Some(expected.as_str())
    );
    let text = fs::read_to_string(t.journal_file()).unwrap();
    assert!(text.contains("\"beforeDigest\""), "journal file: {text}");
    assert!(text.contains(&expected), "journal file: {text}");
    assert_eq!(EditJournal::parse(&text, "s").unwrap().version, 1);
}

#[test]
fn escaping_and_symlinked_paths_are_refused_by_the_fence() {
    let t = Temp::new("escape");
    let mut j = t.open();
    let err =
        stage_document(t.root(), &mut j, "e1", "../escape.txt", Some("x\n".into())).unwrap_err();
    assert!(matches!(err, JournalError::Path(_)), "{err}");
    assert!(!t.base.join("escape.txt").exists());
    #[cfg(unix)]
    {
        let outside = t.base.join("outside");
        fs::create_dir_all(&outside).unwrap();
        std::os::unix::fs::symlink(&outside, t.project.join("linkdir")).unwrap();
        let err = stage_document(
            t.root(),
            &mut j,
            "e2",
            "linkdir/evil.txt",
            Some("x\n".into()),
        )
        .unwrap_err();
        assert!(matches!(err, JournalError::Path(_)), "{err}");
        assert!(!outside.join("evil.txt").exists());
    }
}
