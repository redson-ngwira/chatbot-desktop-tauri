//! Line-delimited JSON-RPC 2.0 transport: production stdio (one
//! long-lived child per server, reader thread + channel so per-call
//! timeouts are real); scripted fakes implement the same trait.

use super::MCP_CALL_TIMEOUT_MS;
use serde_json::{Value, json};
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

/// Line-delimited JSON-RPC 2.0 transport (stdio in production, scripted
/// fakes in tests — no network, no external server in tests).
pub trait McpTransport {
    fn request(&mut self, method: &str, params: Value) -> Result<Value, String>;
    fn notify(&mut self, method: &str, params: Value) -> Result<(), String>;
}

/// Production stdio transport: one long-lived child per server; reader
/// thread + channel so per-call timeouts are real.
pub struct StdioMcpTransport {
    stdin: ChildStdin,
    lines: mpsc::Receiver<String>,
    child: Child,
    next_id: u64,
    timeout: Duration,
}

impl StdioMcpTransport {
    pub fn spawn(command: &str, args: &[String]) -> Result<Self, String> {
        let mut child = Command::new(command)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("mcp server {command:?} failed to start: {e}"))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "mcp server stdin unavailable".to_owned())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "mcp server stdout unavailable".to_owned())?;
        let (tx, rx) = mpsc::channel::<String>();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                if tx.send(line).is_err() {
                    break;
                }
            }
        });
        Ok(Self {
            stdin,
            lines: rx,
            child,
            next_id: 1,
            timeout: Duration::from_millis(MCP_CALL_TIMEOUT_MS),
        })
    }

    fn write_line(&mut self, value: &Value) -> Result<(), String> {
        let mut line = serde_json::to_string(value)
            .map_err(|e| format!("mcp request serialisation failed: {e}"))?;
        line.push('\n');
        self.stdin
            .write_all(line.as_bytes())
            .and_then(|_| self.stdin.flush())
            .map_err(|e| format!("mcp server write failed: {e}"))
    }
}

impl Drop for StdioMcpTransport {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl McpTransport for StdioMcpTransport {
    fn request(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id;
        self.next_id += 1;
        self.write_line(&json!({"jsonrpc":"2.0","id":id,"method":method,"params":params}))?;
        let deadline = std::time::Instant::now() + self.timeout;
        loop {
            let timeout = || {
                format!(
                    "mcp {method} timed out after {} ms",
                    self.timeout.as_millis()
                )
            };
            let remain = deadline
                .checked_duration_since(std::time::Instant::now())
                .ok_or_else(timeout)?;
            let line = self.lines.recv_timeout(remain).map_err(|_| timeout())?;
            let value: Value = serde_json::from_str(&line)
                .map_err(|e| format!("mcp server sent invalid JSON: {e}"))?;
            if value.get("id").and_then(Value::as_u64) != Some(id) {
                continue; // notification/other id: keep reading until ours arrives
            }
            if let Some(error) = value.get("error") {
                return Err(format!("mcp {method} failed: {error}"));
            }
            return Ok(value.get("result").cloned().unwrap_or(Value::Null));
        }
    }

    fn notify(&mut self, method: &str, params: Value) -> Result<(), String> {
        self.write_line(&json!({"jsonrpc":"2.0","method":method,"params":params}))
    }
}
