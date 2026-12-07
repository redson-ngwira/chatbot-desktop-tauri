//! Rust-side supervised MCP client (RP-U2; ref-13 pattern 5): default-off,
//! opt-in per server, long-lived supervised client (not spawn-per-call),
//! server-qualified names `mcp__<server>__<tool>`, generation-or-none atomic
//! swaps at step boundaries, tools-only v1 with a per-call timeout stated to
//! the model. Secrets/env/OAuth live only in Rust config — never webview JS,
//! cookies never forwarded. Tool schemas are the server's own JSON passed
//! through (no new crate deps). Ticketing seam: MCP tools are Check-kind
//! calls ([`mcp_requirement`]); no grant bypass. Standing grants mirror the
//! code-core GrantKey pattern as exact (server x session x tool) keys.

use redchats_code_core::policy::{AgentMode, Permissions, Requirement, ToolKind, requirement};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

/// Per-call timeout stated to the model in every descriptor (ms).
pub const MCP_CALL_TIMEOUT_MS: u64 = 30_000;
/// MCP protocol version offered at `initialize`.
pub const MCP_PROTOCOL_VERSION: &str = "2024-11-05";

/// Server-qualified stable tool name (`mcp__<server>__<tool>`).
pub fn qualified_name(server: &str, tool: &str) -> String {
    format!("mcp__{server}__{tool}")
}

/// Parse a qualified name into `(server, tool)` (both non-empty).
pub fn parse_qualified_name(name: &str) -> Option<(String, String)> {
    let (server, tool) = name.strip_prefix("mcp__")?.split_once("__")?;
    if server.is_empty() || tool.is_empty() || tool.contains("__") {
        return None;
    }
    Some((server.to_owned(), tool.to_owned()))
}

/// One MCP tool as advertised after a successful generation swap.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpToolDescriptor {
    pub qualified_name: String,
    pub server_id: String,
    pub tool: String,
    pub description: String,
    pub input_schema: Value,
    pub timeout_ms: u64,
    pub generation: u64,
}

/// One server's advertised surface (B-U1). `generation` is null until
/// the first successful swap commits (generation-or-none).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServerDescriptor {
    pub id: String,
    pub name: String,
    pub generation: Option<u64>,
    pub tools: Vec<McpToolDescriptor>,
}

/// Rust-only server configuration. Deliberately not `Serialize`:
/// command/args never cross into webview JS. `enabled` defaults false.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct McpServerConfig {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub command: String,
    pub args: Vec<String>,
}

impl McpServerConfig {
    pub fn new(id: impl Into<String>, name: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            name: name.into(),
            enabled: false,
            command: String::new(),
            args: Vec::new(),
        }
    }
    pub fn opt_in(mut self, command: impl Into<String>, args: Vec<String>) -> Self {
        self.enabled = true;
        self.command = command.into();
        self.args = args;
        self
    }
}

/// Exact (server x session x tool) standing grant (GrantKey pattern;
/// no wildcard/directory form exists).
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct McpGrant {
    pub server_id: String,
    pub session_id: String,
    pub tool: String,
}

impl McpGrant {
    pub fn new(
        server_id: impl Into<String>,
        session_id: impl Into<String>,
        tool: impl Into<String>,
    ) -> Self {
        Self {
            server_id: server_id.into(),
            session_id: session_id.into(),
            tool: tool.into(),
        }
    }
    pub fn allows(&self, session_id: &str, server_id: &str, tool: &str) -> bool {
        self.session_id == session_id && self.server_id == server_id && self.tool == tool
    }
}

/// Ticket requirement for an MCP call: Check-kind in the pure code-core
/// matrix (build toggles gate it; never automatic, never a bypass).
pub fn mcp_requirement(mode: AgentMode, permissions: Permissions) -> Requirement {
    requirement(mode, permissions, ToolKind::Check)
}

/// Line-delimited JSON-RPC 2.0 transport (stdio in production, scripted
/// fakes in tests — no network, no external server in tests).
pub trait McpTransport {
    fn request(&mut self, method: &str, params: Value) -> Result<Value, String>;
    fn notify(&mut self, method: &str, params: Value) -> Result<(), String>;
}

