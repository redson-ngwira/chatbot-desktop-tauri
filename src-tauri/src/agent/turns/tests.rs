use super::dto::message_to_dto;
use super::*;
use crate::agent::protocol::MessageDto;
use redchats_agent_core::client::{ModelReply, ToolCallReq};
use redchats_tools::ToolSpec;
use std::path::PathBuf;

struct StubClient {
    reply: ModelReply,
}

impl ModelClient for StubClient {
    fn complete(
        &mut self,
        _history: &[Message],
        _tools: &[ToolSpec],
    ) -> Result<ModelReply, String> {
        Ok(self.reply.clone())
    }
}

/// Stub that streams scripted pieces through `complete_streaming`.
struct StreamingStub {
    deltas: Vec<String>,
    reply: ModelReply,
}

impl ModelClient for StreamingStub {
    fn complete(
        &mut self,
        _history: &[Message],
        _tools: &[ToolSpec],
    ) -> Result<ModelReply, String> {
        Ok(self.reply.clone())
    }
    fn complete_streaming(
        &mut self,
        _history: &[Message],
        _tools: &[ToolSpec],
        on_delta: &mut dyn FnMut(String),
    ) -> Result<ModelReply, String> {
        for delta in &self.deltas {
            on_delta(delta.clone());
        }
        Ok(self.reply.clone())
    }
}

#[test]
fn delta_tap_client_forwards_deltas_to_channel_and_caller_in_order() {
    let (tx, rx) = std::sync::mpsc::channel::<HostAgentEvent>();
    let mut tap = DeltaTapClient {
        inner: Box::new(StreamingStub {
            deltas: vec!["Hel".to_owned(), "lo".to_owned()],
            reply: ModelReply {
                text: "Hello".to_owned(),
                tool_calls: Vec::new(),
            },
        }),
        tx,
        session_id: "new-chat-1".to_owned(),
        message_id: "assistant-1".to_owned(),
        plan_mode: false,
        requested_task: None,
        app: None,
    };
    let mut seen: Vec<String> = Vec::new();
    let reply = tap
        .complete_streaming(&[], &[], &mut |delta| seen.push(delta))
        .unwrap();
    assert_eq!(reply.text, "Hello");
    assert_eq!(seen, ["Hel", "lo"]);
    let mut tapped = Vec::new();
    while let Ok(HostAgentEvent::AssistantDelta { text, .. }) = rx.try_recv() {
        tapped.push(text);
    }
    assert_eq!(tapped, ["Hel", "lo"]);
}

#[test]
fn delta_tap_client_carries_default_single_delta_for_plain_stub() {
    let (tx, rx) = std::sync::mpsc::channel::<HostAgentEvent>();
    let mut tap = DeltaTapClient {
        inner: Box::new(StubClient {
            reply: ModelReply {
                text: "whole".to_owned(),
                tool_calls: Vec::new(),
            },
        }),
        tx,
        session_id: "new-chat-1".to_owned(),
        message_id: "assistant-1".to_owned(),
        plan_mode: false,
        requested_task: None,
        app: None,
    };
    let mut seen: Vec<String> = Vec::new();
    tap.complete_streaming(&[], &[], &mut |delta| seen.push(delta))
        .unwrap();
    assert_eq!(seen, ["whole"]);
    assert!(matches!(rx.try_recv(), Ok(HostAgentEvent::AssistantDelta { text, .. }) if text == "whole"));
}

fn temp_dir(tag: &str) -> PathBuf {
    static COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!(
        "redchats-agent-turn-{tag}-{}-{n}",
        std::process::id()
    ));
    std::fs::create_dir_all(&dir).expect("create temp cwd");
    dir
}

fn temp_state(tag: &str) -> (AgentState, PathBuf) {
    let path = std::env::temp_dir().join(format!(
        "redchats-agent-turn-{tag}-{}.json",
        std::process::id()
    ));
    let _ = std::fs::remove_file(&path);
    (AgentState::with_store_path(path.clone()), path)
}

#[test]
fn completed_turn_appends_user_and_assistant_and_persists() {
    let cwd = temp_dir("completed");
    let (state, store) = temp_state("completed");
    let session = sessions::create_inner(&state, Some("Chat".into()), None).unwrap();
    let mut stub = StubClient {
        reply: ModelReply {
            text: "stub answer".into(),
            tool_calls: Vec::new(),
        },
    };
    let run = run_turn_inner(
        &state,
        &session.id,
        "hello",
        "stub-model",
        cwd.to_str().unwrap(),
        &mut stub,
        None,
        None,
    )
    .unwrap();
    assert_eq!(run.result.status, "completed");
    assert_eq!(run.result.text.as_deref(), Some("stub answer"));
    assert_eq!(run.new_messages.len(), 2);
    assert!(matches!(run.new_messages[0], Message::User { .. }));
    assert!(matches!(run.new_messages[1], Message::Assistant { .. }));
    assert_eq!(
        sessions::messages_inner(&state, &session.id).unwrap().len(),
        2
    );
    let reloaded = AgentState::with_store_path(store.clone());
    assert_eq!(
        sessions::messages_inner(&reloaded, &session.id)
            .unwrap()
            .len(),
        2
    );
    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&cwd);
}

