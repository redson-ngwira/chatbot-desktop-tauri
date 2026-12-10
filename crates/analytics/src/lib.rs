//! Local, in-memory product analytics events.
//!
//! This crate is an honest local implementation only: events are kept in a
//! bounded ring buffer in process memory. There is no network transport,
//! no exporter, and nothing is sent anywhere from here — wiring delivery
//! to any backend is a later wave, owned by the caller that consumes
//! [`EventRing::snapshot`].
//!
//! Timestamps are always caller-supplied ([`AnalyticsEvent::ts_ms`] via
//! [`EventRing::record_at`]). This crate never reads the wall clock, which
//! keeps tests and replays deterministic. Field order is the caller's
//! insertion order, preserved verbatim in snapshots and JSON.

use std::collections::VecDeque;

use serde::{Deserialize, Serialize};

/// Ordered `(key, value)` fields carried by an [`AnalyticsEvent`].
///
/// Order is significant and deterministic: it is exactly the order the
/// caller supplied the fields in. This crate does not sort or dedupe.
pub type EventFields = Vec<(String, String)>;

/// Default ring capacity used by [`EventRing::default`].
pub const DEFAULT_CAPACITY: usize = 1024;

/// A single local analytics event.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AnalyticsEvent {
    /// Event name, e.g. `"chat.message.sent"`.
    pub name: String,
    /// Ordered fields; JSON shape is `[["key", "value"], ...]`.
    pub fields: EventFields,
    /// Caller-supplied timestamp in milliseconds. Never generated here.
    pub ts_ms: u64,
}

impl AnalyticsEvent {
    /// Build an event from a caller-supplied name, fields, and timestamp.
    pub fn new(name: impl Into<String>, fields: EventFields, ts_ms: u64) -> Self {
        Self {
            name: name.into(),
            fields,
            ts_ms,
        }
    }

    /// Alias for [`AnalyticsEvent::new`], named to make the
    /// caller-supplied timestamp explicit at call sites.
    pub fn record_at(name: impl Into<String>, fields: EventFields, ts_ms: u64) -> Self {
        Self::new(name, fields, ts_ms)
    }
}

/// Bounded in-memory ring buffer of [`AnalyticsEvent`]s.
///
/// Pushing beyond capacity evicts the oldest event. A capacity of `0`
/// is allowed and retains nothing (pushes are no-ops for storage).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct EventRing {
    buf: VecDeque<AnalyticsEvent>,
    capacity: usize,
}

impl Default for EventRing {
    fn default() -> Self {
        Self::new(DEFAULT_CAPACITY)
    }
}

impl EventRing {
    /// Create a ring holding at most `capacity` events.
    pub fn new(capacity: usize) -> Self {
        Self {
            buf: VecDeque::new(),
            capacity,
        }
    }

    /// Alias for [`EventRing::new`].
    pub fn with_capacity(capacity: usize) -> Self {
        Self::new(capacity)
    }

    /// Maximum number of events retained.
    pub fn capacity(&self) -> usize {
        self.capacity
    }

    /// Number of events currently retained.
    pub fn len(&self) -> usize {
        self.buf.len()
    }

    /// Whether the ring currently holds no events.
    pub fn is_empty(&self) -> bool {
        self.buf.is_empty()
    }

    /// Drop all retained events. Capacity is unchanged.
    pub fn clear(&mut self) {
        self.buf.clear();
    }

    /// Append `event`, evicting the oldest events first if over capacity.
    pub fn push(&mut self, event: AnalyticsEvent) {
        if self.capacity == 0 {
            return;
        }
        self.buf.push_back(event);
        while self.buf.len() > self.capacity {
            self.buf.pop_front();
        }
    }

    /// Record an event with a caller-supplied timestamp, returning the
    /// stored event. This crate does not read the wall clock.
    pub fn record_at(
        &mut self,
        name: impl Into<String>,
        fields: EventFields,
        ts_ms: u64,
    ) -> AnalyticsEvent {
        let event = AnalyticsEvent::new(name, fields, ts_ms);
        self.push(event.clone());
        event
    }

    /// Alias for [`EventRing::record_at`]: record with a caller-supplied
    /// `ts_ms` (still no wall clock inside this crate).
    pub fn record(
        &mut self,
        name: impl Into<String>,
        fields: EventFields,
        ts_ms: u64,
    ) -> AnalyticsEvent {
        self.record_at(name, fields, ts_ms)
    }

