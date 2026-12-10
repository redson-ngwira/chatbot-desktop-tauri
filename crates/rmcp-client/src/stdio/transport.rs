//! Stdio transport core: process spawn, NDJSON reader thread, and the
//! synchronous JSON-RPC request/response loop.
//!
//! MCP stdio framing is **newline-delimited JSON**: one complete JSON-RPC
//! message per line. (Content-Length framing is the LSP style and is *not*
//! what MCP stdio servers speak.) The reader thread therefore forwards
//! whole lines over an mpsc channel and framing bugs surface as protocol
//! errors at parse time, not as stream desync.
//!
//! Concurrency model: [`StdioMcpClient`] methods take `&self`. Requests are
//! serialised by an internal lock held for the whole send→response cycle,
//! so concurrent callers queue instead of interleaving ids; notifications
//! (fire-and-forget) only take the writer lock for one atomic line write.
//! Server-initiated requests/notifications received while awaiting a
//! response are discarded — handling server-initiated elicitation is a
//! later wave (see `redchats-mcp::elicitation`).

use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, BufWriter, Write};
use std::process::{Child, ChildStdin, Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, mpsc};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use crate::error::McpClientError;

/// Default per-request timeout (`recv_timeout` bound on the reader loop).
pub const DEFAULT_REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    // A poisoned lock only means some thread panicked while holding it;
    // the guarded value (writer/child/receiver) is still structurally
    // sound for our single-process client, so recover rather than wedge.
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Synchronous MCP client talking to one server process over stdio.
pub struct StdioMcpClient {
    writer: Mutex<BufWriter<ChildStdin>>,
    reader: Mutex<mpsc::Receiver<String>>,
    next_id: AtomicU64,
    child: Mutex<Child>,
    request_lock: Mutex<()>,
    request_timeout: Duration,
    program: String,
}

impl StdioMcpClient {
    /// Spawn `program` with `args` and extra environment `envs` (layered on
    /// top of the inherited environment, so `PATH` keeps working for
    /// launchers like `npx`). Stdin/stdout are piped; stderr is inherited
    /// so server logs stay visible in this process's stderr.
    pub fn spawn(
        program: &str,
        args: &[String],
        envs: &BTreeMap<String, String>,
    ) -> Result<Self, McpClientError> {
        Self::spawn_with_timeout(program, args, envs, DEFAULT_REQUEST_TIMEOUT)
    }

    /// Like [`Self::spawn`] with an explicit per-request timeout.
    pub fn spawn_with_timeout(
        program: &str,
        args: &[String],
        envs: &BTreeMap<String, String>,
        request_timeout: Duration,
    ) -> Result<Self, McpClientError> {
        let mut child = Command::new(program)
            .args(args)
            .envs(envs.iter())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .spawn()
            .map_err(|source| McpClientError::Spawn {
                program: program.to_string(),
                source,
            })?;

        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| McpClientError::protocol("spawned MCP server has no stdin"))?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| McpClientError::protocol("spawned MCP server has no stdout"))?;

        let (sender, receiver) = mpsc::channel::<String>();
        // Reader thread: forward NDJSON lines until EOF (server exit),
        // which drops `sender` and resolves pending/future reads as
        // ServerClosed.
        std::thread::spawn(move || {
            let mut lines = BufReader::new(stdout).lines();
            for line in lines.by_ref() {
                match line {
                    Ok(line) => {
                        if sender.send(line).is_err() {
                            break; // client side gone
                        }
                    }
                    Err(_) => break,
                }
            }
        });

        Ok(Self {
            writer: Mutex::new(BufWriter::new(stdin)),
            reader: Mutex::new(receiver),
            next_id: AtomicU64::new(1),
            child: Mutex::new(child),
            request_lock: Mutex::new(()),
            request_timeout,
            program: program.to_string(),
        })
    }

    /// Program this client spawned.
    pub fn program(&self) -> &str {
        &self.program
    }

    /// Configured per-request timeout.
    pub fn request_timeout(&self) -> Duration {
        self.request_timeout
    }

    /// `Some(status)` once the server process has exited.
    pub fn try_wait(&self) -> Result<Option<ExitStatus>, McpClientError> {
        lock(&self.child).try_wait().map_err(McpClientError::Io)
    }

    /// Send one JSON-RPC request and return its `result`.
    ///
    /// Ids increment from 1 per client. Lines that are not the response to
    /// this id — notifications, server-initiated requests, stray responses
    /// — are read and discarded. Waits at most the configured timeout
    /// (see [`Self::request_with_timeout`]); a closed stdout mid-wait is
    /// [`McpClientError::ServerClosed`], a JSON-RPC `error` response is
    /// [`McpClientError::ServerError`].
    pub fn request(&self, method: &str, params: Value) -> Result<Value, McpClientError> {
        self.request_with_timeout(method, params, self.request_timeout)
    }

    /// [`Self::request`] with an explicit timeout for this call.
    pub fn request_with_timeout(
        &self,
        method: &str,
        params: Value,
        timeout: Duration,
    ) -> Result<Value, McpClientError> {
        // Serialise whole exchanges so response matching stays unambiguous.
        let _exchange = lock(&self.request_lock);
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        self.send_message(build_message(Some(id), method, params))?;

        let deadline = Instant::now() + timeout;
        loop {
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Err(McpClientError::Timeout {
                    method: method.to_string(),
                    timeout,
                });
            }
            let line = {
                let reader = lock(&self.reader);
                match reader.recv_timeout(remaining) {
                    Ok(line) => line,
                    Err(mpsc::RecvTimeoutError::Timeout) => {
                        return Err(McpClientError::Timeout {
                            method: method.to_string(),
                            timeout,
                        });
                    }
                    Err(mpsc::RecvTimeoutError::Disconnected) => {
                        return Err(McpClientError::ServerClosed);
                    }
                }
            };
            if line.trim().is_empty() {
                continue;
            }
            let message: Value = serde_json::from_str(&line).map_err(|err| {
                McpClientError::protocol(format!(
                    "invalid JSON from MCP server {program:?}: {err}: {line:.120}",
                    program = self.program,
                ))
            })?;
            // Notifications have no `id`; server-initiated requests carry a
            // different id. Both are discarded by the id check below.
            if message.get("id") != Some(&json!(id)) {
                continue;
            }
            if let Some(error) = message.get("error") {
                return Err(server_error(error));
            }
            return match message.get("result") {
                Some(result) => Ok(result.clone()),
                None => Err(McpClientError::protocol(format!(
                    "response from MCP server {program:?} to {method:?} has \
                     neither `result` nor `error`",
                    program = self.program,
                ))),
            };
        }
    }

    /// Send a JSON-RPC notification (no id, no response expected).
    /// A `null` params value omits the `params` field entirely.
    pub fn notify(&self, method: &str, params: Value) -> Result<(), McpClientError> {
        self.send_message(build_message(None, method, params))
    }

    fn send_message(&self, message: Value) -> Result<(), McpClientError> {
        let mut line = serde_json::to_string(&message)
            .map_err(|err| McpClientError::protocol(format!("serialising request: {err}")))?;
        line.push('\n');
        let mut writer = lock(&self.writer);
        writer
            .write_all(line.as_bytes())
            .and_then(|()| writer.flush())
            .map_err(|err| {
                if err.kind() == std::io::ErrorKind::BrokenPipe {
                    McpClientError::ServerClosed
                } else {
                    McpClientError::Io(err)
                }
            })
    }
}

