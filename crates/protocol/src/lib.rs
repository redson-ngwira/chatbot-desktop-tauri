//! Shared protocol DTOs, events, items and error types (mirrors reference protocol).
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).
//! Behaviour lands wave by wave with Tavily-researched sub-agents;
//! empty submodules are intentional seams, not placeholders to ship.

pub mod approvals;
pub mod budget;
pub mod capabilities;
pub mod config;
pub mod dynamic_tools;
pub mod guardian;
pub mod hooks;
pub mod items;
