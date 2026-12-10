//! Minimal WebSocket client for Chrome DevTools Protocol endpoints.
//!
//! Implements just enough of RFC 6455 for a loopback CDP socket:
//! client connects via HTTP Upgrade, sends masked text frames, and
//! reads server frames (handling fragmentation, ping→pong, and
//! close). No TLS (`ws://` loopback only).

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;

use super::BrowserError;

const OP_CONTINUATION: u8 = 0;
const OP_TEXT: u8 = 1;
const OP_BINARY: u8 = 2;
const OP_CLOSE: u8 = 8;
const OP_PING: u8 = 9;
const OP_PONG: u8 = 10;

/// Largest single frame payload accepted from the peer (64 MiB).
const MAX_FRAME_LEN: u64 = 64 * 1024 * 1024;

fn transport(detail: impl Into<String>) -> BrowserError {
    BrowserError::Transport {
        detail: detail.into(),
    }
}

fn io_transport(e: std::io::Error) -> BrowserError {
    transport(format!("websocket io: {e}"))
}

/// Splitmix64-seeded bytes; only used for the handshake key and frame
/// masks, where unpredictability barely matters (loopback peer).
fn random_bytes(len: usize) -> Vec<u8> {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let mut state = (nanos as u64)
        ^ ((nanos >> 64) as u64)
        ^ ((u64::from(std::process::id())) << 32)
        ^ 0x2545_F491_4F6C_DD1D;
    let mut out = Vec::with_capacity(len);
    while out.len() < len {
        state = state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^= z >> 31;
        out.extend_from_slice(&z.to_le_bytes());
    }
    out.truncate(len);
    out
}

/// Parse a `ws://host[:port][/path]` URL into `(host, port, path)`.
pub fn parse_ws_url(url: &str) -> Result<(String, u16, String), BrowserError> {
    let rest = url
        .strip_prefix("ws://")
        .ok_or_else(|| transport(format!("unsupported websocket URL (need ws://): {url}")))?;
    let (authority, path) = match rest.find('/') {
        Some(i) => (&rest[..i], rest[i..].to_string()),
        None => (rest, "/".to_string()),
    };
    let (host, port) = if let Some(stripped) = authority.strip_prefix('[') {
        // IPv6 literal: [::1]:9222
        let end = stripped
            .find(']')
            .ok_or_else(|| transport(format!("malformed websocket URL authority: {authority}")))?;
        let host = stripped[..end].to_string();
        let tail = &stripped[end + 1..];
        let port = tail
            .strip_prefix(':')
            .map(|p| p.parse::<u16>())
            .transpose()
            .map_err(|e| transport(format!("bad websocket port in {url}: {e}")))?
            .unwrap_or(80);
        (host, port)
    } else if let Some(i) = authority.rfind(':') {
        let port = authority[i + 1..]
            .parse::<u16>()
            .map_err(|e| transport(format!("bad websocket port in {url}: {e}")))?;
        (authority[..i].to_string(), port)
    } else {
        (authority.to_string(), 80)
    };
    if host.is_empty() {
        return Err(transport(format!("missing host in websocket URL: {url}")));
    }
    Ok((host, port, path))
}

/// One CDP websocket connection (loopback, plaintext).
pub struct WsClient {
    writer: TcpStream,
    reader: BufReader<TcpStream>,
}

impl WsClient {
    /// Connect to `ws://host:port/path` and complete the Upgrade
    /// handshake, validating the `101 Switching Protocols` status.
    pub fn connect(host: &str, port: u16, path: &str) -> Result<Self, BrowserError> {
        let stream = TcpStream::connect((host, port)).map_err(io_transport)?;
        stream
            .set_read_timeout(Some(Duration::from_secs(30)))
            .map_err(io_transport)?;
        stream
            .set_write_timeout(Some(Duration::from_secs(30)))
            .map_err(io_transport)?;
        let mut writer = stream.try_clone().map_err(io_transport)?;

        let key = STANDARD.encode(random_bytes(16));
        let host_header = if host.contains(':') {
            format!("[{host}]:{port}")
        } else {
            format!("{host}:{port}")
        };
        let request = format!(
            "GET {path} HTTP/1.1\r\n\
             Host: {host_header}\r\n\
             Upgrade: websocket\r\n\
             Connection: Upgrade\r\n\
             Sec-WebSocket-Key: {key}\r\n\
             Sec-WebSocket-Version: 13\r\n\
             \r\n"
        );
        writer.write_all(request.as_bytes()).map_err(io_transport)?;
        writer.flush().map_err(io_transport)?;

        let mut reader = BufReader::new(stream);
        let mut status_line = String::new();
        let n = reader.read_line(&mut status_line).map_err(io_transport)?;
        if n == 0 {
            return Err(transport("websocket handshake: empty response"));
        }
        let status = status_line.split_whitespace().nth(1).unwrap_or("");
        if status != "101" {
            return Err(transport(format!(
                "websocket handshake rejected: status line {:?}",
                status_line.trim()
            )));
        }
        // Drain remaining handshake headers. The Sec-WebSocket-Accept
        // value is not verified (that would need a SHA-1); a 101 from
        // a loopback peer we just spawned is sufficient here.
        loop {
            let mut line = String::new();
            let n = reader.read_line(&mut line).map_err(io_transport)?;
            if n == 0 || line == "\r\n" || line == "\n" {
                break;
            }
        }

        Ok(Self { writer, reader })
    }

