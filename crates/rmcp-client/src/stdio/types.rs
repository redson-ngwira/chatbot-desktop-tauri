//! Wire-result types for the stdio transport's high-level calls.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// What the server reported about itself in the `initialize` result.
///
/// `name` / `protocol_version` are the fields callers normally need; the
/// rest of the result is preserved verbatim in `raw` so forward-compatible
/// fields (`instructions`, `title`, future capabilities) are not lost.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ServerInfo {
    /// `serverInfo.name`, when the server sent one.
    #[serde(default)]
    pub name: Option<String>,
    /// `protocolVersion` the server negotiated/echoed.
    #[serde(default, rename = "protocolVersion")]
    pub protocol_version: Option<String>,
    /// `capabilities` object from the result, or `null` when absent.
    #[serde(default)]
    pub capabilities: Value,
    /// The complete `initialize` result, verbatim.
    #[serde(default)]
    pub raw: Value,
}

/// One entry of a `tools/list` result.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct McpTool {
    /// Tool name. MCP requires this; entries without a usable name are a
    /// loud [`crate::McpClientError::Protocol`] error, never silently
    /// skipped (see `list_tools`).
    pub name: String,
    /// `description`, when the server sent a string one.
    #[serde(default)]
    pub description: Option<String>,
    /// `inputSchema` verbatim, or an empty JSON object when the server
    /// omitted it (the MCP default schema).
    #[serde(default)]
    pub input_schema: Value,
}

/// Typed result of a `tools/call` request.
///
/// Decision (documented at the call site): a tool reporting
/// `isError: true` is *not* an `Err`. It returns `Ok` with
/// `is_error == true` and the server's `content`, because tool errors are
/// expected, user-visible outcomes — the caller typically renders
/// `content` — whereas `Err` is reserved for transport/protocol failures
/// and JSON-RPC-level errors.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct McpCallResult {
    /// `content` from the result, or `null` when the server sent none.
    #[serde(default)]
    pub content: Value,
    /// `isError` from the result; `false` when absent.
    #[serde(default, rename = "isError")]
    pub is_error: bool,
}
