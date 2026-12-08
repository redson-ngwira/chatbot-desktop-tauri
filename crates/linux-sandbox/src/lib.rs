//! Linux sandbox launcher (Landlock/seccomp/bubblewrap).
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).
//! Behaviour lands wave by wave with Tavily-researched sub-agents;
//! empty submodules are intentional seams, not placeholders to ship.

pub mod bwrap;
pub mod dns;
pub mod launcher;
pub mod mounts;
