//! Bounded redacting `tracing` observability (RP-U15, PLAN F21-T4):
//! a hand-rolled `Subscriber` over an in-memory ring — **no otel
//! exporter, no network export, no subscriber crate** (eng-02: the
//! facade alone is dead code; subscriber + caps + redaction is the
//! slice). Caps mirror the errors E3 diagnostics ring (512 entries /
//! 256 KiB total, evict-oldest); the RP-H8a audit-pair log shares
//! these same constants (`MAX_RING_RECORDS`/`MAX_RING_BYTES`) and the
//! [`redact_text`] rules (see submodule `redact`) when the
//! execution/audit wiring lands.
//!
//! Redaction (E3-style): sensitive field names never reach the ring;
//! bearer tokens, authorization/cookie headers, secret-URL params and
//! `sk-…`-shaped tokens are scrubbed from values; the configured home
//! prefix collapses to `~`; CR/LF become spaces so one record is one
//! line; records truncate at [`MAX_RECORD_CHARS`]. The sink never
//! blocks the caller: a contended lock drops the record (counted),
//! never waits. Init is the coordinator's one line in `lib.rs`
//! startup: `let _ = redchats_desktop_tauri_lib::code::observability::init();`

use std::collections::{HashMap, VecDeque};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use tracing::field::{Field, Visit};
use tracing::{Event, Level, Metadata, Subscriber};

mod redact;

pub use redact::redact_text;
use redact::render_fields;

/// Ring entry cap (E3 mirror; also the RP-H8a audit-pair cap).
pub const MAX_RING_RECORDS: usize = 512;
/// Ring total byte cap (E3 mirror; also the RP-H8a audit-pair cap).
pub const MAX_RING_BYTES: usize = 256 * 1024;
/// Per-record character cap before truncation marking.
pub const MAX_RECORD_CHARS: usize = 1024;

/// Every observability wiring rejection (handleable, RP-A10 rule 6).
#[derive(Debug, thiserror::Error)]
pub enum ObservabilityError {
    #[error("failed to install tracing subscriber: {message}")]
    Install { message: String },
}

struct RingInner {
    records: VecDeque<String>,
    bytes: usize,
}

/// Bounded ring sink: fixed entry/byte caps, evict-oldest, and a
/// non-blocking push (contended lock drops + counts, never waits).
pub struct RedactingSink {
    inner: Mutex<RingInner>,
    home: Option<String>,
    dropped: AtomicUsize,
}

impl RedactingSink {
    pub fn new(home: Option<&Path>) -> Self {
        Self {
            inner: Mutex::new(RingInner {
                records: VecDeque::new(),
                bytes: 0,
            }),
            home: home.map(|p| p.to_string_lossy().into_owned()),
            dropped: AtomicUsize::new(0),
        }
    }

    /// Record one already-rendered line (redacted + capped here).
    /// Returns false when dropped under contention.
    pub fn push_record(&self, line: &str) -> bool {
        let mut record = redact_text(line, self.home.as_deref());
        if record.len() > MAX_RING_BYTES {
            record.truncate(MAX_RING_BYTES);
            while !record.is_char_boundary(record.len()) {
                record.pop();
            }
        }
        let Ok(mut inner) = self.inner.try_lock() else {
            self.dropped.fetch_add(1, Ordering::Relaxed);
            return false;
        };
        while !inner.records.is_empty()
            && (inner.records.len() >= MAX_RING_RECORDS
                || inner.bytes + record.len() > MAX_RING_BYTES)
        {
            if let Some(old) = inner.records.pop_front() {
                inner.bytes = inner.bytes.saturating_sub(old.len());
            }
        }
        inner.bytes += record.len();
        inner.records.push_back(record);
        true
    }

    pub fn snapshot(&self) -> Vec<String> {
        self.inner
            .lock()
            .map(|inner| inner.records.iter().cloned().collect())
            .unwrap_or_default()
    }

    pub fn len(&self) -> usize {
        self.inner.lock().map_or(0, |inner| inner.records.len())
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }

    pub fn dropped_count(&self) -> usize {
        self.dropped.load(Ordering::Relaxed)
    }
}

struct FieldVisitor {
    fields: Vec<(String, String)>,
}

impl Visit for FieldVisitor {
    fn record_debug(&mut self, field: &Field, value: &dyn std::fmt::Debug) {
        self.fields
            .push((field.name().to_owned(), format!("{value:?}")));
    }

