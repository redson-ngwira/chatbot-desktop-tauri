use serde::{Deserialize, Serialize};
use std::fmt;

/// Admission length cap (eng-12a).
pub const MAX_ADDRESS_BYTES: usize = 4096;
/// Inspect result cap, enforced before parsing (eng-12a).
pub const MAX_REPORT_BYTES: usize = 16 * 1024;
/// Element scan cap in the fixed probe.
pub const MAX_SCAN: u32 = 750;
/// Overflow entries returned (total is still counted honestly).
pub const MAX_OVERFLOW_SHOWN: usize = 12;
/// Console ring retention (errors only, pulled — never streamed).
pub const MAX_CONSOLE_ENTRIES: usize = 50;
/// Per-message console truncation (chars).
pub const MAX_CONSOLE_MESSAGE_CHARS: usize = 256;
/// Overflow tag truncation (chars).
pub const MAX_TAG_CHARS: usize = 64;
/// Why a navigation was refused: categories only, never the attempted
/// URL (query strings leak secrets — eng-12a improvement 6).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BlockedReason {
    OffOrigin,
    NonLocal,
    BadScheme,
    Credentials,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PreviewError {
    InvalidAddress(&'static str),
    InvalidId,
    InvalidScope(&'static str),
    InvalidViewport,
    Blocked(BlockedReason),
    ForeignScope,
    NoSession,
    Oversize(usize),
    InspectTimeout,
    InvalidReport(&'static str),
    InvalidPick(&'static str),
    Window(String),
}
impl fmt::Display for PreviewError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidAddress(kind) => write!(f, "invalid preview address: {kind}"),
            Self::InvalidId => write!(f, "invalid preview id"),
            Self::InvalidScope(kind) => write!(f, "invalid preview scope: {kind}"),
            Self::InvalidViewport => write!(f, "invalid preview viewport"),
            Self::Blocked(reason) => write!(f, "preview navigation blocked: {reason:?}"),
            Self::ForeignScope => write!(f, "preview belongs to another owner/project"),
            Self::NoSession => write!(f, "no preview is open"),
            Self::Oversize(bytes) => write!(
                f,
                "inspect report is {bytes} bytes (max {MAX_REPORT_BYTES})"
            ),
            Self::InspectTimeout => write!(f, "preview inspection timed out"),
            Self::InvalidReport(kind) => write!(f, "invalid inspect report: {kind}"),
            Self::InvalidPick(kind) => write!(f, "invalid element pick: {kind}"),
            Self::Window(message) => write!(f, "preview window: {message}"),
        }
    }
}
impl std::error::Error for PreviewError {}
