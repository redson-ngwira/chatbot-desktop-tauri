//! Local bounded span ring.
//!
//! Spans are kept in process memory only — there is no sampler, no
//! exporter, and no OTLP/network transport in this wave. Ids
//! (`trace_id`, `span_id`) and all timestamps are caller-supplied so
//! tests and replays are deterministic.

use std::collections::VecDeque;

use serde::{Deserialize, Serialize};

/// Default ring capacity used by [`TraceRing::default`].
pub const DEFAULT_CAPACITY: usize = 1024;

/// A single locally recorded span.
///
/// `end_ms` is `None` while the span is unfinished. A span is identified
/// by the `(trace_id, span_id)` pair.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Span {
    pub name: String,
    pub trace_id: String,
    pub span_id: String,
    pub start_ms: u64,
    pub end_ms: Option<u64>,
}

impl Span {
    /// An unfinished span starting at the caller-supplied `start_ms`.
    pub fn new(
        name: impl Into<String>,
        trace_id: impl Into<String>,
        span_id: impl Into<String>,
        start_ms: u64,
    ) -> Self {
        Self {
            name: name.into(),
            trace_id: trace_id.into(),
            span_id: span_id.into(),
            start_ms,
            end_ms: None,
        }
    }

    /// Whether [`Span::end`] has been recorded.
    pub fn is_finished(&self) -> bool {
        self.end_ms.is_some()
    }

    /// `end_ms - start_ms` once finished (saturating at 0), else `None`.
    pub fn duration_ms(&self) -> Option<u64> {
        self.end_ms.map(|end| end.saturating_sub(self.start_ms))
    }
}

/// Bounded in-memory ring buffer of [`Span`]s.
///
/// Beginning a span beyond capacity evicts the oldest span (which may
/// be unfinished — callers that need guaranteed completion should end
/// spans promptly). A capacity of `0` retains nothing.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TraceRing {
    buf: VecDeque<Span>,
    capacity: usize,
}

impl Default for TraceRing {
    fn default() -> Self {
        Self::new(DEFAULT_CAPACITY)
    }
}

impl TraceRing {
    /// Create a ring holding at most `capacity` spans.
    pub fn new(capacity: usize) -> Self {
        Self {
            buf: VecDeque::new(),
            capacity,
        }
    }

    /// Alias for [`TraceRing::new`].
    pub fn with_capacity(capacity: usize) -> Self {
        Self::new(capacity)
    }

    /// Maximum number of spans retained.
    pub fn capacity(&self) -> usize {
        self.capacity
    }

    /// Number of spans currently retained.
    pub fn len(&self) -> usize {
        self.buf.len()
    }

    /// Whether the ring currently holds no spans.
    pub fn is_empty(&self) -> bool {
        self.buf.is_empty()
    }

    /// Drop all retained spans. Capacity is unchanged.
    pub fn clear(&mut self) {
        self.buf.clear();
    }

    /// Append a span, evicting the oldest spans first if over capacity.
    pub fn push(&mut self, span: Span) {
        if self.capacity == 0 {
            return;
        }
        self.buf.push_back(span);
        while self.buf.len() > self.capacity {
            self.buf.pop_front();
        }
    }

    /// Begin an unfinished span with caller-supplied ids and start time,
    /// returning the stored span.
    pub fn begin(
        &mut self,
        name: impl Into<String>,
        trace_id: impl Into<String>,
        span_id: impl Into<String>,
        start_ms: u64,
    ) -> Span {
        let span = Span::new(name, trace_id, span_id, start_ms);
        self.push(span.clone());
        span
    }

    /// Alias for [`TraceRing::begin`].
    pub fn start_span(
        &mut self,
        name: impl Into<String>,
        trace_id: impl Into<String>,
        span_id: impl Into<String>,
        start_ms: u64,
    ) -> Span {
        self.begin(name, trace_id, span_id, start_ms)
    }

    /// End the `(trace_id, span_id)` span at `end_ms`, returning the
    /// finished span. Prefers the first matching unfinished span; if
    /// only a finished match exists its `end_ms` is overwritten.
    /// Returns `None` when no retained span matches.
    pub fn end(&mut self, trace_id: &str, span_id: &str, end_ms: u64) -> Option<Span> {
        let idx = self
            .buf
            .iter()
            .position(|s| s.trace_id == trace_id && s.span_id == span_id && s.end_ms.is_none())
            .or_else(|| {
                self.buf
                    .iter()
                    .position(|s| s.trace_id == trace_id && s.span_id == span_id)
            })?;
        let span = &mut self.buf[idx];
        span.end_ms = Some(end_ms);
        Some(span.clone())
    }

    /// Alias for [`TraceRing::end`].
    pub fn finish(&mut self, trace_id: &str, span_id: &str, end_ms: u64) -> Option<Span> {
        self.end(trace_id, span_id, end_ms)
    }

