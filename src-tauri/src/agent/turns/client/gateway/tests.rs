use super::mapping::{conversation_request, parse_conversation_body};
use super::*;
use redchats_protocol::Message;
use std::io::{BufRead, BufReader, Write as _};
use std::net::TcpListener;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const COOKIE: &str = "session=testsecretvalue";

#[derive(Debug, Clone)]
struct Recorded {
    path: String,
    cookie: Option<String>,
    body: String,
}

struct StubResponse {
    status: u16,
    content_type: &'static str,
    body: String,
}

fn stub(status: u16, content_type: &'static str, body: &str) -> StubResponse {
    StubResponse {
        status,
        content_type,
        body: body.to_owned(),
    }
}

/// Loopback fake gateway: serves scripted responses in order and
/// records every request (path, cookie header, body).
fn serve(responses: Vec<StubResponse>) -> (String, Arc<Mutex<Vec<Recorded>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").expect("bind loopback");
    listener.set_nonblocking(true).expect("nonblocking");
    let base = format!("http://{}", listener.local_addr().unwrap());
    let recorded = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&recorded);
    std::thread::spawn(move || {
        let deadline = Instant::now() + Duration::from_secs(30);
        for response in &responses {
            let mut stream = loop {
                match listener.accept() {
                    Ok((stream, _)) => break stream,
                    Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                        if Instant::now() > deadline {
                            return;
                        }
                        std::thread::sleep(Duration::from_millis(5));
                    }
                    Err(_) => return,
                }
            };
            let mut reader = BufReader::new(stream.try_clone().expect("clone stream"));
            let mut request_line = String::new();
            let _ = reader.read_line(&mut request_line);
            let path = request_line
                .split_whitespace()
                .nth(1)
                .unwrap_or_default()
                .to_owned();
            let mut cookie = None;
            let mut content_length = 0usize;
            loop {
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap_or(0) == 0 {
                    break;
                }
                let trimmed = line.trim_end();
                if trimmed.is_empty() {
                    break;
                }
                let lower = trimmed.to_ascii_lowercase();
                if let Some(value) = lower.strip_prefix("cookie:") {
                    cookie = Some(value.trim().to_owned());
                } else if let Some(value) = lower.strip_prefix("content-length:") {
                    content_length = value.trim().parse().unwrap_or(0);
                }
            }
            let mut body = vec![0u8; content_length];
            let _ = reader.read_exact(&mut body);
            sink.lock().unwrap().push(Recorded {
                path,
                cookie,
                body: String::from_utf8_lossy(&body).into_owned(),
            });
            let reason = match response.status {
                200 => "OK",
                404 => "Not Found",
                405 => "Method Not Allowed",
                502 => "Bad Gateway",
                _ => "Error",
            };
            let _ = write!(
                stream,
                "HTTP/1.1 {} {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                response.status,
                reason,
                response.content_type,
                response.body.len(),
                response.body
            );
            let _ = stream.flush();
        }
    });
    (base, recorded)
}

fn recorded_paths(recorded: &Arc<Mutex<Vec<Recorded>>>) -> Vec<String> {
    recorded.lock().unwrap().iter().map(|r| r.path.clone()).collect()
}

fn tool_spec() -> ToolSpec {
    ToolSpec {
        name: "read_file".into(),
        description: "Read a file".into(),
        input_schema_json: r#"{"type":"object","properties":{"path":{"type":"string"}}}"#.into(),
    }
}

fn user_history() -> Vec<Message> {
    vec![Message::User { id: "u1".into(), text: "hi".into() }]
}

fn gateway_client(base: String, model: Option<&str>) -> GatewayConversationClient {
    GatewayConversationClient::new(
        base,
        Some(COOKIE.to_owned()),
        model.map(str::to_owned),
        agent_system_prompt(Some("/tmp/ws")),
    )
    .unwrap()
}

fn create_ok() -> StubResponse {
    stub(
        200,
        "application/json",
        r#"{"data":{"createConversation":{"id":"conv-1","model":"model-a"}}}"#,
    )
}

