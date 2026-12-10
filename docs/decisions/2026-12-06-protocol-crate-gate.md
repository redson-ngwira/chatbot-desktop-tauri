# Protocol crate extraction gate (RP-U17) — not extracted
Date: 2026-12-06
Status: accepted
Supersedes: —
Superseded by: —
Evidence tier: recorded decision
## Context
RP-A2 made `src-tauri/src/code/protocol.rs` the single host protocol
home and sequenced a `crates/code-protocol` extraction in PLAN F21
(RP-U17) on the prediction that F17–F20 would create the second Rust
consumers eng-01 scaling trigger 1 requires. Rust-platform spec §3
(create only when all of C1–C5 pass and a T1–T4 trigger fires; score
in a decision note *before* writing) and RP-U17's acceptance
(`cargo tree` shows ≥2 consumers; contract tests green unchanged; no
shape diff) own this decision. PLAN §3.20 F21-T6 records the same
condition.
## Decision
**Do not extract `crates/code-protocol` in F21.** The gate fails on
C2 (below), so no crate files are created; `protocol.rs` remains the
single home, with its existing shim discipline (host payload types
defined there; terminal/extensions/delegation/actuation DTOs defined
by their owner modules inside the host crate and re-exported from
`protocol.rs` so `crate::code::protocol::*` paths stay single-sourced
for the F2 bridge mirror). Re-score only when a second Rust *crate*
consumer actually exists (e.g. a future terminal/preview crate split
or a non-Tauri host consuming the DTOs) — owner-module churn inside
the one host crate does not fire the trigger.
Gate scoring, on the tree as built (HEAD of F21, 2026-12-06):
- **C1 (headless test) — pass.** Protocol DTOs are serde/value types;
  the pin tests in `protocol.rs` and `src-tauri/tests/contract.rs`
  run headless today.
- **C2 (real second consumer) — FAIL.** Actual consumer census
  (grep `protocol::` under `src-tauri/src/`): 20 files use
  `crate::code::protocol::*` (files, search, context, projects,
  git summary/worktrees/pull-request/checkpoint, execution
  runs/tickets/commands/permissions/registry-settle/subagents×3/
  tools-plan, state) — every one inside the single
  `redchats-desktop-tauri` crate. F17–F20 created DTO *definitions*
  (extensions `skills/mcp/hooks/acp`, `execution/delegation_dto.rs`
  348 lines, `actuation/*`, `terminal/*`) but all inside that same
  host crate; no new crate was created, and no crate in `crates/`
  depends on the host (root members: `src-tauri`, `code-core`,
  `code-review`, `code-search`, `code-vcs`). `cargo tree` for a
  hypothetical `code-protocol` would show exactly **1** consumer —
  RP-U17's own acceptance (≥2) cannot be met. The TypeScript bridge
  consumes the *wire shapes* either way and gains nothing from the
  extraction (shapes must stay byte-identical by the task's terms).
- **C3 (acyclic/downward) — would pass.** `code-protocol` would
  depend only on `code-core`/`code-vcs` DTOs already re-exported by
  `protocol.rs`, never upward. Not decisive: C2 already fails.
- **C4 (size/churn justify overhead) — fail.** `protocol.rs` is 450
  lines; the large DTO centres are already split by owner module
  (delegation, actuation, extensions, terminal), so extraction buys
  a crate boundary without decoupling any churn. Moving definitions
  out of their owner modules would couple host edits to a second
  manifest/crate for one consumer.
- **C5 (measured compile benefit) — unmeasured.** No RP-A5 timing
  row exists for a hypothetical protocol crate; the DTO serde
  derives compile inside the host lib today and pure-DTO extraction
  does not remove them from any build (the sole consumer still
  compiles against them).
- **Triggers:** T1 (second consumer) not fired — census above. T2
  (measured `-p` lane pain) no evidence. T3 (~1,000-line churn
  centre) no — owner-split already. T4 (fuzz-isolated parsers) N/A
  to DTOs. Frontend pressure is explicitly not a trigger (§3).
## Alternatives considered
- **Extract now (`crates/code-protocol/{Cargo.toml,src/lib.rs}`,
  `protocol.rs` becomes a re-export shim)** — rejected because its
  own acceptance is unmeetable: one cargo consumer, no measured
  benefit, churn coupling added. The shipped alternative is the
  current single-home + owner-module re-export discipline, which
  already gives F2 one mirror index and keeps every shape in one
  grep-able place.
- **Extract only the F17–F20 DTOs (extensions/delegation/actuation/
  terminal) into `code-protocol`, keep host payloads in
  `protocol.rs`** — rejected for the same C2 reason plus split-brain:
  two homes for one consumer's types, with the owner modules still in
  the host crate importing back across the new boundary.
- **Defer with a named seam in `protocol.rs` only** — rejected as a
  *status*: the re-export discipline above is the implemented end
  state, and the revisit condition is a concrete future crate
  consumer (named in Decision), not an open-ended deferral.
## Consequences
- `crates/code-protocol/` is absent; workspace members unchanged
  (no F21 root-manifest change). Command shapes and bridge twins
  untouched — zero shape diff by construction.
- F21's 8-file hardening manifest lands 6 files (observability,
  digest, fuzz×4); the 2 protocol-crate files are closed by this
  note instead.
- If a second Rust crate consumer is ever created, this note is
  superseded by a re-score (C1–C5 + T1–T4) before any file moves;
  extraction then must still prove zero shape diff via the RP-A3
  contract tests.
## Evidence and follow-up
- `grep -rn "protocol::" src-tauri/src/` — 26 matches in 22 files
  (including `protocol.rs` itself and 1 comment-only mention in
  `delegation_dto.rs`); the 20 real consumer files are all within
  crate `redchats-desktop-tauri`.
- Root `Cargo.toml` members + `crates/*/Cargo.toml` dependency
  lists — no crate depends on the host; no second consumer exists.
- Line counts: `protocol.rs` 450, `execution/delegation_dto.rs` 348,
  `extensions/mod.rs` 54, `actuation/mod.rs` 116.
- Re-export provenance comments in `protocol.rs` (terminal,
  extensions, delegation, actuation sections) — definitions live in
  same-crate owner modules, confirming the census.
- Addenda: later folders append dated outcome evidence; they do not
  rewrite the decision above.
- Inspect-before-adding (dependencies): none adopted by this note.