    fn record_str(&mut self, field: &Field, value: &str) {
        self.fields
            .push((field.name().to_owned(), value.to_owned()));
    }
}

/// The RP-U15 subscriber: events render single-line (level, target,
/// name, redacted fields) into the bounded ring; spans are tracked
/// only so `record`/`drop_span` stay consistent. No network, no
/// file I/O, no exporter of any kind.
pub struct RedactingSubscriber {
    sink: Arc<RedactingSink>,
    max_level: Level,
    next_id: AtomicUsize,
    spans: Mutex<HashMap<u64, (String, String)>>,
}

impl RedactingSubscriber {
    pub fn new(sink: Arc<RedactingSink>) -> Self {
        Self::with_level(sink, Level::INFO)
    }

    pub fn with_level(sink: Arc<RedactingSink>, max_level: Level) -> Self {
        Self {
            sink,
            max_level,
            next_id: AtomicUsize::new(0),
            spans: Mutex::new(HashMap::new()),
        }
    }

    pub fn sink(&self) -> &Arc<RedactingSink> {
        &self.sink
    }
}

impl Subscriber for RedactingSubscriber {
    fn enabled(&self, metadata: &Metadata<'_>) -> bool {
        // Level ordering: ERROR < WARN < INFO < DEBUG < TRACE.
        *metadata.level() <= self.max_level
    }

    fn new_span(&self, attrs: &tracing::span::Attributes<'_>) -> tracing::span::Id {
        let raw = self.next_id.fetch_add(1, Ordering::Relaxed) as u64 + 1;
        let mut visitor = FieldVisitor { fields: Vec::new() };
        attrs.values().record(&mut visitor);
        let meta = attrs.metadata();
        if let Ok(mut spans) = self.spans.try_lock() {
            spans.insert(
                raw,
                (
                    format!("{}:{}", meta.target(), meta.name()),
                    render_fields(&visitor.fields),
                ),
            );
        }
        tracing::span::Id::from_u64(raw)
    }

    fn record(&self, span: &tracing::span::Id, values: &tracing::span::Record<'_>) {
        let mut visitor = FieldVisitor { fields: Vec::new() };
        values.record(&mut visitor);
        if let Ok(mut spans) = self.spans.try_lock()
            && let Some(entry) = spans.get_mut(&span.clone().into_u64())
        {
            let extra = render_fields(&visitor.fields);
            if !extra.is_empty() {
                entry.1 = format!("{} {extra}", entry.1).trim().to_owned();
            }
        }
    }

    fn record_follows_from(&self, _span: &tracing::span::Id, _follows: &tracing::span::Id) {}

    fn event(&self, event: &Event<'_>) {
        let mut visitor = FieldVisitor { fields: Vec::new() };
        event.record(&mut visitor);
        let meta = event.metadata();
        let fields = render_fields(&visitor.fields);
        let line = if fields.is_empty() {
            format!("{} {} {}", meta.level(), meta.target(), meta.name())
        } else {
            format!(
                "{} {} {} {fields}",
                meta.level(),
                meta.target(),
                meta.name()
            )
        };
        self.sink.push_record(&line);
    }

    fn enter(&self, _span: &tracing::span::Id) {}

    fn exit(&self, _span: &tracing::span::Id) {}

    fn clone_span(&self, id: &tracing::span::Id) -> tracing::span::Id {
        id.clone()
    }

    fn drop_span(&self, id: tracing::span::Id) {
        if let Ok(mut spans) = self.spans.try_lock() {
            spans.remove(&id.into_u64());
        }
    }
}

static GLOBAL_SINK: OnceLock<Arc<RedactingSink>> = OnceLock::new();
static INSTALLED: AtomicBool = AtomicBool::new(false);

/// The sink installed by [`init`], for render/export seams.
pub fn global_sink() -> Option<Arc<RedactingSink>> {
    GLOBAL_SINK.get().cloned()
}

/// Whether a global subscriber install succeeded through this module.
pub fn is_installed() -> bool {
    INSTALLED.load(Ordering::Relaxed)
}

/// Install `subscriber` as the global default (once per process).
pub fn install_global(subscriber: RedactingSubscriber) -> Result<(), ObservabilityError> {
    tracing::dispatcher::set_global_default(tracing::Dispatch::new(subscriber)).map_err(
        |error| ObservabilityError::Install {
            message: error.to_string(),
        },
    )?;
    INSTALLED.store(true, Ordering::Relaxed);
    Ok(())
}

