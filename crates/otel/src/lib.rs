//! Local metrics and tracing registry.
//!
//! This is an honest local implementation: counters, gauges, and a
//! bounded span ring held in process memory. It deliberately does **not**
//! depend on the `opentelemetry` crate and performs no network export.
//! OTLP export is a later wave; a caller that needs it can assemble it
//! from [`MetricsRegistry::snapshot_json`] and [`TraceRing::snapshot`].
//!
//! All ids and timestamps are caller-supplied, so behaviour is
//! deterministic in tests and replays — nothing here reads the wall
//! clock or generates identifiers.

pub mod metrics;
pub mod tracing;

pub use metrics::MetricsRegistry;
pub use tracing::{Span, TraceRing};
