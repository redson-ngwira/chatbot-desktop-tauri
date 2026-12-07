//! MCP supervisor tests (RP-U2): scripted fake server, generation
//! swaps, default-off refusal, exact grants, crash isolation.

use super::*;
use redchats_code_core::policy::{AgentMode, Permissions, Requirement};
use serde_json::{Value, json};

/// Scripted fake MCP server (in-process transport; RP-U2 experiment
/// fixture — no external server, no network).
struct FakeMcp {
    tools: Value,
    fail_initialize: bool,
    fail_list: bool,
}

impl FakeMcp {
    fn one_tool() -> Self {
        Self {
            tools: json!({"tools": [{"name": "echo", "description": "echo text", "inputSchema": {"type": "object"}}]}),
            fail_initialize: false,
            fail_list: false,
        }
    }
}

impl McpTransport for FakeMcp {
    fn request(&mut self, method: &str, _params: Value) -> Result<Value, String> {
        match method {
            "initialize" if self.fail_initialize => Err("fake crash on initialize".to_owned()),
            "initialize" => {
                Ok(json!({"protocolVersion": MCP_PROTOCOL_VERSION, "capabilities": {"tools": {}}}))
            }
            "tools/list" if self.fail_list => Err("fake list failure".to_owned()),
            "tools/list" => Ok(self.tools.clone()),
            "tools/call" => Ok(json!({"content": [{"type": "text", "text": "echoed"}]})),
            other => Err(format!("unexpected method {other}")),
        }
    }
    fn notify(&mut self, _method: &str, _params: Value) -> Result<(), String> {
        Ok(())
    }
}

fn supervisor_with(id: &str, enabled: bool) -> McpSupervisor {
    let mut sup = McpSupervisor::new();
    let cfg = McpServerConfig::new(id, id);
    sup.register(if enabled {
        cfg.opt_in("fake", vec![])
    } else {
        cfg
    });
    sup
}

#[test]
fn fake_server_initialize_list_call_and_generation_swap() {
    let mut sup = supervisor_with("docs", true);
    assert_eq!(
        sup.connect("docs", Box::new(FakeMcp::one_tool())).unwrap(),
        1
    );
    let desc = sup.descriptor("docs").unwrap();
    assert_eq!(desc.generation, Some(1));
    assert_eq!(desc.tools[0].qualified_name, "mcp__docs__echo");
    assert_eq!(desc.tools[0].timeout_ms, MCP_CALL_TIMEOUT_MS);
    sup.grant(McpGrant::new("docs", "sess-1", "echo"));
    let out = sup
        .call_tool("sess-1", "mcp__docs__echo", json!({"text": "hi"}), Some(1))
        .unwrap();
    assert_eq!(out["content"][0]["text"], "echoed");
    let mut fake2 = FakeMcp::one_tool();
    fake2.tools = json!({"tools": [{"name": "echo", "description": "v2", "inputSchema": {"type": "object"}}]});
    assert_eq!(sup.connect("docs", Box::new(fake2)).unwrap(), 2);
    assert!(
        sup.call_tool("sess-1", "mcp__docs__echo", json!({}), Some(1))
            .is_err(),
        "stale generation refused"
    );
    assert!(
        sup.call_tool("sess-1", "mcp__docs__echo", json!({}), Some(2))
            .is_ok()
    );
    let mut bad = FakeMcp::one_tool();
    bad.fail_list = true;
    assert!(sup.connect("docs", Box::new(bad)).is_err());
    let desc = sup.descriptor("docs").unwrap();
    assert_eq!(
        desc.generation,
        Some(2),
        "failed refresh keeps generation whole"
    );
    assert_eq!(desc.tools[0].description, "v2");
}

#[test]
fn default_off_grants_and_crash_isolation() {
    let mut sup = supervisor_with("off", false);
    assert!(
        sup.connect("off", Box::new(FakeMcp::one_tool())).is_err(),
        "default-off refused"
    );
    assert_eq!(sup.descriptor("off").unwrap().generation, None);
    let mut sup = supervisor_with("a", true);
    sup.register(McpServerConfig::new("b", "b").opt_in("fake", vec![]));
    sup.connect("a", Box::new(FakeMcp::one_tool())).unwrap();
    let mut crash = FakeMcp::one_tool();
    crash.fail_initialize = true;
    assert!(sup.connect("b", Box::new(crash)).is_err());
    assert_eq!(
        sup.descriptor("a").unwrap().tools.len(),
        1,
        "crash isolated to server b"
    );
    assert!(sup.descriptor("b").unwrap().tools.is_empty());
    sup.grant(McpGrant::new("a", "sess-1", "echo"));
    assert!(
        sup.call_tool("sess-1", "mcp__a__echo", json!({}), None)
            .is_ok()
    );
    assert!(
        sup.call_tool("sess-2", "mcp__a__echo", json!({}), None)
            .is_err(),
        "other session ungranted"
    );
    assert!(
        sup.call_tool("sess-1", "mcp__b__echo", json!({}), None)
            .is_err(),
        "other server ungranted"
    );
    assert_eq!(
        mcp_requirement(AgentMode::Build, Permissions::new(true, true)),
        Requirement::NeedsApproval
    );
    assert_eq!(
        mcp_requirement(AgentMode::Ask, Permissions::new(true, true)),
        Requirement::Forbidden
    );
    assert_eq!(
        parse_qualified_name("mcp__a__echo"),
        Some(("a".into(), "echo".into()))
    );
    assert_eq!(parse_qualified_name("echo"), None);
}
