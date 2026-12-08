//! Project file watching with debounced events.
//!
//! Mechanism: the `notify` crate's `RecommendedWatcher` (native backend per
//! platform; `notify` 8.2.2 was already in the workspace lockfile as a
//! transitive dependency). [`Watcher`] owns the event receiver and the
//! backend handle; [`Debouncer`] is a pure, caller-clocked collapse layer on
//! top of the raw event stream.

pub mod debounce;
pub mod watcher;

pub use debounce::Debouncer;
pub use watcher::{Result, WatchError, WatchEvent, WatchKind, Watcher};
