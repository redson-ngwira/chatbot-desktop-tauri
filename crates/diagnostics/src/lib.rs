//! Diagnostics bundle assembly and local file export.
//!
//! A [`DiagnosticBundle`] is pure assembly: the caller (a coordinator)
//! collects `serde_json::Value`s — for example an analytics snapshot and
//! a metrics snapshot — and this crate shapes them into one JSON
//! document. This crate deliberately does **not** depend on the
//! analytics or otel crates; it takes generic JSON values so the
//! coordinator stays the single place that knows concrete sources.
//!
//! Export is local-file only ([`export::write_bundle`]); there is no
//! network upload in this wave.

pub mod export;

pub use export::{DiagError, write_bundle};

use serde::{Deserialize, Serialize};

/// One assembled diagnostics document, ready to render or write.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct DiagnosticBundle {
    /// Caller-supplied generation time in milliseconds. This crate
    /// never reads the wall clock for bundle contents.
    pub generated_at_ms: u64,
    /// Already-serialised event values, in the caller's order.
    pub events: Vec<serde_json::Value>,
    /// Already-serialised metrics value (object, array, or `null`).
    pub metrics: serde_json::Value,
}

impl DiagnosticBundle {
    /// Assemble a bundle from passed-in JSON values.
    pub fn new(
        generated_at_ms: u64,
        events: Vec<serde_json::Value>,
        metrics: serde_json::Value,
    ) -> Self {
        Self {
            generated_at_ms,
            events,
            metrics,
        }
    }

    /// Pretty-printed JSON document for this bundle.
    pub fn to_json_pretty(&self) -> Result<String, DiagError> {
        serde_json::to_string_pretty(self).map_err(DiagError::from)
    }

    /// Compact JSON document for this bundle.
    pub fn to_json(&self) -> Result<String, DiagError> {
        serde_json::to_string(self).map_err(DiagError::from)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_bundle() -> DiagnosticBundle {
        DiagnosticBundle::new(
            1_700_000_000_000,
            vec![
                serde_json::json!({"name": "chat.sent", "ts_ms": 1}),
                serde_json::json!({"name": "chat.failed", "ts_ms": 2}),
            ],
            serde_json::json!({"counters": {"requests": 3}, "gauges": {"load": 0.5}}),
        )
    }

    #[test]
    fn pretty_json_contains_all_keys_and_values() {
        let pretty = sample_bundle().to_json_pretty().unwrap();

        assert!(pretty.contains("\"generated_at_ms\""), "{pretty}");
        assert!(pretty.contains("\"events\""), "{pretty}");
        assert!(pretty.contains("\"metrics\""), "{pretty}");
        assert!(pretty.contains("1700000000000"), "{pretty}");
        assert!(pretty.contains("chat.sent"), "{pretty}");
        assert!(pretty.contains("\"requests\": 3"), "{pretty}");
        // Pretty, i.e. multi-line with indentation.
        assert!(pretty.contains("\n  "), "{pretty}");
    }

    #[test]
    fn compact_json_roundtrips_to_same_bundle() {
        let bundle = sample_bundle();

        let parsed: DiagnosticBundle = serde_json::from_str(&bundle.to_json().unwrap()).unwrap();
        assert_eq!(parsed, bundle);

        // And via the pretty form, too.
        let parsed_pretty: DiagnosticBundle =
            serde_json::from_str(&bundle.to_json_pretty().unwrap()).unwrap();
        assert_eq!(parsed_pretty, bundle);
    }

    #[test]
    fn empty_events_and_null_metrics_are_preserved() {
        let bundle = DiagnosticBundle::new(0, vec![], serde_json::Value::Null);

        let value: serde_json::Value =
            serde_json::from_str(&bundle.to_json_pretty().unwrap()).unwrap();
        assert_eq!(value["generated_at_ms"], 0);
        assert_eq!(value["events"], serde_json::json!([]));
        assert_eq!(value["metrics"], serde_json::Value::Null);
    }
}
