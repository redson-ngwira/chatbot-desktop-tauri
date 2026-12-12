use super::*;
use redchats_agent_core::client::ToolCallReq;
use redchats_model_api::StreamEvent;
use redchats_protocol::ChangedFile;
use serde_json::json;

#[test]
fn build_client_is_always_gateway_regardless_of_env_key() {
    // This test solely owns REDCHATS_AGENT_API_KEY observations in
    // this binary: no production code reads it any more (backend-
    // only since 2026-12-09) and no other test sets it, so setting
    // it here cannot race a reader. The prior value is restored
    // before assertions run. Edition-2024 `set_var`/`remove_var`
    // are unsafe.
    fn gateway_error_with_key(key: Option<&str>) -> String {
        match key {
            Some(value) => unsafe { std::env::set_var("REDCHATS_AGENT_API_KEY", value) },
            None => unsafe { std::env::remove_var("REDCHATS_AGENT_API_KEY") },
        }
        let mut client = build_client(
            None,
            "http://127.0.0.1:1".into(),
            None,
            Some("/tmp/ws".into()),
            None,
            Default::default(),
            None,
            Default::default(),
        )
        .expect("gateway client builds without an explicit model");
        client.complete(&[], &[]).unwrap_err()
    }

    let prior = std::env::var("REDCHATS_AGENT_API_KEY").ok();
    let with_key = gateway_error_with_key(Some("sk-test"));
    let without_key = gateway_error_with_key(None);
    match prior {
        Some(value) => unsafe { std::env::set_var("REDCHATS_AGENT_API_KEY", value) },
        None => unsafe { std::env::remove_var("REDCHATS_AGENT_API_KEY") },
    }

    // A gateway client with no cookie fails honestly with the
    // session-cookie error — never a direct-provider attempt — and
    // it builds even with no model configured (the gateway resolves
    // its model from `/api/session`), with or without a stale key.
    for (label, error) in [("key set", &with_key), ("key unset", &without_key)] {
        assert!(
            error.contains("gateway conversation"),
            "{label}: expected gateway kind, got: {error}"
        );
        assert!(error.contains("session cookie"), "{label}: {error}");
    }
}

#[test]
fn gateway_without_cookie_is_honestly_not_configured() {
    let mut client = GatewayEphemeralClient::new(
        "https://example.invalid".into(),
        None,
        Some("some-model".into()),
    )
    .unwrap();
    let error = client.complete(&[], &[]).unwrap_err();
    assert!(error.contains("not configured"), "{error}");
    assert!(error.contains("session cookie"), "{error}");
}

