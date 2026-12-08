//! In-memory, bounded, searchable message history.
//!
//! Entries are kept in record (oldest-first) order. [`MessageHistory`]
//! is a plain `Vec` behind a capacity cap: recording past the cap
//! evicts the oldest entry. Suitable for session-scoped search over
//! recent conversation; durable history lives in other crates/stores.

use serde::{Deserialize, Serialize};

/// Default retention cap for [`MessageHistory::new`].
pub const DEFAULT_CAP: usize = 10_000;

/// One recorded message / one search result. The same shape serves
/// both roles so search/recent can return stored entries directly.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HistoryHit {
    pub thread_id: String,
    pub message_id: String,
    pub text: String,
    pub ts_ms: u64,
}

/// Bounded in-memory history, oldest-first internally.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MessageHistory {
    cap: usize,
    entries: Vec<HistoryHit>,
}

impl Default for MessageHistory {
    fn default() -> Self {
        Self::new()
    }
}

impl MessageHistory {
    /// Empty history retaining up to [`DEFAULT_CAP`] entries.
    pub fn new() -> Self {
        Self::with_capacity(DEFAULT_CAP)
    }

    /// Empty history retaining up to `cap` entries. `cap == 0`
    /// retains nothing (every record is immediately evicted).
    pub fn with_capacity(cap: usize) -> Self {
        Self {
            cap,
            entries: Vec::new(),
        }
    }

    pub fn cap(&self) -> usize {
        self.cap
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    /// All retained entries, oldest-first.
    pub fn entries(&self) -> &[HistoryHit] {
        &self.entries
    }

    pub fn clear(&mut self) {
        self.entries.clear();
    }

    /// Record a message. When the store is at capacity the oldest
    /// entry is evicted first (regardless of thread).
    pub fn record(
        &mut self,
        thread_id: impl Into<String>,
        message_id: impl Into<String>,
        text: impl Into<String>,
        ts_ms: u64,
    ) {
        if self.cap == 0 {
            return;
        }
        self.entries.push(HistoryHit {
            thread_id: thread_id.into(),
            message_id: message_id.into(),
            text: text.into(),
            ts_ms,
        });
        while self.entries.len() > self.cap {
            self.entries.remove(0);
        }
    }

    /// Case-insensitive substring search over message text, across all
    /// threads, oldest-first. An empty query matches everything.
    pub fn search(&self, query: &str) -> Vec<HistoryHit> {
        if query.is_empty() {
            return self.entries.clone();
        }
        let needle = query.to_lowercase();
        self.entries
            .iter()
            .filter(|entry| entry.text.to_lowercase().contains(&needle))
            .cloned()
            .collect()
    }

    /// Up to `n` most recent entries for one thread, newest-first.
    pub fn recent(&self, thread_id: &str, n: usize) -> Vec<HistoryHit> {
        self.entries
            .iter()
            .rev()
            .filter(|entry| entry.thread_id == thread_id)
            .take(n)
            .cloned()
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn texts(hits: &[HistoryHit]) -> Vec<&str> {
        hits.iter().map(|hit| hit.text.as_str()).collect()
    }

    #[test]
    fn search_is_case_insensitive_substring_oldest_first() {
        let mut history = MessageHistory::new();
        history.record("t1", "m1", "Hello World", 100);
        history.record("t2", "m2", "say hello again", 200);
        history.record("t1", "m3", "unrelated", 300);
        history.record("t1", "m4", "HELLO last", 400);

        for query in ["hello", "HELLO", "HeLLo"] {
            let hits = history.search(query);
            assert_eq!(
                texts(&hits),
                ["Hello World", "say hello again", "HELLO last"],
                "{query}"
            );
            assert_eq!(hits[0].thread_id, "t1");
            assert_eq!(hits[1].thread_id, "t2");
            assert_eq!(hits[1].message_id, "m2");
            assert_eq!(hits[2].ts_ms, 400);
        }
        assert!(history.search("absent").is_empty());
        // Empty query matches everything, oldest-first.
        assert_eq!(history.search("").len(), 4);
    }

    #[test]
    fn cap_evicts_oldest() {
        let mut history = MessageHistory::with_capacity(2);
        history.record("t1", "m1", "first", 1);
        history.record("t1", "m2", "second", 2);
        history.record("t2", "m3", "third", 3);

        assert_eq!(history.len(), 2);
        assert_eq!(texts(history.entries()), ["second", "third"]);
        assert!(history.search("first").is_empty());

        // A zero cap retains nothing.
        let mut empty = MessageHistory::with_capacity(0);
        empty.record("t1", "m1", "gone", 1);
        assert!(empty.is_empty());
    }

    #[test]
    fn default_cap_is_10000() {
        assert_eq!(MessageHistory::new().cap(), DEFAULT_CAP);
        assert_eq!(MessageHistory::default().cap(), 10_000);
    }

    #[test]
    fn recent_returns_newest_first_for_one_thread() {
        let mut history = MessageHistory::new();
        history.record("t1", "m1", "a", 100);
        history.record("t2", "m2", "other thread", 200);
        history.record("t1", "m3", "b", 300);
        history.record("t1", "m4", "c", 400);

        assert_eq!(texts(&history.recent("t1", 2)), ["c", "b"]);
        assert_eq!(texts(&history.recent("t1", 10)), ["c", "b", "a"]);
        assert!(history.recent("t1", 0).is_empty());
        assert!(history.recent("missing", 5).is_empty());
        assert_eq!(history.recent("t2", 1)[0].text, "other thread");
    }
}
