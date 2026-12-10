//! Agent role definitions (primary/subagent profiles).
//!
//! [`builtin_roles`] returns the three built-in profiles — the fully
//! capable `primary` and the read-only `explorer` and `reviewer` — and
//! [`role_by_id`] looks one up. Capabilities are data only; the tool
//! dispatch layer decides how to enforce them.

pub mod roles;

pub use roles::{AgentRole, builtin_roles, role_by_id};