    /// Oldest-first snapshot of the retained events.
    pub fn snapshot(&self) -> Vec<AnalyticsEvent> {
        self.buf.iter().cloned().collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ev(name: &str, ts_ms: u64) -> AnalyticsEvent {
        AnalyticsEvent::new(name, vec![("k".into(), "v".into())], ts_ms)
    }

    #[test]
    fn snapshot_is_oldest_first() {
        let mut ring = EventRing::new(10);
        ring.push(ev("first", 1));
        ring.push(ev("second", 2));
        ring.push(ev("third", 3));

        let names: Vec<String> = ring.snapshot().iter().map(|e| e.name.clone()).collect();
        assert_eq!(names, ["first", "second", "third"]);
    }

    #[test]
    fn push_evicts_oldest_beyond_capacity() {
        let mut ring = EventRing::new(3);
        for i in 0..5u64 {
            ring.push(ev(&format!("e{i}"), i));
        }

        assert_eq!(ring.len(), 3);
        assert_eq!(ring.capacity(), 3);
        let kept: Vec<u64> = ring.snapshot().iter().map(|e| e.ts_ms).collect();
        assert_eq!(kept, [2, 3, 4]);
    }

    #[test]
    fn default_capacity_is_1024() {
        assert_eq!(EventRing::default().capacity(), DEFAULT_CAPACITY);
        assert_eq!(DEFAULT_CAPACITY, 1024);
        assert_eq!(EventRing::with_capacity(7).capacity(), 7);
    }

    #[test]
    fn zero_capacity_retains_nothing() {
        let mut ring = EventRing::new(0);
        ring.push(ev("dropped", 1));
        let recorded = ring.record_at("also-dropped", vec![], 2);

        assert_eq!(recorded.name, "also-dropped");
        assert_eq!(ring.len(), 0);
        assert!(ring.snapshot().is_empty());
    }

    #[test]
    fn record_at_uses_caller_timestamp_and_preserves_field_order() {
        let mut ring = EventRing::new(4);
        let event = ring.record_at(
            "chat.sent",
            vec![
                ("z".into(), "last-key-first".into()),
                ("a".into(), "second".into()),
            ],
            1_700_000_000_123,
        );

        assert_eq!(event.ts_ms, 1_700_000_000_123);
        // Insertion order is preserved verbatim — not sorted.
        assert_eq!(event.fields[0].0, "z");
        assert_eq!(event.fields[1].0, "a");
        assert_eq!(ring.snapshot(), [event]);
    }

    #[test]
    fn record_alias_matches_record_at() {
        let mut ring = EventRing::new(4);
        let via_record = ring.record("via.record", vec![], 42);

        assert_eq!(via_record, AnalyticsEvent::new("via.record", vec![], 42));
        assert_eq!(ring.snapshot()[0].ts_ms, 42);
    }

    #[test]
    fn clear_empties_but_keeps_capacity() {
        let mut ring = EventRing::new(2);
        ring.push(ev("a", 1));
        ring.push(ev("b", 2));
        ring.clear();

        assert_eq!(ring.len(), 0);
        assert!(ring.is_empty());
        assert_eq!(ring.capacity(), 2);

        ring.push(ev("c", 3));
        assert_eq!(ring.snapshot()[0].name, "c");
    }

    #[test]
    fn json_shape_and_roundtrip() {
        let event = AnalyticsEvent::new(
            "chat.sent",
            vec![
                ("model".into(), "tinsel".into()),
                ("tokens".into(), "12".into()),
            ],
            99,
        );

        let value = serde_json::to_value(&event).unwrap();
        assert_eq!(value["name"], "chat.sent");
        assert_eq!(value["ts_ms"], 99);
        // Fields serialize as ordered [key, value] pairs.
        assert_eq!(value["fields"][0], serde_json::json!(["model", "tinsel"]));
        assert_eq!(value["fields"][1], serde_json::json!(["tokens", "12"]));
        assert_eq!(value.as_object().unwrap().len(), 3);

        let roundtripped: AnalyticsEvent = serde_json::from_value(value).unwrap();
        assert_eq!(roundtripped, event);
    }
}
