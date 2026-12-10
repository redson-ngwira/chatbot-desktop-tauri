//! `redchats-code-core` — the leaf crate for Code mode (gate RP-B1/B6).
//!
//! Closed charter (god-crate guard, map 16 R2): this crate owns exactly four
//! things and nothing else — the path fence ([`paths`], including the
//! [`durability`] atomic-write outcomes), the leaf DTOs ([`dto`]), the
//! excluded-name predicate ([`excluded`]), and the pure preset/policy
//! types ([`policy`]). Anything needing host state (a store,
//! a run ticket, a Tauri `Channel`, an account check) is disqualified by
//! definition and stays in the host; leaf functions take `&Path` and plain
//! values only (RP-B5), so dependencies point downward: host → feature
//! crates → this crate → std/third-party. No upward or sideways edges.
//!
//! Digests: [`paths::scope_digest`] / [`paths::root_digest`] are *naming*
//! digests (journal file names), never content CAS — edit CAS is plaintext
//! snapshot equality over `before`/`after` plus, on records that carry
//! one, the content digest checked in `redchats-code-review` (RP-J3).
//! Atomic-write durability outcomes are named by
//! [`paths::DurabilityOutcome`] (RP-U14; macOS `F_FULLFSYNC` branch).
//! See [`paths`] docs.

pub mod dto;
pub mod durability;
pub mod excluded;
pub mod line_diff;
pub mod paths;
pub mod policy;

pub use paths::{
    CheckedTarget, DurabilityOutcome, MAX_DEPTH, MAX_PATH_BYTES, MAX_SNAPSHOT_BYTES, PathError,
    atomic_write, atomic_write_bytes, atomic_write_bytes_private, atomic_write_detailed,
    atomic_write_if_unchanged, atomic_write_private, case_fold_key, fullsync_platform,
    resolve, root_digest, scope_digest, snapshot, snapshot_bounded,
};
