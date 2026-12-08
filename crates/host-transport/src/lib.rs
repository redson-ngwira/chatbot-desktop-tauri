//! Transports for the app-server surface.
//!
//! A [`Transport`] carries NDJSON lines: [`Transport::send_line`]
//! sends one line (no newline handling required of callers beyond
//! what an impl adds) and [`Transport::recv_line`] returns the next
//! line without its terminator, or `None` on EOF.
//!
//! Two impls: [`StdioTransport`] over any `BufRead`/`Write` pair and
//! [`MemoryTransport`], an in-memory endpoint pair for tests. The
//! memory recv blocks on a [`std::sync::Condvar`] until a line arrives
//! or the channel closes — it never busy-waits and never returns a
//! spurious EOF while the peer is still open.

use std::collections::VecDeque;
use std::io::{BufRead, Write};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};

/// Failures from a [`Transport`].
#[derive(Debug, thiserror::Error)]
pub enum TransportError {
    #[error("transport io error: {0}")]
    Io(#[from] std::io::Error),
    #[error("transport closed")]
    Closed,
}

/// A line-oriented, NDJSON-capable transport.
///
/// `recv_line` returns `Ok(None)` only at EOF (the peer closed its
/// send side and every queued line has been drained). Sending on a
/// closed transport is [`TransportError::Closed`].
pub trait Transport: Send {
    fn send_line(&mut self, line: &str) -> Result<(), TransportError>;
    fn recv_line(&mut self) -> Result<Option<String>, TransportError>;
}

/// [`Transport`] over a buffered reader and a writer (e.g. stdio).
pub struct StdioTransport<R: BufRead, W: Write> {
    reader: R,
    writer: W,
}

impl<R: BufRead, W: Write> StdioTransport<R, W> {
    pub fn new(reader: R, writer: W) -> Self {
        Self { reader, writer }
    }

    pub fn reader(&self) -> &R {
        &self.reader
    }

    pub fn writer(&self) -> &W {
        &self.writer
    }

    pub fn into_inner(self) -> (R, W) {
        (self.reader, self.writer)
    }
}

impl<R: BufRead + Send, W: Write + Send> Transport for StdioTransport<R, W> {
    fn send_line(&mut self, line: &str) -> Result<(), TransportError> {
        self.writer.write_all(line.as_bytes())?;
        if !line.ends_with('\n') {
            self.writer.write_all(b"\n")?;
        }
        self.writer.flush()?;
        Ok(())
    }

    fn recv_line(&mut self) -> Result<Option<String>, TransportError> {
        let mut buf = String::new();
        if self.reader.read_line(&mut buf)? == 0 {
            return Ok(None);
        }
        if buf.ends_with('\n') {
            buf.pop();
            if buf.ends_with('\r') {
                buf.pop();
            }
        }
        Ok(Some(buf))
    }
}

/// One direction of a [`MemoryTransport`] pair: a FIFO queue plus the
/// two close flags. `send_closed` is set by the writing endpoint
/// (EOF for the reader once drained); `recv_closed` is set by the
/// reading endpoint (further sends fail with [`TransportError::Closed`]).
struct Channel {
    state: Mutex<ChannelState>,
    ready: Condvar,
}

struct ChannelState {
    queue: VecDeque<String>,
    send_closed: bool,
    recv_closed: bool,
}

impl Channel {
    fn new() -> Self {
        Self {
            state: Mutex::new(ChannelState {
                queue: VecDeque::new(),
                send_closed: false,
                recv_closed: false,
            }),
            ready: Condvar::new(),
        }
    }

    fn lock(&self) -> Result<MutexGuard<'_, ChannelState>, TransportError> {
        self.state.lock().map_err(|_| TransportError::Closed)
    }

    fn push(&self, line: String) -> Result<(), TransportError> {
        let mut state = self.lock()?;
        if state.send_closed || state.recv_closed {
            return Err(TransportError::Closed);
        }
        state.queue.push_back(line);
        self.ready.notify_one();
        Ok(())
    }

    fn pop(&self) -> Result<Option<String>, TransportError> {
        let mut state = self.lock()?;
        loop {
            if let Some(line) = state.queue.pop_front() {
                return Ok(Some(line));
            }
            if state.send_closed || state.recv_closed {
                return Ok(None);
            }
            state = self.ready.wait(state).map_err(|_| TransportError::Closed)?;
        }
    }

    fn close_send(&self) -> Result<(), TransportError> {
        self.lock()?.send_closed = true;
        self.ready.notify_all();
        Ok(())
    }

    fn close_recv(&self) -> Result<(), TransportError> {
        self.lock()?.recv_closed = true;
        self.ready.notify_all();
        Ok(())
    }
}

