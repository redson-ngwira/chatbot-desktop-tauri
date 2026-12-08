//! Agent Client Protocol types (Zed acp_thread equivalent).
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).
//! Behaviour lands wave by wave with Tavily-researched sub-agents;
//! empty submodules are intentional seams, not placeholders to ship.

pub mod auth;
pub mod commands;
pub mod compaction;
pub mod config_options;
pub mod connection;
pub mod content;
pub mod diff;
pub mod elicitation;
pub mod mention;
pub mod notices;
pub mod prompt_capabilities;
pub mod subagents;
pub mod submission;
pub mod terminal;
