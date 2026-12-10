# Code-checks gate decision (RP-E1)

Status: REJECT crate — accepted 2026-12-06 (F1 wave 3a, verified on Linux).
Supersedes: none. Superseded by: none.

## Decision

Do **not** create `crates/code-checks` (the §15 CONDITIONAL 7-file crate).
The firm host modules `src-tauri/src/code/checks/{mod,snapshot,programs,
output,denial,seatbelt}.rs` stand as the implemented alternative — a
complete end state, not a failure (rust spec §0/§3). No crate files are
created under this verdict.

## Evidence (this wave, from the landed tree)

- `git log --oneline -3`: `f10c010` (F1 wave 2: code-review, code-search,
  code-vcs), `03c4ca9` (Phase 0 + code-core), `f12fb29` (plan revision).
- Crates on disk: `code-core`, `code-review`, `code-search`, `code-vcs`
  (3,994 source lines total). No `crates/code-checks`.
- `grep -rn "code-checks|code_checks|checks::" crates/ src-tauri/src/`
  = **zero matches**: no landed code consumes checks logic.
- No RP-A5 timing table exists in the tree (map-16 open Q1; both prior
  gate notes record C5 unverified).

## Gate scoring (RP-E1: map-16 C1–C5, triggers T1–T4)

- **C1 PASS (design only)** — the pure subset (catalog resolution, argv
  planning, output bounding, denial classification, SBPL text) is
  headless-testable (`&Path`/plain DTOs, no Tauri types). The COND crate
  also names a `sandbox.rs`/sink trait whose shape is undecided (RP-A10
  C-OBJECT record still owed by the protocol/runner wave), so C1 holds
  for parts, not yet for the crate as specified.
- **C2 FAIL** — no real second consumer exists or is scheduled. The only
  consumer is the one future host wrapper (the same `checks/` modules).
  The map-16 console consumer for `catalog::Check`
  (`local_model/definitions`) is gone under **D-LOCAL=B**; the F0-T6
  replay harness scenarios are write/undo/escape shapes, not checks.
- **C3 FAIL (unresolved)** — direction is drawable (host → checks →
  code-core), but catalog ownership is undecided: map-16 Step 4 says the
  catalog sinks to `code-core` *or* stays host-owned, and RP-E1 requires
  the sink-trait + catalog-ownership decision before writing. Neither is
  recorded; RP-I7 (Windows catalog/PATHEXT) is still a blocked decision
  task, so a platform-neutral catalog API cannot be stated honestly yet.
- **C4 MARGINAL** — map-16 scored the former checks centre 736 lines
  ("pass"), but that is pre-delete evidence; the fresh candidate is
  unwritten and the host modules below are projected well under the
  ~1,000-line trigger. No fresh churn exists (no checks code has ever
  been committed in this tree).
- **C5 FAIL/UNVERIFIED** — no RP-A5 compile-time measurement; no
  compile-benefit claim is made.

Triggers: **T1 no** (no second consumer scheduled — C2). **T2 no** (no
measured edit–test-loop pain). **T3 no** (candidate < ~1,000 lines; no
churn coupling). **T4 no** (no audit demands isolated fuzz/property
tests for checks; the F21 fuzz targets are journal/search/path parsers).
RP-E1's named trigger — checks as churn centre **or a macOS/Windows port
scheduled** — has not fired: Seatbelt is unverified (B-MAC) and the
Windows runner is an unmade decision (RP-I7/B-WIN). Per map-16 R4,
extracting before a port would cement the Linux shape as public API.

Per spec §3 a crate is created only if **all** criteria pass. C2, C3 and
C5 fail; no trigger fires. **Verdict: REJECT.**

## Alternatives considered

- **Create `crates/code-checks` now (COND manifest, 7 files)** —
  rejected: fails C2/C3/C5, no trigger; would publish a Linux-shaped
  sandbox/catalog API before RP-I7/B-MAC and the sink-trait decision,
  repeating the shape map-16 R4 warns against.
- **Host `checks/` modules as the end state (chosen)** — the pure parts
  keep §5.6 seam discipline (`&Path`/values, downward edges only,
  same-change tests), so extraction later is a move, not a rewrite, if
  a trigger ever fires (a scheduled second consumer, a ratified port).
- **Defer the whole checks question** — rejected: WS-I enforcement
  inputs (RP-I1–I5, RP-I8) are unconditional this wave; host modules
  deliver them without a crate.
- **Sink the catalog into `code-core` now to force C3** — rejected:
  widens the leaf's closed charter (RP-B2/R2 guard) for a consumer that
  does not exist; catalog ownership stays a recorded open decision for
  the protocol wave.

## Consequences / revisit rule

- `sandbox.rs` (bwrap runner) and the sink trait stay with the host
  protocol/runner wave; `windows_acl.rs` stays absent (RP-I7: created
  only on a "build" verdict — none recorded). Enforcement reports
  `unavailable`/`unavailable-by-policy` until a runner is wired and
  probed (RP-I2); macOS SBPL text is generated pure logic only (B-MAC).
- Revisit only on a fired trigger: a scheduled second consumer (T1), a
  measured C5 lane (T2), ~1,000-line churn coupling (T3), or an audit
  demanding isolated checks tests (T4) — scored in a superseding note.