    /// Connect using a `ws://…` URL as advertised by DevTools HTTP.
    pub fn connect_url(url: &str) -> Result<Self, BrowserError> {
        let (host, port, path) = parse_ws_url(url)?;
        Self::connect(&host, port, &path)
    }

    /// Send one masked FIN text frame.
    pub fn send_text(&mut self, text: &str) -> Result<(), BrowserError> {
        self.send_frame(OP_TEXT, text.as_bytes())
    }

    fn send_pong(&mut self, payload: &[u8]) -> Result<(), BrowserError> {
        self.send_frame(OP_PONG, payload)
    }

    fn send_frame(&mut self, opcode: u8, payload: &[u8]) -> Result<(), BrowserError> {
        let mask: [u8; 4] = random_bytes(4).try_into().expect("4 random bytes");
        let mut frame = Vec::with_capacity(payload.len() + 14);
        frame.push(0x80 | opcode);
        let len = payload.len() as u64;
        if len < 126 {
            frame.push(0x80 | (len as u8));
        } else if len <= u64::from(u16::MAX) {
            frame.push(0x80 | 126);
            frame.extend_from_slice(&(len as u16).to_be_bytes());
        } else {
            frame.push(0x80 | 127);
            frame.extend_from_slice(&len.to_be_bytes());
        }
        frame.extend_from_slice(&mask);
        frame.extend(payload.iter().enumerate().map(|(i, b)| b ^ mask[i % 4]));
        self.writer.write_all(&frame).map_err(io_transport)?;
        self.writer.flush().map_err(io_transport)
    }

    /// Receive one complete text message, reassembling continuation
    /// frames and answering pings with (masked) pongs along the way.
    /// A close frame or EOF is a transport error.
    pub fn recv_message(&mut self) -> Result<String, BrowserError> {
        let mut fragments: Option<Vec<u8>> = None;
        loop {
            let mut head = [0u8; 2];
            self.reader.read_exact(&mut head).map_err(io_transport)?;
            let fin = head[0] & 0x80 != 0;
            let opcode = head[0] & 0x0f;
            let masked = head[1] & 0x80 != 0;
            let mut len = u64::from(head[1] & 0x7f);
            if len == 126 {
                let mut ext = [0u8; 2];
                self.reader.read_exact(&mut ext).map_err(io_transport)?;
                len = u64::from(u16::from_be_bytes(ext));
            } else if len == 127 {
                let mut ext = [0u8; 8];
                self.reader.read_exact(&mut ext).map_err(io_transport)?;
                len = u64::from_be_bytes(ext);
            }
            if len > MAX_FRAME_LEN {
                return Err(transport(format!("websocket frame too large: {len} bytes")));
            }
            let mask_key: Option<[u8; 4]> = if masked {
                let mut key = [0u8; 4];
                self.reader.read_exact(&mut key).map_err(io_transport)?;
                Some(key)
            } else {
                None
            };
            let mut payload = vec![0u8; len as usize];
            self.reader.read_exact(&mut payload).map_err(io_transport)?;
            if let Some(key) = mask_key {
                for (i, b) in payload.iter_mut().enumerate() {
                    *b ^= key[i % 4];
                }
            }

            match opcode {
                OP_PING => self.send_pong(&payload)?,
                OP_PONG => {}
                OP_CLOSE => {
                    return Err(transport("websocket closed by peer"));
                }
                OP_TEXT | OP_BINARY => {
                    if fin {
                        let mut data = fragments.take().unwrap_or_default();
                        data.extend_from_slice(&payload);
                        return bytes_to_string(data);
                    }
                    fragments = Some(payload);
                }
                OP_CONTINUATION => {
                    let Some(buf) = fragments.as_mut() else {
                        return Err(transport("unexpected websocket continuation frame"));
                    };
                    buf.extend_from_slice(&payload);
                    if fin {
                        let data = fragments.take().expect("fragment buffer present");
                        return bytes_to_string(data);
                    }
                }
                other => {
                    return Err(transport(format!("unknown websocket opcode {other}")));
                }
            }
        }
    }
}

fn bytes_to_string(bytes: Vec<u8>) -> Result<String, BrowserError> {
    String::from_utf8(bytes).map_err(|e| transport(format!("websocket message is not UTF-8: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_devtools_urls() {
        let (host, port, path) =
            parse_ws_url("ws://127.0.0.1:9222/devtools/page/ABC").expect("parse");
        assert_eq!(host, "127.0.0.1");
        assert_eq!(port, 9222);
        assert_eq!(path, "/devtools/page/ABC");

        let (host, port, path) = parse_ws_url("ws://localhost/devtools").expect("parse");
        assert_eq!(
            (host.as_str(), port, path.as_str()),
            ("localhost", 80, "/devtools")
        );

        let (host, port, _) = parse_ws_url("ws://[::1]:9222/x").expect("parse");
        assert_eq!((host.as_str(), port), ("::1", 9222));

        assert!(matches!(
            parse_ws_url("http://127.0.0.1:9222/x"),
            Err(BrowserError::Transport { .. })
        ));
    }

    #[test]
    fn random_bytes_have_requested_len() {
        assert_eq!(random_bytes(16).len(), 16);
        assert_eq!(random_bytes(4).len(), 4);
        assert!(random_bytes(0).is_empty());
    }
}
