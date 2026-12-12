//! Gateway round-failure classification helpers.

use serde_json::Value;

use super::super::truncate;

pub(super) fn retryable(status: reqwest::StatusCode) -> bool {
    matches!(status.as_u16(), 429 | 502 | 503)
}

/// Backoff before retry attempt `attempt` (1-based failure count),
/// or `None` when the pre-stream retry budget is spent. The free-tier
/// backend cold-starts for tens of seconds (connection refused /
/// 502 while the instance wakes), so pre-stream failures retry on
/// 1s→2s→4s→8s→15s (~30s total) — safe because no reply byte has
/// been consumed yet. The surrounding cancel select aborts sleeps.
pub(super) fn retry_backoff(attempt: u32) -> Option<std::time::Duration> {
    match attempt {
        1 => Some(std::time::Duration::from_secs(1)),
        2 => Some(std::time::Duration::from_secs(2)),
        3 => Some(std::time::Duration::from_secs(4)),
        4 => Some(std::time::Duration::from_secs(8)),
        5 => Some(std::time::Duration::from_secs(15)),
        _ => None,
    }
}

/// Plain-language transport failure for transcript rows: connect /
/// timeout failures get a human sentence; anything else is the
/// reqwest message with the URL parenthetical stripped (raw
/// `error sending request for url (https://…)` must never persist
/// into a user-visible transcript row).
pub(super) fn friendly_transport_error(error: &reqwest::Error) -> String {
    if error.is_connect() || error.is_timeout() {
        return "could not reach the agent server (check your connection and try again)".to_owned();
    }
    let text = error.to_string();
    match text.find(" for url (") {
        Some(idx) => text[..idx].to_owned(),
        None => text,
    }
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