#[test]
fn system_prompt_names_workspace_tools_and_no_fake_calls() {
    let prompt = agent_system_prompt(Some("/tmp/ws"));
    assert!(prompt.contains("coding agent"), "{prompt}");
    assert!(prompt.contains("/tmp/ws"), "{prompt}");
    assert!(prompt.contains("function calling"), "{prompt}");
    assert!(prompt.contains("Never print fake tool calls"), "{prompt}");
}

fn body_keys(body: &Value) -> Vec<String> {
    let mut keys: Vec<String> = body.as_object().unwrap().keys().cloned().collect();
    keys.sort();
    keys
}

fn tool_message(id: &str, target: &str, detail: &str) -> Message {
    Message::Tool {
        id: id.into(),
        verb: "Read".into(),
        target: target.into(),
        stat: Some("done".into()),
        detail: Some(detail.into()),
        diff: None,
        files: None,
    }
}

#[test]
fn conversation_request_is_exact_frontend_shape() {
    let system = agent_system_prompt(Some("/tmp/ws"));
    let history = vec![
        Message::User {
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
            "attachments", "content", "disableMemory", "mode", "model", "renderUI", "retry",
            "searchHistory", "skillIds", "voice", "webSearch"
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
    assert!(body.get("tools").is_none(), "tools must not be sent (backend 400)");
    assert_eq!(body["content"], "src/lib.rs: 42 lines");
    assert!(!body.to_string().contains("testsecretvalue"));

    // Round 1: NO preamble in `content` — live backend 400s on it
    // (bare round-2 text succeeded); content is exactly the user text.
    let first =
        conversation_request("model-a", &user_history(), &[tool_spec()], &system, true, 0);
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
    let huge = vec![Message::User { id: "u1".into(), text: "x".repeat(40_000) }];
    let capped = conversation_request("model-a", &huge, &[], &system, true, 0);
    assert!(capped["content"].as_str().unwrap().len() <= 30_003);
}

#[test]
fn named_frames_round_trip_and_conversation_is_reused() {
    let frames = "event: start\ndata: {\"assistant\":{\"id\":\"a1\"}}\n\n\
        event: delta\ndata: {\"text\":\"Hel\"}\n\n\
        event: delta\ndata: {\"text\":\"lo\"}\n\n\
        event: done\ndata: {\"id\":\"a1\",\"role\":\"assistant\",\"content\":\"Hello\",\"status\":\"complete\"}\n\n";
    let (base, recorded) = serve(vec![
        stub(200, "application/json", r#"{"models":["model-a"]}"#),
        create_ok(),
        stub(200, "text/event-stream", frames),
        stub(
            200,
            "text/event-stream",
            "event: delta\ndata: {\"text\":\"again\"}\n\nevent: done\ndata: {\"status\":\"complete\"}\n\n",
        ),
        stub(200, "text/event-stream", "event: delta\ndata: {\"text\":\"third\"}\n\nevent: done\ndata: {\"status\":\"complete\"}\n\n"),
    ]);
    // No explicit model: resolved from GET /api/session.
    let mut client = gateway_client(base, None);
    let reply = client.complete(&user_history(), &[tool_spec()]).unwrap();
    assert_eq!(reply.text, "Hello");
    assert!(reply.tool_calls.is_empty());

    let mut history = user_history();
    history.push(tool_message("t1", "src/lib.rs", "42 lines"));
    let reply = client.complete(&history, &[tool_spec()]).unwrap();
    assert_eq!(reply.text, "again");

    // Round 3: only the newly appended tool result is posted.
    let mut history3 = history.clone();
    history3.push(tool_message("t2", "notes.txt", "signed in agent built this"));
    let reply = client.complete(&history3, &[tool_spec()]).unwrap();
    assert_eq!(reply.text, "third");

    let paths = recorded_paths(&recorded);
    assert_eq!(paths.len(), 5, "{paths:?}");
    assert!(paths[0].starts_with("/api/session"), "{paths:?}");
    assert!(paths[1].starts_with("/api/graphql"), "{paths:?}");
    for round_path in &paths[2..] {
        assert_eq!(round_path, "/api/conversations/conv-1/messages");
    }
    // Exactly one conversation created across both rounds.
    assert_eq!(paths.iter().filter(|p| p.contains("graphql")).count(), 1);

    let calls = recorded.lock().unwrap();
    for call in calls.iter() {
        assert!(!call.body.contains("testsecretvalue"), "cookie leaked into body");
    }
    assert_eq!(calls[1].cookie.as_deref(), Some(COOKIE));
    assert_eq!(calls[2].cookie.as_deref(), Some(COOKIE));
    let sent: Value = serde_json::from_str(&calls[2].body).unwrap();
    assert_eq!(sent["model"], "model-a");
    // Round 1 content is exactly the user turn (no preamble:
    // the live backend 400s on the folded-in system prompt).
    let sent_content = sent["content"].as_str().unwrap();
    assert_eq!(sent_content, "hi");
    assert!(sent.get("tools").is_none(), "tools must not be sent (backend 400)");
    assert_eq!(
        body_keys(&sent),
        [
            "attachments", "content", "disableMemory", "mode", "model", "renderUI", "retry",
            "searchHistory", "skillIds", "voice", "webSearch"
        ]
    );
    let second: Value = serde_json::from_str(&calls[3].body).unwrap();
    assert_eq!(second["content"], "src/lib.rs: 42 lines");
    let third_call: Value = serde_json::from_str(&calls[4].body).unwrap();
    assert_eq!(third_call["content"], "notes.txt: signed in agent built this");
}

#[test]
fn openai_stream_tool_fragments_assemble_over_loopback() {
    let frames = concat!(
        "data: {\"choices\":[{\"delta\":{\"content\":\"checking\",\"tool_calls\":[",
        "{\"index\":0,\"id\":\"c1\",\"function\":{\"name\":\"read_file\",\"arguments\":\"{\\\"path\\\":\"}}]}}]}\n\n",
        "data: {\"choices\":[{\"delta\":{\"tool_calls\":[",
        "{\"index\":0,\"function\":{\"arguments\":\"\\\"a.rs\\\"}\"}}]}}]}\n\n",
        "data: [DONE]\n\n",
    );
    let (base, _recorded) = serve(vec![
        create_ok(),
        stub(200, "text/event-stream", frames),
    ]);
    let mut client = gateway_client(base, Some("model-a"));
    let mut seen: Vec<String> = Vec::new();
    let reply = client
        .complete_streaming(&user_history(), &[tool_spec()], &mut |delta| {
            seen.push(delta)
        })
        .unwrap();
    assert_eq!(reply.text, "checking");
    assert_eq!(seen, ["checking"]);
    assert_eq!(reply.tool_calls.len(), 1);
    assert_eq!(reply.tool_calls[0].name, "read_file");
    assert_eq!(reply.tool_calls[0].args_json, "{\"path\":\"a.rs\"}");
}

#[test]
fn json_reply_tool_calls_parse_over_loopback() {
    let (base, _recorded) = serve(vec![
        create_ok(),
        stub(
            200,
            "application/json",
            r#"{"choices":[{"message":{"content":"","tool_calls":[{"id":"c1","type":"function","function":{"name":"write_file","arguments":"{\"path\":\"x.txt\"}"}}]}}]}"#,
        ),
    ]);
    let mut client = gateway_client(base, Some("model-a"));
    let reply = client.complete(&user_history(), &[tool_spec()]).unwrap();
    assert_eq!(reply.tool_calls.len(), 1);
    assert_eq!(reply.tool_calls[0].name, "write_file");
    assert_eq!(reply.tool_calls[0].args_json, "{\"path\":\"x.txt\"}");
}

#[test]
fn done_frame_tool_calls_used_when_stream_has_none() {
    let done = serde_json::json!({
        "id": "a1",
        "content": "working",
        "tool_calls": [{"function": {"name": "shell", "arguments": {"command": "ls"}}}],
    });
    let frames = format!(
        "event: delta\ndata: {{\"text\":\"working\"}}\n\nevent: done\ndata: {done}\n\n"
    );
    let (base, _recorded) = serve(vec![
        create_ok(),
        stub(200, "text/event-stream", &frames),
    ]);
    let mut client = gateway_client(base, Some("model-a"));
    let reply = client.complete(&user_history(), &[tool_spec()]).unwrap();
    assert_eq!(reply.text, "working");
    assert_eq!(reply.tool_calls.len(), 1);
    assert_eq!(reply.tool_calls[0].name, "shell");
    assert_eq!(reply.tool_calls[0].args_json, "{\"command\":\"ls\"}");
}

#[test]
fn fallback_on_404_and_405_errors_instead_of_chat() {
    for status in [404u16, 405] {
        let (base, recorded) = serve(vec![
            stub(status, "application/json", r#"{"error":"not here"}"#),
            stub(200, "application/json", r#"{"content":"just chat text"}"#),
        ]);
        let mut client = gateway_client(base, Some("model-a"));
        let error = client.complete(&user_history(), &[tool_spec()]).unwrap_err();
        assert!(error.contains("tools unavailable"), "{status}: {error}");
        assert!(error.contains(&status.to_string()), "{status}: {error}");
        assert!(!error.contains("just chat text"), "{error}");
        let paths = recorded_paths(&recorded);
        assert!(paths.iter().any(|p| p.starts_with("/api/graphql")), "{paths:?}");
        assert!(
            paths.iter().any(|p| p.starts_with("/api/chat/ephemeral")),
            "fallback must engage: {paths:?}"
        );
    }
}

#[test]
fn retryable_502_is_retried_once_then_succeeds() {
    let (base, recorded) = serve(vec![
        create_ok(),
        stub(502, "application/json", r#"{"error":"cold start"}"#),
        stub(
            200,
            "text/event-stream",
            "event: delta\ndata: {\"text\":\"ok\"}\n\nevent: done\ndata: {\"status\":\"complete\"}\n\n",
        ),
    ]);
    let mut client = gateway_client(base, Some("model-a"));
    let reply = client.complete(&user_history(), &[tool_spec()]).unwrap();
    assert_eq!(reply.text, "ok");
    let paths = recorded_paths(&recorded);
    assert_eq!(
        paths
            .iter()
            .filter(|p| p.contains("/messages"))
            .count(),
        2,
        "{paths:?}"
    );
}

#[test]
fn no_cookie_is_honest_without_any_network() {
    let mut client = GatewayConversationClient::new(
        "http://127.0.0.1:1".into(),
        None,
        Some("model-a".into()),
        agent_system_prompt(None),
    )
    .unwrap();
    let error = client.complete(&user_history(), &[tool_spec()]).unwrap_err();
    assert!(error.contains("not configured"), "{error}");
    assert!(error.contains("session cookie"), "{error}");
}

#[test]
fn parse_named_error_frame_and_json_error_surface_honestly() {
    let mut sink = |_: String| {};
    let error = parse_conversation_body(
        "event: error\ndata: {\"error\":\"boom\",\"code\":\"x\"}\n\n",
        &mut sink,
    )
    .unwrap_err();
    assert!(error.contains("boom"), "{error}");
    let error = parse_conversation_body(r#"{"error":"nope"}"#, &mut sink).unwrap_err();
    assert!(error.contains("nope"), "{error}");
}

#[test]
fn env_client_carries_the_shared_system_prompt() {
    let prompt = agent_system_prompt(Some("/tmp/ws"));
    let client = super::super::EnvProviderClient::new(
        "http://127.0.0.1:1".into(),
        "test-key".into(),
        "model-a".into(),
        prompt.clone(),
    )
    .unwrap();
    assert_eq!(client.system_prompt, prompt);
}
