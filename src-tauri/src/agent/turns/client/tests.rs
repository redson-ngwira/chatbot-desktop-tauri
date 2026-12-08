use super::*;
use redchats_protocol::ChangedFile;

#[test]
fn chooser_prefers_env_only_with_a_nonblank_key() {
    assert_eq!(
        client_kind_for_key(Some("sk-test")),
        ClientKind::EnvProvider
    );
    assert_eq!(
        client_kind_for_key(Some("  ")),
        ClientKind::GatewayEphemeral
    );
    assert_eq!(client_kind_for_key(None), ClientKind::GatewayEphemeral);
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
            {"role": "assistant", "content": "hello"},
            {"role": "assistant", "content": "src/lib.rs: 42 lines"},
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
