//! Manager-level test against the same kind of temp python3 fake MCP
//! server used by `redchats-rmcp-client`'s tests: config → connect →
//! catalog → call → disconnect. Guarded early-pass without python3.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};

use redchats_mcp::{McpConfig, McpManager, McpManagerError};
use serde_json::json;

const FAKE_SERVER_PY: &str = r#"
import sys, json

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
        continue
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
        else:
            send({"jsonrpc": "2.0", "id": mid, "error": {
                "code": -32602, "message": "unknown tool"}})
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

fn write_fake_server() -> Option<PathBuf> {
    let unique = format!(
        "redchats-mcp-manager-fake-{}-{}",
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

#[test]
fn manager_connect_list_call_disconnect() {
    if !python3_available() {
        return; // early pass: python3 is the fake server's runtime
    }
    let Some(script) = write_fake_server() else {
        return;
    };
    let config_json = format!(
        r#"{{"mcpServers": {{"fake": {{"command": "python3", "args": [{:?}]}}}}}}"#,
        script.to_string_lossy()
    );
    let config = McpConfig::from_json_str(&config_json).expect("config parses");

    let mut manager = McpManager::new();
    manager
        .connect_stdio(&config)
        .expect("connect + initialize");
    assert!(manager.is_connected("fake"));
    assert_eq!(manager.server_names(), vec!["fake".to_string()]);

    let catalog = manager.list_all_tools().expect("list all tools");
    assert_eq!(catalog.len(), 2);
    assert!(catalog.iter().all(|tool| tool.server == "fake"));
    assert_eq!(catalog[0].name, "echo");
    assert_eq!(catalog[0].binding_name(), "fake__echo");
    assert_eq!(catalog[1].name, "add");

    let echo_args = json!({"roundtrip": true});
    let result = manager
        .call("fake", "echo", echo_args.clone())
        .expect("call echo");
    assert!(!result.is_error);
    let echoed: serde_json::Value =
        serde_json::from_str(result.content[0]["text"].as_str().expect("text content"))
            .expect("echoed arguments are JSON");
    assert_eq!(echoed, echo_args);

    let unknown = manager.call("ghost", "echo", json!({})).unwrap_err();
    assert!(
        matches!(unknown, McpManagerError::UnknownServer { .. }),
        "{unknown:?}"
    );

    manager.disconnect_all();
    assert!(manager.is_empty());
    let after = manager.call("fake", "echo", json!({})).unwrap_err();
    assert!(
        matches!(after, McpManagerError::UnknownServer { .. }),
        "{after:?}"
    );

    cleanup(&script);
}