    /// End the first span with `span_id` (any trace) at `end_ms`.
    /// Convenience for callers that only track span ids locally.
    pub fn end_by_span_id(&mut self, span_id: &str, end_ms: u64) -> Option<Span> {
        let idx = self
            .buf
            .iter()
            .position(|s| s.span_id == span_id && s.end_ms.is_none())
            .or_else(|| self.buf.iter().position(|s| s.span_id == span_id))?;
        let span = &mut self.buf[idx];
        span.end_ms = Some(end_ms);
        Some(span.clone())
    }

    /// Look up a retained span by `(trace_id, span_id)`.
    pub fn get(&self, trace_id: &str, span_id: &str) -> Option<&Span> {
        self.buf
            .iter()
            .find(|s| s.trace_id == trace_id && s.span_id == span_id)
    }

    /// Oldest-first snapshot of the retained spans.
    pub fn snapshot(&self) -> Vec<Span> {
        self.buf.iter().cloned().collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn begin_then_end_records_duration() {
        let mut ring = TraceRing::new(8);

        let begun = ring.begin("db.query", "trace-1", "span-1", 100);
        assert!(!begun.is_finished());
        assert_eq!(begun.duration_ms(), None);

        let finished = ring.end("trace-1", "span-1", 175).unwrap();
        assert_eq!(finished.name, "db.query");
        assert_eq!(finished.end_ms, Some(175));
        assert_eq!(finished.duration_ms(), Some(75));

        let stored = ring.get("trace-1", "span-1").unwrap();
        assert_eq!(stored.duration_ms(), Some(75));
    }

    #[test]
    fn end_unknown_span_is_none_and_aliases_work() {
        let mut ring = TraceRing::new(8);
        ring.start_span("op", "t", "s1", 10);

        assert_eq!(ring.end("t", "missing", 20), None);
        assert_eq!(ring.end("other", "s1", 20), None);

        let finished = ring.finish("t", "s1", 30).unwrap();
        assert_eq!(finished.duration_ms(), Some(20));
    }

    #[test]
    fn end_by_span_id_finds_span_across_traces() {
        let mut ring = TraceRing::new(8);
        ring.begin("op", "t1", "shared", 0);
        ring.begin("op", "t2", "shared", 5);

        let finished = ring.end_by_span_id("shared", 9).unwrap();
        assert_eq!(finished.trace_id, "t1");
        assert_eq!(finished.duration_ms(), Some(9));
    }

    #[test]
    fn re_ending_overwrites_end_time() {
        let mut ring = TraceRing::new(8);
        ring.begin("op", "t", "s", 100);

        ring.end("t", "s", 150).unwrap();
        let again = ring.end("t", "s", 400).unwrap();
        assert_eq!(again.duration_ms(), Some(300));
    }

    #[test]
    fn snapshot_is_oldest_first_and_eviction_drops_oldest() {
        let mut ring = TraceRing::new(2);
        ring.begin("first", "t", "1", 1);
        ring.begin("second", "t", "2", 2);
        ring.begin("third", "t", "3", 3);

        assert_eq!(ring.len(), 2);
        let names: Vec<String> = ring.snapshot().iter().map(|s| s.name.clone()).collect();
        assert_eq!(names, ["second", "third"]);
        assert_eq!(ring.get("t", "1"), None);
    }

    #[test]
    fn zero_capacity_retains_nothing_and_clear_works() {
        let mut empty = TraceRing::new(0);
        empty.begin("op", "t", "s", 0);
        assert!(empty.is_empty());

        let mut ring = TraceRing::new(4);
        ring.begin("op", "t", "s", 0);
        ring.clear();
        assert_eq!(ring.len(), 0);
        assert_eq!(ring.capacity(), 4);
    }

    #[test]
    fn default_capacity_matches_analytics_convention() {
        assert_eq!(TraceRing::default().capacity(), DEFAULT_CAPACITY);
        assert_eq!(TraceRing::with_capacity(3).capacity(), 3);
    }

    #[test]
    fn span_json_shape() {
        let mut span = Span::new("op", "trace-9", "span-9", 10);
        span.end_ms = Some(25);

        let value = serde_json::to_value(&span).unwrap();
        assert_eq!(value["name"], "op");
        assert_eq!(value["trace_id"], "trace-9");
        assert_eq!(value["span_id"], "span-9");
        assert_eq!(value["start_ms"], 10);
        assert_eq!(value["end_ms"], 25);

        let unfinished = Span::new("op", "trace-9", "span-10", 10);
        let value = serde_json::to_value(&unfinished).unwrap();
        assert_eq!(value["end_ms"], serde_json::Value::Null);
    }
}