impl Drop for StdioMcpClient {
    fn drop(&mut self) {
        // Kill and reap the child so dropping a client never leaks a
        // server process (e.g. an `npx`-spawned grandchild gets SIGKILL
        // via its parent's death only if it cooperates — killing the
        // direct child is the contract this type can honestly offer).
        let mut child = lock(&self.child);
        let _ = child.kill();
        let _ = child.wait();
    }
}

fn build_message(id: Option<u64>, method: &str, params: Value) -> Value {
    let mut message = json!({
        "jsonrpc": "2.0",
        "method": method,
    });
    if let Some(id) = id {
        message["id"] = json!(id);
    }
    if !params.is_null() {
        message["params"] = params;
    }
    message
}

fn server_error(error: &Value) -> McpClientError {
    let code = error.get("code").and_then(Value::as_i64).unwrap_or(0);
    let message = error
        .get("message")
        .and_then(Value::as_str)
        .unwrap_or("unknown server error")
        .to_string();
    let data = error.get("data").cloned();
    McpClientError::ServerError {
        code,
        message,
        data,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn build_message_omits_null_params_and_id_for_notifications() {
        let notify = build_message(None, "notifications/initialized", Value::Null);
        assert_eq!(notify["method"], "notifications/initialized");
        assert!(notify.get("id").is_none());
        assert!(notify.get("params").is_none());

        let request = build_message(Some(7), "tools/list", json!({}));
        assert_eq!(request["id"], 7);
        assert_eq!(request["params"], json!({}));
    }

    #[test]
    fn server_error_extracts_code_message_data() {
        let error = server_error(&json!({"code": -32601, "message": "nope", "data": {"x": 1}}));
        match error {
            McpClientError::ServerError {
                code,
                message,
                data,
            } => {
                assert_eq!(code, -32601);
                assert_eq!(message, "nope");
                assert_eq!(data, Some(json!({"x": 1})));
            }
            other => panic!("expected ServerError, got {other:?}"),
        }
    }

    #[test]
    fn spawn_missing_program_is_typed_spawn_error() {
        let err = StdioMcpClient::spawn(
            "redchats-definitely-missing-mcp-binary-xyz",
            &[],
            &BTreeMap::new(),
        )
        .err()
        .expect("spawn must fail");
        match err {
            McpClientError::Spawn { program, .. } => {
                assert_eq!(program, "redchats-definitely-missing-mcp-binary-xyz");
            }
            other => panic!("expected Spawn, got {other:?}"),
        }
    }
}
