use super::*;
use std::path::{Path, PathBuf};

use redchats_code_core::policy::ApprovalOutcome;
use redchats_protocol::Message as ProtocolMessage;
use serde_json::json;

use crate::agent::sessions;

fn temp_root(tag: &str) -> PathBuf {
    static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let root = std::env::temp_dir().join(format!(
        "redchats-agent-tickets-{tag}-{}-{n}",
        std::process::id()
    ));
    std::fs::create_dir_all(&root).expect("create temp root");
    root
}

fn temp_state(tag: &str) -> (AgentState, PathBuf) {
    static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let path = std::env::temp_dir().join(format!(
        "redchats-agent-tickets-{tag}-{}-{n}.json",
        std::process::id()
    ));
    let _ = std::fs::remove_file(&path);
    (AgentState::with_store_path(path.clone()), path)
}

fn begin(
    state: &AgentState,
    root: &Path,
    mode: AgentMode,
    permissions: Permissions,
) -> BeginRunResult {
    begin_run_inner(
        state,
        "acct".to_owned(),
        root.display().to_string(),
        mode,
        Some(permissions),
    )
    .expect("begin run")
}

#[test]
fn begin_prepare_execute_read_file_roundtrip_and_consumed_once() {
    let root = temp_root("read");
    std::fs::write(root.join("hello.txt"), "hello tickets\n").expect("fixture");
    let (state, store) = temp_state("read");

    let begun = begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );
    assert!(begun.run_id.starts_with("run-"), "{}", begun.run_id);
    let begun_json = serde_json::to_value(&begun).unwrap();
    assert_eq!(begun_json["runId"], begun.run_id);
    assert_eq!(begun_json["root"], root.display().to_string());
    assert_eq!(begun_json["mode"], "build");
    assert_eq!(begun_json["permissions"]["stageEdits"], true);
    assert_eq!(begun_json["permissions"]["runChecks"], true);

    let prepared = prepare_tool_inner(
        &state,
        "call-1".to_owned(),
        "read_file".to_owned(),
        json!({"path": "hello.txt"}),
    )
    .unwrap();
    assert!(prepared.ticket_id.starts_with("ticket-"));
    assert_eq!(prepared.call_id, "call-1");
    assert_eq!(prepared.tool, "read_file");
    assert_eq!(prepared.kind, ToolKind::Read);
    assert_eq!(prepared.requirement, Requirement::Automatic);
    assert!(!prepared.needs_approval);
    assert_eq!(prepared.grant_key, None);
    let prepared_json = serde_json::to_value(&prepared).unwrap();
    let mut keys: Vec<&str> = prepared_json
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort_unstable();
    assert_eq!(
        keys,
        [
            "callId",
            "grantKey",
            "kind",
            "needsApproval",
            "requirement",
            "ticketId",
            "tool"
        ]
    );
    assert_eq!(prepared_json["grantKey"], Value::Null);

    let result = execute_tool_inner(&state, &prepared.ticket_id, None, None).unwrap();
    assert!(result.ok, "{result:?}");
    assert_eq!(result.call_id, "call-1");
    assert_eq!(result.tool, "read_file");
    assert_eq!(result.output, Some(json!("hello tickets")));
    assert_eq!(result.error, None);
    assert_eq!(result.trace.ticket_id, prepared.ticket_id);
    assert_eq!(result.trace.kind, ToolKind::Read);
    assert_eq!(result.trace.requirement, Requirement::Automatic);
    assert_eq!(result.trace.outcome, ApprovalOutcome::Automatic);

    let second = execute_tool_inner(&state, &prepared.ticket_id, None, None).unwrap_err();
    assert!(second.contains("already consumed"), "{second}");

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn decline_does_not_execute_and_consumes_the_ticket() {
    let root = temp_root("decline");
    let (state, store) = temp_state("decline");
    let begun = begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );
    assert!(begun.run_id.starts_with("run-"));

    let prepared = prepare_tool_inner(
        &state,
        "call-1".to_owned(),
        "write_file".to_owned(),
        json!({"path": "marker.txt", "content": "x"}),
    )
    .unwrap();
    assert_eq!(prepared.kind, ToolKind::Edit);
    assert_eq!(prepared.requirement, Requirement::NeedsApproval);
    assert!(prepared.needs_approval);
    assert_eq!(
        prepared.grant_key,
        Some(GrantKeyDto::EditFile {
            path: "marker.txt".to_owned()
        })
    );

    let result = execute_tool_inner(
        &state,
        &prepared.ticket_id,
        Some(Decision::Decline),
        Some("no thanks".to_owned()),
    )
    .unwrap();
    assert!(!result.ok);
    assert_eq!(result.error.as_deref(), Some("no thanks"));
    assert_eq!(result.trace.outcome, ApprovalOutcome::Declined);
    assert!(
        !root.join("marker.txt").exists(),
        "declined write must not run"
    );

    let second =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None).unwrap_err();
    assert!(second.contains("already consumed"), "{second}");
    assert!(!root.join("marker.txt").exists());

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn automatic_shell_needs_approval_unconsumed_then_once_executes() {
    let root = temp_root("shell");
    let (state, store) = temp_state("shell");
    begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );

    let prepared = prepare_tool_inner(
        &state,
        "call-1".to_owned(),
        "shell".to_owned(),
        json!({"command": "touch marker.txt"}),
    )
    .unwrap();
    assert_eq!(prepared.kind, ToolKind::Check);
    assert_eq!(prepared.requirement, Requirement::NeedsApproval);
    assert!(prepared.needs_approval);
    assert_eq!(
        prepared.grant_key,
        Some(GrantKeyDto::CheckProgram {
            program: "touch".to_owned(),
            args_prefix: vec!["marker.txt".to_owned()],
        })
    );

    // Automatic: nothing runs, ticket stays alive for the approval.
    let first =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Automatic), None).unwrap();
    assert!(!first.ok);
    let error = first.error.clone().expect("needs-approval error");
    assert!(error.starts_with("needs approval"), "{error}");
    assert_eq!(first.trace.requirement, Requirement::NeedsApproval);
    assert!(!root.join("marker.txt").exists(), "touch must not have run");

    // Same ticket, explicit once approval: executes and consumes.
    let second =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None).unwrap();
    assert!(second.ok, "{second:?}");
    assert_eq!(second.trace.outcome, ApprovalOutcome::ApprovedOnce);
    assert!(root.join("marker.txt").exists(), "approved touch must run");

    let third =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None).unwrap_err();
    assert!(third.contains("already consumed"), "{third}");

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn end_run_clears_tickets_and_is_idempotent() {
    let root = temp_root("end");
    std::fs::write(root.join("a.txt"), "a\n").expect("fixture");
    let (state, store) = temp_state("end");
    let begun = begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );
    let prepared = prepare_tool_inner(
        &state,
        "call-1".to_owned(),
        "read_file".to_owned(),
        json!({"path": "a.txt"}),
    )
    .unwrap();

    let ended = end_run_inner(&state, &begun.run_id).unwrap();
    assert_eq!(ended.run_id, begun.run_id);
    assert!(ended.ended);
    assert!(!ended.was_executing);
    let ended_json = serde_json::to_value(&ended).unwrap();
    assert_eq!(ended_json["runId"], begun.run_id);
    assert_eq!(ended_json["ended"], true);
    assert_eq!(ended_json["wasExecuting"], false);

    let execute = execute_tool_inner(&state, &prepared.ticket_id, None, None).unwrap_err();
    assert!(execute.contains("unknown ticket"), "{execute}");

    let again = end_run_inner(&state, &begun.run_id).unwrap();
    assert!(
        !again.ended,
        "unknown run reports ended:false, not an error"
    );
    assert!(!again.was_executing);

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn prepare_and_begin_validation() {
    let root = temp_root("validation");
    let (state, store) = temp_state("validation");

    // No active run yet.
    let error = prepare_tool_inner(
        &state,
        "call-1".to_owned(),
        "read_file".to_owned(),
        json!({"path": "a.txt"}),
    )
    .unwrap_err();
    assert!(error.contains("no active run"), "{error}");

    // Begin validation: account, missing root, file-as-root.
    assert!(
        begin_run_inner(
            &state,
            "  ".to_owned(),
            root.display().to_string(),
            AgentMode::Build,
            None,
        )
        .unwrap_err()
        .contains("account")
    );
    let missing = root.join("does-not-exist");
    assert!(
        begin_run_inner(
            &state,
            "acct".to_owned(),
            missing.display().to_string(),
            AgentMode::Build,
            None,
        )
        .unwrap_err()
        .contains("does not exist")
    );
    let file_root = root.join("a-file.txt");
    std::fs::write(&file_root, "x").expect("fixture");
    assert!(
        begin_run_inner(
            &state,
            "acct".to_owned(),
            file_root.display().to_string(),
            AgentMode::Build,
            None,
        )
        .unwrap_err()
        .contains("not a directory")
    );

    begin(
        &state,
        &root,
        AgentMode::Build,
        Permissions::new(true, true),
    );

    // Unknown tool and non-object arguments are command errors
    // (PrepareResult carries no error variant).
    let unknown =
        prepare_tool_inner(&state, "call-1".to_owned(), "nope".to_owned(), json!({})).unwrap_err();
    assert!(unknown.contains("unknown tool: nope"), "{unknown}");
    let non_object = prepare_tool_inner(
        &state,
        "call-2".to_owned(),
        "read_file".to_owned(),
        json!(["a.txt"]),
    )
    .unwrap_err();
    assert!(non_object.contains("must be a JSON object"), "{non_object}");

    // A shell ticket without a command prepares as forbidden
    // (guardian refuses the empty command); execution never runs it.
    let prepared =
        prepare_tool_inner(&state, "call-3".to_owned(), "shell".to_owned(), json!({})).unwrap();
    assert_eq!(prepared.requirement, Requirement::Forbidden);
    let result =
        execute_tool_inner(&state, &prepared.ticket_id, Some(Decision::Once), None).unwrap();
    assert!(!result.ok);
    assert_eq!(result.trace.outcome, ApprovalOutcome::Forbidden);

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn approved_shell_requires_once_and_appends_tool_row() {
    let root = temp_root("approved");
    let (state, store) = temp_state("approved");
    let session = sessions::create_inner(&state, Some("Chat".to_owned())).unwrap();
    let cwd = root.display().to_string();

    // No decision / automatic decision: refused, nothing runs.
    for decision in [None, Some(Decision::Automatic), Some(Decision::Always)] {
        let error =
            execute_approved_shell_inner(&state, &session.id, "touch marker.txt", &cwd, decision)
                .unwrap_err();
        assert!(error.contains("requires decision"), "{error}");
    }
    assert!(!root.join("marker.txt").exists());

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

    let messages = sessions::messages_inner(&state, &session.id).unwrap();
    let tool = messages
        .iter()
        .find(|m| matches!(m, ProtocolMessage::Tool { .. }))
        .expect("tool row appended");
    let ProtocolMessage::Tool { stat, target, .. } = tool else {
        unreachable!()
    };
    assert_eq!(stat.as_deref(), Some("done"));
    assert_eq!(target, "touch marker.txt");

    // Guardian-forbidden commands never run, even approved once.
    let before = sessions::messages_inner(&state, &session.id).unwrap().len();
    let error =
        execute_approved_shell_inner(&state, &session.id, "rm -rf /", &cwd, Some(Decision::Once))
            .unwrap_err();
    assert!(error.contains("forbids"), "{error}");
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
