use super::*;
use redchats_agent_core::client::ToolCallReq;
use redchats_protocol::ChangedFile;
use serde_json::json;

#[test]
fn chooser_prefers_env_only_with_a_nonblank_key() {
    assert_eq!(
        client_kind_for_key(Some("sk-test")),
        ClientKind::EnvProvider
    );
    assert_eq!(
        client_kind_for_key(Some("  ")),
        ClientKind::GatewayConversation
    );
    assert_eq!(client_kind_for_key(None), ClientKind::GatewayConversation);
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
fn assemble_stream_ignores_reasoning_and_skips_unnamed_fragments() {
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
fn drain_complete_lines_waits_for_newline_across_utf8_splits() {
    let mut parser = SseParser::new();
    let mut bytes: Vec<u8> = Vec::new();
    let line = "data: {\"choices\":[{\"delta\":{\"content\":\"héllo 🌍\"}}]}\n";
    // Feed one byte at a time: splits land inside multi-byte
    // characters and the `data:` prefix; nothing is emitted until
    // the terminating newline arrives complete.
    for (position, byte) in line.bytes().enumerate() {
        bytes.push(byte);
        let events = drain_complete_lines(&mut bytes, &mut parser);
        if position + 1 < line.len() {
            assert!(events.is_empty(), "byte {position} emitted early");
            assert!(!bytes.is_empty());
        } else {
            assert_eq!(events, vec![StreamEvent::Delta("héllo 🌍".into())]);
            assert!(bytes.is_empty());
        }
    }
}

#[test]
fn ephemeral_request_coalesces_consecutive_roles_and_skips_error_rows() {
    // Live-gateway finding (400 "Send one message at a time"):
    // consecutive user rows (failed turns) must merge into one turn,
    // and our persisted error rows must not enter model context.
    let history = vec![
        Message::User {
            id: "1".into(),
            text: "first".into(),
        },
        Message::User {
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

#[test]
fn openai_tools_wrap_schemas_as_functions() {
    let tools = vec![ToolSpec {
        name: "read_file".into(),
        description: "Read a file".into(),
        input_schema_json: r#"{"type":"object","properties":{"path":{"type":"string"}}}"#.into(),
    }];
    let value = openai_tools(&tools);
    assert_eq!(value[0]["type"], "function");
    assert_eq!(value[0]["function"]["name"], "read_file");
    assert_eq!(value[0]["function"]["parameters"]["type"], "object");
}
