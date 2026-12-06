# Code-review gate decision (RP-C)

Status: CREATE (crate half) — accepted 2026-12-06 (F1 wave 2, verified standalone + in-repo).
Supersedes: none. Superseded by: none.

## Decision

Create `crates/code-review` as the journal/proposal/change-derivation crate
per rust spec WS-C. Host adapters (stage/apply/undo/forget commands, journal
directory ownership, handle lifetime in host state) land in the host wave.

## Gate verdicts (crate half)

- **RP-C1 (gate/golden freeze): crate-side pass** — synthetic fixtures open
  identically; naming pinned via code-core digests. Note filing = this file.
- **RP-C2 (sealed journal): pass** — `VERSION=1`, `MAX_RECORDS=120`,
  12 MiB cap; oversize/version/record-cap rejections tested, file untouched;
  nothing truncated or evicted.
- **RP-C3 (double-checked CAS): pass** — revision + phase + snapshot checked
  before and after persisting Applying/Undoing; disk mismatch persists
  Conflict and leaves external edits untouched; component-swap recheck is
  code-core's own proven fence.
- **RP-C4 (proposal logic): pass** — derived kinds, matches_disk, chaining
  with revision bump, empty-net drop, AmbiguousPath on >1 pending.
- **RP-C5 (reconcile): pass** — all settle paths tested incl. completed-undo
  drop; residual check→rename race stated in crate docs (unavoidable,
  honest).
- **RP-C6 (exit gate): partial** — crate tests/clippy pass in-repo
  (coordinator-verified 2026-12-06); workspace criteria (full cargo test,
  npm build, lib.rs registration identity) belong to the host wave.

## Frozen-by-this-crate choices (host/bridge must adopt verbatim)

- Journal filename `<scope_digest(account\0root)>.json`, lock
  `<root_digest(root)>.lock` (code-core definitions; §1 shorthand aligned).
- On-disk envelope `{version, edits[]}`, record `{id, path, before, after,
  phase (lowercase), revision}` camelCase.
- Fixtures synthetic-only (`tests/fixtures/journals/`, RP-A12 v1 stamp);
  planted-secret proof leg sequenced F11 (V-26), re-gated 14b.

## Alternatives considered

- **Host-only journal module** — rejected: derivation/CAS consumers (review
  folder, artifacts diff-bundle) need one tested owner.
- **Evicting/truncating journal at cap** — rejected (§1 pin; destroys
  audit/undo truth).

## Flags

- `RecordView` is not `Serialize`; host protocol (RP-A2) defines wire DTO.
- Non-unix lock fallback (exclusive create) is documented-unverified
  (B-MAC/B-WIN). Parent directories for create-apply are host staging duty.
- C5-style timing: no compile-benefit claim (RP-A5 owns measurements).
