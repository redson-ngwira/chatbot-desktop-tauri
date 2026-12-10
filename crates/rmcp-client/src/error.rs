//! Typed errors for the MCP client transports.

use std::time::Duration;

use serde_json::Value;
use thiserror::Error;

/// Every failure a caller of [`crate::StdioMcpClient`] can observe.
///
/// Tool-level failures (`isError: true` in a `tools/call` result) are *not*
/// represented here: they come back as an `Ok(McpCallResult { is_error: true,
/// .. })` so the caller can show the server's content. Only transport,
/// protocol-shape and JSON-RPC-level failures are errors.
#[derive(Debug, Error)]
pub enum McpClientError {
    /// The server process could not be spawned (missing binary, permission…).
    #[error("failed to spawn MCP server {program:?}: {source}")]
    Spawn {
        /// Program that was asked to run, preserved for diagnostics.
        program: String,
        /// Underlying OS spawn failure.
        #[source]
        source: std::io::Error,
    },
    /// A write to (or flush of) the server's stdin failed for a reason other
    /// than the peer going away (that maps to [`Self::ServerClosed`]).
    #[error("MCP I/O error: {0}")]
    Io(#[from] std::io::Error),
    /// The peer sent bytes that are not the expected JSON-RPC/MCP shape.
    #[error("MCP protocol error: {detail}")]
    Protocol {
        /// Human-readable description of the shape violation.
        detail: String,
    },
    /// No response with the request's id arrived within the timeout.
    #[error("MCP request {method:?} timed out after {timeout:?}")]
    Timeout {
        /// Method that was being called.
        method: String,
        /// Timeout that elapsed.
        timeout: Duration,
    },
    /// The server process exited or closed its stdout before answering.
    /// Also returned when writing to its stdin fails with `BrokenPipe`.
    #[error("MCP server closed the connection")]
    ServerClosed,
    /// The server answered with a JSON-RPC `error` object for our request.
    #[error("MCP server returned error {code}: {message}")]
    ServerError {
        /// JSON-RPC error code.
        code: i64,
        /// JSON-RPC error message.
        message: String,
        /// Optional JSON-RPC `data` payload, kept verbatim.
        data: Option<Value>,
    },
}

impl McpClientError {
    pub(crate) fn protocol(detail: impl Into<String>) -> Self {
        Self::Protocol {
            detail: detail.into(),
        }
    }
}
