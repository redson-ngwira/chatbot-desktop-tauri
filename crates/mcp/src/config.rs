//! MCP server configuration in the Cursor-compatible JSON shape:
//!
//! ```json
//! {"mcpServers": {
//!   "local":  {"command": "npx", "args": ["-y", "pkg"], "env": {"K": "V"}},
//!   "remote": {"url": "https://example.com/mcp", "headers": {"Authorization": "Bearer …"}}
//! }}
//! ```
//!
//! A server entry with a non-empty `url` is remote (HTTP); otherwise a
//! non-empty `command` makes it a local stdio server. An entry with
//! neither is a typed error naming the server. Unknown fields are
//! ignored everywhere, so configs written for other MCP clients keep
//! working. [`merge_configs`] layers an overlay (project config) over a
//! base (global config) with the overlay winning per server name.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use thiserror::Error;

/// All configured MCP servers, sorted by name.
///
/// Parsing produces sorted output, and [`merge_configs`] guarantees it,
/// so callers iterating `servers` get deterministic order.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct McpConfig {
    /// Servers in name order.
    #[serde(default)]
    pub servers: Vec<McpServerConfig>,
}

/// One named MCP server.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct McpServerConfig {
    /// Server name (the key under `mcpServers`).
    pub name: String,
    /// How to reach it.
    pub transport: McpTransport,
}

/// Reachability of one MCP server.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum McpTransport {
    /// Local subprocess spoken to over stdio.
    Stdio {
        /// Program to spawn (e.g. `npx`).
        command: String,
        /// Arguments for `command`.
        #[serde(default)]
        args: Vec<String>,
        /// Extra environment for the child, layered over the inherited
        /// environment. Values here are often secrets; they must never
        /// be logged or exposed to a webview.
        #[serde(default)]
        env: BTreeMap<String, String>,
    },
    /// Remote streamable-HTTP server. Execution of this transport lands
    /// with the host transport wave; `redchats-rmcp-client` validates the
    /// shape today, and connection management reports it as unsupported.
    Http {
        /// Endpoint URL.
        url: String,
        /// Static request headers.
        #[serde(default)]
        headers: BTreeMap<String, String>,
    },
}

/// Configuration parse failures. Every variant that concerns one server
/// names that server, so a broken entry in a large config is findable.
#[derive(Debug, Error)]
pub enum McpConfigError {
    /// Input was not valid JSON at all.
    #[error("invalid MCP config JSON: {0}")]
    Json(#[from] serde_json::Error),
    /// Root (or `mcpServers`) had the wrong JSON shape.
    #[error("invalid MCP config: {detail}")]
    Invalid { detail: String },
    /// A server entry had neither `command` nor `url`.
    #[error("MCP server {name:?} has neither `command` (stdio) nor `url` (HTTP)")]
    MissingTransport {
        /// The offending server name.
        name: String,
    },
    /// A field of one server entry had the wrong type/shape.
    #[error("MCP server {name:?}: {detail}")]
    InvalidServer {
        /// The offending server name.
        name: String,
        /// What was wrong.
        detail: String,
    },
}

impl McpConfig {
    /// Parse the Cursor-compatible `{"mcpServers": {…}}` shape.
    /// A missing `mcpServers` object means "no servers", not an error.
    pub fn from_json_str(input: &str) -> Result<Self, McpConfigError> {
        let value: Value = serde_json::from_str(input)?;
        Self::from_value(&value)
    }

    /// Parse an already-decoded config value. Output is sorted by name.
    pub fn from_value(value: &Value) -> Result<Self, McpConfigError> {
        let root = value.as_object().ok_or_else(|| McpConfigError::Invalid {
            detail: "root is not a JSON object".to_string(),
        })?;
        let Some(raw_servers) = root.get("mcpServers") else {
            return Ok(Self::default());
        };
        let raw_servers = raw_servers
            .as_object()
            .ok_or_else(|| McpConfigError::Invalid {
                detail: "`mcpServers` is not a JSON object".to_string(),
            })?;
        // BTreeMap keeps the output sorted by server name deterministically.
        let mut servers: BTreeMap<String, McpServerConfig> = BTreeMap::new();
        for (name, entry) in raw_servers {
            let config = parse_server(name, entry)?;
            servers.insert(name.clone(), config);
        }
        Ok(Self {
            servers: servers.into_values().collect(),
        })
    }

