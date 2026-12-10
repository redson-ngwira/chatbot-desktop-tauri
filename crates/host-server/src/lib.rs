//! Host adapter server: request processors over the engine crates.
//!
//! [`HostServer`] owns a [`SessionService`] and answers NDJSON
//! JSON-RPC requests ([`RpcRequest`] lines) over any
//! [`Transport`]: `handle` dispatches one parsed request, `serve`
//! runs the read/handle/write loop until EOF or `shutdown`.
//!
//! Wired methods: `ping` (see `request_processors::account_processor`),
//! `thread/list` / `thread/create` / `thread/messages` (see
//! `request_processors::thread_processor`), and `shutdown`. The
//! remote-control, apps and plugins processors plus
//! `external_agent_migration` are reserved doc-only seams; they are
//! not routed to. [`startup_config`] builds the served service.

pub mod external_agent_migration;
pub mod request_processors;
pub mod startup_config;

use redchats_agent_core::session::SessionService;
use redchats_host_protocol::{
    ERROR_METHOD_NOT_FOUND, ERROR_PARSE_ERROR, METHOD_PING, METHOD_SHUTDOWN, METHOD_THREAD_CREATE,
    METHOD_THREAD_LIST, METHOD_THREAD_MESSAGES, RpcRequest, RpcResponse,
};
use redchats_host_transport::{Transport, TransportError};
use serde_json::json;

use request_processors::{account_processor, thread_processor};
use startup_config::StartupConfig;

/// Failures from [`HostServer::serve`]. A malformed request line is
/// answered in-band (see `serve`), not returned here.
#[derive(Debug, thiserror::Error)]
pub enum ServeError {
    #[error("transport error: {0}")]
    Transport(#[from] TransportError),
}

/// The host server: a [`SessionService`] behind JSON-RPC dispatch.
pub struct HostServer {
    service: SessionService,
    shutdown_requested: bool,
}

impl HostServer {
    pub fn new(service: SessionService) -> Self {
        Self {
            service,
            shutdown_requested: false,
        }
    }

    /// A server whose service was loaded per `config`
    /// (see [`startup_config::load_service`]).
    pub fn from_config(config: &StartupConfig) -> Self {
        Self::new(startup_config::load_service(config))
    }

    pub fn service(&self) -> &SessionService {
        &self.service
    }

    pub fn service_mut(&mut self) -> &mut SessionService {
        &mut self.service
    }

    pub fn into_service(self) -> SessionService {
        self.service
    }

    /// Whether a `shutdown` request has been handled. Once true,
    /// `serve` stops after sending that response.
    pub fn should_stop(&self) -> bool {
        self.shutdown_requested
    }

    /// Dispatch one parsed request and build its response.
    ///
    /// Unknown methods fail with [`ERROR_METHOD_NOT_FOUND`];
    /// `thread/messages` failures carry the processor's code
    /// (`-32602` missing `threadId`, `-32004` unknown thread).
    /// Handling `shutdown` sets [`HostServer::should_stop`].
    pub fn handle(&mut self, req: &RpcRequest) -> RpcResponse {
        match req.method.as_str() {
            METHOD_PING => RpcResponse::success(&req.id, account_processor::ping_result()),
            METHOD_THREAD_LIST => {
                RpcResponse::success(&req.id, thread_processor::list_result(&self.service))
            }
            METHOD_THREAD_CREATE => RpcResponse::success(
                &req.id,
                thread_processor::create_result(&mut self.service, &req.params),
            ),
            METHOD_THREAD_MESSAGES => {
                match thread_processor::messages_result(&self.service, &req.params) {
                    Ok(result) => RpcResponse::success(&req.id, result),
                    Err(error) => RpcResponse::failure(&req.id, error.code, error.message),
                }
            }
            METHOD_SHUTDOWN => {
                self.shutdown_requested = true;
                RpcResponse::success(&req.id, json!({"bye": true}))
            }
            other => RpcResponse::failure(
                &req.id,
                ERROR_METHOD_NOT_FOUND,
                format!("method not found: {other}"),
            ),
        }
    }

    /// Serve requests until EOF or `shutdown`, returning how many
    /// responses were sent (parse-error responses included).
    ///
    /// A line that does not parse as an [`RpcRequest`] is answered
    /// `{"id": "parse-error", "error": {"code": -32700, ...}}` and
    /// serving continues with the next line. After a `shutdown`
    /// response is sent the loop stops without reading further.
    ///
    /// # Errors
    /// [`ServeError::Transport`] when sending or receiving fails.
    pub fn serve<T: Transport>(&mut self, transport: &mut T) -> Result<usize, ServeError> {
        let mut handled = 0usize;
        while let Some(line) = transport.recv_line()? {
            match serde_json::from_str::<RpcRequest>(&line) {
                Ok(req) => {
                    let response = self.handle(&req);
                    transport.send_line(&response.to_line())?;
                    handled += 1;
                    if self.shutdown_requested {
                        break;
                    }
                }
                Err(error) => {
                    let response = RpcResponse::failure(
                        "parse-error",
                        ERROR_PARSE_ERROR,
                        format!("parse error: {error}"),
                    );
                    transport.send_line(&response.to_line())?;
                    handled += 1;
                }
            }
        }
        Ok(handled)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use redchats_host_protocol::{ERROR_INVALID_PARAMS, ERROR_THREAD_NOT_FOUND};

    fn request(id: &str, method: &str, params: serde_json::Value) -> RpcRequest {
        RpcRequest::new(id, method, params)
    }

    #[test]
    fn ping_unknown_and_shutdown_dispatch() {
        let mut server = HostServer::new(SessionService::new());

        let ping = server.handle(&request("1", METHOD_PING, serde_json::Value::Null));
        assert_eq!(ping.id, "1");
        assert_eq!(
            ping.result,
            Some(json!({"name": "redchats-host", "version": "0.1.0"}))
        );
        assert!(!server.should_stop());

        let unknown = server.handle(&request("2", "bogus", serde_json::Value::Null));
        assert_eq!(unknown.error.unwrap().code, ERROR_METHOD_NOT_FOUND);

        let shutdown = server.handle(&request("3", METHOD_SHUTDOWN, serde_json::Value::Null));
        assert_eq!(shutdown.result, Some(json!({"bye": true})));
        assert!(server.should_stop());
    }

    #[test]
    fn thread_dispatch_and_message_errors() {
        let mut server = HostServer::new(SessionService::new());

        let created = server.handle(&request(
            "1",
            METHOD_THREAD_CREATE,
            json!({"title": "Alpha"}),
        ));
        let thread_id = created.result.unwrap()["thread"]["id"]
            .as_str()
            .unwrap()
            .to_owned();

        let listed = server.handle(&request("2", METHOD_THREAD_LIST, serde_json::Value::Null));
        assert_eq!(listed.result.unwrap()["threads"][0]["title"], "Alpha");

        let messages = server.handle(&request(
            "3",
            METHOD_THREAD_MESSAGES,
            json!({"threadId": thread_id}),
        ));
        assert_eq!(messages.result, Some(json!({"messages": []})));

        let missing = server.handle(&request("4", METHOD_THREAD_MESSAGES, json!({})));
        assert_eq!(missing.error.unwrap().code, ERROR_INVALID_PARAMS);

        let unknown = server.handle(&request(
            "5",
            METHOD_THREAD_MESSAGES,
            json!({"threadId": "nope"}),
        ));
        assert_eq!(unknown.error.unwrap().code, ERROR_THREAD_NOT_FOUND);
    }
}
