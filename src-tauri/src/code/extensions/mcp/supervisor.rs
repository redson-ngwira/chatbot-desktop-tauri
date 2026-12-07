//! Supervised registry: crash isolation per server,
//! generation-or-none atomic swaps at step boundaries.

use super::grants::McpGrant;
use super::transport::McpTransport;
use super::{
    MCP_CALL_TIMEOUT_MS, MCP_PROTOCOL_VERSION, McpServerConfig, McpServerDescriptor,
    McpToolDescriptor, parse_qualified_name, qualified_name,
};
use serde_json::{Value, json};
use std::collections::HashMap;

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
