//! Tool catalog types: the flattened, server-tagged view of every tool a
//! connected MCP server advertises.

use redchats_rmcp_client::McpTool;
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// One tool offered by one server.
///
/// `server` + `name` together identify the tool; [`CatalogTool::binding_name`]
/// derives the collision-free flat name used when exposing catalog tools
/// alongside built-in tools.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CatalogTool {
    /// Name of the server offering this tool.
    pub server: String,
    /// Tool name as reported by the server.
    pub name: String,
    /// Human-readable description, when the server sent one.
    #[serde(default)]
    pub description: Option<String>,
    /// `inputSchema` verbatim, or an empty JSON object when omitted.
    #[serde(default)]
    pub input_schema: Value,
}

impl CatalogTool {
    /// Tag an `rmcp-client` tool with the server that listed it.
    pub fn from_mcp_tool(server: impl Into<String>, tool: McpTool) -> Self {
        Self {
            server: server.into(),
            name: tool.name,
            description: tool.description,
            input_schema: tool.input_schema,
        }
    }

    /// Flat `server__tool` binding name (see `crate::binding`).
    pub fn binding_name(&self) -> String {
        crate::binding::tool_binding_name(&self.server, &self.name)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn from_mcp_tool_preserves_fields() {
        let tool = CatalogTool::from_mcp_tool(
            "fake",
            McpTool {
                name: "echo".to_string(),
                description: Some("Echo it".to_string()),
                input_schema: serde_json::json!({"type": "object"}),
            },
        );
        assert_eq!(tool.server, "fake");
        assert_eq!(tool.name, "echo");
        assert_eq!(tool.description.as_deref(), Some("Echo it"));
        assert_eq!(tool.binding_name(), "fake__echo");
    }
}
