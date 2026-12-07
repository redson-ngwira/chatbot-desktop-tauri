//! Content-Length framed LSP transport (RP-U25): production stdio
//! (one long-lived child per session, reader thread + channel so
//! per-call timeouts are real) plus pure framing helpers. Scripted
//! fakes implement the same trait in tests.

use serde_json::{Value, json};
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

pub const LSP_REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

/// One framed JSON-RPC exchange (stdio in production; scripted
/// fakes in tests — no network, no live server in unit tests).
pub trait LspTransport: Send {
    fn request(&mut self, method: &str, params: Value) -> Result<Value, String>;
    fn notify(&mut self, method: &str, params: Value) -> Result<(), String>;
    /// Notifications (e.g. publishDiagnostics) seen while waiting.
    fn drain_notifications(&mut self) -> Vec<Value> {
        Vec::new()
    }
    /// Kill/close the underlying server process (both directions).
    fn teardown(&mut self);
}

// --- Content-Length framing (pure + stdio) ---

pub fn encode_frame(value: &Value) -> Vec<u8> {
    let body = value.to_string();
    format!("Content-Length: {}\r\n\r\n{}", body.len(), body).into_bytes()
}

/// Read one framed message; `Ok(None)` at clean EOF.
pub fn read_frame<R: BufRead>(reader: &mut R) -> Result<Option<Value>, String> {
    let mut content_length: Option<usize> = None;
    loop {
        let mut line = String::new();
        let read = reader
            .read_line(&mut line)
            .map_err(|e| format!("lsp read failed: {e}"))?;
        if read == 0 {
            return Ok(None);
        }
        let trimmed = line.trim_end_matches(['\r', '\n']);
        if trimmed.is_empty() {
            break;
        }
        if let Some(value) = trimmed.strip_prefix("Content-Length:").map(str::trim) {
            content_length = value
                .parse()
                .ok()
                .filter(|len: &usize| *len <= 16 * 1024 * 1024);
        }
    }
    let len = content_length.ok_or_else(|| "lsp frame without Content-Length".to_owned())?;
    let mut body = vec![0u8; len];
    reader
        .read_exact(&mut body)
        .map_err(|e| format!("lsp frame body read failed: {e}"))?;
    let text = String::from_utf8(body).map_err(|_| "lsp frame is not UTF-8".to_owned())?;
    serde_json::from_str(&text)
        .map(Some)
        .map_err(|e| format!("lsp frame invalid JSON: {e}"))
}

/// Production stdio transport: one long-lived child per session,
/// reader thread + channel so per-call timeouts are real.
pub struct StdioLspTransport {
    stdin: ChildStdin,
    messages: mpsc::Receiver<Value>,
    child: Child,
    next_id: u64,
    pending: Vec<Value>,
    timeout: Duration,
}

impl StdioLspTransport {
    pub fn spawn(command: &str, args: &[String]) -> Result<Self, String> {
        let mut child = Command::new(command)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("language server {command:?} failed to start: {e}"))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "language server stdin unavailable".to_owned())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "language server stdout unavailable".to_owned())?;
        let (tx, rx) = mpsc::channel::<Value>();
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            while let Ok(Some(message)) = read_frame(&mut reader) {
                if tx.send(message).is_err() {
                    break;
                }
            }
        });
        Ok(Self {
            stdin,
            messages: rx,
            child,
            next_id: 1,
            pending: Vec::new(),
            timeout: LSP_REQUEST_TIMEOUT,
        })
    }

    fn write_frame(&mut self, value: &Value) -> Result<(), String> {
        self.stdin
            .write_all(&encode_frame(value))
            .and_then(|_| self.stdin.flush())
            .map_err(|e| format!("language server write failed: {e}"))
    }
}

impl LspTransport for StdioLspTransport {
    fn request(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id;
        self.next_id += 1;
        self.write_frame(&json!({"jsonrpc":"2.0","id":id,"method":method,"params":params}))?;
        let deadline = std::time::Instant::now() + self.timeout;
        loop {
            let timeout = || {
                format!(
                    "lsp {method} timed out after {} ms",
                    self.timeout.as_millis()
                )
            };
            let remain = deadline
                .checked_duration_since(std::time::Instant::now())
                .ok_or_else(timeout)?;
            let value: Value = self
                .messages
                .recv_timeout(remain)
                .map_err(|err| match err {
                    mpsc::RecvTimeoutError::Timeout => timeout(),
                    mpsc::RecvTimeoutError::Disconnected => {
                        format!("lsp {method} failed: language server exited (channel closed)")
                    }
                })?;
            if value.get("method").is_some() && value.get("id").is_none() {
                self.pending.push(value); // notification (e.g. diagnostics)
                continue;
            }
            if value.get("id").and_then(Value::as_u64) != Some(id) {
                continue;
            }
            if let Some(error) = value.get("error") {
                return Err(format!("lsp {method} failed: {error}"));
            }
            return Ok(value.get("result").cloned().unwrap_or(Value::Null));
        }
    }

    fn notify(&mut self, method: &str, params: Value) -> Result<(), String> {
        self.write_frame(&json!({"jsonrpc":"2.0","method":method,"params":params}))
    }

    fn drain_notifications(&mut self) -> Vec<Value> {
        std::mem::take(&mut self.pending)
    }

    fn teardown(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Drop for StdioLspTransport {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
