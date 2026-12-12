use super::*;

#[test]
fn needs_approval_turn_persists_and_surfaces_pending_approval() {
    let cwd = temp_dir("pending-persist");
    let (state, store) = temp_state("pending-persist");
    pin_allowlist_mode(&store);
    let session = sessions::create_inner(&state, Some("Chat".into()), None).unwrap();

    let mut stub = StubClient {
        reply: ModelReply { reasoning: String::new(), text: String::new(),
            tool_calls: vec![ToolCallReq {
                name: "shell".into(),
                args_json: r#"{"command":"touch marker.txt"}"#.into(),
                id: None,
            }],
        },
    };
    let run = run_turn_inner(
        &state,
        &session.id,
        "make a marker",
        "stub-model",
        cwd.to_str().unwrap(),
        &mut stub,
        None,
        None,
    )
    .unwrap();

    assert_eq!(run.result.status, "needs_approval");
    let pending = run.result.pending_approval.expect("pending surfaced");
    assert_eq!(pending.tool, "shell");
    assert_eq!(pending.kind, "check");
    assert_eq!(pending.detail, "touch marker.txt");
    assert!(
        pending.call_id.starts_with("pending-approval-"),
        "{pending:?}"
    );

    let stored = state
        .lock_pending_approvals()
        .unwrap()
        .get(&session.id)
        .cloned()
        .expect("pending persisted in AgentState");
    assert_eq!(stored.call_id, pending.call_id);
    assert_eq!(stored.tool, "shell");
    assert_eq!(stored.args_json, r#"{"command":"touch marker.txt"}"#);
    assert_eq!(stored.command.as_deref(), Some("touch marker.txt"));

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&cwd);
}