/// One endpoint of an in-memory pair (see [`MemoryTransport::pair`]).
///
/// `send_line` pushes onto the peer's inbound queue; `recv_line`
/// blocks until the peer sends or closes. Dropping an endpoint (or
/// calling [`MemoryTransport::close`]) closes both directions: the
/// peer's recv drains then EOFs, and the peer's sends fail `Closed`.
pub struct MemoryTransport {
    inbound: Arc<Channel>,
    outbound: Arc<Channel>,
    closed: bool,
}

impl MemoryTransport {
    /// A connected pair: lines sent on one end are received on the other.
    pub fn pair() -> (Self, Self) {
        let a = Arc::new(Channel::new());
        let b = Arc::new(Channel::new());
        (
            Self {
                inbound: Arc::clone(&a),
                outbound: Arc::clone(&b),
                closed: false,
            },
            Self {
                inbound: b,
                outbound: a,
                closed: false,
            },
        )
    }

    /// Close both directions (idempotent). The peer drains any queued
    /// lines, then sees EOF; further peer sends fail `Closed`.
    pub fn close(&mut self) {
        if self.closed {
            return;
        }
        self.closed = true;
        // Best effort: a poisoned lock only means the channel is gone.
        let _ = self.outbound.close_send();
        let _ = self.inbound.close_recv();
    }

    /// Half-close the send side only: the peer drains queued lines,
    /// then sees EOF, while this endpoint can still receive. Dropping
    /// the endpoint and [`MemoryTransport::close`] close both sides.
    pub fn close_send(&mut self) {
        let _ = self.outbound.close_send();
    }
}

impl Transport for MemoryTransport {
    fn send_line(&mut self, line: &str) -> Result<(), TransportError> {
        if self.closed {
            return Err(TransportError::Closed);
        }
        self.outbound.push(line.to_owned())
    }

    fn recv_line(&mut self) -> Result<Option<String>, TransportError> {
        self.inbound.pop()
    }
}

impl Drop for MemoryTransport {
    fn drop(&mut self) {
        self.close();
    }
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use super::*;

    #[test]
    fn stdio_round_trips_lines_and_eofs() {
        let mut transport = StdioTransport::new(Cursor::new(b"one\ntwo\r\n".to_vec()), Vec::new());
        assert_eq!(transport.recv_line().unwrap().as_deref(), Some("one"));
        assert_eq!(transport.recv_line().unwrap().as_deref(), Some("two"));
        assert_eq!(transport.recv_line().unwrap(), None);

        transport.send_line("out").unwrap();
        transport.send_line("already\n").unwrap();
        let (_, written) = transport.into_inner();
        assert_eq!(written, b"out\nalready\n");
    }

    #[test]
    fn memory_pair_delivers_in_order_then_eofs_on_close() {
        let (mut a, mut b) = MemoryTransport::pair();
        a.send_line("first").unwrap();
        b.send_line("reply").unwrap();
        a.send_line("second").unwrap();

        assert_eq!(b.recv_line().unwrap().as_deref(), Some("first"));
        assert_eq!(b.recv_line().unwrap().as_deref(), Some("second"));
        assert_eq!(a.recv_line().unwrap().as_deref(), Some("reply"));

        a.close();
        assert_eq!(b.recv_line().unwrap(), None);
        // The closed direction refuses further sends on both ends.
        assert!(matches!(b.send_line("late"), Err(TransportError::Closed)));
        assert!(matches!(a.send_line("late"), Err(TransportError::Closed)));
    }

    #[test]
    fn memory_recv_blocks_until_the_peer_sends() {
        let (mut a, mut b) = MemoryTransport::pair();
        let echo = std::thread::spawn(move || {
            let line = b.recv_line().unwrap().expect("a line arrives");
            b.send_line(&line.to_uppercase()).unwrap();
        });
        a.send_line("ping").unwrap();
        assert_eq!(a.recv_line().unwrap().as_deref(), Some("PING"));
        echo.join().unwrap();
    }

    #[test]
    fn dropping_an_endpoint_eofs_the_peer_after_draining() {
        let (mut a, b) = MemoryTransport::pair();
        a.send_line("queued").unwrap();
        drop(b);
        // `a` was the sender; drop closes b->a, so a drains nothing
        // new: EOF. Sending into the dropped end fails Closed.
        assert_eq!(a.recv_line().unwrap(), None);
        assert!(matches!(a.send_line("late"), Err(TransportError::Closed)));
    }

    #[test]
    fn close_send_half_closes_so_eof_is_observable() {
        let (mut a, mut b) = MemoryTransport::pair();
        a.close_send();
        assert_eq!(b.recv_line().unwrap(), None);
        // The other direction still works.
        b.send_line("still open").unwrap();
        assert_eq!(a.recv_line().unwrap().as_deref(), Some("still open"));
    }
}
