//! Connection manager: owns the live stdio clients for configured
//! servers and exposes catalog-wide operations (list every tool, call
//! one tool on one server).
//!
//! HTTP-configured servers are rejected with
//! [`McpManagerError::UnsupportedTransport`] — documented, honest
//! behaviour until HTTP execution lands with the host transport wave
//! (see `redchats-rmcp-client::streamable_http`). Connecting never
//! partially replaces existing clients: a failed `connect_stdio` leaves
//! previously established connections untouched and kills any server
//! processes spawned for the failed attempt.

use std::collections::HashMap;

use redchats_rmcp_client::{McpCallResult, McpClientError, StdioMcpClient};
use serde_json::Value;
use thiserror::Error;

use crate::catalog::CatalogTool;
use crate::config::{McpConfig, McpServerConfig, McpTransport};

/// Connection-management failures, with the server named where relevant.
#[derive(Debug, Error)]
pub enum McpManagerError {
    /// Server was configured with the HTTP transport, which is not
    /// executed yet (see module docs).
    #[error("MCP server {name:?} uses the HTTP transport, which is not supported yet")]
    UnsupportedTransport {
        /// The HTTP-configured server that was refused.
        name: String,
    },
    /// Spawn/initialize/handshake for one server failed.
    #[error("MCP server {server:?}: {source}")]
    Client {
        /// Server whose client failed.
        server: String,
        /// Underlying client error.
        #[source]
        source: McpClientError,
    },
    /// `call` targeted a server with no live connection.
    #[error("no live MCP connection for server {name:?}")]
    UnknownServer {
        /// The server that was asked for.
        name: String,
    },
}

impl McpManagerError {
    fn client(server: &str, source: McpClientError) -> Self {
        Self::Client {
            server: server.to_string(),
            source,
        }
    }
}

/// Live MCP connections, keyed by server name.
#[derive(Default)]
pub struct McpManager {
    clients: HashMap<String, StdioMcpClient>,
}

impl McpManager {
    /// A manager with no connections.
    pub fn new() -> Self {
        Self::default()
    }

    /// Connect every stdio server in `config`, running the `initialize`
    /// handshake for each.
    ///
    /// Atomic with respect to existing connections: all servers are
    /// spawned and initialised first; only on complete success are they
    /// installed (replacing same-named connections, whose processes are
    /// killed on drop). Any HTTP entry fails the whole call with
    /// [`McpManagerError::UnsupportedTransport`] before anything spawns.
    pub fn connect_stdio(&mut self, config: &McpConfig) -> Result<(), McpManagerError> {
        for server in &config.servers {
            if matches!(server.transport, McpTransport::Http { .. }) {
                return Err(McpManagerError::UnsupportedTransport {
                    name: server.name.clone(),
                });
            }
        }
        let mut pending: HashMap<String, StdioMcpClient> = HashMap::new();
        for server in &config.servers {
            let client = connect_one(server)?;
            pending.insert(server.name.clone(), client);
        }
        self.clients.extend(pending);
        Ok(())
    }

    /// Connect a single stdio-configured server (replacing any existing
    /// connection under the same name). HTTP configs are refused with
    /// [`McpManagerError::UnsupportedTransport`].
    pub fn connect_server(&mut self, server: &McpServerConfig) -> Result<(), McpManagerError> {
        let client = connect_one(server)?;
        self.clients.insert(server.name.clone(), client);
        Ok(())
    }

    /// Every tool across every connected server, ordered by server name
    /// (server-internal order preserved within each server).
    pub fn list_all_tools(&self) -> Result<Vec<CatalogTool>, McpManagerError> {
        let mut catalog = Vec::new();
        for name in self.server_names() {
            let client = &self.clients[&name];
            let tools = client
                .list_tools()
                .map_err(|source| McpManagerError::client(&name, source))?;
            catalog.extend(
                tools
                    .into_iter()
                    .map(|tool| CatalogTool::from_mcp_tool(name.clone(), tool)),
            );
        }
        Ok(catalog)
    }

    /// Call `tool` on `server`. Tool-level failures come back as
    /// `Ok(McpCallResult { is_error: true, .. })` (see
    /// `redchats-rmcp-client::McpCallResult`).
    pub fn call(
        &self,
        server: &str,
        tool: &str,
        args: Value,
    ) -> Result<McpCallResult, McpManagerError> {
        let client = self
            .clients
            .get(server)
            .ok_or_else(|| McpManagerError::UnknownServer {
                name: server.to_string(),
            })?;
        client
            .call_tool(tool, args)
            .map_err(|source| McpManagerError::client(server, source))
    }

    /// Drop one connection (killing its server process). Returns whether
    /// a connection existed.
    pub fn disconnect(&mut self, server: &str) -> bool {
        self.clients.remove(server).is_some()
    }

    /// Drop every connection. Each client's `Drop` kills and reaps its
    /// server process, so no `npx`-style children survive disconnect.
    pub fn disconnect_all(&mut self) {
        self.clients.clear();
    }

    /// Connected server names, sorted.
    pub fn server_names(&self) -> Vec<String> {
        let mut names: Vec<String> = self.clients.keys().cloned().collect();
        names.sort();
        names
    }

    /// Whether `server` currently has a live connection entry.
    pub fn is_connected(&self, server: &str) -> bool {
        self.clients.contains_key(server)
    }

    /// Number of live connections.
    pub fn len(&self) -> usize {
        self.clients.len()
    }

    /// Whether no server is connected.
    pub fn is_empty(&self) -> bool {
        self.clients.is_empty()
    }
}

fn connect_one(server: &McpServerConfig) -> Result<StdioMcpClient, McpManagerError> {
    let McpTransport::Stdio { command, args, env } = &server.transport else {
        return Err(McpManagerError::UnsupportedTransport {
            name: server.name.clone(),
        });
    };
    let client = StdioMcpClient::spawn(command, args, env)
        .map_err(|source| McpManagerError::client(&server.name, source))?;
    client
        .initialize()
        .map_err(|source| McpManagerError::client(&server.name, source))?;
    Ok(client)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::McpTransport;

    #[test]
    fn http_config_is_refused_before_spawning() {
        let config = McpConfig {
            servers: vec![McpServerConfig {
                name: "remote".to_string(),
                transport: McpTransport::Http {
                    url: "https://example.com/mcp".to_string(),
                    headers: Default::default(),
                },
            }],
        };
        let mut manager = McpManager::new();
        let err = manager.connect_stdio(&config).unwrap_err();
        match err {
            McpManagerError::UnsupportedTransport { name } => assert_eq!(name, "remote"),
            other => panic!("expected UnsupportedTransport, got {other:?}"),
        }
        assert!(manager.is_empty());
    }

    #[test]
    fn call_to_unknown_server_is_typed_error() {
        let manager = McpManager::new();
        let err = manager
            .call("ghost", "tool", serde_json::json!({}))
            .unwrap_err();
        assert!(
            matches!(err, McpManagerError::UnknownServer { .. }),
            "{err:?}"
        );
    }
}
