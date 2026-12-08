//! System/developer prompt templates.
//!
//! [`assemble`] builds a system prompt from [`BASE_SYSTEM_PROMPT`], a
//! caller-supplied role prompt, optional project instructions, and
//! extra caller instructions, skipping empty sections. Role data lives
//! in `redchats-agent-roles`; this crate deliberately does not depend on
//! it — callers pass the resolved role prompt text in.

pub mod templates;

pub use templates::{BASE_SYSTEM_PROMPT, assemble, system_prompt};
