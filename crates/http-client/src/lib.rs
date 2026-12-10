//! HTTP helpers: a sanitised header collection ([`headers`]) plus pure
//! URL-joining and retry-classification functions.
//!
//! This crate owns no transport: there is no socket, connection pool or
//! request execution here — it only shapes headers, joins URL strings,
//! and answers "is this status / `Retry-After` value retryable?" for
//! whatever client the host drives.

pub mod headers;

pub use headers::{HeaderError, Headers};

/// Join `path` onto `base` with exactly one `/` at the seam.
///
/// Rules (pure string surgery; nothing is parsed or normalised beyond
/// the seam):
///
/// * trailing `/`s are stripped from `base` (never into a trailing
///   `://` scheme separator), and leading `/`s are stripped from
///   `path`;
/// * `path` is **always appended as a relative segment**, even when it
///   looks absolute (`"https://other/x"` becomes
///   `"{base}/https://other/x"`). Callers that want host replacement
///   must do it themselves — this function never replaces the base;
/// * interior `//`, a trailing `/` on `path`, and any `?query` /
///   `#fragment` in `path` are preserved verbatim;
/// * an empty `path` (or one that is all slashes) returns `base`
///   trimmed of trailing slashes; an empty `base` returns `path`
///   without its leading slashes; a `"/"` base keeps its leading slash.
pub fn join_url(base: &str, path: &str) -> String {
    let p = path.trim_start_matches('/');
    let mut b = base;
    while b.ends_with('/') && !b.ends_with("://") {
        b = &b[..b.len() - 1];
    }
    if p.is_empty() {
        if b.is_empty() && base.starts_with('/') {
            return "/".to_owned();
        }
        return b.to_owned();
    }
    if b.is_empty() {
        return if base.starts_with('/') {
            format!("/{p}")
        } else {
            p.to_owned()
        };
    }
    format!("{b}/{p}")
}

/// Whether an HTTP status is worth retrying: `408` (request timeout),
/// `409` (conflict), `425` (too early), `429` (too many requests) and
/// the transient server errors `500`, `502`, `503`, `504`.
pub fn status_retryable(status: u16) -> bool {
    matches!(status, 408 | 409 | 425 | 429 | 500 | 502 | 503 | 504)
}

/// Parse a `Retry-After` *delta-seconds* header value into seconds.
///
/// Surrounding whitespace is tolerated (`" 5 "` parses). The HTTP-date
/// form of `Retry-After` is intentionally unsupported and yields `None`
/// (it would need a clock and a date parser; callers needing it should
/// fall back to their own backoff policy). Empty, negative, fractional,
/// non-numeric and overflowing values also yield `None`.
pub fn parse_retry_after(header: Option<&str>) -> Option<u64> {
    let text = header?.trim();
    if text.is_empty() {
        return None;
    }
    text.parse::<u64>().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn join_url_normalises_the_seam() {
        assert_eq!(
            join_url("https://api.example.com/v1/", "/users"),
            "https://api.example.com/v1/users"
        );
        assert_eq!(
            join_url("https://api.example.com/v1", "users"),
            "https://api.example.com/v1/users"
        );
        assert_eq!(
            join_url("https://api.example.com/v1///", "///users"),
            "https://api.example.com/v1/users"
        );
        assert_eq!(join_url("https://h/api", ""), "https://h/api");
        assert_eq!(join_url("https://h/api/", ""), "https://h/api");
        assert_eq!(join_url("https://h/api", "/"), "https://h/api");
    }

    #[test]
    fn join_url_always_appends_path_relative() {
        // An absolute-looking path never replaces the base host.
        assert_eq!(
            join_url("https://a.example/api", "https://b.example/x"),
            "https://a.example/api/https://b.example/x"
        );
        // Interior slashes, trailing slash and query survive verbatim.
        assert_eq!(
            join_url("https://h/api", "a//b/?q=1&x=2"),
            "https://h/api/a//b/?q=1&x=2"
        );
    }

    #[test]
    fn join_url_empty_base_edges() {
        assert_eq!(join_url("", "users"), "users");
        assert_eq!(join_url("", "/users"), "users");
        assert_eq!(join_url("/", "users"), "/users");
        assert_eq!(join_url("/", ""), "/");
        assert_eq!(join_url("https://h", "users"), "https://h/users");
    }

    #[test]
    fn status_retryable_set() {
        for status in [408u16, 409, 425, 429, 500, 502, 503, 504] {
            assert!(status_retryable(status), "{status} should retry");
        }
        for status in [200u16, 201, 301, 400, 401, 403, 404, 422, 501] {
            assert!(!status_retryable(status), "{status} should not retry");
        }
    }

    #[test]
    fn parse_retry_after_delta_seconds_only() {
        assert_eq!(parse_retry_after(Some("120")), Some(120));
        assert_eq!(parse_retry_after(Some("0")), Some(0));
        assert_eq!(parse_retry_after(Some(" 5 ")), Some(5));
        assert_eq!(parse_retry_after(None), None);
        assert_eq!(parse_retry_after(Some("")), None);
        assert_eq!(parse_retry_after(Some("   ")), None);
        assert_eq!(parse_retry_after(Some("-1")), None);
        assert_eq!(parse_retry_after(Some("1.5")), None);
        assert_eq!(parse_retry_after(Some("soon")), None);
        assert_eq!(
            parse_retry_after(Some("Wed, 21 Oct 2015 07:28:00 GMT")),
            None,
            "HTTP-date form is unsupported by design"
        );
        assert_eq!(parse_retry_after(Some("999999999999999999999999")), None);
    }
}
