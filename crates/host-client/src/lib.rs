//! Client for the app-server surface.
//!
//! [`HostClient`] speaks NDJSON JSON-RPC over any [`Transport`]:
//! [`HostClient::call`] sends one request line and reads exactly one
//! response line back — the response `id` must match the request id,
//! otherwise the call fails rather than silently consuming a later
//! response. Server failures come back as the server's [`RpcError`];
//! transport/parse/id-mismatch failures (which have no server error
//! object) are mapped to synthetic codes (see [`ClientError`]) so
//! `call` can keep its `Result<Value, RpcError>` shape.
//! [`HostClient::try_call`] preserves the distinction instead.

use redchats_host_protocol::{
    ERROR_PARSE_ERROR, METHOD_PING, METHOD_SHUTDOWN, METHOD_THREAD_CREATE, METHOD_THREAD_LIST,
    RpcError, RpcRequest, RpcResponse,
};
use redchats_host_transport::{Transport, TransportError};
use serde_json::{Value, json};

/// Synthetic code for transport failures surfaced through `call`.
pub const CLIENT_TRANSPORT_ERROR_CODE: i64 = -32000;
/// Synthetic code for EOF / response-id mismatch through `call`.
pub const CLIENT_PROTOCOL_ERROR_CODE: i64 = -32001;

