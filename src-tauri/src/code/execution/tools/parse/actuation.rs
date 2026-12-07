//! Actuation tool argument shapes (extracted from parse.rs for size;
//! `tools::parse::*` paths preserved via re-export there).

use crate::code::actuation::agent_pty::AgentPtyRef;
use serde::Deserialize;

/// Agent-PTY session selector exactly as the ticket port forwards it
/// (`bridge/ports/actuation.ts`): either the minted `AgentPtyRef`
/// object the `agent_pty_open` result carries, or its bare id string.
/// Dispatch resolves bare ids only to refs this process minted; the
/// agent store re-checks the full (account, project, run,
/// generation) binding on every call either way.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(untagged)]
pub enum AgentPtySessionArg {
    Ref(AgentPtyRef),
    Id(String),
}
/// `browser_action` wrapper: `action` stays a raw value here so the
/// closed-enum strict parse (`parse_browser_action`, no
/// `evaluate`/`run_code`/hosted spelling) owns the verb refusal.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct BrowserActionArgs {
    pub action: serde_json::Value,
}
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AgentPtySendArgs {
    pub session: AgentPtySessionArg,
    pub input: String,
}
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AgentPtyReadArgs {
    pub session: AgentPtySessionArg,
    #[serde(default, alias = "maxLines")]
    pub max_lines: Option<usize>,
    #[serde(default, alias = "promptMarker")]
    pub prompt_marker: Option<String>,
}
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AgentPtySessionArgs {
    pub session: AgentPtySessionArg,
}
