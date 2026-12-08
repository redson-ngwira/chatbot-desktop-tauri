//! Host adapter server: request processors over the engine crates.
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).
//! Behaviour lands wave by wave with Tavily-researched sub-agents;
//! empty submodules are intentional seams, not placeholders to ship.

pub mod external_agent_migration;
pub mod request_processors;
pub mod startup_config;
