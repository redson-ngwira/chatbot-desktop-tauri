//! App-server JSON-RPC protocol types and schema.
//!
//! NDJSON over a host transport: one [`RpcRequest`] / [`RpcResponse`]
//! JSON object per line (see [`schema`]), with the thread wire types
//! re-used from `redchats-protocol` (see [`types`]: [`ThreadSummary`]
//! is [`SessionItem`] under the host-surface name). Method names are
//! the `METHOD_*` constants in [`schema`].

pub mod schema;
pub mod types;

pub use schema::{
    ERROR_INVALID_PARAMS, ERROR_INVALID_REQUEST, ERROR_METHOD_NOT_FOUND, ERROR_PARSE_ERROR,
    ERROR_THREAD_NOT_FOUND, METHOD_PING, METHOD_SHUTDOWN, METHOD_THREAD_CREATE, METHOD_THREAD_LIST,
    METHOD_THREAD_MESSAGES, RpcError, RpcRequest, RpcResponse,
};
pub use types::{ThreadItem, ThreadMessage, ThreadSummary};
