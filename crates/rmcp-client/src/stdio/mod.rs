//! MCP over stdio: spawn a server process and speak newline-delimited
//! JSON-RPC to it, with the `initialize` / `tools/list` / `tools/call`
//! high-level operations.
//!
//! Split: `transport` (spawn, reader thread, request loop,
//! [`StdioMcpClient`] core) and `client` (high-level operations and their
//! result parsing), with shared wire types in `types`.

pub mod client;
pub mod transport;
pub mod types;

pub use client::{CLIENT_NAME, CLIENT_VERSION, PROTOCOL_VERSION};
pub use transport::{DEFAULT_REQUEST_TIMEOUT, StdioMcpClient};
pub use types::{McpCallResult, McpTool, ServerInfo};
