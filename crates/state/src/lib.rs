//! Engine state stores (threads, sessions, tasks).
//!
//! [`EngineState`] is the live in-memory store, with semantics mirroring
//! the frontend mock data source (`createMockDataSource` in
//! `src/code-mode/app/data.ts`): newest-first sessions, blank-rename
//! no-op, `Copy of {title}` forks, archive-removes-messages, and an
//! explicitly supplied updated-label on append (no wall clock in the
//! logic). Persisted record shapes and JSON I/O live in
//! `redchats-thread-store` and are re-exported here so callers can work
//! with [`EngineState`] without a second import path. Tasks
//! ([`tasks::TaskStore`]) are in-memory only for now and are not part of
//! the persisted thread store file.

pub mod tasks;
pub mod threads;

pub use redchats_thread_store::{MessageRecord, SessionSummary, ThreadRecord, ThreadStoreFile};
pub use tasks::{TaskRecord, TaskStore};
pub use threads::EngineState;
