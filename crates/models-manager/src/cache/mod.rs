//! In-memory model catalog cache.
//!
//! Pure value + staleness arithmetic over a caller-supplied clock
//! (`now_ms`/`ttl_ms` are arguments, never read from the system
//! clock here), so freshness decisions are deterministic and
//! testable. Persistence, fetching, and timers belong to the host.

use redchats_model_provider::ModelEntry;
use serde::{Deserialize, Serialize};

/// A fetched model catalog plus when it was fetched.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ModelCache {
    /// Catalog entries as last set (server order preserved).
    #[serde(default)]
    pub entries: Vec<ModelEntry>,
    /// Fetch time in epoch milliseconds, as supplied by the caller.
    /// `0` (the default) means "never fetched" for practical TTLs.
    #[serde(default)]
    pub fetched_at_ms: u64,
}

impl ModelCache {
    /// An empty cache stamped at `fetched_at_ms`.
    pub fn new(entries: Vec<ModelEntry>, fetched_at_ms: u64) -> Self {
        Self {
            entries,
            fetched_at_ms,
        }
    }

    /// Replace the cached entries and their fetch stamp.
    pub fn set(&mut self, entries: Vec<ModelEntry>, fetched_at_ms: u64) {
        self.entries = entries;
        self.fetched_at_ms = fetched_at_ms;
    }

    /// The cached entries (empty when never set).
    #[must_use]
    pub fn list(&self) -> &[ModelEntry] {
        &self.entries
    }

    /// Whether the cache is stale at `now_ms` for a `ttl_ms` lifetime.
    ///
    /// Stale when the clock moved backwards (`now_ms < fetched_at_ms`,
    /// treated conservatively as untrustworthy), or when the age has
    /// reached the TTL (`now_ms - fetched_at_ms >= ttl_ms`, so the
    /// exact boundary is already stale and `ttl_ms == 0` is always
    /// stale). Subtraction is checked, never overflowing.
    #[must_use]
    pub fn is_stale(&self, now_ms: u64, ttl_ms: u64) -> bool {
        match now_ms.checked_sub(self.fetched_at_ms) {
            // Clock skew backwards: cannot trust the stamp.
            None => true,
            Some(age) => age >= ttl_ms,
        }
    }

    /// Number of cached entries.
    #[must_use]
    pub fn len(&self) -> usize {
        self.entries.len()
    }

    /// Whether no entries are cached.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: &str) -> ModelEntry {
        ModelEntry {
            id: id.into(),
            owned_by: None,
        }
    }

    #[test]
    fn set_replaces_entries_and_stamp_and_list_returns_them() {
        let mut cache = ModelCache::default();
        assert!(cache.list().is_empty());
        assert!(cache.is_empty());
        assert_eq!(cache.len(), 0);

        cache.set(vec![entry("a"), entry("b")], 1_000);
        assert_eq!(cache.list(), [entry("a"), entry("b")]);
        assert_eq!(cache.len(), 2);
        assert_eq!(cache.fetched_at_ms, 1_000);

        cache.set(vec![entry("c")], 2_000);
        assert_eq!(cache.list(), [entry("c")]);
        assert_eq!(cache.fetched_at_ms, 2_000);
    }

    #[test]
    fn staleness_boundaries() {
        let cache = ModelCache::new(vec![entry("a")], 10_000);
        // Fresh inside the TTL…
        assert!(!cache.is_stale(10_000, 5_000));
        assert!(!cache.is_stale(14_999, 5_000));
        // …stale exactly at the boundary…
        assert!(cache.is_stale(15_000, 5_000));
        assert!(cache.is_stale(99_000, 5_000));
        // …always stale with a zero TTL…
        assert!(cache.is_stale(10_000, 0));
        // …and stale when the clock moves backwards (documented).
        assert!(cache.is_stale(9_999, 5_000));
        // Saturating edges must not panic or wrap into "fresh".
        let cache = ModelCache::new(vec![], u64::MAX);
        assert!(cache.is_stale(0, 5_000));
        assert!(!cache.is_stale(u64::MAX, 5_000));
    }

    #[test]
    fn default_cache_is_stale_for_positive_ttl_after_epoch() {
        let cache = ModelCache::default();
        assert!(cache.is_stale(1_000_000, 60_000));
    }

    #[test]
    fn serde_roundtrip_preserves_entries_and_stamp() {
        let cache = ModelCache::new(
            vec![
                ModelEntry {
                    id: "m1".into(),
                    owned_by: Some("openai".into()),
                },
                entry("m2"),
            ],
            123_456,
        );
        let text = serde_json::to_string(&cache).unwrap();
        assert_eq!(serde_json::from_str::<ModelCache>(&text).unwrap(), cache);
        // Missing fields on decode default rather than failing.
        let decoded: ModelCache = serde_json::from_str("{}").unwrap();
        assert_eq!(decoded, ModelCache::default());
    }
}