/// Install the default INFO bounded redacting subscriber exactly
/// once. Returns `Ok(true)` when this call installed it, `Ok(false)`
/// when a global default already existed (never panics, never
/// replaces; a lost install race honours the winner). Coordinator
/// wiring: one call at host startup.
pub fn init() -> Result<bool, ObservabilityError> {
    if is_installed() {
        return Ok(false);
    }
    let sink = Arc::new(RedactingSink::new(None));
    let subscriber = RedactingSubscriber::new(Arc::clone(&sink));
    match install_global(subscriber) {
        Ok(()) => {
            let _ = GLOBAL_SINK.set(sink);
            tracing::info!(
                target: "redchats::observability",
                "observability subscriber installed (bounded redacting ring)"
            );
            Ok(true)
        }
        Err(error) if is_installed() => {
            let _ = error;
            Ok(false)
        }
        Err(error) => Err(error),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sink_with_home() -> Arc<RedactingSink> {
        Arc::new(RedactingSink::new(Some(Path::new("/home/vincent"))))
    }

    #[test]
    fn ring_caps_evict_oldest_and_bound_total_bytes() {
        let sink = RedactingSink::new(None);
        for i in 0..(MAX_RING_RECORDS + 10) {
            assert!(sink.push_record(&format!("record-{i}")));
        }
        assert_eq!(sink.len(), MAX_RING_RECORDS);
        let lines = sink.snapshot();
        assert_eq!(lines[0], "record-10", "oldest evicted first");
        let big = RedactingSink::new(None);
        let fat = "x".repeat(MAX_RING_BYTES + 16);
        assert!(big.push_record(&fat));
        assert!(big.push_record("second"));
        let total: usize = big.snapshot().iter().map(String::len).sum();
        assert!(total <= MAX_RING_BYTES, "total {total} over cap");
        assert_eq!(big.snapshot().last().unwrap(), "second");
    }

    #[test]
    fn contended_push_drops_and_counts_never_blocks() {
        let sink = RedactingSink::new(None);
        let guard = sink.inner.lock().unwrap();
        assert!(!sink.push_record("never stored"));
        assert_eq!(sink.dropped_count(), 1);
        // NOTE: no len()/snapshot() while `guard` is held — those lock.
        drop(guard);
        assert_eq!(sink.len(), 0, "dropped record must not be stored");
        assert!(sink.push_record("stored after release"));
        assert_eq!(sink.len(), 1);
    }

    #[test]
    fn events_are_redacted_scrubbed_and_single_line() {
        let sink = sink_with_home();
        let dispatch = tracing::Dispatch::new(RedactingSubscriber::new(Arc::clone(&sink)));
        tracing::dispatcher::with_default(&dispatch, || {
            tracing::info!(
                path = "/home/vincent/proj/secret.txt\nsecond line",
                token = "sk-live-SECRETVALUE123",
                authorization = "Bearer abcdefghijklmnop",
                note = "https://h/?token=querysecret1&x=1 cookie: session=abc123; ok"
            );
            tracing::debug!(hidden = "below-info");
        });
        let lines = sink.snapshot();
        assert_eq!(
            lines.len(),
            1,
            "debug below INFO must be filtered: {lines:?}"
        );
        let line = &lines[0];
        assert!(!line.contains('\n'), "one record, one line: {line}");
        assert!(
            !line.contains("SECRETVALUE123"),
            "token value leaked: {line}"
        );
        assert!(!line.contains("abcdefghijklmnop"), "bearer leaked: {line}");
        assert!(!line.contains("querysecret1"), "url param leaked: {line}");
        assert!(!line.contains("session=abc123"), "cookie leaked: {line}");
        assert!(!line.contains("/home/vincent"), "home path leaked: {line}");
        assert!(
            line.contains("[REDACTED]"),
            "redaction marker missing: {line}"
        );
        assert!(line.contains("~/proj/secret.txt"), "home collapse: {line}");
    }

    #[test]
    fn init_is_idempotent_and_never_panics() {
        let first = init().unwrap();
        let second = init().unwrap();
        assert!(!second, "second init must report already-installed");
        let _ = first; // true unless another test installed first
        assert!(is_installed() && global_sink().is_some());
    }
}
