//! E1 classifier: reqwest outcomes -> the single-source lowercase code
//! union (2026-12-06 decision note, errors spec E1). Classified from
//! reqwest error kinds/status -- never by parsing strings downstream;
//! display text is composed in TS from `code`. `willRetry` is a TS-side
//! verdict only (X-04), never a wire field. The D-LOCAL codes
//! (`local-unreachable` etc.) are rejected/absent under D-LOCAL=B.
//! Status/sandbox/capability rows are the taxonomy half TS mirrors
//! from the Status event; the proxy does not emit them (see proxy.rs).
#![allow(dead_code)]

use std::time::{Duration, SystemTime};

/// Hard cap on the wire `message` field (E1/E8): 2 KiB.
pub(crate) const MESSAGE_CAP_BYTES: usize = 2048;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum ErrorCode {
    Connect,
    Timeout,
    HttpStatus,
    StreamInterrupted,
    Cancelled,
    AuthDenied,
    Sandbox,
    CapabilityDenied,
    ColdStartHtml,
    Unknown,
}

impl ErrorCode {
    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::Connect => "connect",
            Self::Timeout => "timeout",
            Self::HttpStatus => "http-status",
            Self::StreamInterrupted => "stream-interrupted",
            Self::Cancelled => "cancelled",
            Self::AuthDenied => "auth-denied",
            Self::Sandbox => "sandbox",
            Self::CapabilityDenied => "capability-denied",
            Self::ColdStartHtml => "cold-start-html",
            Self::Unknown => "unknown",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Phase {
    Connect,
    Status,
    Stream,
}

impl Phase {
    pub(crate) const fn as_str(self) -> &'static str {
        match self {
            Self::Connect => "connect",
            Self::Status => "status",
            Self::Stream => "stream",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct ClassifiedError {
    pub(crate) code: ErrorCode,
    pub(crate) phase: Phase,
    pub(crate) status: Option<u16>,
    pub(crate) retry_after_ms: Option<u64>,
}

impl ClassifiedError {
    fn new(code: ErrorCode, phase: Phase) -> Self {
        Self {
            code,
            phase,
            status: None,
            retry_after_ms: None,
        }
    }
}

/// Truncate to at most [`MESSAGE_CAP_BYTES`] bytes on a char boundary.
pub(crate) fn cap_message(message: String) -> String {
    if message.len() <= MESSAGE_CAP_BYTES {
        return message;
    }
    let mut end = MESSAGE_CAP_BYTES;
    while !message.is_char_boundary(end) {
        end -= 1;
    }
    message[..end].to_string()
}

/// Pure send core over reqwest kind flags (unit-testable without
/// fabricating a `reqwest::Error`).
pub(crate) fn from_send_flags(
    is_timeout: bool,
    is_connect: bool,
    cancelled: bool,
) -> ClassifiedError {
    let code = if cancelled {
        ErrorCode::Cancelled
    } else if is_timeout {
        ErrorCode::Timeout
    } else if is_connect {
        ErrorCode::Connect
    } else {
        ErrorCode::Unknown
    };
    ClassifiedError::new(code, Phase::Connect)
}

/// Pure stream-phase core (see [`from_send_flags`]).
pub(crate) fn from_stream_flags(is_timeout: bool, cancelled: bool) -> ClassifiedError {
    let code = if cancelled {
        ErrorCode::Cancelled
    } else if is_timeout {
        ErrorCode::Timeout
    } else {
        ErrorCode::StreamInterrupted
    };
    ClassifiedError::new(code, Phase::Stream)
}

/// Classify a `request.send()` failure (connect phase).
pub(crate) fn from_reqwest_send(error: &reqwest::Error, cancelled: bool) -> ClassifiedError {
    from_send_flags(error.is_timeout(), error.is_connect(), cancelled)
}

/// Classify a mid-stream chunk failure (stream phase).
pub(crate) fn from_reqwest_stream(error: &reqwest::Error, cancelled: bool) -> ClassifiedError {
    from_stream_flags(error.is_timeout(), cancelled)
}

/// Sandbox unavailable/fail-closed (feeds enforcement reporting); the
/// account proxy never emits it, but the one taxonomy carries the code.
pub(crate) fn sandbox_unavailable() -> ClassifiedError {
    ClassifiedError::new(ErrorCode::Sandbox, Phase::Connect)
}

/// Tauri ACL / invoke denial before any byte moved (capability-denied).
pub(crate) fn capability_denied() -> ClassifiedError {
    ClassifiedError::new(ErrorCode::CapabilityDenied, Phase::Connect)
}

/// Parse `Retry-After` (delta-seconds or HTTP-date) to ms relative to
/// `now`; unparseable/absent yields `None` (absence handled, presence bonus).
pub(crate) fn parse_retry_after(value: &str, now: SystemTime) -> Option<u64> {
    let value = value.trim();
    if let Ok(seconds) = value.parse::<u64>() {
        return Some(seconds.saturating_mul(1000));
    }
    let when = httpdate::parse_http_date(value).ok()?;
    Some(
        when.duration_since(now)
            .unwrap_or(Duration::ZERO)
            .as_millis()
            .min(u64::MAX as u128) as u64,
    )
}

/// Classify an HTTP status (status phase); `None` when not a failure.
/// A 200 with an HTML wake-up page is `cold-start-html` (TS gates that
/// row to the GraphQL path, as before).
pub(crate) fn from_status(
    status: u16,
    content_type: Option<&str>,
    retry_after: Option<&str>,
    now: SystemTime,
) -> Option<ClassifiedError> {
    let code = if matches!(status, 401 | 403) {
        ErrorCode::AuthDenied
    } else if status == 200
        && content_type
            .map(|value| value.to_ascii_lowercase().contains("text/html"))
            .unwrap_or(false)
    {
        ErrorCode::ColdStartHtml
    } else if (400..=599).contains(&status) {
        ErrorCode::HttpStatus
    } else {
        return None;
    };
    let mut classified = ClassifiedError::new(code, Phase::Status);
    classified.status = Some(status);
    classified.retry_after_ms = retry_after.and_then(|value| parse_retry_after(value, now));
    Some(classified)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn now() -> SystemTime {
        SystemTime::UNIX_EPOCH + Duration::from_secs(1_700_000_000)
    }

    #[test]
    fn send_and_stream_tables() {
        // (is_timeout, is_connect, cancelled) -> code, phase
        for (timeout, connect, cancelled, code) in [
            (false, true, false, ErrorCode::Connect),
            (true, true, false, ErrorCode::Timeout),
            (false, false, true, ErrorCode::Cancelled),
            (true, true, true, ErrorCode::Cancelled), // abort wins the race
            (false, false, false, ErrorCode::Unknown),
        ] {
            let classified = from_send_flags(timeout, connect, cancelled);
            assert_eq!((classified.code, classified.phase), (code, Phase::Connect));
        }
        for (timeout, cancelled, code) in [
            (false, false, ErrorCode::StreamInterrupted),
            (true, false, ErrorCode::Timeout),
            (true, true, ErrorCode::Cancelled),
        ] {
            let classified = from_stream_flags(timeout, cancelled);
            assert_eq!((classified.code, classified.phase), (code, Phase::Stream));
        }
    }

    #[test]
    fn status_table_covers_auth_http_and_cold_start() {
        for (status, code) in [
            (401, ErrorCode::AuthDenied),
            (403, ErrorCode::AuthDenied),
            (404, ErrorCode::HttpStatus),
            (408, ErrorCode::HttpStatus),
            (429, ErrorCode::HttpStatus),
            (500, ErrorCode::HttpStatus),
            (503, ErrorCode::HttpStatus),
        ] {
            let classified = from_status(status, Some("application/json"), None, now()).unwrap();
            assert_eq!(
                (classified.code, classified.phase, classified.status),
                (code, Phase::Status, Some(status)),
                "{status}"
            );
        }
        let cold = from_status(200, Some("text/html; charset=utf-8"), None, now()).unwrap();
        assert_eq!(
            (cold.code, cold.status),
            (ErrorCode::ColdStartHtml, Some(200))
        );
        for (status, type_) in [(200, "application/json"), (204, ""), (302, "")] {
            assert!(
                from_status(status, Some(type_), None, now()).is_none(),
                "{status}"
            );
        }
        let directed = from_status(429, None, Some("7"), now()).unwrap();
        assert_eq!(directed.retry_after_ms, Some(7000));
        assert_eq!(
            from_status(503, None, None, now()).unwrap().retry_after_ms,
            None
        );
    }

    #[test]
    fn code_union_is_exactly_the_e1_set() {
        let codes: Vec<&str> = [
            ErrorCode::Connect,
            ErrorCode::Timeout,
            ErrorCode::HttpStatus,
            ErrorCode::StreamInterrupted,
            ErrorCode::Cancelled,
            ErrorCode::AuthDenied,
            ErrorCode::Sandbox,
            ErrorCode::CapabilityDenied,
            ErrorCode::ColdStartHtml,
            ErrorCode::Unknown,
        ]
        .iter()
        .map(|code| code.as_str())
        .collect();
        assert_eq!(
            codes,
            [
                "connect",
                "timeout",
                "http-status",
                "stream-interrupted",
                "cancelled",
                "auth-denied",
                "sandbox",
                "capability-denied",
                "cold-start-html",
                "unknown",
            ]
        );
        // D-LOCAL codes are rejected/absent and must never reappear.
        for local in [
            "local-unreachable",
            "local-model-missing",
            "local-capability-unsupported",
        ] {
            assert!(!codes.contains(&local), "{local}");
        }
        assert_eq!(sandbox_unavailable().code.as_str(), "sandbox");
        assert_eq!(capability_denied().code.as_str(), "capability-denied");
    }

    #[test]
    fn retry_after_parses_seconds_and_http_date() {
        assert_eq!(parse_retry_after("30", now()), Some(30_000));
        assert_eq!(parse_retry_after(" 5 ", now()), Some(5000));
        assert_eq!(parse_retry_after("0", now()), Some(0));
        assert_eq!(parse_retry_after("soon", now()), None);
        assert_eq!(parse_retry_after("-1", now()), None);
        // 1_700_000_000 = Tue, 14 Nov 2023 22:13:20 GMT; +12s and -1s (clamped).
        assert_eq!(
            parse_retry_after("Tue, 14 Nov 2023 22:13:32 GMT", now()),
            Some(12_000)
        );
        assert_eq!(
            parse_retry_after("Tue, 14 Nov 2023 22:13:19 GMT", now()),
            Some(0)
        );
    }

    #[test]
    fn message_cap_is_2kib_and_char_boundary_safe() {
        let exact = "a".repeat(MESSAGE_CAP_BYTES);
        assert_eq!(cap_message(exact.clone()), exact);
        assert_eq!(
            cap_message("a".repeat(MESSAGE_CAP_BYTES + 500)).len(),
            MESSAGE_CAP_BYTES
        );
        let wide = cap_message("\u{20ac}".repeat(1000));
        assert!(wide.len() <= MESSAGE_CAP_BYTES && wide.len().is_multiple_of(3));
        assert!(wide.chars().all(|c| c == '\u{20ac}'));
        assert_eq!(cap_message(String::new()), "");
    }
}