    /// The named server, if configured.
    pub fn get(&self, name: &str) -> Option<&McpServerConfig> {
        self.servers.iter().find(|server| server.name == name)
    }
}

/// Layer `overlay` (project config) over `base` (global config).
///
/// The overlay wins per server name — replacement is whole-entry, not a
/// field-by-field deep merge, so a project entry cannot accidentally
/// inherit a global entry's env/headers. Output is sorted by name.
pub fn merge_configs(base: McpConfig, overlay: McpConfig) -> McpConfig {
    let mut by_name: BTreeMap<String, McpServerConfig> = BTreeMap::new();
    for server in base.servers {
        by_name.insert(server.name.clone(), server);
    }
    for server in overlay.servers {
        by_name.insert(server.name.clone(), server);
    }
    McpConfig {
        servers: by_name.into_values().collect(),
    }
}

fn parse_server(name: &str, entry: &Value) -> Result<McpServerConfig, McpConfigError> {
    let invalid = |detail: String| McpConfigError::InvalidServer {
        name: name.to_string(),
        detail,
    };
    let object = entry
        .as_object()
        .ok_or_else(|| invalid("server entry is not a JSON object".to_string()))?;

    // Remote wins when both are present: a `url` entry is by definition
    // not a subprocess the stdio transport could spawn.
    if let Some(url) = object.get("url") {
        let url = url
            .as_str()
            .filter(|url| !url.is_empty())
            .ok_or_else(|| invalid("`url` is not a non-empty string".to_string()))?;
        let headers = string_map(object.get("headers"), name, "headers")?;
        return Ok(McpServerConfig {
            name: name.to_string(),
            transport: McpTransport::Http {
                url: url.to_string(),
                headers,
            },
        });
    }

    if let Some(command) = object.get("command") {
        let command = command
            .as_str()
            .filter(|command| !command.is_empty())
            .ok_or_else(|| invalid("`command` is not a non-empty string".to_string()))?;
        let args = string_list(object.get("args"), name)?;
        let env = string_map(object.get("env"), name, "env")?;
        return Ok(McpServerConfig {
            name: name.to_string(),
            transport: McpTransport::Stdio {
                command: command.to_string(),
                args,
                env,
            },
        });
    }

    Err(McpConfigError::MissingTransport {
        name: name.to_string(),
    })
}

/// Optional `args`: absent means none; present must be an array of strings.
fn string_list(field: Option<&Value>, name: &str) -> Result<Vec<String>, McpConfigError> {
    let invalid = |detail: String| McpConfigError::InvalidServer {
        name: name.to_string(),
        detail,
    };
    match field {
        None | Some(Value::Null) => Ok(Vec::new()),
        Some(Value::Array(items)) => items
            .iter()
            .map(|item| {
                item.as_str()
                    .map(str::to_string)
                    .ok_or_else(|| invalid("`args` entries must all be strings".to_string()))
            })
            .collect(),
        Some(_) => Err(invalid("`args` is not an array".to_string())),
    }
}

/// Optional string→string map (`env` / `headers`): absent means empty;
/// present must be an object whose values are all strings. Non-string
/// values are a loud error rather than a silent coercion, because env and
/// header values are typically secrets whose shape must not be guessed.
fn string_map(
    field: Option<&Value>,
    name: &str,
    field_name: &str,
) -> Result<BTreeMap<String, String>, McpConfigError> {
    let invalid = |detail: String| McpConfigError::InvalidServer {
        name: name.to_string(),
        detail,
    };
    match field {
        None | Some(Value::Null) => Ok(BTreeMap::new()),
        Some(Value::Object(map)) => {
            let mut out = BTreeMap::new();
            for (key, value) in map {
                let value = value.as_str().ok_or_else(|| {
                    invalid(format!("`{field_name}` value for {key:?} is not a string"))
                })?;
                out.insert(key.clone(), value.to_string());
            }
            Ok(out)
        }
        Some(_) => Err(invalid(format!("`{field_name}` is not an object"))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const SAMPLE: &str = r#"{
        "mcpServers": {
            "remote": {
                "url": "https://example.com/mcp",
                "headers": {"Authorization": "Bearer token"},
                "unknownFutureField": true
            },
            "local": {
                "command": "npx",
                "args": ["-y", "some-server"],
                "env": {"API_KEY": "secret"}
            }
        },
        "unrelatedRootField": 42
    }"#;

    #[test]
    fn parses_stdio_and_http_servers_sorted_by_name() {
        let config = McpConfig::from_json_str(SAMPLE).expect("parse");
        assert_eq!(config.servers.len(), 2);

        let local = config.get("local").expect("local present");
        assert_eq!(local.name, "local");
        match &local.transport {
            McpTransport::Stdio { command, args, env } => {
                assert_eq!(command, "npx");
                assert_eq!(args, &vec!["-y".to_string(), "some-server".to_string()]);
                assert_eq!(env["API_KEY"], "secret");
            }
            other => panic!("expected stdio, got {other:?}"),
        }

        let remote = config.get("remote").expect("remote present");
        match &remote.transport {
            McpTransport::Http { url, headers } => {
                assert_eq!(url, "https://example.com/mcp");
                assert_eq!(headers["Authorization"], "Bearer token");
            }
            other => panic!("expected http, got {other:?}"),
        }
    }

    #[test]
    fn missing_mcp_servers_means_empty_config() {
        let config = McpConfig::from_json_str("{}").expect("parse");
        assert!(config.servers.is_empty());
    }

    #[test]
    fn server_without_command_or_url_names_the_server() {
        let err = McpConfig::from_json_str(r#"{"mcpServers":{"broken":{"args":[]}}}"#).unwrap_err();
        match err {
            McpConfigError::MissingTransport { name } => assert_eq!(name, "broken"),
            other => panic!("expected MissingTransport, got {other:?}"),
        }
    }

    #[test]
    fn non_string_env_value_is_loud_error() {
        let err = McpConfig::from_value(&json!({
            "mcpServers": {"s": {"command": "x", "env": {"N": 3}}}
        }))
        .unwrap_err();
        match err {
            McpConfigError::InvalidServer { name, detail } => {
                assert_eq!(name, "s");
                assert!(detail.contains("env"), "{detail}");
            }
            other => panic!("expected InvalidServer, got {other:?}"),
        }
    }

    #[test]
    fn merge_overlay_wins_per_name_and_output_is_sorted() {
        let base = McpConfig::from_json_str(
            r#"{"mcpServers":{"b":{"command":"old-b"},"a":{"command":"a"}}}"#,
        )
        .expect("base");
        let overlay = McpConfig::from_json_str(
            r#"{"mcpServers":{"b":{"command":"new-b"},"c":{"url":"https://example.com"}}}"#,
        )
        .expect("overlay");
        let merged = merge_configs(base, overlay);
        let names: Vec<&str> = merged.servers.iter().map(|s| s.name.as_str()).collect();
        assert_eq!(names, vec!["a", "b", "c"]);
        match &merged.get("b").expect("b").transport {
            McpTransport::Stdio { command, .. } => assert_eq!(command, "new-b"),
            other => panic!("expected stdio, got {other:?}"),
        }
    }

    #[test]
    fn url_takes_precedence_over_command_when_both_present() {
        let config = McpConfig::from_json_str(
            r#"{"mcpServers":{"s":{"command":"x","url":"https://e.example"}}}"#,
        )
        .expect("parse");
        assert!(matches!(
            config.servers[0].transport,
            McpTransport::Http { .. }
        ));
    }
}
