//! Gateway round-failure classification helpers.

use serde_json::Value;

use super::super::truncate;

pub(super) fn retryable(status: reqwest::StatusCode) -> bool {
    matches!(status.as_u16(), 429 | 502 | 503)
}

pub(super) fn error_detail(value: &Value, body: &str) -> String {
    value
        .get("error")
        .and_then(Value::as_str)
        .map(str::to_owned)
        .unwrap_or_else(|| truncate(body.trim(), 500))
}

/// Why a conversation round failed before any reply was parsed.
pub(super) enum RoundFailure {
    /// HTTP 404/405: engage the honest ephemeral fallback.
    Fallback(u16, String),
    /// Anything else: surface the message as the turn error.
    Fatal(String),
}

impl RoundFailure {
    pub(super) fn from_status(status: reqwest::StatusCode, body: &str, what: &str) -> Self {
        let value: Value = serde_json::from_str(body).unwrap_or(Value::Null);
        let detail = error_detail(&value, body);
        if matches!(status.as_u16(), 404 | 405) {
            Self::Fallback(status.as_u16(), detail)
        } else {
            Self::Fatal(format!(
                "gateway conversation {what} failed: HTTP {status}: {detail}"
            ))
        }
    }
}
