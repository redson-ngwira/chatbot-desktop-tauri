//! Approved-shell resume tests (moved from `tickets/tests.rs`, which
//! is size-baselined and must not grow; the pending-approval gate
//! assertions live beside `execute_approved_shell_inner`).
use super::*;
use std::path::PathBuf;

use redchats_protocol::Message as ProtocolMessage;

use crate::agent::{sessions, state::PendingApprovalRecord};

fn temp_root(tag: &str) -> PathBuf {
    static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let root = std::env::temp_dir().join(format!(
        "redchats-agent-exec-{tag}-{}-{n}",
        std::process::id()
    ));
    std::fs::create_dir_all(&root).expect("create temp root");
    root
}

fn temp_state(tag: &str) -> (AgentState, PathBuf) {
    static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!(
        "redchats-agent-exec-state-{tag}-{}-{n}",
        std::process::id()
    ));
    std::fs::create_dir_all(&dir).expect("create temp state dir");
    let path = dir.join("store.json");
    (AgentState::with_store_path(path.clone()), path)
}

fn insert_pending(state: &AgentState, session_id: &str, command: Option<&str>) {
    let record = PendingApprovalRecord {
        session_id: session_id.to_owned(),
        call_id: "pending-approval-test".to_owned(),
        tool: "shell".to_owned(),
        kind: "check".to_owned(),
        args_json: "{}".to_owned(),
        command: command.map(str::to_owned),
        continuation: None,
    };
    state
        .lock_pending_approvals()
        .expect("pending lock")
        .insert(session_id.to_owned(), record);
}

fn has_pending(state: &AgentState, session_id: &str) -> bool {
    state
        .lock_pending_approvals()
        .expect("pending lock")
        .contains_key(session_id)
}

#[test]
fn approved_shell_requires_once_and_appends_tool_row() {
    let root = temp_root("approved");
    let (state, store) = temp_state("approved");
    let session = sessions::create_inner(&state, Some("Chat".to_owned()), None).unwrap();
    let cwd = root.display().to_string();

    // No decision / automatic decision: refused, nothing runs.
    for decision in [None, Some(Decision::Automatic), Some(Decision::Always)] {
        let error =
            execute_approved_shell_inner(&state, &session.id, "touch marker.txt", &cwd, decision)
                .unwrap_err();
        assert!(error.contains("requires decision"), "{error}");
    }
    assert!(!root.join("marker.txt").exists());

    // Granted once but no pending record: refused honestly, no row.
    let error = execute_approved_shell_inner(
        &state,
        &session.id,
        "touch marker.txt",
        &cwd,
        Some(Decision::Once),
    )
    .unwrap_err();
    assert!(error.contains("no pending approval"), "{error}");
    assert!(!root.join("marker.txt").exists());
    assert!(
        sessions::messages_inner(&state, &session.id)
            .unwrap()
            .is_empty()
    );

    // Exact pending match: executes, appends the row, clears pending.
    insert_pending(&state, &session.id, Some("touch marker.txt"));
    let done = execute_approved_shell_inner(
        &state,
        &session.id,
        "touch marker.txt",
        &cwd,
        Some(Decision::Once),
    )
    .unwrap();
    assert_eq!(done.status, "done");
    assert!(root.join("marker.txt").exists());
    assert!(
        !has_pending(&state, &session.id),
        "pending cleared after run"
    );

    let messages = sessions::messages_inner(&state, &session.id).unwrap();
    let tool = messages
        .iter()
        .find(|m| matches!(m, ProtocolMessage::Tool { .. }))
        .expect("tool row appended");
    let ProtocolMessage::Tool { stat, target, .. } = tool else {
        panic!("tool row must be a tool message");
    };
    assert_eq!(stat.as_deref(), Some("done"));
    assert_eq!(target, "touch marker.txt");

    // Guardian-forbidden commands never run, even with an exact
    // pending record, and the refusal leaves the record intact.
    insert_pending(&state, &session.id, Some("rm -rf /"));
    let before = sessions::messages_inner(&state, &session.id).unwrap().len();
    let error =
        execute_approved_shell_inner(&state, &session.id, "rm -rf /", &cwd, Some(Decision::Once))
            .unwrap_err();
    assert!(error.contains("forbids"), "{error}");
    assert!(
        has_pending(&state, &session.id),
        "forbidden refusal keeps pending"
    );
    assert_eq!(
        sessions::messages_inner(&state, &session.id).unwrap().len(),
        before,
        "forbidden approved shell appends nothing"
    );

    let missing = execute_approved_shell_inner(
        &state,
        "missing-session",
        "touch x.txt",
        &cwd,
        Some(Decision::Once),
    )
    .unwrap_err();
    assert_eq!(missing, "session not found");

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn approved_shell_refuses_missing_and_mismatched_pending() {
    let root = temp_root("gate");
    let (state, store) = temp_state("gate");
    let session = sessions::create_inner(&state, Some("Chat".to_owned()), None).unwrap();
    let cwd = root.display().to_string();
    let once = Some(Decision::Once);

    // No pending record at all.
    let error =
        execute_approved_shell_inner(&state, &session.id, "touch yes.txt", &cwd, once).unwrap_err();
    assert!(error.contains("no pending approval"), "{error}");
    assert!(!root.join("yes.txt").exists());

    // Pending for a different command does not authorize this one,
    // and the mismatched attempt keeps the record for its own command.
    insert_pending(&state, &session.id, Some("touch other.txt"));
    let error =
        execute_approved_shell_inner(&state, &session.id, "touch yes.txt", &cwd, once).unwrap_err();
    assert!(error.contains("no pending approval"), "{error}");
    assert!(!root.join("yes.txt").exists());
    assert!(!root.join("other.txt").exists());
    assert!(has_pending(&state, &session.id));

    // A pending record with no extracted command never matches.
    insert_pending(&state, &session.id, None);
    let error =
        execute_approved_shell_inner(&state, &session.id, "touch yes.txt", &cwd, once).unwrap_err();
    assert!(error.contains("no pending approval"), "{error}");
    assert!(!root.join("yes.txt").exists());

    // Exact match runs and consumes the record: a replay is refused
    // and appends no second tool row.
    insert_pending(&state, &session.id, Some("touch yes.txt"));
    let done =
        execute_approved_shell_inner(&state, &session.id, "touch yes.txt", &cwd, once).unwrap();
    assert_eq!(done.status, "done");
    assert!(root.join("yes.txt").exists());
    assert!(!has_pending(&state, &session.id));
    let rows = sessions::messages_inner(&state, &session.id).unwrap().len();
    let replay =
        execute_approved_shell_inner(&state, &session.id, "touch yes.txt", &cwd, once).unwrap_err();
    assert!(replay.contains("no pending approval"), "{replay}");
    assert_eq!(
        sessions::messages_inner(&state, &session.id).unwrap().len(),
        rows
    );

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}
