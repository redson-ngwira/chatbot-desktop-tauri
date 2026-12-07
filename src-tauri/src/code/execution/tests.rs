//! Integration tests for the run/ticket lifecycle (moved verbatim from
//! the former `execution::tests` module in `mod.rs`).

use super::super::checks;
use super::super::protocol::{DOOM_LOOP_REFUSAL, DUPLICATE_ID_REFUSAL, Decision, RUN_BUSY_REFUSAL};
use super::super::state::CodeState;
use super::tools;
use super::{begin_at, capabilities_at, end_at, execute_at, prepare_at};
use redchats_code_core::policy::AgentMode;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

fn temp(tag: &str) -> PathBuf {
    static N: AtomicU64 = AtomicU64::new(0);
    let dir = std::env::temp_dir().join(format!(
        "redchats-code-exec-{tag}-{}-{}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}
fn state_with_run(root: &Path) -> (CodeState, PathBuf) {
    let jdir = temp("j");
    let state = CodeState::with_parts(
        std::sync::Arc::new(tools::UnavailableCheckSandbox),
        Some(jdir.clone()),
    );
    begin_at(&state, "acct", AgentMode::Build, None, root).unwrap();
    (state, jdir)
}
fn catalog() -> checks::programs::Catalog {
    Default::default()
}

#[test]
fn second_begin_refused_with_busy_literal() {
    let root = temp("root");
    let (state, _j) = state_with_run(&root);
    assert_eq!(
        begin_at(&state, "acct", AgentMode::Build, None, &root).unwrap_err(),
        RUN_BUSY_REFUSAL
    );
    let _ = fs::remove_dir_all(&root);
}
#[test]
fn ticket_lifecycle_single_use_decline_and_automatic_refusal() {
    let root = temp("root");
    fs::write(root.join("a.txt"), "alpha\n").unwrap();
    let (state, jdir) = state_with_run(&root);
    let cat = catalog();
    let p = prepare_at(
        &state,
        &cat,
        "c1",
        "read_file",
        &serde_json::json!({"path": "a.txt"}),
    )
    .unwrap();
    assert!(!p.needs_approval);
    assert_eq!(
        prepare_at(
            &state,
            &cat,
            "c1",
            "read_file",
            &serde_json::json!({"path": "a.txt"})
        )
        .unwrap_err(),
        DUPLICATE_ID_REFUSAL
    );
    let done = execute_at(
        &state,
        &jdir,
        &cat,
        &p.ticket_id,
        Some(Decision::Automatic),
        None,
    )
    .unwrap();
    assert!(done.ok && done.output.unwrap().to_string().contains("alpha"));
    assert!(
        execute_at(
            &state,
            &jdir,
            &cat,
            &p.ticket_id,
            Some(Decision::Automatic),
            None
        )
        .is_err(),
        "consumed ticket refused"
    );
    let p2 = prepare_at(
        &state,
        &cat,
        "c2",
        "stage_document",
        &serde_json::json!({"path": "a.txt", "content": "beta\n"}),
    )
    .unwrap();
    assert!(p2.needs_approval);
    let declined = execute_at(
        &state,
        &jdir,
        &cat,
        &p2.ticket_id,
        Some(Decision::Decline),
        Some("not yet".into()),
    )
    .unwrap();
    assert!(!declined.ok && declined.error.as_deref() == Some("not yet"));
    assert_eq!(
        fs::read_to_string(root.join("a.txt")).unwrap(),
        "alpha\n",
        "decline writes nothing"
    );
    let p3 = prepare_at(
        &state,
        &cat,
        "c3",
        "stage_document",
        &serde_json::json!({"path": "a.txt", "content": "beta\n"}),
    )
    .unwrap();
    let refused = execute_at(
        &state,
        &jdir,
        &cat,
        &p3.ticket_id,
        Some(Decision::Automatic),
        None,
    )
    .unwrap();
    assert!(
        !refused.ok && refused.trace.outcome == "declined",
        "Automatic cannot satisfy needs-approval"
    );
    let _ = fs::remove_dir_all(&root);
}
#[test]
fn doom_loop_and_end_run_clear_pending() {
    let root = temp("root");
    fs::write(root.join("a.txt"), "alpha\n").unwrap();
    let (state, jdir) = state_with_run(&root);
    let cat = catalog();
    for i in 0..3 {
        prepare_at(
            &state,
            &cat,
            &format!("c{i}"),
            "read_file",
            &serde_json::json!({"path": "a.txt"}),
        )
        .unwrap();
    }
    assert_eq!(
        prepare_at(
            &state,
            &cat,
            "c3",
            "read_file",
            &serde_json::json!({"path": "a.txt"})
        )
        .unwrap_err(),
        DOOM_LOOP_REFUSAL
    );
    prepare_at(&state, &cat, "other", "list_files", &serde_json::json!({})).unwrap();
    assert!(
        prepare_at(
            &state,
            &cat,
            "c4",
            "read_file",
            &serde_json::json!({"path": "a.txt"})
        )
        .is_err(),
        "different call does not reset"
    );
    let run_id = state
        .with_run(|s| Ok(s.as_ref().map(|r| r.run_id.clone()).unwrap()))
        .unwrap();
    end_at(&state, &run_id).unwrap();
    assert!(execute_at(&state, &jdir, &cat, "ticket-whatever", None, None).is_err());
    let _ = fs::remove_dir_all(&root);
}
#[test]
fn capabilities_report_unavailable_without_grant_fields() {
    let caps = capabilities_at(&CodeState::new(), &catalog());
    assert_eq!(caps.enforcement, "unavailable");
    assert!(!caps.writable_checks && caps.check_programs.is_empty());
    let json = serde_json::to_string(&caps).unwrap();
    assert!(
        !json.contains("directoryCreation") && !json.contains("grant"),
        "facts only: {json}"
    );
}
