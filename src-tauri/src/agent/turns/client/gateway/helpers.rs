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

fn collapse_ws(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// One-line, length-capped error detail for transcript rows. Raw
/// HTTP bodies (provider block/challenge HTML pages with embedded
/// base64 fonts ran to thousands of chars in the 2026-12-12
/// screenshot) must never persist verbatim: JSON error fields pass
/// through capped; HTML pages summarize to their `<title>`; other
/// bodies collapse whitespace and cap.
pub(super) fn error_detail(value: &Value, body: &str) -> String {
    if let Some(detail) = value.get("error").and_then(Value::as_str) {
        return truncate(&collapse_ws(detail), 300);
    }
    let trimmed = body.trim();
    if trimmed.starts_with('<') {
        let title = trimmed
            .split("<title>")
            .nth(1)
            .and_then(|rest| rest.split("</title>").next())
            .map(collapse_ws)
            .filter(|title| !title.is_empty());
        let summary = match title {
            Some(title) => format!("the gateway returned an HTML error page ({title})"),
            None => "the gateway returned an HTML error page".to_owned(),
        };
        return truncate(&summary, 300);
    }
    truncate(&collapse_ws(trimmed), 300)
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
