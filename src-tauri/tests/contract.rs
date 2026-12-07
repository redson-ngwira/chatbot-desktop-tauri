//! Host contract test (RP-A2/RP-A3): the end-to-end Code flow below
//! the Tauri seam over a temp project — begin run, stage via a
//! single-use execution ticket, `code_changes` verdict payload,
//! apply, undo, then a second staged edit forgotten without touching
//! disk — plus the RP-F10 window-close seam exercised against the
//! same host state.
//!
//! RP-A12 provenance: synthetic + hand-authored only (stamp: RP-A12
//! v1, 2026-12-06, F1 owner); temp dirs only, no network, no Tauri app.

#[allow(dead_code)]
mod common;

use common::{ACCOUNT, TempProject};
use redchats_code_core::policy::{AgentMode, Decision};
use redchats_code_core::scope_digest;
use redchats_code_review::{EditJournal, VERSION};
use redchats_desktop_tauri_lib::code::checks::programs::Catalog;
use redchats_desktop_tauri_lib::code::execution::tools::UnavailableCheckSandbox;
use redchats_desktop_tauri_lib::code::execution::{begin_at, end_at, execute_at, prepare_at};
use redchats_desktop_tauri_lib::code::files::{apply_at, changes_at, forget_at, undo_at};
use redchats_desktop_tauri_lib::code::protocol::{ChangesPayload, ReconcileVerdictKind};
use redchats_desktop_tauri_lib::code::state::CodeState;
use redchats_desktop_tauri_lib::{preview, terminal, window_close_drain_or_force};
use std::sync::Arc;
use std::sync::atomic::AtomicBool;

fn state(t: &TempProject) -> CodeState {
    CodeState::with_parts(
        Arc::new(UnavailableCheckSandbox),
        Some(t.journal_dir.clone()),
    )
}

fn changes(state: &CodeState, t: &TempProject) -> ChangesPayload {
    state
        .with_journal(ACCOUNT, &t.root, &t.journal_dir, |handle| {
            changes_at(ACCOUNT, &t.root, handle)
        })
        .unwrap()
}

/// Stage `a.txt` content through prepare -> decide(Once) -> execute;
/// returns the journalled `(id, revision)`.
fn stage_via_ticket(
    state: &CodeState,
    t: &TempProject,
    catalog: &Catalog,
    call_id: &str,
    content: &str,
) -> (String, u64) {
    let prepared = prepare_at(
        state,
        catalog,
        call_id,
        "stage_document",
        &serde_json::json!({"path": "a.txt", "content": content}),
    )
    .unwrap();
    assert!(prepared.needs_approval, "Build-mode edits need approval");
    let done = execute_at(
        state,
        &t.journal_dir,
        catalog,
        &prepared.ticket_id,
        Some(Decision::Once),
        None,
    )
    .unwrap();
    assert!(done.ok, "stage execute failed: {:?}", done.error);
    let output = done.output.unwrap();
    assert_eq!(output["outcome"], "created");
    (
        output["id"].as_str().unwrap().to_owned(),
        output["revision"].as_u64().unwrap(),
    )
}

