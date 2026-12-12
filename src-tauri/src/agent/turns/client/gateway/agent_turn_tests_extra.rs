//! Extra agent-turn tests (split from agent_turn_tests.rs for the size ratchet).

use super::agent_turn::{agent_turn_request, agent_turn_transcript};
use super::mapping::{conversation_request, parse_agent_turn_response};
use super::tests::{body_keys, gateway_client, recorded_paths, serve, stub, tool_spec};
use super::tests::{tool_message, user_history};
use super::*;
use super::agent_turn_tests::{assistant, call_row, roles, user};
use redchats_protocol::Message;
use serde_json::{Value, json};

#[test]
fn stop_aborts_an_agent_stream_waiting_for_its_final_frame() {
    let frames = "{\"type\":\"ready\"}\n{\"type\":\"delta\",\"delta\":\"partial\"}\n";
    let (base, recorded) = serve(vec![super::tests::stalled_stream(frames)]);
    let cancel = redchats_agent_core::session::turn_loop::TurnCancel::new();
    let mut client = gateway_client(base, Some("model-a")).with_turn_cancel(cancel.clone());
    let error = client.complete_streaming(&user_history(), &[tool_spec()], &mut |delta| {
        assert_eq!(delta, "partial");
        cancel.cancel();
    }).unwrap_err();
    assert_eq!(error, "Agent turn stopped.");
    assert_eq!(recorded_paths(&recorded), ["/api/agent/turn"]);
}

#[test]
fn conversation_request_is_exact_frontend_shape() {
    let system = agent_system_prompt(Some("/tmp/ws"));
    let history = vec![
        Message::User {
            mode: None,
            id: "u1".into(),
            text: "hi".into(),
        },
        tool_message("t1", "src/lib.rs", "42 lines"),
    ];
    // Round 2+: only new tool-result lines, frontend fields only
    // (the live backend 400s on an unknown `tools` field — see mapping.rs).
    let body = conversation_request("model-a", &history, &[tool_spec()], &system, false, 0);
    assert_eq!(
        body_keys(&body),
        [
            "attachments",
            "content",
            "disableMemory",
            "mode",
            "model",
            "renderUI",
            "retry",
            "searchHistory",
            "skillIds",
            "voice",
            "webSearch"
        ]
    );
    for absent in ["messages", "system", "stream", "tool_choice"] {
        assert!(body.get(absent).is_none(), "unexpected field {absent}");
    }
    assert_eq!(body["model"], "model-a");
    assert_eq!(body["mode"], "chat");
    for key in ["retry", "voice", "searchHistory", "webSearch", "renderUI"] {
        assert_eq!(body[key], false, "{key}");
    }
    assert_eq!(body["disableMemory"], true);
    assert_eq!(body["attachments"], json!([]));
    assert_eq!(body["skillIds"], json!([]));
    assert!(
        body.get("tools").is_none(),
        "tools must not be sent (backend 400)"
    );
    assert_eq!(body["content"], "src/lib.rs: 42 lines");
    assert!(!body.to_string().contains("testsecretvalue"));
    // Round 1: NO preamble in `content` — live backend 400s on it
    // (bare round-2 text succeeded); content is exactly the user text.
    let first = conversation_request("model-a", &user_history(), &[tool_spec()], &system, true, 0);
    assert_eq!(first["content"], "hi");
    // Round 3: results already posted (watermark 1) are not resent.
    let mut history3 = history.clone();
    history3.push(tool_message("t2", "notes.txt", "signed in"));
    let third = conversation_request("model-a", &history3, &[tool_spec()], &system, false, 1);
    assert_eq!(third["content"], "notes.txt: signed in");
    // No tool specs: exactly the 11 frontend fields, no `tools` key.
    let plain = conversation_request("model-a", &user_history(), &[], "sys", false, 0);
    assert_eq!(body_keys(&plain).len(), 11);
    assert!(plain.get("tools").is_none());
    assert_eq!(plain["content"], "hi");
    // Content stays under the frontend's 32 KB gate even with a huge turn.
    let huge = vec![Message::User {
        mode: None,
        id: "u1".into(),
        text: "x".repeat(40_000),
    }];
    let capped = conversation_request("model-a", &huge, &[], &system, true, 0);
    assert!(capped["content"].as_str().unwrap().len() <= 30_003);
}

#[test]
fn transcript_merges_lead_in_segment_into_calls_entry() {
    // Persisted intermediate segments sit right before their tool
    // rows; the wire shape must be ONE assistant entry carrying
    // both the lead-in content and the calls (two consecutive
    // assistant messages make templates drop the calls).
    let history = vec![
        user("u1", "read both files"),
        assistant("seg-1", "Let me read them first."),
        call_row(
            "t1",
            "srv-1",
            "read_file",
            r#"{"path":"a.rs"}"#,
            "done",
            "alpha",
        ),
        assistant("seg-2", ""),
        call_row(
            "t2",
            "srv-2",
            "search_files",
            r#"{"query":"needle"}"#,
            "done",
            "found",
        ),
        assistant("a1", "found it"),
        user("u2", "thanks"),
    ];
    let entries = agent_turn_transcript(&history).unwrap();
    assert_eq!(
        roles(&entries),
        ["user", "assistant", "tool", "assistant", "tool", "assistant", "user"]
    );
    assert_eq!(entries[1]["content"], "Let me read them first.");
    assert_eq!(entries[1]["calls"][0]["id"], "srv-1");
    assert_eq!(entries[3]["content"], "");
    assert_eq!(entries[3]["calls"][0]["id"], "srv-2");
}

#[test]
fn transcript_accepts_background_and_stop_dev_server_rows() {
    // Regression: a turn that called background_tasks / stop_dev_server
    // persisted those tool rows, then the NEXT round failed the whole
    // turn with "tool name not in server catalogue" because the
    // builder's allowlist predated both tools.
    let history = vec![
        user("u1", "run tests in background"),
        call_row(
            "t1",
            "srv-bg",
            "background_tasks",
            r#"{"action":"list"}"#,
            "done",
            "bg-1 [running] sleep 30",
        ),
        call_row(
            "t2",
            "srv-stop",
            "stop_dev_server",
            r#"{}"#,
            "done",
            "Development server stopped.",
        ),
        assistant("a1", "done"),
        user("u2", "thanks"),
    ];
    let entries = agent_turn_transcript(&history).unwrap();
    assert_eq!(roles(&entries), ["user", "assistant", "tool", "tool", "assistant", "user"]);
    assert_eq!(entries[1]["calls"][0]["name"], "background_tasks");
    assert_eq!(entries[1]["calls"][1]["name"], "stop_dev_server");
}
