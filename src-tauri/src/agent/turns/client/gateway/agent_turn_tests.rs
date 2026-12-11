//! Tests for the server-owned `/api/agent/turn` path: pure transcript-builder
//! cases and loopback client rounds (fake gateway in `tests.rs`). No live backend.

use super::agent_turn::{agent_turn_request, agent_turn_transcript};
use super::mapping::{conversation_request, parse_agent_turn_response};
use super::tests::{body_keys, gateway_client, recorded_paths, serve, stub, tool_spec};
use super::tests::{tool_message, user_history};
use super::*;
use redchats_protocol::Message;
use serde_json::{Value, json};

fn user(id: &str, text: &str) -> Message {
    Message::User {
        mode: None,
        id: id.into(),
        text: text.into(),
    }
}

fn assistant(id: &str, text: &str) -> Message {
    Message::Assistant {
        id: id.into(),
        text: text.into(),
        thought_label: None,
        thought_body: None,
        worked_label: None,
    }
}

/// A tool row carrying full call identity (the stored shape).
fn call_row(
    id: &str,
    call_id: &str,
    name: &str,
    args_json: &str,
    stat: &str,
    detail: &str,
) -> Message {
    Message::Tool {
        id: id.into(),
        verb: "Ran".into(),
        target: "target".into(),
        stat: Some(stat.into()),
        detail: Some(detail.into()),
        diff: None,
        files: None,
        call_id: Some(call_id.into()),
        name: Some(name.into()),
        args_json: Some(args_json.into()),
    }
}

/// A legacy tool row (no call identity), as stored before 2026-12-09.
fn legacy_row(id: &str) -> Message {
    Message::Tool {
        id: id.into(),
        verb: "Read".into(),
        target: "src/lib.rs".into(),
        stat: Some("done".into()),
        detail: Some("42 lines".into()),
        diff: None,
        files: None,
        call_id: None,
        name: None,
        args_json: None,
    }
}

fn roles(entries: &[Value]) -> Vec<&str> {
    entries
        .iter()
        .map(|e| e["role"].as_str().unwrap())
        .collect()
}

#[test]
fn transcript_groups_consecutive_tools_into_one_calls_entry() {
    let history = vec![
        user("u1", "read both files"),
        call_row(
            "t1",
            "srv-1",
            "read_file",
            r#"{"path":"a.rs"}"#,
            "done",
            "alpha",
        ),
        call_row(
            "t2",
            "srv-2",
            "search_files",
            r#"{"query":"needle"}"#,
            "error",
            "boom",
        ),
        assistant("a1", "found it"),
        user("u2", "thanks"),
    ];
    let entries = agent_turn_transcript(&history).unwrap();
    assert_eq!(
        roles(&entries),
        ["user", "assistant", "tool", "tool", "assistant", "user"]
    );
    assert_eq!(
        entries[0],
        json!({"role": "user", "content": "read both files"})
    );
    assert_eq!(
        entries[1],
        json!({
            "role": "assistant",
            "content": "",
            "calls": [
                {"id": "srv-1", "name": "read_file", "arguments": "{\"path\":\"a.rs\"}"},
                {"id": "srv-2", "name": "search_files", "arguments": "{\"query\":\"needle\"}"},
            ],
        })
    );
    assert_eq!(
        entries[2],
        json!({"role": "tool", "content": "alpha", "toolId": "srv-1"})
    );
    assert_eq!(
        entries[3],
        json!({"role": "tool", "content": "boom", "toolId": "srv-2", "failed": true})
    );
    assert_eq!(
        entries[4],
        json!({"role": "assistant", "content": "found it"})
    );
    assert_eq!(entries[5], json!({"role": "user", "content": "thanks"}));
}

