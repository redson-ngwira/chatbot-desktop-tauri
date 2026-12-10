//! Pure, deterministic debouncing of [`WatchEvent`]s.
//!
//! The caller supplies the clock: [`Debouncer::feed`] and
//! [`Debouncer::drain_ready`] take `now_ms` values and never read the wall
//! clock, so behaviour is fully reproducible in tests.
//!
//! Semantics: at most one pending event per path. Feeding another event for
//! the same path replaces the pending one (last wins — this collapses bursts
//! of same-path, same-kind events such as an editor's save sequence, and also
//! a create followed quickly by a modify). `drain_ready` releases a pending
//! event once `now_ms - last_feed_ms >= window_ms`, i.e. the path has been
//! quiet for the whole window. Ready events are returned in path order
//! (determinism), courtesy of the `BTreeMap` backing store.

use std::collections::BTreeMap;
use std::path::PathBuf;

use crate::watcher::WatchEvent;

/// Collapses bursts of events per path until they have been quiet for a
/// caller-chosen window. See the module docs for exact semantics.
#[derive(Clone, Debug, Default)]
pub struct Debouncer {
    /// path -> (latest event, caller-supplied feed time in ms)
    pending: BTreeMap<PathBuf, (WatchEvent, u64)>,
}

impl Debouncer {
    pub fn new() -> Self {
        Self::default()
    }

    /// Record `event` at caller time `now_ms`, replacing any pending event
    /// for the same path and restarting that path's quiet window.
    pub fn feed(&mut self, event: WatchEvent, now_ms: u64) {
        self.pending.insert(event.path.clone(), (event, now_ms));
    }

    /// Remove and return every pending event whose path has been quiet for
    /// at least `window_ms` at caller time `now_ms`, in path order.
    /// Events fed "in the future" relative to `now_ms` are never ready
    /// (unless `window_ms == 0`).
    pub fn drain_ready(&mut self, now_ms: u64, window_ms: u64) -> Vec<WatchEvent> {
        let ready: Vec<PathBuf> = self
            .pending
            .iter()
            .filter(|(_, (_, last_ms))| now_ms.saturating_sub(*last_ms) >= window_ms)
            .map(|(path, _)| path.clone())
            .collect();
        ready
            .into_iter()
            .filter_map(|path| self.pending.remove(&path).map(|(event, _)| event))
            .collect()
    }

    /// Number of paths with a pending (not yet ready or not yet drained)
    /// event.
    pub fn len(&self) -> usize {
        self.pending.len()
    }

    pub fn is_empty(&self) -> bool {
        self.pending.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::watcher::WatchKind;
    use std::path::PathBuf;

    fn ev(path: &str, kind: WatchKind) -> WatchEvent {
        WatchEvent {
            path: PathBuf::from(path),
            kind,
        }
    }

    #[test]
    fn not_ready_within_window() {
        let mut d = Debouncer::new();
        d.feed(ev("a.rs", WatchKind::Modified), 100);
        assert!(d.drain_ready(149, 50).is_empty());
        assert_eq!(d.len(), 1);
    }

    #[test]
    fn ready_at_exactly_window() {
        let mut d = Debouncer::new();
        d.feed(ev("a.rs", WatchKind::Modified), 100);
        let ready = d.drain_ready(150, 50);
        assert_eq!(ready, vec![ev("a.rs", WatchKind::Modified)]);
        assert!(d.is_empty());
    }

    #[test]
    fn collapses_burst_same_path_and_kind() {
        let mut d = Debouncer::new();
        for now in [0, 10, 20, 30] {
            d.feed(ev("a.rs", WatchKind::Modified), now);
        }
        assert_eq!(d.len(), 1);
        // Window measured from the last feed (30), not the first (0).
        assert!(d.drain_ready(79, 50).is_empty());
        assert_eq!(d.drain_ready(80, 50).len(), 1);
    }

    #[test]
    fn last_kind_wins_for_same_path() {
        let mut d = Debouncer::new();
        d.feed(ev("a.rs", WatchKind::Created), 0);
        d.feed(ev("a.rs", WatchKind::Modified), 10);
        assert_eq!(d.drain_ready(10, 0), vec![ev("a.rs", WatchKind::Modified)]);
    }

    #[test]
    fn distinct_paths_are_independent_and_sorted() {
        let mut d = Debouncer::new();
        d.feed(ev("b.rs", WatchKind::Created), 0);
        d.feed(ev("a.rs", WatchKind::Removed), 40);
        // At t=50 with a 50ms window only b.rs (fed at 0) is ready.
        assert_eq!(d.drain_ready(50, 50), vec![ev("b.rs", WatchKind::Created)]);
        assert_eq!(d.drain_ready(90, 50), vec![ev("a.rs", WatchKind::Removed)]);
    }

    #[test]
    fn refeeds_reset_the_quiet_window() {
        let mut d = Debouncer::new();
        d.feed(ev("a.rs", WatchKind::Created), 0);
        d.feed(ev("a.rs", WatchKind::Created), 90);
        assert!(d.drain_ready(100, 50).is_empty());
        assert_eq!(d.drain_ready(140, 50).len(), 1);
    }

    #[test]
    fn drained_events_do_not_reappear() {
        let mut d = Debouncer::new();
        d.feed(ev("a.rs", WatchKind::Created), 0);
        assert_eq!(d.drain_ready(0, 0).len(), 1);
        assert!(d.drain_ready(10_000, 0).is_empty());
    }
}
