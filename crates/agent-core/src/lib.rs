//! Agent engine core: sessions, turn context, context manager, guardian, hooks, sandboxing, tools, unified exec.
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).
//! Behaviour lands wave by wave with Tavily-researched sub-agents;
//! empty submodules are intentional seams, not placeholders to ship.
//!
//! First slice (landed): [`session`] (`SessionService` over
//! `redchats-state`, the protocol<->record converter in
//! `session::convert`, and `session::turn_context`),
//! [`context_manager`], [`thread_manager`], and the `state`
//! re-exports. Every other submodule is still a documented stub
//! for a later wave.
//!
//! Shell execution sandboxing is opt-in at this layer: the shell
//! tool ([`tools::handlers::ToolHandlers::shell_tool`]) runs
//! commands directly on the host by default. Host wiring that
//! honors `AgentConfig::sandbox` passes the config to
//! [`tools::handlers::ToolHandlers::sandboxed_from_config`], after
//! which allowed commands run through bubblewrap fail-closed and
//! are never silently run directly instead.

pub mod agent;
pub mod apps;
pub mod client;
pub mod config;
pub mod context;
pub mod context_manager;
pub mod environment_selection;
pub mod exec_policy;
pub mod guardian;
pub mod hook_runtime;
pub mod mcp_tool_call;
pub mod plugins;
pub mod realtime_conversation;
pub mod realtime_history;
pub mod rollout_budget;
pub mod sandboxing;
pub mod session;
pub mod state;
pub mod tasks;
pub mod thread_manager;
pub mod tools;
pub mod turn_timing;
pub mod unified_exec;
pub mod utils;