/// Why a [`HostClient::try_call`] failed.
#[derive(Debug, thiserror::Error)]
pub enum ClientError {
    /// The server answered with an error object.
    #[error(transparent)]
    Rpc(#[from] RpcError),
    /// Sending or receiving failed.
    #[error("transport error: {0}")]
    Transport(#[from] TransportError),
    /// EOF before a response, or the response id did not match.
    #[error("protocol error: {message}")]
    Protocol { message: String },
    /// The response line was not a valid [`RpcResponse`].
    #[error("response parse error: {source}")]
    Parse {
        #[source]
        source: serde_json::Error,
    },
}

impl ClientError {
    pub fn protocol(message: impl Into<String>) -> Self {
        Self::Protocol {
            message: message.into(),
        }
    }

    /// The server's error, if the server sent one.
    pub fn rpc_error(&self) -> Option<&RpcError> {
        match self {
            Self::Rpc(error) => Some(error),
            _ => None,
        }
    }

    /// The wire code this failure maps to: the server's code for
    /// [`ClientError::Rpc`], [`ERROR_PARSE_ERROR`] for a parse
    /// failure, and the `CLIENT_*` synthetic codes otherwise.
    pub fn code(&self) -> i64 {
        match self {
            Self::Rpc(error) => error.code,
            Self::Transport(_) => CLIENT_TRANSPORT_ERROR_CODE,
            Self::Protocol { .. } => CLIENT_PROTOCOL_ERROR_CODE,
            Self::Parse { .. } => ERROR_PARSE_ERROR,
        }
    }

    /// Collapse into an [`RpcError`]: server errors pass through
    /// unchanged; other failures become synthetic-coded messages.
    pub fn into_rpc_error(self) -> RpcError {
        let code = self.code();
        let message = self.to_string();
        match self {
            Self::Rpc(error) => error,
            _ => RpcError::new(code, message),
        }
    }
}

/// A JSON-RPC client over one host transport, one call at a time.
pub struct HostClient<T: Transport> {
    transport: T,
    next_id: u64,
}

impl<T: Transport> HostClient<T> {
    /// A client whose first request id is `"1"`, incrementing per call.
    pub fn new(transport: T) -> Self {
        Self {
            transport,
            next_id: 1,
        }
    }

    pub fn transport(&self) -> &T {
        &self.transport
    }

    pub fn transport_mut(&mut self) -> &mut T {
        &mut self.transport
    }

    pub fn into_transport(self) -> T {
        self.transport
    }

    /// Send one request and return its `result`, keeping the failure
    /// kind. Reads exactly one response line; a mismatched id is a
    /// [`ClientError::Protocol`] failure, never a skipped line.
    ///
    /// # Errors
    /// [`ClientError::Rpc`] for a server error object,
    /// [`ClientError::Transport`] on send/recv failure,
    /// [`ClientError::Protocol`] on EOF or id mismatch, and
    /// [`ClientError::Parse`] on an unreadable response line.
    pub fn try_call(&mut self, method: &str, params: Value) -> Result<Value, ClientError> {
        let id = self.next_id.to_string();
        self.next_id += 1;
        let req = RpcRequest::new(id.clone(), method, params);
        self.transport.send_line(&req.to_line())?;
        let line = self.transport.recv_line()?.ok_or_else(|| {
            ClientError::protocol(format!(
                "EOF while waiting for response to {method} (id {id})"
            ))
        })?;
        let response: RpcResponse =
            serde_json::from_str(&line).map_err(|source| ClientError::Parse { source })?;
        if response.id != id {
            return Err(ClientError::protocol(format!(
                "response id mismatch: expected {id:?}, got {:?}",
                response.id
            )));
        }
        match response.error {
            Some(error) => Err(ClientError::Rpc(error)),
            None => Ok(response.result.unwrap_or(Value::Null)),
        }
    }

    /// [`HostClient::try_call`] collapsed to [`RpcError`]: server
    /// errors pass through; transport, EOF/mismatch and parse
    /// failures map to the synthetic codes on [`ClientError`].
    ///
    /// # Errors
    /// The server's [`RpcError`], or a synthetic-coded one (see
    /// [`ClientError::into_rpc_error`]).
    pub fn call(&mut self, method: &str, params: Value) -> Result<Value, RpcError> {
        self.try_call(method, params)
            .map_err(ClientError::into_rpc_error)
    }

    /// `ping` — the host's name/version payload.
    pub fn ping(&mut self) -> Result<Value, RpcError> {
        self.call(METHOD_PING, Value::Null)
    }

    /// `thread/list` — `{"threads": [...]}`.
    pub fn list_threads(&mut self) -> Result<Value, RpcError> {
        self.call(METHOD_THREAD_LIST, Value::Null)
    }

    /// `thread/create` — `{"thread": {...}}`; `None` title creates
    /// with the engine default.
    pub fn create_thread(&mut self, title: Option<&str>) -> Result<Value, RpcError> {
        let params = match title {
            Some(title) => json!({"title": title}),
            None => json!({}),
        };
        self.call(METHOD_THREAD_CREATE, params)
    }

    /// `shutdown` — `{"bye": true}` once the server accepts it.
    pub fn shutdown(&mut self) -> Result<Value, RpcError> {
        self.call(METHOD_SHUTDOWN, Value::Null)
    }
}

#[cfg(test)]
mod tests {
    use redchats_host_protocol::ERROR_THREAD_NOT_FOUND;
    use redchats_host_transport::MemoryTransport;

    use super::*;

    /// A client whose peer has one canned response line queued.
    /// The peer is returned too: dropping it would close both
    /// directions before the client sends, so tests keep it alive
    /// (half-closed via `close_send`, queue intact) for the call.
    fn client_with_queued(line: String) -> (HostClient<MemoryTransport>, MemoryTransport) {
        let (mut peer, client_end) = MemoryTransport::pair();
        peer.send_line(&line).unwrap();
        peer.close_send();
        (HostClient::new(client_end), peer)
    }

    #[test]
    fn ping_reads_the_matching_response() {
        let line = RpcResponse::success("1", json!({"name": "redchats-host"})).to_line();
        let (mut client, _peer) = client_with_queued(line);
        assert_eq!(client.ping().unwrap(), json!({"name": "redchats-host"}));
    }

    #[test]
    fn server_error_passes_through_with_its_code() {
        let line = RpcResponse::failure("1", ERROR_THREAD_NOT_FOUND, "gone").to_line();
        let (mut client, _peer) = client_with_queued(line);
        let error = client.call(METHOD_THREAD_LIST, Value::Null).unwrap_err();
        assert_eq!(error.code, ERROR_THREAD_NOT_FOUND);
        assert_eq!(error.message, "gone");
    }

    #[test]
    fn id_mismatch_is_a_protocol_error_on_the_first_line() {
        let line = RpcResponse::success("999", Value::Null).to_line();
        let (mut client, _peer) = client_with_queued(line);
        let error = client.try_call("ping", Value::Null).unwrap_err();
        assert!(matches!(error, ClientError::Protocol { .. }), "{error:?}");
        assert_eq!(error.code(), CLIENT_PROTOCOL_ERROR_CODE);
    }

    #[test]
    fn eof_before_any_response_is_a_protocol_error() {
        let (mut peer, client_end) = MemoryTransport::pair();
        peer.close_send();
        let mut client = HostClient::new(client_end);
        let error = client.try_call("ping", Value::Null).unwrap_err();
        assert!(matches!(error, ClientError::Protocol { .. }), "{error:?}");
        // `call` collapses it to the synthetic protocol code.
        let (mut peer, client_end) = MemoryTransport::pair();
        peer.close_send();
        let mut client = HostClient::new(client_end);
        assert_eq!(client.ping().unwrap_err().code, CLIENT_PROTOCOL_ERROR_CODE);
    }

    #[test]
    fn request_ids_increment_from_one() {
        let (mut peer, client_end) = MemoryTransport::pair();
        peer.send_line(&RpcResponse::success("1", Value::Null).to_line())
            .unwrap();
        peer.send_line(&RpcResponse::success("2", Value::Null).to_line())
            .unwrap();
        let mut client = HostClient::new(client_end);
        client.ping().unwrap();
        client.ping().unwrap();
        let first: RpcRequest = serde_json::from_str(&peer.recv_line().unwrap().unwrap()).unwrap();
        let second: RpcRequest = serde_json::from_str(&peer.recv_line().unwrap().unwrap()).unwrap();
        assert_eq!((first.id.as_str(), second.id.as_str()), ("1", "2"));
    }
}
