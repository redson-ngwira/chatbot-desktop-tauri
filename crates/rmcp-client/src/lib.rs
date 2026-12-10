//! MCP client transports.
//!
//! * [`stdio`] — a real stdio JSON-RPC client (newline-delimited JSON) for
//!   local MCP servers spawned as subprocesses.
//! * [`streamable_http`] — validated remote-server configuration. HTTP
//!   execution is intentionally not implemented here yet; see that
//!   module's docs.

pub mod error;
pub mod stdio;
pub mod streamable_http;

pub use error::McpClientError;
pub use stdio::{McpCallResult, McpTool, ServerInfo, StdioMcpClient};
