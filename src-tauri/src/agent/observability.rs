//! Bounded in-memory diagnostics ring (no network, no subscriber).
//!
//! A process-wide ring holding at most [`MAX_RECORDS`] records, each
//! truncated to [`MAX_RECORD_CHARS`] chars. [`init`] is idempotent
//! and records one init entry; [`record`] appends (evicting the
//! oldest record past the cap); [`snapshot`] clones the live records
//! oldest-first. This is deliberately not a `tracing` subscriber and
//! performs no redaction — callers must not record secrets (session
//! cookies above all).

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};

/// Maximum records retained in the ring.
pub const MAX_RECORDS: usize = 512;
/// Maximum chars retained per record.
pub const MAX_RECORD_CHARS: usize = 512;

static RING: OnceLock<Mutex<VecDeque<String>>> = OnceLock::new();
static INITIALIZED: AtomicBool = AtomicBool::new(false);

fn ring() -> &'static Mutex<VecDeque<String>> {
    RING.get_or_init(|| Mutex::new(VecDeque::new()))
}

/// Initialise the ring (idempotent): the first call records one
/// init entry, later calls are no-ops. Never fails.
pub fn init() {
    if INITIALIZED.swap(true, Ordering::SeqCst) {
        return;
    }
    record("observability init");
}

/// Append `msg` (truncated to [`MAX_RECORD_CHARS`] chars), evicting
/// the oldest records past [`MAX_RECORDS`]. A poisoned lock drops
/// the record rather than panicking the caller.
pub fn record(msg: &str) {
    let truncated: String = msg.chars().take(MAX_RECORD_CHARS).collect();
    let Ok(mut ring) = ring().lock() else {
        return;
    };
    ring.push_back(truncated);
    while ring.len() > MAX_RECORDS {
        ring.pop_front();
    }
}

/// Clone the live records, oldest first. Empty on a poisoned lock.
pub fn snapshot() -> Vec<String> {
    let Ok(ring) = ring().lock() else {
        return Vec::new();
    };
    ring.iter().cloned().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn record_truncates_to_max_chars() {
        let marker = "truncate-marker";
        record(&format!("{marker}-{}", "x".repeat(600)));
        let found = snapshot()
            .into_iter()
            .rfind(|entry| entry.starts_with(marker))
            .expect("truncated record present");
        assert_eq!(found.chars().count(), MAX_RECORD_CHARS);
    }

    #[test]
    fn ring_cap_is_enforced() {
        for n in 0..600 {
            record(&format!("cap-marker-{n}"));
        }
        let snap = snapshot();
        assert_eq!(snap.len(), MAX_RECORDS, "ring stays at the cap");
        assert!(
            snap.iter().any(|entry| entry == "cap-marker-599"),
            "newest record retained"
        );
    }

    #[test]
    fn init_is_idempotent_and_bounded() {
        init();
        init();
        assert!(snapshot().len() <= MAX_RECORDS);
    }
}