#[test]
fn ephemeral_request_maps_history_like_the_frontend() {
    let history = vec![
        Message::User {
            mode: None,
            id: "u1".into(),
            text: "hi".into(),
        },
        Message::Assistant {
            id: "a1".into(),
            text: "hello".into(),
            thought_label: Some("hidden".into()),
            thought_body: None,
            worked_label: None,
        },
        Message::Tool {
            id: "t1".into(),
            verb: "Read".into(),
            target: "src/lib.rs".into(),
            stat: Some("done".into()),
            detail: Some("42 lines".into()),
            diff: None,
            files: None,
            call_id: Some("call-1-1".into()),
            name: Some("read_file".into()),
            args_json: Some(r#"{"path":"src/lib.rs"}"#.into()),
        },
        Message::FilesChanged {
            id: "f1".into(),
            files: vec![ChangedFile {
                path: "src/lib.rs".into(),
                stat: None,
            }],
        },
    ];
    let body = ephemeral_request(Some("model-a"), &history);
    assert_eq!(body["mode"], "temporary");
    assert_eq!(body["model"], "model-a");
    assert_eq!(
        body["messages"],
        json!([
            {"role": "user", "content": "hi"},
            {"role": "assistant", "content": "hello\nsrc/lib.rs: 42 lines"},
        ])
    );
    // No model configured: the field is omitted, not null.
    assert!(ephemeral_request(None, &history).get("model").is_none());
}

#[test]
fn ephemeral_response_parses_content_and_error() {
    let ok = parse_ephemeral_response(&json!({"content": "answer"})).unwrap();
    assert_eq!(ok.text, "answer");
    assert!(ok.tool_calls.is_empty());

    let err = parse_ephemeral_response(&json!({"error": "model unavailable"})).unwrap_err();
    assert!(err.contains("model unavailable"), "{err}");
    let err = parse_ephemeral_response(&json!({})).unwrap_err();
    assert!(err.contains("missing content"), "{err}");
}

#[test]
fn openai_completion_parses_text_and_tool_calls() {
    let value = json!({
        "choices": [{"message": {
            "content": "checking",
            "tool_calls": [
                {"function": {"name": "read_file", "arguments": "{\"path\":\"a.rs\"}"}},
                {"function": {"name": "shell", "arguments": {"command": "ls"}}},
                {"nope": true}
            ]
        }}]
    });
    let reply = parse_openai_completion(&value).unwrap();
    assert_eq!(reply.text, "checking");
    assert_eq!(reply.tool_calls.len(), 2);
    assert_eq!(reply.tool_calls[0].name, "read_file");
    assert_eq!(reply.tool_calls[0].args_json, "{\"path\":\"a.rs\"}");
    assert_eq!(reply.tool_calls[1].args_json, "{\"command\":\"ls\"}");
}

#[test]
fn openai_completion_surfaces_provider_errors() {
    let err = parse_openai_completion(&json!({"error": {"message": "bad key"}})).unwrap_err();
    assert!(err.contains("bad key"), "{err}");
    let err = parse_openai_completion(&json!({})).unwrap_err();
    assert!(err.contains("choices[0].message"), "{err}");
}

fn tool_delta(index: usize, id: Option<&str>, name: Option<&str>, arguments: &str) -> StreamEvent {
    StreamEvent::ToolCallDelta {
        index,
        id: id.map(str::to_owned),
        name: name.map(str::to_owned),
        arguments: arguments.to_owned(),
    }
}

#[test]
fn assemble_stream_joins_text_and_sorts_tool_fragments_by_index() {
    let reply = assemble_stream(&[
        StreamEvent::Delta("Hel".into()),
        tool_delta(1, Some("call_2"), Some("shell"), "{\"command\":"),
        StreamEvent::Delta("lo".into()),
        tool_delta(0, Some("call_1"), Some("read_file"), "{\"path\":"),
        tool_delta(1, None, None, "\"ls\"}"),
        tool_delta(0, None, None, "\"a.rs\"}"),
        StreamEvent::Done,
    ]);
    assert_eq!(reply.text, "Hello");
    assert_eq!(
        reply.tool_calls,
        vec![
            ToolCallReq {
                name: "read_file".to_owned(),
                args_json: "{\"path\":\"a.rs\"}".to_owned(),
                id: Some("call_1".to_owned()),
            },
            ToolCallReq {
                name: "shell".to_owned(),
                args_json: "{\"command\":\"ls\"}".to_owned(),
                id: Some("call_2".to_owned()),
            },
        ]
    );
}

#[test]
fn assemble_stream_collects_reasoning_apart_and_skips_unnamed_fragments() {
    let reply = assemble_stream(&[
        StreamEvent::Reasoning("thinking aloud".into()),
        StreamEvent::Delta("answer".into()),
        // Never named: cannot be dispatched, so it is skipped.
        tool_delta(0, Some("call_x"), None, "{\"ignored\":true}"),
        // Named but no argument fragments: args default to "{}".
        tool_delta(1, Some("call_y"), Some("shell"), ""),
        StreamEvent::Error("late provider error".into()),
    ]);
    assert_eq!(reply.text, "answer");
    // Reasoning is collected apart from the visible text, never folded in.
    assert_eq!(reply.reasoning, "thinking aloud");
    assert_eq!(
        reply.tool_calls,
        vec![ToolCallReq {
            name: "shell".to_owned(),
            args_json: "{}".to_owned(),
            id: Some("call_y".to_owned()),
        }]
    );
}

#[test]
fn ephemeral_request_coalesces_consecutive_roles_and_skips_error_rows() {
    // Live-gateway finding (400 "Send one message at a time"):
    // consecutive user rows (failed turns) must merge into one turn,
    // and our persisted error rows must not enter model context.
    let history = vec![
        Message::User {
            mode: None,
            id: "1".into(),
            text: "first".into(),
        },
        Message::User {
            mode: None,
            id: "2".into(),
            text: "second".into(),
        },
        Message::Assistant {
            id: "3".into(),
            text: "Something went wrong: HTTP 400".into(),
            thought_label: None,
            thought_body: None,
            worked_label: None,
        },
        Message::User {
            mode: None,
            id: "4".into(),
            text: "third".into(),
        },
    ];
    let body = ephemeral_request(Some("m"), &history);
    let messages = body["messages"].as_array().unwrap();
    assert_eq!(messages.len(), 1);
    assert_eq!(messages[0]["role"], "user");
    assert_eq!(messages[0]["content"], "first\nsecond\nthird");
}

