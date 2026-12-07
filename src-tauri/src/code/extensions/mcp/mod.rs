//! Rust-side supervised MCP client (RP-U2; ref-13 pattern 5): default-off,
//! opt-in per server, long-lived supervised client (not spawn-per-call),
//! server-qualified names `mcp__<server>__<tool>`, generation-or-none atomic
//! swaps at step boundaries, tools-only v1 with a per-call timeout stated to
//! the model. Secrets/env/OAuth live only in Rust config — never webview JS,
//! cookies never forwarded. Tool schemas are the server's own JSON passed
//! through (no new crate deps). Ticketing seam: MCP tools are Check-kind
//! calls ([`mcp_requirement`]); no grant bypass. Standing grants mirror the
//! code-core GrantKey pattern as exact (server x session x tool) keys.

pub mod grants;
pub mod supervisor;
pub mod transport;

pub use grants::{McpGrant, mcp_requirement};
pub use supervisor::McpSupervisor;
pub use transport::{McpTransport, StdioMcpTransport};

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[cfg(test)]
mod tests;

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
