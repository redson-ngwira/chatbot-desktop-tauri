//! `redchats-code-review` — the sealed journal + staged-change core
//! (Step 2, RP-C1..C6). Fresh code from the rust-platform spec; the journal
//! format is a frozen pin: `VERSION = 1`, file
//! `<scope_digest(account\0root)>.json`, lock `<root_digest(root)>.lock`
//! (all naming via `redchats-code-core`, never reimplemented here),
//! `MAX_RECORDS = 120`, 12 MiB size cap. A version mismatch, an oversize
//! file, or an over-record file is rejected loudly at load — never silently
//! truncated, never evicted (RP-C2). Host adapters for
//! `code_stage_document`/`code_changes`/`code_review`/`code_undo`/
//! `code_forget_edit` are later work and delegate to this crate.
//!
//! Durability contract (RP-C3/C5): proposals are journalled *before*
//! writing. Apply persists `Applying`, rechecks, writes, then persists
//! `Applied`; undo persists `Undoing`, rechecks, writes the inverse, then
//! removes the record. `reconcile` settles crashed `Applying`/`Undoing`
//! records against disk on open and saves iff changed.
//!
//! CAS honesty (RP-J3): edit CAS is plaintext snapshot equality over
//! `before`/`after` at ≤64 KiB, checked under the journal lock. New
//! records also carry an additive optional content digest
//! (`beforeDigest`, SHA-256 of `before`; see [`digest`]) and the apply
//! CAS checks it in addition to snapshot equality; legacy records
//! without one fall back to snapshot equality alone (`VERSION` stays
//! at 1). `scope_digest`/`root_digest` remain naming digests only,
//! never content CAS — do not conflate the two. A residual
//! check→rename race against external writers remains. The snapshot
//! is rechecked immediately before the atomic write, but an
//! external writer can still intervene between that check and the rename;
//! no claim stronger than that is made, and `Conflict` is the honest
//! outcome whenever disk matches neither side.

pub mod changes;
pub mod digest;
pub mod journal;
pub mod proposal;

pub use changes::{
    RecordView, apply, forget, net_change, net_changes, reconcile, record_views, stage_document,
    undo,
};
pub use digest::{
    before_digest_of, cas_matches, digest_matches, is_well_formed_digest, validate_record_digest,
};
pub use journal::{
    EditJournal, JournalError, JournalHandle, MAX_JOURNAL_BYTES, MAX_RECORDS, Phase, StagedChange,
    VERSION,
};
pub use proposal::{ProposalKind, StageOutcome, kind_of, matches_disk, reconcile_edits, stage};