/// Production stdio transport: one long-lived child per server; reader
/// thread + channel so per-call timeouts are real.
pub struct StdioMcpTransport {
    stdin: ChildStdin,
    lines: mpsc::Receiver<String>,
    child: Child,
    next_id: u64,
    timeout: Duration,
}

impl StdioMcpTransport {
    pub fn spawn(command: &str, args: &[String]) -> Result<Self, String> {
        let mut child = Command::new(command)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("mcp server {command:?} failed to start: {e}"))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "mcp server stdin unavailable".to_owned())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "mcp server stdout unavailable".to_owned())?;
        let (tx, rx) = mpsc::channel::<String>();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                if tx.send(line).is_err() {
                    break;
                }
            }
        });
        Ok(Self {
            stdin,
            lines: rx,
            child,
            next_id: 1,
            timeout: Duration::from_millis(MCP_CALL_TIMEOUT_MS),
        })
    }

    fn write_line(&mut self, value: &Value) -> Result<(), String> {
        let mut line = serde_json::to_string(value)
            .map_err(|e| format!("mcp request serialisation failed: {e}"))?;
        line.push('\n');
        self.stdin
            .write_all(line.as_bytes())
            .and_then(|_| self.stdin.flush())
            .map_err(|e| format!("mcp server write failed: {e}"))
    }
}

impl Drop for StdioMcpTransport {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl McpTransport for StdioMcpTransport {
    fn request(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id;
        self.next_id += 1;
        self.write_line(&json!({"jsonrpc":"2.0","id":id,"method":method,"params":params}))?;
        let deadline = std::time::Instant::now() + self.timeout;
        loop {
            let timeout = || {
                format!(
                    "mcp {method} timed out after {} ms",
                    self.timeout.as_millis()
                )
            };
            let remain = deadline
                .checked_duration_since(std::time::Instant::now())
                .ok_or_else(timeout)?;
            let line = self.lines.recv_timeout(remain).map_err(|_| timeout())?;
            let value: Value = serde_json::from_str(&line)
                .map_err(|e| format!("mcp server sent invalid JSON: {e}"))?;
            if value.get("id").and_then(Value::as_u64) != Some(id) {
                continue; // notification/other id: keep reading until ours arrives
            }
            if let Some(error) = value.get("error") {
                return Err(format!("mcp {method} failed: {error}"));
            }
            return Ok(value.get("result").cloned().unwrap_or(Value::Null));
        }
    }

    fn notify(&mut self, method: &str, params: Value) -> Result<(), String> {
        self.write_line(&json!({"jsonrpc":"2.0","method":method,"params":params}))
    }
}

struct McpEntry {
    config: McpServerConfig,
    transport: Option<Box<dyn McpTransport>>,
    generation: Option<u64>,
    tools: Vec<McpToolDescriptor>,
    state: &'static str, // "off" | "connected" | "failed"
}

/// Supervised registry: crash isolation per server; generation-or-none
/// swaps (failed refresh keeps last good generation whole).
#[derive(Default)]
pub struct McpSupervisor {
    entries: HashMap<String, McpEntry>,
    grants: Vec<McpGrant>,
}

impl McpSupervisor {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn register(&mut self, config: McpServerConfig) {
        let id = config.id.clone();
        self.entries.insert(
            id,
            McpEntry {
                config,
                transport: None,
                generation: None,
                tools: Vec::new(),
                state: "off",
            },
        );
    }

    pub fn grant(&mut self, grant: McpGrant) {
        self.grants.push(grant);
    }

    pub fn grant_allows(&self, session_id: &str, server_id: &str, tool: &str) -> bool {
        self.grants
            .iter()
            .any(|g| g.allows(session_id, server_id, tool))
    }

    pub fn descriptor(&self, server_id: &str) -> Option<McpServerDescriptor> {
        self.entries.get(server_id).map(|e| McpServerDescriptor {
            id: e.config.id.clone(),
            name: e.config.name.clone(),
            generation: e.generation,
            tools: e.tools.clone(),
        })
    }

    /// All registered servers' descriptors, sorted by id.
    pub fn catalogue(&self) -> Vec<McpServerDescriptor> {
        let mut ids: Vec<&String> = self.entries.keys().collect();
        ids.sort();
        ids.iter().filter_map(|id| self.descriptor(id)).collect()
    }

