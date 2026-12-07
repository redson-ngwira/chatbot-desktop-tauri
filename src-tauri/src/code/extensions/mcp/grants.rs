//! Standing grants and the ticket requirement: exact
//! (server x session x tool) keys (GrantKey pattern) and Check-kind
//! calls via the pure code-core matrix — never a bypass.

use redchats_code_core::policy::{AgentMode, Permissions, Requirement, ToolKind, requirement};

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
