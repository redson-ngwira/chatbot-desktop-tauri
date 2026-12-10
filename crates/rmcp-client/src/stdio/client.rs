//! High-level MCP operations on top of the stdio JSON-RPC transport:
//! `initialize`, `tools/list` and `tools/call`.

use serde_json::{Map, Value, json};

use super::transport::StdioMcpClient;
use super::types::{McpCallResult, McpTool, ServerInfo};
use crate::error::McpClientError;

/// Protocol version offered in `initialize` (2024-11-05, the widely
/// supported MCP revision for stdio servers such as `npx` packages).
pub const PROTOCOL_VERSION: &str = "2024-11-05";
/// `clientInfo.name` sent in `initialize`.
pub const CLIENT_NAME: &str = "redchats";
/// `clientInfo.version` sent in `initialize`.
pub const CLIENT_VERSION: &str = "0.1.0";

impl StdioMcpClient {
    /// Run the MCP handshake: `initialize` request, then the
    /// `notifications/initialized` notification.
    pub fn initialize(&self) -> Result<ServerInfo, McpClientError> {
        let params = json!({
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": {},
            "clientInfo": {
                "name": CLIENT_NAME,
                "version": CLIENT_VERSION,
            },
        });
        let result = self.request("initialize", params)?;
        let info = parse_server_info(&result)?;
        self.notify("notifications/initialized", Value::Null)?;
        Ok(info)
    }

    /// `tools/list`: every tool the server advertises, in server order.
    ///
    /// A result that is not an object with a `tools` array, or a tool
    /// entry without a non-empty string `name`, is a loud
    /// [`McpClientError::Protocol`] — silently dropping tools would hide
    /// a broken server behind a mysteriously short catalog. Optional
    /// fields (`description`, `inputSchema`) are tolerated when missing.
    pub fn list_tools(&self) -> Result<Vec<McpTool>, McpClientError> {
        let result = self.request("tools/list", json!({}))?;
        parse_tools(&result)
    }

    /// `tools/call` for one tool.
    ///
    /// A tool-level failure (`isError: true`) returns
    /// `Ok(McpCallResult { is_error: true, content })` — see the decision
    /// documented on [`McpCallResult`]. Transport/protocol failures and
    /// JSON-RPC errors are `Err`.
    pub fn call_tool(&self, name: &str, args: Value) -> Result<McpCallResult, McpClientError> {
        let result = self.request(
            "tools/call",
            json!({
                "name": name,
                "arguments": args,
            }),
        )?;
        parse_call_result(&result)
    }
}

fn parse_server_info(result: &Value) -> Result<ServerInfo, McpClientError> {
    let object = result
        .as_object()
        .ok_or_else(|| McpClientError::protocol("`initialize` result is not a JSON object"))?;
    Ok(ServerInfo {
        name: object
            .get("serverInfo")
            .and_then(Value::as_object)
            .and_then(|info| info.get("name"))
            .and_then(Value::as_str)
            .map(str::to_string),
        protocol_version: object
            .get("protocolVersion")
            .and_then(Value::as_str)
            .map(str::to_string),
        capabilities: object.get("capabilities").cloned().unwrap_or(Value::Null),
        raw: result.clone(),
    })
}

fn parse_tools(result: &Value) -> Result<Vec<McpTool>, McpClientError> {
    let object = result
        .as_object()
        .ok_or_else(|| McpClientError::protocol("`tools/list` result is not a JSON object"))?;
    let tools = object
        .get("tools")
        .and_then(Value::as_array)
        .ok_or_else(|| McpClientError::protocol("`tools/list` result has no `tools` array"))?;
    tools.iter().enumerate().map(parse_tool).collect()
}

fn parse_tool((index, entry): (usize, &Value)) -> Result<McpTool, McpClientError> {
    let object = entry.as_object().ok_or_else(|| {
        McpClientError::protocol(format!("`tools/list` entry {index} is not a JSON object"))
    })?;
    let name = object
        .get("name")
        .and_then(Value::as_str)
        .filter(|name| !name.is_empty())
        .ok_or_else(|| {
            McpClientError::protocol(format!("`tools/list` entry {index} has no usable `name`"))
        })?;
    Ok(McpTool {
        name: name.to_string(),
        description: object
            .get("description")
            .and_then(Value::as_str)
            .map(str::to_string),
        input_schema: object
            .get("inputSchema")
            .cloned()
            .unwrap_or_else(|| Value::Object(Map::new())),
    })
}

fn parse_call_result(result: &Value) -> Result<McpCallResult, McpClientError> {
    let object = result
        .as_object()
        .ok_or_else(|| McpClientError::protocol("`tools/call` result is not a JSON object"))?;
    let is_error = match object.get("isError") {
        None | Some(Value::Null) => false,
        Some(Value::Bool(flag)) => *flag,
        Some(other) => {
            return Err(McpClientError::protocol(format!(
                "`tools/call` result `isError` is not a boolean: {other}"
            )));
        }
    };
    Ok(McpCallResult {
        content: object.get("content").cloned().unwrap_or(Value::Null),
        is_error,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_tools_tolerates_missing_optional_fields() {
        let tools = parse_tools(&json!({
            "tools": [
                {"name": "echo", "description": "Echo", "inputSchema": {"type": "object"}},
                {"name": "bare"}
            ]
        }))
        .expect("parse");
        assert_eq!(tools.len(), 2);
        assert_eq!(tools[0].description.as_deref(), Some("Echo"));
        assert_eq!(tools[0].input_schema, json!({"type": "object"}));
        assert_eq!(tools[1].description, None);
        assert_eq!(tools[1].input_schema, json!({}));
    }

    #[test]
    fn parse_tools_missing_name_is_loud_protocol_error() {
        let err = parse_tools(&json!({"tools": [{"description": "nameless"}]})).unwrap_err();
        assert!(matches!(err, McpClientError::Protocol { .. }), "{err:?}");
    }

    #[test]
    fn parse_tools_without_tools_array_is_protocol_error() {
        let err = parse_tools(&json!({"unexpected": true})).unwrap_err();
        assert!(matches!(err, McpClientError::Protocol { .. }), "{err:?}");
    }

    #[test]
    fn parse_call_result_reads_is_error_and_content() {
        let failed = parse_call_result(&json!({
            "content": [{"type": "text", "text": "boom"}],
            "isError": true
        }))
        .expect("parse");
        assert!(failed.is_error);
        assert_eq!(failed.content[0]["text"], "boom");

        let bare = parse_call_result(&json!({})).expect("parse");
        assert!(!bare.is_error);
        assert_eq!(bare.content, Value::Null);
    }

    #[test]
    fn parse_server_info_extracts_name_and_protocol() {
        let info = parse_server_info(&json!({
            "protocolVersion": "2024-11-05",
            "capabilities": {"tools": {}},
            "serverInfo": {"name": "fake", "version": "9"}
        }))
        .expect("parse");
        assert_eq!(info.name.as_deref(), Some("fake"));
        assert_eq!(info.protocol_version.as_deref(), Some("2024-11-05"));
        assert_eq!(info.capabilities, json!({"tools": {}}));
    }
}
