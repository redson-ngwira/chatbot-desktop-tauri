//! CDP request/response plumbing and the loopback DevTools HTTP
//! discovery endpoints used by [`super::ChromiumDriver`].

use std::env;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde_json::{Value, json};

use super::super::{BrowserError, ws::WsClient};

pub(super) fn transport(detail: impl Into<String>) -> BrowserError {
    BrowserError::Transport {
        detail: detail.into(),
    }
}

/// One CDP request/response exchange (events and stale responses are
/// skipped until the matching `id` arrives).
pub(super) fn ws_call(
    ws: &mut WsClient,
    next_id: &mut i64,
    session_id: Option<&str>,
    method: &str,
    params: Value,
) -> Result<Value, BrowserError> {
    let id = *next_id;
    *next_id += 1;
    let mut message = json!({ "id": id, "method": method, "params": params });
    if let Some(session) = session_id {
        message["sessionId"] = json!(session);
    }
    let text = message.to_string();
    ws.send_text(&text)?;
    loop {
        let raw = ws.recv_message()?;
        let msg: Value = serde_json::from_str(&raw).map_err(|e| BrowserError::Protocol {
            detail: format!("unparseable CDP message for {method}: {e}"),
        })?;
        if msg.get("id").and_then(Value::as_i64) != Some(id) {
            continue;
        }
        if let Some(error) = msg.get("error") {
            let detail = error
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("unknown CDP error");
            return Err(BrowserError::Protocol {
                detail: format!("{method}: {detail}"),
            });
        }
        return Ok(msg.get("result").cloned().unwrap_or(Value::Null));
    }
}

/// Pull a `webSocketDebuggerUrl` value out of a DevTools HTTP JSON
/// body by string search (robust before full JSON parsing matters).
pub(super) fn extract_ws_url(body: &str) -> Option<String> {
    let key = body.find("\"webSocketDebuggerUrl\"")?;
    let rest = &body[key + "\"webSocketDebuggerUrl\"".len()..];
    let colon = rest.find(':')?;
    let rest = rest[colon + 1..].trim_start();
    let rest = rest.strip_prefix('"')?;
    let end = rest.find('"')?;
    Some(rest[..end].to_string())
}

/// Find the page-level websocket URL in a `/json/list` body.
pub(super) fn find_page_ws_url(body: &str) -> Option<String> {
    let targets: Value = serde_json::from_str(body).ok()?;
    for target in targets.as_array()? {
        if target.get("type").and_then(Value::as_str) == Some("page")
            && let Some(url) = target.get("webSocketDebuggerUrl").and_then(Value::as_str)
        {
            return Some(url.to_string());
        }
    }
    None
}

pub(super) fn free_port() -> Result<u16, BrowserError> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| transport(format!("binding ephemeral port: {e}")))?;
    Ok(listener
        .local_addr()
        .map_err(|e| transport(format!("ephemeral port address: {e}")))?
        .port())
}

/// Minimal HTTP/1.1 GET against the loopback DevTools endpoints.
/// Handles `Content-Length` and `chunked` bodies; the request asks
/// for `Connection: close`.
pub(super) fn http_get(port: u16, path: &str) -> Result<String, BrowserError> {
    let mut stream = TcpStream::connect(("127.0.0.1", port))
        .map_err(|e| transport(format!("GET {path}: connect: {e}")))?;
    stream
        .set_read_timeout(Some(Duration::from_secs(2)))
        .map_err(|e| transport(format!("GET {path}: {e}")))?;
    stream
        .set_write_timeout(Some(Duration::from_secs(2)))
        .map_err(|e| transport(format!("GET {path}: {e}")))?;
    let request = format!(
        "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\
         Connection: close\r\nAccept: application/json\r\n\r\n"
    );
    stream
        .write_all(request.as_bytes())
        .map_err(|e| transport(format!("GET {path}: write: {e}")))?;

    let mut reader = BufReader::new(stream);
    let mut status_line = String::new();
    let n = reader
        .read_line(&mut status_line)
        .map_err(|e| transport(format!("GET {path}: read: {e}")))?;
    if n == 0 {
        return Err(transport(format!("GET {path}: empty response")));
    }
    let status: u32 = status_line
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .unwrap_or(0);

    let mut content_length: Option<usize> = None;
    let mut chunked = false;
    loop {
        let mut line = String::new();
        let n = reader
            .read_line(&mut line)
            .map_err(|e| transport(format!("GET {path}: read headers: {e}")))?;
        if n == 0 || line == "\r\n" || line == "\n" {
            break;
        }
        if let Some((name, value)) = line.trim().split_once(':') {
            match name.trim().to_ascii_lowercase().as_str() {
                "content-length" => content_length = value.trim().parse().ok(),
                "transfer-encoding" => {
                    chunked = value.to_ascii_lowercase().contains("chunked");
                }
                _ => {}
            }
        }
    }
    if status != 200 {
        return Err(transport(format!("GET {path} -> HTTP {status}")));
    }

    let body: Vec<u8> = if chunked {
        read_chunked(&mut reader, path)?
    } else if let Some(len) = content_length {
        let mut buf = vec![0u8; len];
        reader
            .read_exact(&mut buf)
            .map_err(|e| transport(format!("GET {path}: read body: {e}")))?;
        buf
    } else {
        let mut buf = Vec::new();
        let _ = reader.read_to_end(&mut buf);
        buf
    };
    Ok(String::from_utf8_lossy(&body).into_owned())
}