#[test]
fn transcript_legacy_group_drops_mid_history_but_fails_at_end() {
    let history = vec![
        user("u1", "first"),
        legacy_row("t1"),
        assistant("a1", "old answer"),
        user("u2", "second"),
    ];
    let entries = agent_turn_transcript(&history).unwrap();
    assert_eq!(roles(&entries), ["user", "assistant", "user"]);
    assert_eq!(entries[1]["content"], "old answer");
    let trailing = vec![user("u1", "first"), legacy_row("t1")];
    let error = agent_turn_transcript(&trailing).unwrap_err();
    assert!(error.contains("invalid tool history"), "{error}");
    let host_named = vec![
        user("u1", "first"),
        call_row("t1", "c1", "shell", r#"{"command":"ls"}"#, "done", "x"),
    ];
    let error = agent_turn_transcript(&host_named).unwrap_err();
    assert!(error.contains("invalid tool history"), "{error}");
    assert!(error.contains("shell"), "{error}");
}

#[test]
fn transcript_keeps_two_successive_model_rounds_separate() {
    let mut history = vec![user("u1", "inspect the workspace")];
    for index in 1..=10 {
        let round = if index <= 5 { 1 } else { 2 };
        history.push(call_row(
            &format!("tool-12-{index}-r{round}"),
            &format!("call-{index}"),
            "list_files",
            "{}",
            "done",
            "src/",
        ));
    }
    let entries = agent_turn_transcript(&history).unwrap();
    assert_eq!(entries.len(), 13);
    assert_eq!(entries[1]["calls"].as_array().unwrap().len(), 5);
    assert_eq!(entries[7]["calls"].as_array().unwrap().len(), 5);
    assert_eq!(entries[12]["toolId"], "call-10");
}

#[test]
fn transcript_rejects_bad_args_duplicates_and_oversized_groups() {
    let bad_args = vec![
        user("u1", "go"),
        call_row("t1", "c1", "read_file", "not json", "done", "x"),
    ];
    assert!(
        agent_turn_transcript(&bad_args)
            .unwrap_err()
            .contains("invalid tool history")
    );
    let dup = vec![
        user("u1", "go"),
        call_row("t1", "c1", "read_file", r#"{"path":"a"}"#, "done", "x"),
        assistant("a1", "ok"),
        call_row("t2", "c1", "read_file", r#"{"path":"b"}"#, "done", "x"),
    ];
    // Duplicate id in the trailing group fails the whole build.
    assert!(
        agent_turn_transcript(&dup)
            .unwrap_err()
            .contains("duplicate")
    );
    let mut many = vec![user("u1", "go")];
    for i in 0..9 {
        many.push(call_row(
            &format!("t{i}"),
            &format!("c{i}"),
            "read_file",
            r#"{"path":"a"}"#,
            "done",
            "x",
        ));
    }
    assert!(
        agent_turn_transcript(&many)
            .unwrap_err()
            .contains("9 calls")
    );
}

#[test]
fn transcript_truncates_oldest_groups_to_entry_cap() {
    let mut history = Vec::new();
    for i in 0..45 {
        history.push(user(&format!("u{i}"), &format!("prompt {i}")));
        history.push(assistant(&format!("a{i}"), &format!("answer {i}")));
    }
    history.push(user("u-final", "final prompt"));
    // 91 projected entries -> oldest complete groups drop to <= 80.
    let entries = agent_turn_transcript(&history).unwrap();
    assert!(entries.len() <= 80, "len {}", entries.len());
    assert_eq!(entries.len(), 79);
    assert_eq!(entries[0]["role"], "user");
    let first = entries[0]["content"].as_str().unwrap();
    assert!(first.contains("User request: \"prompt 0\""));
    assert!(first.ends_with("prompt 6"));
    assert_eq!(entries.last().unwrap()["content"], "final prompt");
}

#[test]
fn transcript_keeps_finished_actions_when_an_active_turn_loses_old_rounds() {
    let mut history = vec![user("u1", "Inspect the repository")];
    let big = "x".repeat(55_000);
    for index in 1..=4 {
        let round = if index < 4 { 1 } else { 2 };
        history.push(call_row(
            &format!("tool-1-{index}-r{round}"),
            &format!("call-{index}"),
            "read_file",
            &format!(r#"{{"path":"part-{index}.rs"}}"#),
            if index == 2 { "error" } else { "done" },
            &big,
        ));
    }
    let entries = agent_turn_transcript(&history).unwrap();
    assert_eq!(roles(&entries), ["user", "assistant", "tool"]);
    let first = entries[0]["content"].as_str().unwrap();
    assert!(first.contains("Tool read_file finished for \"part-1.rs\""));
    assert!(first.contains("Tool read_file failed for \"part-2.rs\""));
    assert!(first.ends_with("Inspect the repository"));
    assert_eq!(entries[1]["calls"][0]["id"], "call-4");
    assert_eq!(entries[2]["content"], big);
}

#[test]
fn transcript_truncates_oldest_groups_to_byte_cap_and_caps_content() {
    let big = "x".repeat(50_000);
    let mut history = Vec::new();
    for i in 0..5 {
        history.push(user(&format!("u{i}"), &format!("prompt {i}")));
        history.push(assistant(&format!("a{i}"), &big));
    }
    history.push(user("u-final", "final"));
    let entries = agent_turn_transcript(&history).unwrap();
    let total: usize = entries
        .iter()
        .map(|e| e["content"].as_str().unwrap().len())
        .sum();
    assert!(total <= 200_000, "total {total}");
    assert_eq!(entries[0]["role"], "user");
    assert_eq!(entries.last().unwrap()["content"], "final");
    // Single over-long assistant content is capped at the backend limit.
    let history = vec![
        user("u1", "go"),
        assistant("a1", &"y".repeat(70_000)),
        user("u2", "again"),
    ];
    let entries = agent_turn_transcript(&history).unwrap();
    assert!(entries[1]["content"].as_str().unwrap().len() <= 64_000);
}

#[test]
fn transcript_requires_a_user_start_and_strips_trailing_assistant() {
    let no_user = vec![assistant("a1", "lonely answer")];
    assert!(
        agent_turn_transcript(&no_user)
            .unwrap_err()
            .contains("no user message")
    );
    let trailing = vec![user("u1", "hi"), assistant("a1", "hello path")];
    let entries = agent_turn_transcript(&trailing).unwrap();
    assert_eq!(roles(&entries), ["user"]);
}

#[test]
fn agent_turn_request_is_the_strict_dto_shape() {
    let (body, _) = agent_turn_request("model-a", &super::tests::user_history(), false, None, None).unwrap();
    assert_eq!(
        body_keys(&body),
        ["createDirectory", "messages", "model", "projectContext"]
    );
    assert_eq!(body["model"], "model-a");
    assert_eq!(body["projectContext"], Value::Null);
    assert_eq!(body["createDirectory"], false);
    assert_eq!(body["messages"], json!([{"role": "user", "content": "hi"}]));
    assert!(!body.to_string().contains("testsecretvalue"));
}

#[test]
fn selected_model_budget_compacts_before_the_transport_limit() {
    let history = vec![
        user("old", "Earlier instructions"),
        assistant("reply", &"x".repeat(10_000)),
        user("latest", "Inspect src"),
    ];
    let (result, compaction) = agent_turn_request("small", &history, false, None, Some(2_000)).unwrap();
    assert_eq!(compaction.older_turns, 1);
    assert!(compaction.carried_notes);
    let messages = result["messages"].as_array().unwrap();
    assert_eq!(messages.len(), 1);
    let content = messages[0]["content"].as_str().unwrap();
    assert!(content.contains("Earlier instructions"));
    assert!(content.ends_with("Inspect src"));
    assert!(content.len() <= 2_000);
    let error = agent_turn_request("small", &history, false, None, Some(3)).unwrap_err();
    assert!(error.contains("selected model"));
}

#[test]
fn agent_turn_response_parses_calls_preserving_server_ids() {
    let value = json!({
        "message": {
            "role": "assistant",
            "content": "",
            "calls": [
                {"id": "srv-9", "name": "run_command", "arguments": "{\"program\":\"cargo\",\"args\":[\"test\"]}"},
            ],
        },
        "meta": {},
    });
    let reply = parse_agent_turn_response(&value).unwrap();
    assert_eq!(reply.tool_calls.len(), 1);
    assert_eq!(reply.tool_calls[0].id.as_deref(), Some("srv-9"));
    assert_eq!(reply.tool_calls[0].name, "run_command");
    assert_eq!(
        reply.tool_calls[0].args_json,
        "{\"program\":\"cargo\",\"args\":[\"test\"]}"
    );
    let malformed =
        json!({"message": {"content": "", "calls": [{"name": "read_file", "arguments": "{}"}]}});
    assert!(
        parse_agent_turn_response(&malformed)
            .unwrap_err()
            .contains("missing id")
    );
    let error = json!({"error": "model unavailable"});
    assert!(
        parse_agent_turn_response(&error)
            .unwrap_err()
            .contains("model unavailable")
    );
}

#[test]
fn agent_turn_posts_transcript_and_preserves_call_ids_over_loopback() {
    let reply_body = r#"{"message":{"role":"assistant","content":"","calls":[{"id":"srv-1","name":"read_file","arguments":"{\"path\":\"a.rs\"}"}]},"meta":{}}"#;
    let (base, recorded) = serve(vec![stub(200, "application/json", reply_body)]);
    let mut client = gateway_client(base, Some("model-a"));
    let reply = client
        .complete(&super::tests::user_history(), &[tool_spec()])
        .unwrap();
    assert_eq!(reply.tool_calls.len(), 1);
    assert_eq!(reply.tool_calls[0].id.as_deref(), Some("srv-1"));
    assert_eq!(reply.tool_calls[0].name, "read_file");
    let paths = recorded_paths(&recorded);
    assert_eq!(paths, ["/api/agent/turn"]);
    let calls = recorded.lock().unwrap();
    assert_eq!(calls[0].cookie.as_deref(), Some("session=testsecretvalue"));
    assert!(
        !calls[0].body.contains("testsecretvalue"),
        "cookie leaked into body"
    );
    let sent: Value = serde_json::from_str(&calls[0].body).unwrap();
    assert_eq!(
        body_keys(&sent),
        ["createDirectory", "messages", "model", "projectContext"]
    );
    assert_eq!(sent["messages"], json!([{"role": "user", "content": "hi"}]));
    assert_eq!(sent["projectContext"], Value::Null);
    assert_eq!(sent["createDirectory"], false);
}

#[test]
fn agent_turn_second_round_echoes_stored_calls_and_emits_single_delta() {
    let history = vec![
        user("u1", "read it"),
        call_row(
            "t1",
            "srv-1",
            "read_file",
            r#"{"path":"a.rs"}"#,
            "done",
            "alpha",
        ),
    ];
    let body = r#"{"message":{"role":"assistant","content":"all read","calls":[]},"meta":{}}"#;
    let (base, recorded) = serve(vec![stub(200, "application/json", body)]);
    let mut client = gateway_client(base, Some("model-a"));
    let mut seen: Vec<String> = Vec::new();
    let reply = client
        .complete_streaming(&history, &[tool_spec()], &mut |delta| seen.push(delta))
        .unwrap();
    assert_eq!(reply.text, "all read");
    assert_eq!(seen, ["all read"], "non-streaming reply taps one delta");
    let calls = recorded.lock().unwrap();
    let sent: Value = serde_json::from_str(&calls[0].body).unwrap();
    assert_eq!(sent["messages"][1]["calls"][0]["id"], "srv-1");
    assert_eq!(sent["messages"][2]["toolId"], "srv-1");
    assert_eq!(sent["messages"][2]["content"], "alpha");
}

#[test]
fn agent_turn_400_surfaces_once_without_retry_or_fallback() {
    let (base, recorded) = serve(vec![stub(
        400,
        "application/json",
        r#"{"error":"Invalid user message."}"#,
    )]);
    let mut client = gateway_client(base, Some("model-a"));
    let error = client
        .complete(&super::tests::user_history(), &[tool_spec()])
        .unwrap_err();
    assert!(error.contains("400"), "{error}");
    assert!(error.contains("Invalid user message"), "{error}");
    let paths = recorded_paths(&recorded);
    assert_eq!(
        paths,
        ["/api/agent/turn"],
        "400 must not retry-loop or fall back: {paths:?}"
    );
}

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
