//! Slot types owned by `CodeState` (extracted from state.rs for size):
//! the MCP supervisor slot and the agent-PTY dispatch home.

use super::super::actuation::agent_pty::{AgentPtyRef, AgentPtyStore};
use super::super::extensions::mcp::McpSupervisor;
use std::collections::HashMap;
use std::sync::Mutex;

/// MCP supervisor slot (F17 wiring): the supervisor holds boxed
/// `McpTransport`s; the trait carries no `Send` bound (extensions
/// seam), but the only transports ever registered are the stdio
/// production transport and scripted test fakes — both `Send` by
/// construction — and every access is serialised by this mutex.
/// The slot therefore asserts `Send`/`Sync` so it can live in the
/// Tauri-managed `CodeState`; registering a non-`Send` transport
/// through `with_mcp` would break that invariant.
pub struct McpSlot(pub Mutex<McpSupervisor>);

// SAFETY: see `McpSlot` docs — mutex-serialised access, `Send` transports only.
unsafe impl Send for McpSlot {}
// SAFETY: see `McpSlot` docs — `Mutex` gates all supervisor access.
unsafe impl Sync for McpSlot {}

/// Agent-PTY dispatch home (F20 wiring migration): store + minted
/// id→ref registry, owned by `CodeState` (access via `with_agent_pty`).
/// The id registry only resolves bare ids to minted refs; the store
/// still re-checks the (account, project, run, generation) binding.
pub struct AgentPtyDispatch {
    pub store: AgentPtyStore,
    pub refs: HashMap<String, AgentPtyRef>,
}

impl AgentPtyDispatch {
    pub fn new() -> Self {
        Self {
            store: AgentPtyStore::new(),
            refs: HashMap::new(),
        }
    }
}

impl Default for AgentPtyDispatch {
    fn default() -> Self {
        Self::new()
    }
}
