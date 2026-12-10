//! Guardian approval context assembly.
//!
//! Builds the plain-text context block handed to a guardian reviewer
//! when an approval is requested: the tool call and command being
//! approved, followed by the recent user/assistant conversation.
//!
//! This crate is pure string assembly over
//! [`redchats_protocol::Message`] values — it performs no redaction of
//! its own. Secrets are **not** special-cased here; the host is
//! responsible for redacting message text before it reaches this
//! crate (see [`transcripts::build_approval_context`]).

pub mod transcripts;

pub use transcripts::{PER_MESSAGE_CHAR_LIMIT, RECENT_MESSAGE_LIMIT, build_approval_context};
