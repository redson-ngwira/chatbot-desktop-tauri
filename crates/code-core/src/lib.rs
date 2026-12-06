//! `redchats-code-core` — the leaf crate for Code mode (gate RP-B1/B6).
//!
//! Closed charter (god-crate guard, map 16 R2): this crate owns exactly four
//! things and nothing else — the path fence ([`paths`]), the leaf DTOs
//! ([`dto`]), the excluded-name predicate ([`excluded`]), and the pure
//! preset/policy types ([`policy`]). Anything needing host state (a store,
//! a run ticket, a Tauri `Channel`, an account check) is disqualified by
//! definition and stays in the host; leaf functions take `&Path` and plain
//! values only (RP-B5), so dependencies point downward: host → feature
//! crates → this crate → std/third-party. No upward or sideways edges.
//!
//! Digests: [`paths::scope_digest`] / [`paths::root_digest`] are *naming*
//! digests (journal file names), never content CAS — edit CAS is plaintext
//! snapshot equality over `before`/`after` (RP-J3). See [`paths`] docs.

pub mod dto;
pub mod excluded;
pub mod paths;
pub mod policy;

pub use paths::{
    CheckedTarget, MAX_DEPTH, MAX_PATH_BYTES, MAX_SNAPSHOT_BYTES, PathError, atomic_write,
    atomic_write_private, case_fold_key, resolve, root_digest, scope_digest, snapshot,
};
