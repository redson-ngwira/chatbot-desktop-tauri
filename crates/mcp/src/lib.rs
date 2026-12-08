//! MCP connection management, catalog, auth and elicitation.
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).
//! Behaviour lands wave by wave with Tavily-researched sub-agents;
//! empty submodules are intentional seams, not placeholders to ship.

pub mod auth;
pub mod binding;
pub mod catalog;
pub mod apps;
pub mod connection_manager;
pub mod elicitation;
