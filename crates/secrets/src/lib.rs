//! Secret handling primitives.
//!
//! Currently provides the [`redaction`] module: masking of registered
//! secrets and of common credential shapes (`Bearer` tokens, `sk-...`
//! API keys, sensitive `key=value` assignments) in text headed for logs
//! or display. See that module for the exact rules. Redaction masks
//! text only — it does not store or encrypt credentials.
//!
//! Mirrors the reference clones crate anatomy (see
//! docs/decisions/2026-12-08-agent-backend-enterprise-structure.md).

pub mod redaction;

pub use redaction::{Redactor, redact};
