//! Local counters and gauges.
//!
//! Counters are monotonically increasing `u64`s (saturating on overflow);
//! gauges are last-value `f64`s. Storage is a plain `HashMap` per spec,
//! but every snapshot is materialised through `BTreeMap`s so the JSON
//! shape and ordering are deterministic regardless of hash iteration
//! order. No histograms in this wave.

use std::collections::{BTreeMap, HashMap};

use serde_json::{Value, json};

/// In-memory registry of named counters and gauges.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct MetricsRegistry {
    counters: HashMap<String, u64>,
    gauges: HashMap<String, f64>,
}

impl MetricsRegistry {
    /// Create an empty registry.
    pub fn new() -> Self {
        Self::default()
    }

    /// Increment counter `name` by `by`, returning the new total.
    /// Saturates at `u64::MAX` instead of wrapping.
    pub fn inc(&mut self, name: impl Into<String>, by: u64) -> u64 {
        let entry = self.counters.entry(name.into()).or_insert(0);
        *entry = entry.saturating_add(by);
        *entry
    }

    /// Alias for [`MetricsRegistry::inc`].
    pub fn inc_counter(&mut self, name: impl Into<String>, by: u64) -> u64 {
        self.inc(name, by)
    }

    /// Current value of counter `name`, or `0` if it was never touched.
    pub fn get(&self, name: &str) -> u64 {
        self.counters.get(name).copied().unwrap_or_default()
    }

    /// Alias for [`MetricsRegistry::get`].
    pub fn get_counter(&self, name: &str) -> u64 {
        self.get(name)
    }

    /// Set gauge `name` to `value`, returning the previous value if any.
    pub fn set_gauge(&mut self, name: impl Into<String>, value: f64) -> Option<f64> {
        self.gauges.insert(name.into(), value)
    }

    /// Alias for [`MetricsRegistry::set_gauge`].
    pub fn set(&mut self, name: impl Into<String>, value: f64) -> Option<f64> {
        self.set_gauge(name, value)
    }

    /// Current value of gauge `name`, or `None` if never set.
    pub fn gauge(&self, name: &str) -> Option<f64> {
        self.gauges.get(name).copied()
    }

    /// Alias for [`MetricsRegistry::gauge`].
    pub fn get_gauge(&self, name: &str) -> Option<f64> {
        self.gauge(name)
    }

    /// Sorted snapshot of all counters.
    pub fn counters(&self) -> BTreeMap<String, u64> {
        self.counters.iter().map(|(k, v)| (k.clone(), *v)).collect()
    }

    /// Sorted snapshot of all gauges.
    pub fn gauges(&self) -> BTreeMap<String, f64> {
        self.gauges.iter().map(|(k, v)| (k.clone(), *v)).collect()
    }

    /// Number of distinct counters registered.
    pub fn counter_count(&self) -> usize {
        self.counters.len()
    }

    /// Number of distinct gauges registered.
    pub fn gauge_count(&self) -> usize {
        self.gauges.len()
    }

    /// Drop all counters and gauges.
    pub fn clear(&mut self) {
        self.counters.clear();
        self.gauges.clear();
    }

    /// Deterministic JSON snapshot:
    /// `{"counters": {...}, "gauges": {...}}` with sorted keys.
    ///
    /// This is the value a coordinator can embed verbatim in a
    /// diagnostics bundle; no export happens inside this crate.
    pub fn snapshot_json(&self) -> Value {
        json!({
            "counters": self.counters(),
            "gauges": self.gauges(),
        })
    }

    /// Compact JSON string form of [`MetricsRegistry::snapshot_json`].
    pub fn snapshot_json_string(&self) -> String {
        // Serialising a `serde_json::Value` cannot fail in practice;
        // fall back to an empty object rather than panicking.
        serde_json::to_string(&self.snapshot_json()).unwrap_or_else(|_| "{}".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counters_accumulate_and_default_to_zero() {
        let mut registry = MetricsRegistry::new();

        assert_eq!(registry.get("missing"), 0);
        assert_eq!(registry.inc("requests", 1), 1);
        assert_eq!(registry.inc("requests", 4), 5);
        assert_eq!(registry.inc_counter("errors", 2), 2);
        assert_eq!(registry.get("requests"), 5);
        assert_eq!(registry.get_counter("errors"), 2);
        assert_eq!(registry.counter_count(), 2);
    }

    #[test]
    fn counter_increment_saturates() {
        let mut registry = MetricsRegistry::new();

        assert_eq!(registry.inc("big", u64::MAX), u64::MAX);
        assert_eq!(registry.inc("big", 1), u64::MAX);
    }

    #[test]
    fn gauges_set_overwrite_and_report_previous() {
        let mut registry = MetricsRegistry::new();

        assert_eq!(registry.gauge("queue.depth"), None);
        assert_eq!(registry.set_gauge("queue.depth", 3.0), None);
        assert_eq!(registry.gauge("queue.depth"), Some(3.0));
        assert_eq!(registry.set("queue.depth", 7.5), Some(3.0));
        assert_eq!(registry.get_gauge("queue.depth"), Some(7.5));
        assert_eq!(registry.gauge_count(), 1);
    }

    #[test]
    fn snapshot_json_has_sorted_deterministic_shape() {
        let mut registry = MetricsRegistry::new();
        registry.inc("zeta", 1);
        registry.inc("alpha", 2);
        registry.set_gauge("load", 0.5);

        let snapshot = registry.snapshot_json();
        assert_eq!(snapshot["counters"]["alpha"], 2);
        assert_eq!(snapshot["counters"]["zeta"], 1);
        assert_eq!(snapshot["gauges"]["load"], 0.5);

        // Serialised key order is sorted in both nested objects.
        let text = registry.snapshot_json_string();
        let alpha_at = text.find("\"alpha\"").unwrap();
        let zeta_at = text.find("\"zeta\"").unwrap();
        assert!(alpha_at < zeta_at, "expected sorted counters in: {text}");

        // String form parses back to the same value.
        let reparsed: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(reparsed, snapshot);
    }

    #[test]
    fn clear_drops_everything() {
        let mut registry = MetricsRegistry::new();
        registry.inc("a", 1);
        registry.set_gauge("b", 1.0);
        registry.clear();

        assert_eq!(registry.get("a"), 0);
        assert_eq!(registry.gauge("b"), None);
        assert_eq!(
            registry.snapshot_json(),
            json!({"counters": {}, "gauges": {}})
        );
    }
}