#[test]
fn reserved_assistant_id_is_the_final_assistant_message_id() {
    let cwd = temp_dir("reserved");
    let (state, store) = temp_state("reserved");
    let session = sessions::create_inner(&state, Some("Chat".into()), None).unwrap();
    // Mint the assistant id before the turn streams, as
    // `agent_send_message` now does.
    let reserved_id = {
        let mut sessions = state.lock_sessions().unwrap();
        sessions.reserve_assistant_id()
    };
    let mut stub = StreamingStub {
        deltas: vec!["Hel".to_owned(), "lo".to_owned()],
        reply: ModelReply {
            text: "Hello".to_owned(),
            tool_calls: Vec::new(),
        },
    };
    let run = run_turn_inner(
        &state,
        &session.id,
        "hello",
        "stub-model",
        cwd.to_str().unwrap(),
        &mut stub,
        None,
        None,
    )
    .unwrap();
    assert_eq!(run.result.status, "completed");
    let assistant_id = run
        .new_messages
        .iter()
        .find_map(|message| match message {
            Message::Assistant { id, .. } => Some(id.clone()),
            _ => None,
        })
        .expect("assistant message appended");
    assert_eq!(assistant_id, reserved_id);

    // The reservation is consumed exactly once: a follow-up turn
    // (no fresh reservation) mints a new assistant id.
    let mut second = StubClient {
        reply: ModelReply {
            text: "again".to_owned(),
            tool_calls: Vec::new(),
        },
    };
    let run = run_turn_inner(
        &state,
        &session.id,
        "again",
        "stub-model",
        cwd.to_str().unwrap(),
        &mut second,
        None,
        None,
    )
    .unwrap();
    let second_id = run
        .new_messages
        .iter()
        .find_map(|message| match message {
            Message::Assistant { id, .. } => Some(id.clone()),
            _ => None,
        })
        .expect("second assistant message appended");
    assert_ne!(second_id, reserved_id);

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&cwd);
}

#[test]
fn needs_approval_turn_clears_reserved_assistant_id() {
    let cwd = temp_dir("reserved-clear");
    let (state, store) = temp_state("reserved-clear");
    let session = sessions::create_inner(&state, Some("Chat".into()), None).unwrap();

    let reserved_id = {
        let mut sessions = state.lock_sessions().unwrap();
        sessions.reserve_assistant_id()
    };

    let mut stub = StubClient {
        reply: ModelReply {
            text: String::new(),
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

    // The needs-approval outcome never calls `complete_assistant`,
    // so `run_turn_inner` must have cleared the reservation: the
    // next completed turn gets a fresh id, not the burned reserved one.
    let mut second = StubClient {
        reply: ModelReply {
            text: "done".to_owned(),
            tool_calls: Vec::new(),
        },
    };
    let run = run_turn_inner(
        &state,
        &session.id,
        "ok",
        "stub-model",
        cwd.to_str().unwrap(),
        &mut second,
        None,
        None,
    )
    .unwrap();
    let assistant_id = run
        .new_messages
        .iter()
        .find_map(|message| match message {
            Message::Assistant { id, .. } => Some(id.clone()),
            _ => None,
        })
        .expect("assistant message appended");
    assert_ne!(assistant_id, reserved_id);

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&cwd);
}

#[test]
fn unapproved_shell_ends_turn_as_needs_approval_without_running() {
    let cwd = temp_dir("approval");
    let (state, store) = temp_state("approval");
    let session = sessions::create_inner(&state, Some("Chat".into()), None).unwrap();

    let mut stub = StubClient {
        reply: ModelReply {
            text: String::new(),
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
    assert!(run.result.text.is_none());
    assert!(!cwd.join("marker.txt").exists(), "nothing may execute");
    let tool = run
        .new_messages
        .iter()
        .find(|message| matches!(message, Message::Tool { .. }))
        .expect("tool row appended");
    let Message::Tool { stat, .. } = tool else {
        unreachable!()
    };
    assert_eq!(stat.as_deref(), Some("needs approval"));

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&cwd);
}

#[test]
fn unknown_session_and_missing_cwd_are_errors() {
    let cwd = temp_dir("missing-session");
    let (state, store) = temp_state("unknown");
    let mut stub = StubClient {
        reply: ModelReply::default(),
    };
    let error = run_turn_inner(
        &state,
        "missing",
        "hi",
        "stub-model",
        cwd.to_str().unwrap(),
        &mut stub,
        None,
        None,
    )
    .unwrap_err();
    assert_eq!(error, "session not found");

    let session = sessions::create_inner(&state, Some("Chat".into()), None).unwrap();
    let missing = cwd.join("does-not-exist");
    let error = run_turn_inner(
        &state,
        &session.id,
        "hi",
        "stub-model",
        missing.to_str().unwrap(),
        &mut stub,
        None,
        None,
    )
    .unwrap_err();
    assert!(error.contains("path not found"), "{error}");

    let _ = std::fs::remove_file(&store);
    let _ = std::fs::remove_dir_all(&cwd);
}

#[test]
fn message_to_dto_preserves_tool_row() {
    let message = Message::Tool {
        id: "t1".into(),
        verb: "Ran".into(),
        target: "ls".into(),
        stat: Some("done".into()),
        detail: Some("ok".into()),
        diff: Some(vec![redchats_protocol::DiffLine {
            kind: redchats_protocol::DiffLineKind::Add,
            text: "x".into(),
            old_no: None,
            new_no: Some(1),
        }]),
        files: None,
        call_id: None,
        name: None,
        args_json: None,
    };
    let dto = message_to_dto(&message);
    let MessageDto::Tool { id, stat, diff, .. } = dto else {
        panic!("expected tool dto");
    };
    assert_eq!(id, "t1");
    assert_eq!(stat.as_deref(), Some("done"));
    assert_eq!(diff.expect("diff").len(), 1);
}

#[test]
fn needs_approval_turn_persists_and_surfaces_pending_approval() {
    let cwd = temp_dir("pending-persist");
    let (state, store) = temp_state("pending-persist");
    let session = sessions::create_inner(&state, Some("Chat".into()), None).unwrap();

    let mut stub = StubClient {
        reply: ModelReply {
            text: String::new(),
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