#[test]
fn stage_changes_apply_undo_forget_end_to_end() {
    let t = TempProject::new("contract");
    t.write("a.txt", b"one\n");
    let state = state(&t);
    let catalog = Catalog::default();
    let begin = begin_at(&state, ACCOUNT, AgentMode::Build, None, &t.root).unwrap();

    // Stage through the execution ticket; disk untouched until apply.
    let (id, revision) = stage_via_ticket(&state, &t, &catalog, "syn-contract-1", "two\n");
    assert_eq!(t.read("a.txt"), b"one\n");

    // `code_changes` payload shape (RP-A2 ratified): exactly
    // {changes, records, verdicts}.
    let payload = changes(&state, &t);
    let value = serde_json::to_value(&payload).unwrap();
    let keys: std::collections::BTreeSet<&str> = value
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    assert_eq!(
        keys,
        ["changes", "records", "verdicts"].into_iter().collect()
    );
    assert_eq!(payload.records.len(), 1);
    assert_eq!(payload.records[0].id, id);
    assert_eq!(payload.records[0].kind.as_deref(), Some("edit"));
    assert_eq!(payload.records[0].phase, "proposed");
    assert_eq!(payload.records[0].before.as_deref(), Some("one\n"));
    assert_eq!(payload.records[0].after.as_deref(), Some("two\n"));
    assert_eq!(payload.verdicts.len(), 1);
    assert_eq!(
        payload.verdicts[0].verdict,
        ReconcileVerdictKind::NotStarted
    );
    assert_eq!(value["verdicts"][0]["verdict"], "not-started");
    assert_eq!(value["verdicts"][0]["editId"], id);
    assert_eq!(
        value["verdicts"][0]["scope"],
        scope_digest(ACCOUNT, &t.root)
    );
    assert_eq!(payload.changes.len(), 1);
    assert_eq!(payload.changes[0].path, "a.txt");

    // Apply (host adapter under the journal lock), then undo.
    let applied = state
        .with_journal(ACCOUNT, &t.root, &t.journal_dir, |handle| {
            apply_at(&t.root, handle, &id, revision)
        })
        .unwrap();
    assert_eq!(applied.phase, "applied");
    assert_eq!(t.read("a.txt"), b"two\n");
    let applied_payload = changes(&state, &t);
    assert_eq!(
        applied_payload.verdicts[0].verdict,
        ReconcileVerdictKind::Applied
    );
    state
        .with_journal(ACCOUNT, &t.root, &t.journal_dir, |handle| {
            undo_at(&t.root, handle, &id, revision)
        })
        .unwrap();
    assert_eq!(t.read("a.txt"), b"one\n", "undo restores the seed bytes");
    assert!(
        changes(&state, &t).records.is_empty(),
        "undo removes the record"
    );

    // Second edit: staged via ticket, then forgotten — disk untouched.
    let (id2, revision2) = stage_via_ticket(&state, &t, &catalog, "syn-contract-2", "three\n");
    state
        .with_journal(ACCOUNT, &t.root, &t.journal_dir, |handle| {
            forget_at(handle, &id2, revision2)
        })
        .unwrap();
    assert_eq!(t.read("a.txt"), b"one\n");
    assert!(changes(&state, &t).records.is_empty());

    // Journal file exists under the temp journal dir, VERSION = 1.
    let journal_path = t.journal_file();
    assert!(
        journal_path.exists(),
        "journal at {}",
        journal_path.display()
    );
    let text = std::fs::read_to_string(&journal_path).unwrap();
    let parsed = EditJournal::parse(&text, &scope_digest(ACCOUNT, &t.root)).unwrap();
    assert_eq!(parsed.version, VERSION);
    assert_eq!(VERSION, 1);
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&text).unwrap()["version"],
        1
    );
    assert!(parsed.edits.is_empty());

    let ended = end_at(&state, &begin.run_id).unwrap();
    assert!(ended.ended && !ended.was_executing);
    assert!(!state.has_active_run());
}

#[test]
fn window_close_first_drains_second_forces() {
    let t = TempProject::new("window-close");
    let state = state(&t);
    begin_at(&state, ACCOUNT, AgentMode::Build, None, &t.root).unwrap();
    let registry = terminal::TerminalRegistry::new();
    let store = preview::PreviewStore::new();
    let close_requested = AtomicBool::new(false);

    // First close: drain — run ended, close prevented, no new
    // terminal sessions admitted (registry shutting down).
    assert!(window_close_drain_or_force(
        &state,
        &registry,
        &store,
        &close_requested
    ));
    assert!(!state.has_active_run(), "first close ends the active run");
    assert!(matches!(
        registry.start(ACCOUNT, &t.root, 80, 24),
        Err(terminal::SessionError::ShuttingDown)
    ));

    // Second close: force path — close allowed to proceed.
    assert!(!window_close_drain_or_force(
        &state,
        &registry,
        &store,
        &close_requested
    ));
}
