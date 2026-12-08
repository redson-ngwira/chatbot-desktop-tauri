//! End-to-end: a `HostClient` over a `MemoryTransport` pair against
//! a `HostServer::serve` running on its own thread.

use redchats_agent_core::session::SessionService;
use redchats_host_client::HostClient;
use redchats_host_protocol::{
    ERROR_INVALID_PARAMS, ERROR_THREAD_NOT_FOUND, METHOD_SHUTDOWN, METHOD_THREAD_MESSAGES,
};
use redchats_host_server::HostServer;
use redchats_host_transport::{MemoryTransport, Transport};
use serde_json::{Value, json};

/// Spawn `serve` on one end of a pair; returns the client end and
/// the server thread, which yields (responses sent, should_stop).
fn spawn_server() -> (
    HostClient<MemoryTransport>,
    std::thread::JoinHandle<(usize, bool)>,
) {
    let (server_end, client_end) = MemoryTransport::pair();
    let thread = std::thread::spawn(move || {
        let mut server_end = server_end;
        let mut server = HostServer::new(SessionService::new());
        let handled = server.serve(&mut server_end).unwrap();
        (handled, server.should_stop())
    });
    (HostClient::new(client_end), thread)
}

#[test]
fn ping_create_list_messages_shutdown_round_trip() {
    let (mut client, server_thread) = spawn_server();

    let ping = client.ping().unwrap();
    assert_eq!(ping, json!({"name": "redchats-host", "version": "0.1.0"}));

    // Unknown thread before anything is created.
    let unknown = client
        .call(METHOD_THREAD_MESSAGES, json!({"threadId": "nope"}))
        .unwrap_err();
    assert_eq!(unknown.code, ERROR_THREAD_NOT_FOUND);

    // Missing threadId param.
    let missing = client.call(METHOD_THREAD_MESSAGES, json!({})).unwrap_err();
    assert_eq!(missing.code, ERROR_INVALID_PARAMS);

    let created = client.create_thread(Some("Alpha")).unwrap();
    let thread_id = created["thread"]["id"].as_str().unwrap().to_owned();
    assert_eq!(created["thread"]["title"], "Alpha");

    let listed = client.list_threads().unwrap();
    let threads = listed["threads"].as_array().unwrap();
    assert_eq!(threads.len(), 1);
    assert_eq!(threads[0]["id"], thread_id);

    let messages = client
        .call(METHOD_THREAD_MESSAGES, json!({"threadId": thread_id}))
        .unwrap();
    assert_eq!(messages, json!({"messages": []}));

    let bye = client.shutdown().unwrap();
    assert_eq!(bye, json!({"bye": true}));

    // ping, unknown, missing, create, list, messages, shutdown = 7.
    let (handled, should_stop) = server_thread.join().unwrap();
    assert_eq!(handled, 7);
    assert!(should_stop);
}

#[test]
fn parse_error_line_is_answered_and_serving_continues() {
    let (server_end, client_end) = MemoryTransport::pair();
    let raw = std::thread::spawn(move || {
        let mut server_end = server_end;
        let mut server = HostServer::new(SessionService::new());
        let handled = server.serve(&mut server_end).unwrap();
        (handled, server.should_stop())
    });

    let mut raw_end = client_end;
    raw_end.send_line("this is not json").unwrap();

    let mut client = HostClient::new(raw_end);
    // The client's first read is the parse-error response, whose id
    // ("parse-error") cannot match the request id — so drive the
    // rest of the exchange on the raw end instead, and verify the
    // parse-error response shape directly.
    let parse_line = client.transport_mut().recv_line().unwrap().unwrap();
    let parsed: redchats_host_protocol::RpcResponse = serde_json::from_str(&parse_line).unwrap();
    assert_eq!(parsed.id, "parse-error");
    assert_eq!(
        parsed.error.unwrap().code,
        redchats_host_protocol::ERROR_PARSE_ERROR
    );

    // Serving continued: the ping request queued before shutdown
    // is answered, consuming ids "1" and "2" from the client.
    let ping = client.ping().unwrap();
    assert_eq!(ping["name"], "redchats-host");
    assert_eq!(
        client.call(METHOD_SHUTDOWN, Value::Null).unwrap(),
        json!({"bye": true})
    );

    // parse-error + ping + shutdown = 3 responses.
    let (handled, should_stop) = raw.join().unwrap();
    assert_eq!(handled, 3);
    assert!(should_stop);
}

#[test]
fn eof_ends_serving_without_shutdown() {
    let (mut server_end, client_end) = MemoryTransport::pair();
    let server_thread = std::thread::spawn(move || {
        let mut server = HostServer::new(SessionService::new());
        let handled = server.serve(&mut server_end).unwrap();
        (handled, server.should_stop())
    });

    let mut client = HostClient::new(client_end);
    assert_eq!(client.ping().unwrap()["name"], "redchats-host");
    drop(client);

    let (handled, should_stop) = server_thread.join().unwrap();
    assert_eq!(handled, 1);
    assert!(!should_stop);
}
