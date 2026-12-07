//! Folder 17 extensions (RP-U1..U4): skills registry, supervised MCP
//! client, internal typed checkpoints, ACP negotiation. No new Tauri
//! command strings (B-U1 rides existing commands); project
//! `hooks.json` execution and ACP registry/marketplace formats are
//! REJECTED — see `hooks.rs` / `acp.rs`.

pub mod acp;
pub mod hooks;
pub mod mcp;
pub mod skills;

use serde::{Deserialize, Serialize};

pub use acp::{AcpNegotiation, AcpThreadKind};
pub use hooks::HookCheckpointResult;
pub use mcp::{McpServerDescriptor, McpToolDescriptor};
pub use skills::{RetiredSkill, SkillPolicy, SkillScope, SkillSummary};

/// Additive extensions shape riding the existing
/// `code_project_context` snapshot extension (B-U1); folded into the
/// run snapshot by the session consumer, never a new store.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionsContext {
    pub skills: Vec<SkillSummary>,
    pub retired_skills: Vec<RetiredSkill>,
    pub mcp_servers: Vec<McpServerDescriptor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub acp: Option<AcpNegotiation>,
}

impl ExtensionsContext {
    pub fn empty() -> Self {
        Self {
            skills: Vec::new(),
            retired_skills: Vec::new(),
            mcp_servers: Vec::new(),
            acp: None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extensions_context_wire_names_are_camel_case() {
        let json = serde_json::to_string(&ExtensionsContext::empty()).unwrap();
        assert!(json.contains("\"retiredSkills\":[]"), "{json}");
        assert!(json.contains("\"mcpServers\":[]"), "{json}");
        assert!(!json.contains("\"acp\":"), "absent acp skipped: {json}");
    }
}