    fn build_tools(
        server_id: &str,
        listed: &Value,
        generation: u64,
    ) -> Result<Vec<McpToolDescriptor>, String> {
        let tools = listed
            .get("tools")
            .and_then(Value::as_array)
            .ok_or_else(|| "mcp tools/list result has no tools array".to_owned())?;
        let mut out = Vec::with_capacity(tools.len());
        for tool in tools {
            let name = tool
                .get("name")
                .and_then(Value::as_str)
                .filter(|n| !n.is_empty())
                .ok_or_else(|| "mcp tool without a name".to_owned())?;
            out.push(McpToolDescriptor {
                qualified_name: qualified_name(server_id, name),
                server_id: server_id.to_owned(),
                tool: name.to_owned(),
                description: tool["description"].as_str().unwrap_or_default().to_owned(),
                input_schema: tool
                    .get("inputSchema")
                    .cloned()
                    .unwrap_or_else(|| json!({"type": "object"})),
                timeout_ms: MCP_CALL_TIMEOUT_MS,
                generation,
            });
        }
        Ok(out)
    }

    /// Connect/refresh one opted-in server: `initialize` then
    /// `tools/list`; commit atomically only on a full parse. Disabled
    /// servers are refused before the transport is touched. Returns
    /// the committed generation.
    pub fn connect(
        &mut self,
        server_id: &str,
        mut transport: Box<dyn McpTransport>,
    ) -> Result<u64, String> {
        let entry = self
            .entries
            .get_mut(server_id)
            .ok_or_else(|| format!("unknown mcp server {server_id:?}"))?;
        if !entry.config.enabled {
            return Err(format!(
                "mcp server {server_id:?} is disabled (default-off; opt in per server)"
            ));
        }
        let next_generation = entry.generation.map_or(1, |g| g + 1);
        let attempt = (|| -> Result<Vec<McpToolDescriptor>, String> {
            transport.request(
                "initialize",
                json!({
                "protocolVersion": MCP_PROTOCOL_VERSION, "capabilities": {},
                "clientInfo": {"name": "redchats-desktop", "version": "0.1.0"}}),
            )?;
            transport.notify("notifications/initialized", json!({}))?;
            let listed = transport.request("tools/list", json!({}))?;
            Self::build_tools(server_id, &listed, next_generation)
        })();
        match attempt {
            Ok(tools) => {
                entry.tools = tools;
                entry.generation = Some(next_generation);
                entry.transport = Some(transport);
                entry.state = "connected";
                Ok(next_generation)
            }
            Err(e) => {
                entry.state = "failed"; // generation-or-none: previous surface stays whole
                Err(e)
            }
        }
    }

    /// Call one advertised tool. Requires a connected server, an exact
    /// (server x session x tool) grant, and — when pinned — the current
    /// generation (stale callers refuse at step boundaries).
    pub fn call_tool(
        &mut self,
        session_id: &str,
        qualified: &str,
        args: Value,
        expected_generation: Option<u64>,
    ) -> Result<Value, String> {
        let (server_id, tool) = parse_qualified_name(qualified)
            .ok_or_else(|| format!("not an mcp-qualified tool name: {qualified:?}"))?;
        if !self.grant_allows(session_id, &server_id, &tool) {
            return Err(format!(
                "no standing grant for {qualified} in this session (ticket approval still required)"
            ));
        }
        let entry = self
            .entries
            .get_mut(&server_id)
            .ok_or_else(|| format!("unknown mcp server {server_id:?}"))?;
        if let Some(want) = expected_generation
            && entry.generation != Some(want)
        {
            return Err(format!(
                "stale mcp generation for {server_id:?}: call pinned {want}, current is {:?}",
                entry.generation
            ));
        }
        if !entry.tools.iter().any(|t| t.tool == tool) {
            return Err(format!(
                "mcp tool {tool:?} is not in the current generation of {server_id:?}"
            ));
        }
        let transport = entry
            .transport
            .as_mut()
            .ok_or_else(|| format!("mcp server {server_id:?} is not connected"))?;
        transport.request("tools/call", json!({"name": tool, "arguments": args}))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
                "initialize" => Ok(
                    json!({"protocolVersion": MCP_PROTOCOL_VERSION, "capabilities": {"tools": {}}}),
                ),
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
}