fn read_chunked(reader: &mut BufReader<TcpStream>, path: &str) -> Result<Vec<u8>, BrowserError> {
    let mut out = Vec::new();
    loop {
        let mut line = String::new();
        let n = reader
            .read_line(&mut line)
            .map_err(|e| transport(format!("GET {path}: chunk size: {e}")))?;
        if n == 0 {
            break;
        }
        let size_str = line.trim().split(';').next().unwrap_or("");
        let size = usize::from_str_radix(size_str, 16).unwrap_or(0);
        if size == 0 {
            loop {
                let mut trailer = String::new();
                let n = reader
                    .read_line(&mut trailer)
                    .map_err(|e| transport(format!("GET {path}: chunk trailer: {e}")))?;
                if n == 0 || trailer == "\r\n" || trailer == "\n" {
                    break;
                }
            }
            break;
        }
        let start = out.len();
        out.resize(start + size, 0);
        reader
            .read_exact(&mut out[start..])
            .map_err(|e| transport(format!("GET {path}: chunk body: {e}")))?;
        let mut crlf = String::new();
        let _ = reader.read_line(&mut crlf);
    }
    Ok(out)
}

pub(super) fn href_matches(actual: &str, expected: &str) -> bool {
    actual == expected || actual.trim_end_matches('/') == expected.trim_end_matches('/')
}

/// Element-pick script. `__X__`/`__Y__` are replaced with the CSS
/// pixel coordinates before evaluation. Returns
/// `{selector, tag, text, rect:{x,y,width,height}}` or `null`.
pub(super) const PICK_SCRIPT: &str = r#"(() => {
  const el = document.elementFromPoint(__X__, __Y__);
  if (!el) return null;
  const esc = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, (c) => '\\' + c);
  let selector = '';
  if (el.id) {
    selector = '#' + esc(el.id);
  } else {
    const parts = [];
    let node = el;
    for (let i = 0; i < 5 && node && node.nodeType === 1; i++) {
      let part = node.tagName.toLowerCase();
      const parent = node.parentElement;
      if (parent) {
        let n = 1;
        let sib = node;
        while ((sib = sib.previousElementSibling) !== null) {
          if (sib.tagName === node.tagName) n += 1;
        }
        part += ':nth-of-type(' + n + ')';
      }
      parts.unshift(part);
      node = parent;
      if (node && node.id) { parts.unshift('#' + esc(node.id)); break; }
    }
    selector = parts.join(' > ');
  }
  const r = el.getBoundingClientRect();
  const text = ((el.innerText || el.textContent || '') + '').trim().slice(0, 120);
  return { selector: selector, tag: el.tagName.toLowerCase(), text: text,
           rect: { x: r.x, y: r.y, width: r.width, height: r.height } };
})()"#;

pub(super) fn is_executable(path: &Path) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        meta.mode() & 0o111 != 0
    }
    #[cfg(not(unix))]
    {
        true
    }
}

pub(super) fn temp_profile_dir() -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    env::temp_dir().join(format!(
        "redchats-agent-browser-{}-{nanos}",
        std::process::id()
    ))
}
