//! Bounded scrollback ring shared by terminal sessions.
//!
//! [`ScrollbackRing`] keeps at most `capacity` lines, evicting the oldest
//! once full. A session snapshots it for full history and drains
//! unseen lines by tracking an absolute cursor (see
//! [`ScrollbackRing::lines_since`]), so eviction never panics or
//! resurrects lines: a stale cursor simply starts at the oldest
//! retained line.

use std::collections::VecDeque;

use serde::{Deserialize, Serialize};

/// Default scrollback bound when a caller does not pick one.
pub const DEFAULT_CAPACITY: usize = 1000;

/// Which child stream a scrollback line came from.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Stream {
    /// Child stdout.
    Out,
    /// Child stderr.
    Err,
}

/// One line of terminal output, tagged with its source stream.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScrollLine {
    /// stdout vs stderr.
    pub stream: Stream,
    /// Line text without its trailing newline.
    pub text: String,
}

impl ScrollLine {
    /// Build an stdout line.
    pub fn out(text: impl Into<String>) -> Self {
        Self {
            stream: Stream::Out,
            text: text.into(),
        }
    }

    /// Build a stderr line.
    pub fn err(text: impl Into<String>) -> Self {
        Self {
            stream: Stream::Err,
            text: text.into(),
        }
    }
}

/// Fixed-capacity ring of [`ScrollLine`]s; oldest lines evict first.
#[derive(Clone, Debug)]
pub struct ScrollbackRing {
    capacity: usize,
    lines: VecDeque<ScrollLine>,
    /// Absolute count ever pushed (retained + evicted).
    total_pushed: u64,
}

impl Default for ScrollbackRing {
    fn default() -> Self {
        Self::new(DEFAULT_CAPACITY)
    }
}

impl ScrollbackRing {
    /// New ring holding at most `capacity` lines. `0` clamps to `1`
    /// so a session can never hold less than its newest line.
    pub fn new(capacity: usize) -> Self {
        Self {
            capacity: capacity.max(1),
            lines: VecDeque::new(),
            total_pushed: 0,
        }
    }

    /// Maximum retained lines.
    pub fn capacity(&self) -> usize {
        self.capacity
    }

    /// Retained lines right now.
    pub fn len(&self) -> usize {
        self.lines.len()
    }

    /// Whether no lines are retained.
    pub fn is_empty(&self) -> bool {
        self.lines.is_empty()
    }

    /// Absolute lines ever pushed, including evicted ones. This is
    /// the cursor space [`Self::lines_since`] works in.
    pub fn total_pushed(&self) -> u64 {
        self.total_pushed
    }

    /// Push a line, evicting the oldest when at capacity.
    pub fn push(&mut self, line: ScrollLine) {
        if self.lines.len() == self.capacity {
            self.lines.pop_front();
        }
        self.lines.push_back(line);
        self.total_pushed += 1;
    }

    /// Snapshot of retained lines, oldest first.
    pub fn snapshot(&self) -> Vec<ScrollLine> {
        self.lines.iter().cloned().collect()
    }

    /// Lines pushed after absolute `cursor`, plus the new cursor to
    /// pass next time. If `cursor` points at evicted history, returns
    /// everything still retained (best available) — never panics.
    pub fn lines_since(&self, cursor: u64) -> (Vec<ScrollLine>, u64) {
        let total = self.total_pushed;
        let retained_start = total.saturating_sub(self.lines.len() as u64);
        let start = cursor.max(retained_start);
        let skip = (start - retained_start) as usize;
        let lines = self.lines.iter().skip(skip).cloned().collect();
        (lines, total)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evicts_oldest_beyond_capacity() {
        let mut ring = ScrollbackRing::new(3);
        for i in 0..5 {
            ring.push(ScrollLine::out(format!("line-{i}")));
        }
        assert_eq!(ring.len(), 3);
        assert_eq!(ring.total_pushed(), 5);
        let snapshot = ring.snapshot();
        let texts: Vec<&str> = snapshot.iter().map(|l| l.text.as_str()).collect();
        assert_eq!(texts, ["line-2", "line-3", "line-4"]);
    }

    #[test]
    fn zero_capacity_clamps_to_one() {
        let mut ring = ScrollbackRing::new(0);
        assert_eq!(ring.capacity(), 1);
        ring.push(ScrollLine::err("only"));
        ring.push(ScrollLine::err("newest"));
        assert_eq!(ring.snapshot()[0].text, "newest");
        assert_eq!(ring.snapshot()[0].stream, Stream::Err);
    }

    #[test]
    fn lines_since_tracks_cursor_and_survives_eviction() {
        let mut ring = ScrollbackRing::new(2);
        ring.push(ScrollLine::out("a"));
        let (seen, cursor) = ring.lines_since(0);
        assert_eq!(seen.len(), 1);
        assert_eq!(cursor, 1);

        ring.push(ScrollLine::out("b"));
        ring.push(ScrollLine::out("c")); // evicts "a"
        let (seen, cursor) = ring.lines_since(cursor);
        assert_eq!(
            seen.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(),
            ["b", "c"]
        );
        assert_eq!(cursor, 3);

        // A cursor from before eviction degrades to retained lines.
        let (seen, _) = ring.lines_since(0);
        assert_eq!(seen.len(), 2);
        // An up-to-date cursor drains nothing.
        let (seen, _) = ring.lines_since(cursor);
        assert!(seen.is_empty());
    }

    #[test]
    fn default_capacity_is_1000() {
        assert_eq!(ScrollbackRing::default().capacity(), 1000);
        assert!(ScrollbackRing::default().is_empty());
    }
}
