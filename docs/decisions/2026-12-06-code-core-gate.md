# Code-core gate decision (RP-B1/B6)

Status: CREATE — accepted 2026-12-06 (implementation wave 1, verified on Linux).
Supersedes: none. Superseded by: none.

## Decision

Create `crates/code-core` as the leaf foundation crate (paths fence,
exclusion predicate, leaf DTOs, pure policy/presets), per rust spec WS-B and
map-16 gates C1–C5 / triggers T1–T4.

## Gate scoring (RP-B1, measured this wave)

- **C1 PASS** — headless tests, no Tauri/host types; crate grep clean.
- **C2 PASS (scheduled)** — consumers named and sequenced: host wrappers
  (wave 3), `code-search` leaf (RP-S), `code-review` journal naming via
  `scope_digest` (RP-C).
- **C3 PASS** — runtime deps only `serde` (derive) + `sha2`, strictly
  downward; `code-search` depends on `code-core`, never the reverse
  (recorded reversal, rust spec §0).
- **C4 MARGINAL** — map-16 scored the former ~250-line core "no" on C4 yet
  ruled "First, minimal — as foundation". The fresh crate carries that
  foundation plus RP-I6/J fences; creation rests on triggers, not C4 alone.
- **C5 UNVERIFIED** — no compile-time measurement this wave (RP-A5 owns the
  timing table). No compile-benefit claim is made.

Triggers: **T1 FIRES** (second consumers scheduled), **T4 FIRES** (isolated
fence tests RP-J/RP-I6 delivered: 10 unit + 13 integration, clippy `-D
warnings` clean). T2 not measured; T3 not fired.

## Watch-zone baselines (dated 2026-12-06)

- `src/paths.rs` 423 lines (>300 target, <450 hard): spec §15 mandates this
  single file carry lexical fence + canonical containment + recheck +
  snapshot/UTF-8 gate + both atomic writes + `case_fold_key` + both digests.
  Split before growth; never exceed 450 unbaselined further.
- `src/policy.rs` 300 lines (= target; spec guide ≤250): pure policy matrix
  kept in one file per manifest; split if it grows.

## Alternatives considered

- **No crate (host-only modules)** — rejected: T1/T4 fire; fence/jounal
  consumers in three later crates would duplicate the predicate.
- **`code-runtime` / `agent-client` crates** — rejected per map-16 (PLAN
  §0 rec. 1); pure cores sink into `code-core`, dispatch stays host,
  transport stays TS.

## Consequences / flags for ratification

- Excluded-name allowlist implemented as union (`.github`, `.gitignore`
  allowed; `.env.example` exempted; other dot components excluded) —
  coordinator ratification pending at bridge/host wave.
- DTO leaf fields (`FileEntry`, `ChangeView`) are minimal fresh design
  grounded in review R-01; bridge F2 must confirm before they become wire
  pins.
- macOS/Windows legs: implemented-unverified (cfg-gated; B-MAC/B-WIN).
