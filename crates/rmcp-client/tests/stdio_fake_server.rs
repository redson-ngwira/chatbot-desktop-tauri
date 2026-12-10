//! End-to-end stdio tests against a fake MCP server: a temp python3
//! script speaking newline-delimited JSON (initialize echoing the
//! client's protocolVersion, two tools, tools/call echo, a notification
//! emitted before every response to prove notifications are ignored).
//! Guarded: if `python3` is unavailable the tests pass early.

use std::collections::BTreeMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use redchats_rmcp_client::{McpClientError, StdioMcpClient};
use serde_json::json;

const FAKE_SERVER_PY: &str = r#"
import sys, json, time

def send(obj):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    try:
        msg = json.loads(line)
    except Exception:
        continue
    method = msg.get("method")
    mid = msg.get("id")
    if mid is None:
        continue  # notification (e.g. notifications/initialized): ignore
    # A notification before every response: the client must skip it.
    send({"jsonrpc": "2.0", "method": "notifications/progress",
          "params": {"progress": 0}})
    params = msg.get("params") or {}
    if method == "initialize":
        send({"jsonrpc": "2.0", "id": mid, "result": {
            "protocolVersion": params.get("protocolVersion", "2024-11-05"),
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "fake-mcp", "version": "1.0"}}})
    elif method == "tools/list":
        send({"jsonrpc": "2.0", "id": mid, "result": {"tools": [
            {"name": "echo", "description": "Echo arguments as JSON text",
             "inputSchema": {"type": "object"}},
            {"name": "add", "description": "Add two numbers",
             "inputSchema": {"type": "object"}}]}})
    elif method == "tools/call":
        name = params.get("name")
        arguments = params.get("arguments") or {}
        if name == "echo":
            send({"jsonrpc": "2.0", "id": mid, "result": {
                "content": [{"type": "text", "text": json.dumps(arguments)}]}})
        elif name == "add":
            total = (arguments.get("a") or 0) + (arguments.get("b") or 0)
            send({"jsonrpc": "2.0", "id": mid, "result": {
                "content": [{"type": "text", "text": str(total)}]}})
        elif name == "fail":
            send({"jsonrpc": "2.0", "id": mid, "result": {
                "content": [{"type": "text", "text": "boom"}], "isError": True}})
        else:
            send({"jsonrpc": "2.0", "id": mid, "error": {
                "code": -32602, "message": "unknown tool " + str(name)}})
    elif method == "sleep":
        time.sleep(5)
        send({"jsonrpc": "2.0", "id": mid, "result": {}})
    else:
        send({"jsonrpc": "2.0", "id": mid, "error": {
            "code": -32601, "message": "method not found"}})
"#;

static COUNTER: AtomicU64 = AtomicU64::new(0);

fn python3_available() -> bool {
    Command::new("python3")
        .arg("--version")
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok_and(|status| status.success())
}

fn write_fake_server(test_name: &str) -> Option<PathBuf> {
    let unique = format!(
        "redchats-rmcp-fake-{test_name}-{}-{}",
        std::process::id(),
        COUNTER.fetch_add(1, Ordering::SeqCst),
    );
    let dir = std::env::temp_dir().join(unique);
    std::fs::create_dir_all(&dir).ok()?;
    let script = dir.join("fake_mcp_server.py");
    let mut file = std::fs::File::create(&script).ok()?;
    file.write_all(FAKE_SERVER_PY.as_bytes()).ok()?;
    Some(script)
}

fn cleanup(script: &Path) {
    if let Some(dir) = script.parent() {
        let _ = std::fs::remove_dir_all(dir);
    }
}

fn spawn_fake(script: &Path) -> StdioMcpClient {
    StdioMcpClient::spawn(
        "python3",
        &[script.to_string_lossy().into_owned()],
        &BTreeMap::new(),
    )
    .expect("spawn fake MCP server")
}

#[test]
fn initialize_list_and_call_roundtrip() {
    if !python3_available() {
        return; // early pass: python3 is the fake server's runtime
    }
    let Some(script) = write_fake_server("roundtrip") else {
        return;
    };
    let client = spawn_fake(&script);

    let info = client.initialize().expect("initialize handshake");
    assert_eq!(info.name.as_deref(), Some("fake-mcp"));
    assert_eq!(info.protocol_version.as_deref(), Some("2024-11-05"));

    let tools = client.list_tools().expect("tools/list");
    assert_eq!(tools.len(), 2);
    assert_eq!(tools[0].name, "echo");
    assert_eq!(
        tools[0].description.as_deref(),
        Some("Echo arguments as JSON text")
    );
    assert_eq!(tools[1].name, "add");

    let echo_args = json!({"hello": "world", "n": 3});
    let echo = client
        .call_tool("echo", echo_args.clone())
        .expect("echo call");
    assert!(!echo.is_error);
    let echoed: serde_json::Value =
        serde_json::from_str(echo.content[0]["text"].as_str().expect("text content"))
            .expect("echoed arguments are JSON");
    assert_eq!(echoed, echo_args, "arguments must round-trip verbatim");

    let sum = client
        .call_tool("add", json!({"a": 19, "b": 23}))
        .expect("add call");
    assert_eq!(sum.content[0]["text"], "42");

    // Tool-level failure is a typed Ok, not an Err.
    let failed = client.call_tool("fail", json!({})).expect("fail tool call");
    assert!(failed.is_error);
    assert_eq!(failed.content[0]["text"], "boom");

    // JSON-RPC-level failure (unknown tool) is an Err(ServerError).
    let err = client.call_tool("nope", json!({})).unwrap_err();
    assert!(
        matches!(err, McpClientError::ServerError { code: -32602, .. }),
        "{err:?}"
    );

    drop(client); // Drop kills the fake server process
    cleanup(&script);
}

#[test]
fn server_exit_surfaces_server_closed() {
    if !python3_available() {
        return;
    }
    let client = StdioMcpClient::spawn(
        "python3",
        &["-c".to_string(), "import sys; sys.exit(3)".to_string()],
        &BTreeMap::new(),
    )
    .expect("spawn instant-exit process");
    let err = client.initialize().unwrap_err();
    assert!(
        matches!(err, McpClientError::ServerClosed),
        "expected ServerClosed, got {err:?}"
    );
}

#[test]
fn slow_response_times_out() {
    if !python3_available() {
        return;
    }
    let Some(script) = write_fake_server("slow") else {
        return;
    };
    let client = StdioMcpClient::spawn_with_timeout(
        "python3",
        &[script.to_string_lossy().into_owned()],
        &BTreeMap::new(),
        Duration::from_millis(300),
    )
    .expect("spawn fake MCP server");
    client.initialize().expect("initialize handshake");
    let err = client.request("sleep", json!({})).unwrap_err();
    assert!(
        matches!(err, McpClientError::Timeout { .. }),
        "expected Timeout, got {err:?}"
    );
    drop(client);
    cleanup(&script);
}
