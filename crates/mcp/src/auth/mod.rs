//! Auth helpers for MCP server configuration.
//!
//! The only credential material MCP config carries today is static HTTP
//! headers (e.g. `Authorization: Bearer …`) on remote servers. This
//! module extracts exactly those — nothing more. Stdio servers have no
//! headers; their `env` values are secrets for the child process and
//! are deliberately *not* surfaced here as headers.

use crate::config::{McpServerConfig, McpTransport};

/// Headers to send to this server, in header-name order.
///
/// Returns the configured headers for HTTP servers and an empty list for
/// stdio servers. Used by the future HTTP transport to build requests
/// scoped to exactly one server's credentials.
pub fn scoped_headers(config: &McpServerConfig) -> Vec<(String, String)> {
    match &config.transport {
        McpTransport::Http { headers, .. } => headers
            .iter()
            .map(|(name, value)| (name.clone(), value.clone()))
            .collect(),
        McpTransport::Stdio { .. } => Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    #[test]
    fn http_headers_are_scoped_in_name_order() {
        let config = McpServerConfig {
            name: "remote".to_string(),
            transport: McpTransport::Http {
                url: "https://example.com/mcp".to_string(),
                headers: BTreeMap::from([
                    ("X-Trace".to_string(), "1".to_string()),
                    ("Authorization".to_string(), "Bearer t".to_string()),
                ]),
            },
        };
        assert_eq!(
            scoped_headers(&config),
            vec![
                ("Authorization".to_string(), "Bearer t".to_string()),
                ("X-Trace".to_string(), "1".to_string()),
            ]
        );
    }

    #[test]
    fn stdio_env_is_never_exposed_as_headers() {
        let config = McpServerConfig {
            name: "local".to_string(),
            transport: McpTransport::Stdio {
                command: "npx".to_string(),
                args: Vec::new(),
                env: BTreeMap::from([("API_KEY".to_string(), "secret".to_string())]),
            },
        };
        assert!(scoped_headers(&config).is_empty());
    }
}
