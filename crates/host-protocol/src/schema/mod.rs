//! schema — the NDJSON JSON-RPC envelope carried over a host transport.
//!
//! One request/response pair per line. [`RpcRequest::params`] defaults
//! to [`serde_json::Value::Null`] when the field is absent, so
//! parameterless methods (`ping`, `thread/list`, `shutdown`) may omit
//! it. Response `result`/`error` are skipped when `None`, so a success
//! line carries no `error` key and a failure line carries no `result`.

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// `ping` — liveness/version probe.
pub const METHOD_PING: &str = "ping";
/// `thread/list` — all threads, newest-first.
pub const METHOD_THREAD_LIST: &str = "thread/list";
/// `thread/create` — create a thread from an optional `title` param.
pub const METHOD_THREAD_CREATE: &str = "thread/create";
/// `thread/messages` — messages of the thread named by `threadId`.
pub const METHOD_THREAD_MESSAGES: &str = "thread/messages";
/// `shutdown` — polite stop after the response is sent.
pub const METHOD_SHUTDOWN: &str = "shutdown";

/// JSON-RPC parse failure (the server could not read the request line).
pub const ERROR_PARSE_ERROR: i64 = -32700;
/// JSON-RPC invalid request envelope.
pub const ERROR_INVALID_REQUEST: i64 = -32600;
/// JSON-RPC method not found.
pub const ERROR_METHOD_NOT_FOUND: i64 = -32601;
/// JSON-RPC invalid params (e.g. a missing required param).
pub const ERROR_INVALID_PARAMS: i64 = -32602;
/// Server error: the named thread does not exist.
pub const ERROR_THREAD_NOT_FOUND: i64 = -32004;

/// One JSON-RPC request, carried on a single NDJSON line.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RpcRequest {
    pub id: String,
    pub method: String,
    #[serde(default)]
    pub params: Value,
}

impl RpcRequest {
    pub fn new(id: impl Into<String>, method: impl Into<String>, params: Value) -> Self {
        Self {
            id: id.into(),
            method: method.into(),
            params,
        }
    }

    /// This request as one JSON line (no trailing newline).
    pub fn to_line(&self) -> String {
        serde_json::to_string(self).expect("RpcRequest serialization cannot fail")
    }
}

/// The `code`/`message` pair of a JSON-RPC error object.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RpcError {
    pub code: i64,
    pub message: String,
}

impl RpcError {
    pub fn new(code: i64, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

impl std::fmt::Display for RpcError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "rpc error {}: {}", self.code, self.message)
    }
}

impl std::error::Error for RpcError {}

/// One JSON-RPC response, carried on a single NDJSON line.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RpcResponse {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<RpcError>,
}

impl RpcResponse {
    pub fn success(id: impl Into<String>, result: Value) -> Self {
        Self {
            id: id.into(),
            result: Some(result),
            error: None,
        }
    }

    pub fn failure(id: impl Into<String>, code: i64, message: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            result: None,
            error: Some(RpcError::new(code, message)),
        }
    }

    /// This response as one JSON line (no trailing newline).
    pub fn to_line(&self) -> String {
        serde_json::to_string(self).expect("RpcResponse serialization cannot fail")
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn request_params_default_to_null_when_absent() {
        let req: RpcRequest = serde_json::from_str(r#"{"id":"1","method":"ping"}"#).unwrap();
        assert_eq!(req.id, "1");
        assert_eq!(req.method, METHOD_PING);
        assert_eq!(req.params, Value::Null);
    }

    #[test]
    fn response_lines_omit_the_absent_side() {
        let ok = RpcResponse::success("1", json!({"name": "redchats-host"}));
        assert_eq!(
            ok.to_line(),
            r#"{"id":"1","result":{"name":"redchats-host"}}"#
        );

        let err = RpcResponse::failure("2", ERROR_METHOD_NOT_FOUND, "nope");
        assert_eq!(
            err.to_line(),
            r#"{"id":"2","error":{"code":-32601,"message":"nope"}}"#
        );

        let parsed: RpcResponse = serde_json::from_str(&err.to_line()).unwrap();
        assert_eq!(parsed, err);
        assert_eq!(parsed.error.unwrap().code, ERROR_METHOD_NOT_FOUND);
    }

    #[test]
    fn method_consts_match_the_wire_names() {
        assert_eq!(METHOD_PING, "ping");
        assert_eq!(METHOD_THREAD_LIST, "thread/list");
        assert_eq!(METHOD_THREAD_CREATE, "thread/create");
        assert_eq!(METHOD_THREAD_MESSAGES, "thread/messages");
        assert_eq!(METHOD_SHUTDOWN, "shutdown");
    }
}
