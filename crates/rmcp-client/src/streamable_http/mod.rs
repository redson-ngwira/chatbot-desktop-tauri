//! Streamable HTTP transport — configuration only, execution later.
//!
//! A remote MCP server is configured as `{"url": "https://…", "headers":
//! {...}}` (Cursor-compatible shape, parsed by `redchats-mcp`). This
//! module validates that configuration honestly and deliberately offers
//! **no** request execution: HTTP transport execution lands with the host
//! transport wave, when this crate grows a real HTTP client behind these
//! validated types. Nothing here performs network I/O.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Validated configuration for a remote (streamable HTTP) MCP server.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HttpTransportConfig {
    /// Server endpoint URL. Must parse with an `http`/`https` scheme and
    /// a non-empty host (see [`Self::validate`]).
    pub url: String,
    /// Static headers to send (e.g. `Authorization`). Values are taken
    /// verbatim from configuration; secret handling is the host's job.
    #[serde(default)]
    pub headers: BTreeMap<String, String>,
}

/// Why an [`HttpTransportConfig`] was rejected. Validation is deliberately
/// dependency-free (no URL crate in this crate): it checks the scheme and
/// authority shape that a future HTTP client would need anyway.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum HttpTransportError {
    /// The URL is empty, malformed, or uses a non-HTTP scheme.
    #[error("invalid MCP HTTP URL {url:?}: {detail}")]
    InvalidUrl {
        /// The offending URL.
        url: String,
        /// What was wrong with it.
        detail: String,
    },
}

impl HttpTransportConfig {
    /// Build and validate a config in one step.
    pub fn new(
        url: impl Into<String>,
        headers: BTreeMap<String, String>,
    ) -> Result<Self, HttpTransportError> {
        let config = Self {
            url: url.into(),
            headers,
        };
        config.validate()?;
        Ok(config)
    }

    /// Check that `url` parses as `http(s)://host[:port][/path…]`.
    ///
    /// HTTP execution is not implemented yet (see module docs); this only
    /// guarantees the stored URL has the shape execution will require.
    pub fn validate(&self) -> Result<(), HttpTransportError> {
        let url = self.url.trim();
        let reject = |detail: &str| HttpTransportError::InvalidUrl {
            url: self.url.clone(),
            detail: detail.to_string(),
        };
        if url.is_empty() {
            return Err(reject("url is empty"));
        }
        if url.chars().any(char::is_whitespace) {
            return Err(reject("url contains whitespace"));
        }
        let (scheme, rest) = url
            .split_once("://")
            .ok_or_else(|| reject("url has no `scheme://` prefix"))?;
        if !scheme.eq_ignore_ascii_case("http") && !scheme.eq_ignore_ascii_case("https") {
            return Err(reject("scheme is not http/https"));
        }
        let authority = rest
            .split(['/', '?', '#'])
            .next()
            .filter(|authority| !authority.is_empty())
            .ok_or_else(|| reject("url has no host"))?;
        // Drop any userinfo (`user:pass@host`); the host follows the last @.
        let host_port = authority.rsplit('@').next().unwrap_or(authority);
        if host_port.is_empty() {
            return Err(reject("url has no host"));
        }
        if let Some(bracketed) = host_port.strip_prefix('[') {
            // IPv6 literal: require a closing bracket with a non-empty host.
            let host = bracketed
                .split(']')
                .next()
                .filter(|host| !host.is_empty())
                .ok_or_else(|| reject("url has an empty IPv6 host"))?;
            let _ = host;
        } else {
            let (host, port) = match host_port.split_once(':') {
                Some((host, port)) => (host, Some(port)),
                None => (host_port, None),
            };
            if host.is_empty() {
                return Err(reject("url has no host"));
            }
            if let Some(port) = port
                && (port.is_empty() || !port.bytes().all(|byte| byte.is_ascii_digit()))
            {
                return Err(reject("url port is not numeric"));
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(url: &str) -> HttpTransportConfig {
        HttpTransportConfig {
            url: url.to_string(),
            headers: BTreeMap::new(),
        }
    }

    #[test]
    fn accepts_http_and_https_urls() {
        for url in [
            "https://example.com/mcp",
            "http://localhost:8080/mcp?token=x",
            "HTTPS://user:pass@[::1]:9000/mcp",
            "https://example.com",
        ] {
            assert!(config(url).validate().is_ok(), "{url}");
        }
    }

    #[test]
    fn rejects_missing_scheme_host_and_bad_port() {
        for url in [
            "",
            "example.com/mcp",
            "ftp://example.com/mcp",
            "https://",
            "https:///mcp",
            "https://example.com:abc/mcp",
            "https://exa mple.com/mcp",
        ] {
            assert!(config(url).validate().is_err(), "{url}");
        }
    }

    #[test]
    fn new_validates_and_stores_headers() {
        let mut headers = BTreeMap::new();
        headers.insert("authorization".to_string(), "Bearer x".to_string());
        let built =
            HttpTransportConfig::new("https://example.com/mcp", headers).expect("valid config");
        assert_eq!(built.headers["authorization"], "Bearer x");
        assert!(
            HttpTransportConfig::new("nope", BTreeMap::new()).is_err(),
            "invalid url rejected at construction"
        );
    }
}
