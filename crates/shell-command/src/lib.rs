//! Shell command parsing and classification.
//!
//! * [`parse::split_words`] splits a command string into words,
//!   respecting single/double quotes and backslash escapes (via the
//!   `shlex` crate, the same splitter the execpolicy crate uses).
//! * [`classify::classify`] buckets a word list as read-only,
//!   mutating, unknown, or empty, using conservative built-in tables.
//!   This is a first-pass signal for execpolicy/approval decisions:
//!   anything not positively recognised as read-only stays
//!   [`classify::CommandClass::Unknown`] (or mutating when a
//!   redirection is present).

pub mod classify;
pub mod parse;

pub use classify::{CommandClass, classify, has_redirect};
pub use parse::{ParseError, split_words};
