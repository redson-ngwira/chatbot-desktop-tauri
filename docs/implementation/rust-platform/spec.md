# rust-platform — implementation spec (folder 1: Rust ground up, greenfield) — COMPLETE

Status: **spec complete, no code started by this document.** Date: 2026-12-06.
**147 tasks** (139 + flow-fix: RP-D7 reopen-before-F8 worktree-create +
RP-U22…U28 host seams; counted by `RP-` checklist headers §4–§14A;
D-LOCAL=B restatus 2026-12-06: RP-E7 records B (to-implement pointer),
RP-E8/RP-E9/RP-M4 **[REJECTED]** — total unchanged at 147, blocked
local legs closed by rejection, no local tasks remain blocked).
**Greenfield mandate (binding):** every crate, host module, adapter, and test
below is written fresh from this spec's principles and acceptance criteria.
No former Code-mode file exists in the tree at plan date (verified: no
`src-tauri/src/code/`, `src-tauri/src/terminal/`, `src-tauri/src/preview/`,
`crates/code-search/`, `crates/local-model/`; `crates/` is empty) and none may
be consulted as a template, ported, or "extracted" — there is nothing to
extract from. Git history must not be read for old Code code. The only
carry-overs are frozen-contract **pins** (values, §1) from
`docs/code-rewrite-p0.md`, re-derived in fresh code and re-proven by fresh
tests. Map-16 words "extract/move" are therefore executed here as: *write the
crate fresh to this spec; the host command adapter is written fresh for the
frozen command surface; no file movement ever occurs.*
Governing method: `docs/implementation/README.md`. Companion:
`docs/implementation/PLAN.md` (folder sequence, blockers, traceability of all
72 corpus files). This spec expands the earlier draft to cover **every**
transferable Rust item in the mandated source maps; §17 traces each item to a
task or an explicit verdict. Nothing is silently dropped.

Tag legend (every task carries one): **[PIN]** frozen-contract value honoured
in fresh code · **[FRESH]** fresh design from spec principles/acceptance ·
**[PRINCIPLE]** redesign from a named principle (former behaviour beyond a pin
explicitly not copied; no former behaviour is available to copy) ·
**[BLOCKED]** no build claim until the named blocker/decision in §9 clears ·
**[REJECTED]** explicitly not built, rationale + implemented alternative
stated. There is no parking tag: work sequenced in a later folder
(PLAN F17–F22, §14A below) carries its [FRESH]/[PIN] tag with the folder
named (2026-12-06 undefer revision, PLAN §9).

## 0. Reconciliation of the two governing orders (read first)

- `docs/implementation/README.md` puts `rust-platform/` first and lists
  `code-core → code-runtime → code-review → code-vcs → agent-client` "per
  `16-crate-split-plan-ours`".
- That map, read in full, actually decides: crates only through gates
  C1–C5 (§3) and triggers T1–T4; order paths/types (`code-core`) → review
  (`code-review`) → VCS (`code-vcs`), optional fourth `code-checks`;
  **`code-runtime` as one crate and `agent-client` rejected** until a real
  second consumer (C2/T1).

Resolution (binding): folder order is the README's (Rust first, this folder
completes before frontend folders consume it); crate *creation* follows
map 16 gates — each step scores C1–C5 and fires a trigger, recorded in a
decision note before writing. If a gate fails, the crate step is
**rejected with the gate rationale recorded, and fresh host modules under
§5.2 discipline stand as the implemented alternative** — a complete end
state, not a failure (map 16 gates C1–C5/T1–T4; PLAN §9). `code-runtime`/`agent-client` are not
created as crates (RP-E3/E4); their transferable content is redesigned as
corrected pure cores: policy/preset pure types sink into `code-core` (RP-B4),
dispatch/tickets stay fresh host modules, and the account client stays
TypeScript over the surviving `src/runtime/**` + `src-tauri/src/api/**`
platform. The fresh search core (WS-S) exists because its former crate is
gone; it is designed fresh as a leaf over `code-core`'s exclusion predicate.
The local-model (Ollama) profile is **DECIDED B — dropped** by user
decision D-LOCAL (PLAN §2, recorded 2026-12-06): backend provides
inference, account transport only. RP-E7 records final B; RP-E8/E9 are
**[REJECTED]** (absent under B), never built.

**Exclusion-direction reversal (recorded, G-17):** map 16 Step 1 gives
`code-core` deps (`serde`, `code-search`, std) with exclusions "still
via `code-search`", i.e. `code-core ──► code-search`. In this fresh tree
the direction is **reversed and binding**: the exclusion predicate is
single-homed in `code-core` (`excluded.rs`) and the fresh `code-search`
leaf *consumes* it (`code-core ──► code-search` inverted to
`code-search ──► code-core`), because the former `code-search` crate that
hosted the predicate is deleted and must not be consulted. Gate scoring
(C3) is evaluated against this recorded direction; the map-16 graph is
superseded on this one edge by this paragraph.

## 1. Frozen contracts constraining every task (creation pins)

At plan date `src-tauri/src/lib.rs` registers only the 7 platform commands
(`api_request`, `cancel_request`, `save_file`, `pick_folder`,
`clipboard_files`, `open_app_connection`, `open_google_sign_in`) behind the
`"main"`-webview gate. Folder 1 **creates fresh registrations** for the
27 firm `code_*` pins + 4 preview pins = 31 firm pins (names/args from
`docs/code-rewrite-p0.md`, freeze amended under D-LOCAL=B: former
`code_local_*` removed), plus the P14-conditional pin
`code_worktree_create` (RP-D7; absent if P14 refuses):

- 27 firm `code_*` (+ conditional ‡): `code_stage_document`, `code_changes`, `code_review`,
  `code_undo`, `code_forget_edit`, `code_project_context`, `code_open_folder`,
  `code_root`, `code_projects`, `code_reopen_project`, `code_list_files`,
  `code_read_file`, `code_read_document`, `code_find_paths`,
  `code_search_files`, `code_project_matches`, `code_git_status`,
  `code_git_action`, `code_pull_request_context`, `code_open_pull_request`,
  `code_worktrees`, `code_switch_worktree`, `code_worktree_create`‡, `code_begin_run`,
  `code_prepare_tool`, `code_execute_tool`, `code_end_run`,
  `code_execution_capabilities`. (‡ only on P14
  ratification in 16a, before F8 (RP-D7); refused ⇒ absent. No local
  commands: `code_local_models`/`code_local_turn`/
  `code_cancel_local_turn` rejected/absent under D-LOCAL=B.)
- 4 preview (firm): `code_open_preview`, `code_control_preview`,
  `code_inspect_preview`, `code_close_preview`.
- IndexedDB `redchats-desktop-code`/`histories`, scope
  `redchats:code-tasks:v1:…`; layout `redchats:code-layout:v1:<profile>`.
- Journal `VERSION = 1`, file `scope_digest(account\0root)`, lock
  `<scope_digest(root)>.lock`, `MAX_RECORDS = 120`, **size cap 12 MiB**;
  mismatch or oversize rejected (RP-C2/G-11).
- Limits: path ≤1024 B/depth ≤32/relative-only; editor ≤64 KiB; single-use
  prepare→decide→execute tickets; synthetic settle marker verbatim:
  `The previous run ended before this tool result was saved.`
  (eng-04 rule 8 — the literal is a pin, session §D2a).
- **Run caps (pins, G-12):** `MAX_ROUNDS = 24` model rounds (TS loop) and
  Rust `CALL_LIMIT = 320` tool-call ids per run (replay protection via
  id dedupe, not loop detection). A resumed/Continued task starts a
  **new Rust run**, resetting both counters.
- **Terminal host commands (additive pins beyond the 34/35, M-13):**
  `terminal_start`, `terminal_write`, `terminal_resize`, `terminal_close`,
  `terminal_list` (shapes RP-F9a; consumed via bridge `ports/terminal.ts`).
- **External-editor command (additive pin, PLAN F21):**
  `code_open_external_editor` (RP-U23; consumed via bridge
  `ports/hostSeams.ts` only). All other flow-fix host seams
  (RP-U22/U24/U25/U26/U27/U28) are IPC-only — no new command string.
- Security: cookies Rust-only (`src-tauri/src/cookies/**` verified present;
  injected only in `src-tauri/src/api/headers.rs`); `"main"`-only invoke;
  sandbox ≠ approval; fail-closed without a runner; origin/path checks in
  `src-tauri/src/api/state.rs`; reserve-before-await in
  `src-tauri/src/api/commands.rs`.
- Toolchain: MSRV `rust-version = "1.92"`, edition 2024, `publish = false`
  (present in `src-tauri/Cargo.toml`); no paid services; dependencies only
  per WS-K occasions; budgets per `docs/file-size-guidelines/map.md`.

## 2. Source maps (authority order for this folder)

Read in full before any code in this folder (README rule 4):

| Map | What this spec takes from it |
|---|---|
| `docs/engineering-deep-map/16-crate-split-plan-ours/map.md` | Crate order, C1–C5, T1–T4, rejected shapes, seam discipline (§3, §5) |
| `docs/engineering-deep-map/01-folder-structure-large-projects/map.md` | Workspace lift, one protocol home, `tests/` homes; rejected Bazel/Turbo/`apps/` (WS-A) |
| `docs/engineering-deep-map/02-rust-crates-dependencies/map.md` | Dependency verdicts table keep/promote/occasion/never (WS-K) |
| `docs/engineering-deep-map/03-cross-platform-win-linux-mac/map.md` | Subsystem×OS matrix; enforcement Phase 1; Seatbelt Phase 2; Windows Phase 3; signing; CI matrix; PTY (WS-I) |
| `docs/engineering-deep-map/04-agent-loop-deep/map.md` | Rules 1–10, stop/budget/retry semantics (WS-G) |
| `docs/engineering-deep-map/05-code-search-deep/map.md` | Literal-first search, retention split, proposed flag, cancellation (WS-S/F7) |
| `docs/engineering-deep-map/06-context-windows-models/map.md` | 148K outer bound, phases, effective-window semantics (RP-G12 context seam) |
| `docs/engineering-deep-map/08-system-prompts-deep/map.md` | Refresh-on-touch, prefix stability (RP-G12; TS halves F4) |
| `docs/engineering-deep-map/09-parallel-file-editing/map.md` | Parallel-reads gating, CAS ladder (RP-H7) |
| `docs/engineering-deep-map/10-efficiency-memory/map.md` | Budget sub-caps; Ollama window fallback (RP-E8 **[REJECTED]** under D-LOCAL=B) |
| `docs/engineering-deep-map/11-terminals-deep/map.md` | PTY hardening, shell profiles (RP-F9/I9) |
| `docs/engineering-deep-map/12a-browser-preview-link/map.md` | Three-rights boundary, origin lock, pull console (RP-F8) |
| `docs/engineering-deep-map/12b-browser-control-tiers/map.md` | Stay T0/T1-lite; T2 gate list; T3 rejected (RP-F8) |
| `docs/engineering-deep-map/15-best-practices-large-agent/map.md` | Decision notes, replay harness, SECURITY.md (feeds F16) |
| `docs/reference-agent-map/01-agent-loop/map.md` | Delivery phase, step-boundary priority, cancel waits (WS-G) |
| `docs/reference-agent-map/04-approvals-permissions/map.md` | Sole grant boundary, capability≠consent, recovery (WS-H) |
| `docs/reference-agent-map/05-context-management/map.md` | `code_project_context` boundary (RP-G12) |
| `docs/reference-agent-map/07-persistence-recovery/map.md` | Unknown-outcome honesty (RP-G8, WS-C) |
| `docs/reference-agent-map/09-terminal-exec/map.md` | Owner-scoped PTY ids (RP-F9) |
| `docs/reference-agent-map/10-search-navigation-lsp/map.md` | Collection/retention, omitted count (WS-S) |
| `docs/reference-agent-map/14-streaming-events-protocol/map.md` | Reserve-before-await, status-gates-body (WS-F) |
| `docs/reference-agent-map/17-security-sandbox/map.md` | Presets, key-scoped Always, checkedTarget, enforcement, prefix catalog (WS-H/I/J) |
| `docs/reference-agent-map/18-host-integration/map.md` | `"main"` gate, cookies Rust-only, bounded queues, shutdown (WS-F) |
| `docs/second-agent-map/d1-config-providers-deep/map.md` | Capability negotiation facts (RP-E8 **[REJECTED]** under D-LOCAL=B) |
| `docs/second-agent-map/d2-errors-observability-deep/map.md` | Coded errors, retry honesty (RP-I1/G10 seams; F14 owns TS) |
| `docs/second-agent-map/d3-testing-infrastructure-deep/map.md` | Scripted fixtures, hand-authored oracles (WS-M) |
| `docs/multimodal-masscode-map/07-model-modality-capabilities/map.md` | Catalog fields are backend pins-to-request; client tri-state (RP-A2 shapes) |
| `docs/rust-status-audit.md` | DONE/open-row inventory (audit's own status words) — every open row → a task (§17) |
| `docs/file-size-guidelines/map.md` | Rust ≤300 target/watch 450; function cue 40–100; clippy 100 (WS-L) |
| `docs/code-rewrite-p0.md` | Frozen contract (§1), P0 exit gate |

## 3. Creation gates (map 16, binding)

A crate is created only if **all** criteria pass; failing one = fresh host
modules under §5.2 discipline. Record scoring in a decision note
(`docs/decisions/`, practices folder) **before** writing.

- **C1** Testable without a webview: `cargo test -p <crate>` headless; no
  `tauri`/`State`/`Channel`/store types; inputs `&Path`/plain DTOs.
- **C2** Real second consumer exists or is scheduled (not hypothetical).
- **C3** Dependencies acyclic and downward: host → feature crates →
  `code-core` → std/third-party; no edge back to host, none sideways.
- **C4** Size/churn justify overhead (map-16 scale evidence: git/worktrees,
  checks, changes+journal are the large centres; small modules fail).
- **C5** Compile benefit measured, not assumed (RP-A5 timings; re-time per step).

Triggers (any one suffices): **T1** second consumer scheduled; **T2**
measured C5 edit–test-loop pain a `-p` lane fixes; **T3** candidate crosses
~1,000 lines or churn couples unrelated edits; **T4** audit demanding
isolated fuzz/property tests for `paths`/`journal`. Frontend feature
pressure is explicitly **not** a trigger.

Per-step exit criteria (no exceptions): §1 command names/args unchanged
(`lib.rs` diff = fresh registrations/delegation only at its creation);
journal `VERSION` + `scope_digest` unchanged, proven by fresh golden tests;
crate tests pass headless; `npm run build`, `cargo test`, clippy (WS-L),
`npm run check:sizes`, debug Tauri build green — with the standing caveat
that builds are not proof of live behaviour (gate reports use the
implemented / verified-on-Linux / verified-per-OS / live-verified columns).

Dependency graph (target): host `src-tauri` → `code-review`, `code-vcs`,
`code-checks` (cond.) → `code-core` → std; host → `code-search` (fresh leaf;
owns walker/filter, consumes `code-core` exclusion predicate);
`local-model` **[REJECTED/absent under D-LOCAL=B]** — no such crate or edge. No sideways edges.

## 4. Workstream A — workspace, protocol home, test homes, timings, platform pins

Verified current state: root `Cargo.toml` is a workspace with the single
member `src-tauri`; no `crates/*` packages exist; no `src-tauri/tests/`;
`clippy.toml` exists at root (thresholds only, no lint enabled);
`src-tauri/Cargo.toml` carries edition/MSRV/license directly.

- [ ] **RP-A1 [FRESH] Root workspace completion (eng 01 #1).** Add
  `[workspace.package]` (edition, `rust-version = "1.92"`, license,
  `publish = false`) + `[workspace.dependencies]` for genuinely shared pins;
  add crate members as each is created (WS-B…E); switch `src-tauri` manifest
  to inheritance. Separate change from any crate creation (map 16 rule b).
  *Acceptance:* `cargo metadata` shows one workspace; host + each created
  crate build/test green; no lockfile churn beyond membership/inheritance.
- [ ] **RP-A2 [FRESH; shapes PIN] One protocol home.** Fresh
  `src-tauri/src/code/protocol.rs` = single declared home of host-side Code
  payload types not owned by `code-core` DTOs (execution-capabilities
  payload incl. RP-I1 enforcement fields, search result payloads,
  project-context result, **journal reconcile verdict per (scope, edit
  id): `not-started | applied | conflict | unknown` — the sole journal
  surface session S7-1 consumes; no journal bytes or phases cross the
  bridge beyond this verdict, G-59/BL-03**); leaf DTOs live in
  `crates/code-core/src/dto.rs` (RP-B3); `lib.rs` remains the single
  handler registry. TS mirror is F2 `bridge/` — updated in the same
  change wherever a shape lands. *Capability-gated experimental fields
  (G-10, stated once here):* fields beyond the frozen shapes are either
  absent or capability-gated and **rejected with a named error** when
  used unopted-in (research-gap (b) rule at our scale; bridge B-F2
  mirrors it). *Acceptance:* each payload type defined exactly once
  (grep); §1 command shapes exact; bridge compiles against them; verdict
  payload fixture per verdict value. A separate protocol crate is
  sequenced in PLAN F21 (RP-U17): F17–F20 create the second Rust
  consumers eng-01 scaling trigger 1 requires, then extraction happens
  with every shape unchanged.
- [ ] **RP-A3 [FRESH tests; values PIN] Host integration-test home.** Create
  `src-tauri/tests/contract.rs` (command-surface registration test +
  journal golden: `VERSION=1` naming via `scope_digest`, hand-authored
  fixture journals) and `src-tauri/tests/paths_journal.rs` (fresh fence +
  CAS-replay tests from §1 pins + RP-J principles; scripted, keyless).
  *Shared fixture home (G-22, decided):* golden journals are
  **crate-owned** files under `crates/code-review/tests/fixtures/journals/`
  (entered in the §15 non-code manifest); the host test reads them by
  path relative to the workspace root — a crate test never depends upward
  on host tests, and no `tests/support` fixture crate is created in v1.
  *Redaction:* every fixture created here passes the RP-A12 gate before
  commit. *Acceptance:* `cargo test` runs them headless; fixtures
  hand-authored oracles, never auto-regenerated (d3); deleting a fixture
  fails loudly.
- [ ] **RP-A4 [FRESH] Per-crate `tests/` homes.** Each created crate gets
  `tests/` beside inline `#[cfg(test)]` (eng 01 #4). No top-level
  `snapshots/` until F1's replay driver `code_tools_replay.rs`
  (RP-M9, PLAN F0-T6) consumes scenarios; F11 extends that harness,
  never creates it (flow-fix F-08).
  *Acceptance:* each created crate has `tests/` or a recorded reason.
- [ ] **RP-A5 [FRESH] C5 timing measurement (map 16 open Q1; gate input).**
  Time cold + incremental `cargo test` for the host alone, then re-time per
  crate as created; record dated table in each gate note.
  *Acceptance:* no gate note asserts compile benefit without its table.
- [ ] **RP-A6 [PRINCIPLE] Seam discipline adopted for all fresh host modules**
  (§5.2 rules 1–5, from map 16: checked identity, DTO twins, journal
  immutability, same-change tests, acyclic edges). *Acceptance:* rules copied
  into the folder gate report; every WS-F…M task names its test/review check.
- [ ] **RP-A7 [PIN] Surviving platform pins verified, not reimplemented.**
  Confirm by test/grep (fresh tests where cheap): `"main"` gate
  (`src-tauri/src/lib.rs`), cookie injection + non-forwarding
  (`src-tauri/src/api/headers.rs`, `src-tauri/src/cookies/**`), origin/path
  checks (`src-tauri/src/api/state.rs`), reserve-before-await +
  remove-then-abort cancel (`src-tauri/src/api/commands.rs`),
  `clipboard_files` seam (`src-tauri/src/clipboard.rs` Linux impl;
  off-Linux is RP-I10). *Acceptance:* pin list recorded in gate report; no
  platform file modified by this task.
- [ ] **RP-A8 [FRESH] Lockfile/one-home hygiene.** Exactly one root
  `clippy.toml` (present; keep); `Cargo.lock` at workspace root only; no
  per-crate lockfiles/clippy copies created. *Acceptance:* `find . -name
  clippy.toml` (excl. target) = 1; `cargo tree` recorded at each gate.
- [ ] **RP-A9 [FRESH] Origin loudness + exposure (G-19/T-06/BL-02).**
  MODIFY `src-tauri/src/api/state.rs`: a present-but-invalid
  `REDCHATS_API_ORIGIN` **refuses with a named diagnostic** at startup
  (the default applies only when unset — the current silent-fallback
  `normalize_origin` behaviour is the defect this task removes); expose
  `{origin, source: "env"|"default"}` plus a Rust-computed opaque
  `accountHash` tag to JS via a new platform command `api_origin_info`
  (main-webview only; origin is not secret, the cookie is; the raw
  account id never enters JS storage). Consumers: bridge B-C13, session
  D1-1/D1-5 (both `to-implement (depends on RP-A9)`). *Acceptance:*
  invalid-env fixture fails startup naming the variable; unset-env
  fixture reports `source:"default"`; cache identity is
  `(accountHash, origin)`.
- [ ] **RP-A10 [FRESH] C-OBJECT per seam trait (G-09/T-15/V-11).**
  Before writing any seam trait (git-runner §5.4, checks sink RP-E1,
  local transport RP-E8 — **[REJECTED]** under D-LOCAL=B, no trait —,
  any new WS-F trait), record its object-safety
  decision in the gate/seam-audit note: **generics by default; `dyn`
  only when at least two of (i) external implementors, (ii) heterogeneous
  runtime collections, (iii) compile-time-unknown types hold** — factors
  named, trait kept object-safe when `dyn` is chosen. Error rule:
  handleable error enums inside crates, reporting-style types only at
  the host boundary, error types `Send + Sync`, never `()`. Enforced as
  §5.6 rule 6 with a grep/test check. *Acceptance:* RP-F1 seam-audit
  lines name the decision per trait.
- [ ] **RP-A11 [FRESH] Tauri 2 capability audit (G-08/T-15).** Grep
  actual `@tauri-apps/api` usage in `src/**` (today: `core` invoke/
  Channel, `window` getCurrentWindow) + read-only
  `packages/chat-ui/**`; then: `tauri.conf.json` **explicitly lists**
  capability identifiers (directory auto-enable trap closed — today no
  explicit list exists); one capability file per window class — CREATE
  `src-tauri/capabilities/main.json` (identifier `main`, windows
  `["main"]`), DELETE `src-tauri/capabilities/default.json`; permissions
  itemised from the grep table, scoped `{identifier, allow[], deny[]}`
  objects where a path/origin can be named, `deny` preferred for
  known-bad surfaces (no blanket `core:default`); `remote` absent,
  recorded as a boundary; the runtime label gate (RP-F2) stays as
  defence-in-depth behind the ACL. Preview/side webviews get their own
  capability file if they ever need a permission — never inherited
  `main` grants. *Acceptance:* conf diff + usage-grep table recorded in
  the F1 gate report.
- [ ] **RP-A12 [FRESH] Fixture redaction gate, Rust side (G-30/T-16).**
  Every Rust golden/fixture created in F1 (journals RP-A3, replay
  scenarios RP-M9) carries a provenance manifest entry
  (`synthetic|hand-authored|recorded-sanitized`, per-field where mixed)
  and a ruleset stamp (version + date + owner) in its header; record-time
  OWASP exclusion (tokens/passwords/keys/connection strings never enter
  a raw recording; ids hashed-or-truncated; home paths/hostnames/env →
  placeholders; CR/LF/delimiter-sanitised); synthetic recognisable
  secrets only (`sk-REDACTED-0001`-shaped), never real secrets behind a
  path exemption; the verification-owned scanner lane (V-23…V-27,
  tool named per practices P5) must pass over these fixtures, allowlist
  narrowest-first with dated reasons. **No recorded-sanitized fixture is
  committed until that gate lands** — F1 fixtures are synthetic/
  hand-authored until then. Orphans: the scanner workflow/config files
  are counted in PLAN §6 non-code additions, owned by verification/
  practices, not this folder. *Planted-secret proof leg (flow-fix
  F-16):* sequenced in F11 (verification V-26) and re-gated at 14b
  with errors E21; F1 fixtures are synthetic/hand-authored until
  then. *Acceptance:* manifest + stamps present; planted-secret proof
  trips the lane when it lands (F11 leg above).

## 5. Workstreams B–E — crates created fresh (map-16 order, gate-checked)

Budgets (file-size map): Rust ≤300 target, watch 300–450, **>450 forbidden
without a dated baseline** in `scripts/check-file-sizes.mjs`; functions cue
40–100 (clippy threshold 100, WS-L). All files below are CREATEs in empty
locations.

### 5.1 Step 1 — `crates/code-core` (paths + leaf types + exclusion + pure policy)

Files (6 + 1 test): `Cargo.toml` (deps: `serde` only if DTO needs it, `sha2`
for `scope_digest`), `src/lib.rs` (≤80; closed charter docs — R2 god-crate
guard), `src/paths.rs` (≤300: `resolve`, `snapshot`, UTF-8 gate,
`atomic_write`/`atomic_write_private`, `id`, `scope_digest`),
`src/dto.rs` (≤200: `FileEntry`, `ChangeView` camelCase leaf DTOs only),
`src/excluded.rs` (≤150: excluded-name predicate, single home),
`src/policy.rs` (≤250: pure preset/policy types — RP-B4),
`tests/paths.rs` (fresh fence tests).

- [ ] **RP-B1 [FRESH] Gate record.** Score C1–C5 + T1–T4 for Step 1 in
  `docs/decisions/2026-12-06-code-core-gate.md` (using RP-A5 timings) before
  writing. *Acceptance:* note exists; verdict recorded.
- [ ] **RP-B2 [FRESH code; constants/strings PIN] Write `paths` fresh.**
  Relative-only `Normal`-component walk, excluded-name + symlink-component
  rejection, depth ≤32, ≤1024 B; `snapshot` regular-file ≤64 KiB
  (missing→`None`); temp-sibling + `sync_all` + rename atomic writes;
  frozen error strings/limits honoured as values. *Permission rule
  (G-14):* `atomic_write` **preserves an existing file's permissions**
  (a new file gets the default umask); `atomic_write_private` forces
  `0o600` on unix. *Acceptance:* fresh tests cover escapes,
  private/dependency paths, symlink, nested traversal, atomic replace,
  CRLF preservation (RP-I11), and one permission test per write variant
  (preserved vs forced `0o600`).
- [ ] **RP-B3 [FRESH; shapes PIN] Leaf DTOs + exclusion predicate fresh.**
  `FileEntry`/`ChangeView` in `dto.rs`; `excluded` predicate in
  `excluded.rs` (consumed by paths here and by `code-search`). Explicitly
  **not** here: staged-change/phase types (Step 2), store types (host),
  transcript/tool DTOs (TS-owned; duplicating manufactures drift, map 16).
  *Acceptance:* serde names pinned by fresh crate test; TS twins (F2)
  unchanged in shape.
- [ ] **RP-B4 [FRESH] Corrected pure core for the rejected `code-runtime`.**
  Pure policy/preset *types and tables* (mode×permission presets as data,
  grant-key shapes) defined fresh in `policy.rs` with no store/channel/run
  references — this is the salvageable pure core of the rejected crate
  (map 16 §4). Ticket minting, dispatch, and execution stay host modules
  because they need store + channel (publishing them would publish the
  `tools↔execution↔state` cycle, R5). *Acceptance:* `policy.rs` compiles and
  tests headless with zero host types (grep); host `permissions` adapter
  (RP-F1 area) consumes it.
- [ ] **RP-B5 [PRINCIPLE] C3 fix by design.** `root_of` takes `&Path`;
  account/root consistency checks live in the fresh host wrapper, never in
  the leaf. *Principle:* leaf crates never depend upward (map 16 C3).
  *Acceptance:* no `CodeState`/store/`Channel` reference in `code-core`.
- [ ] **RP-B6 [FRESH] Step exit gate.** §3 per-step criteria + headless
  `cargo test -p redchats-code-core`. *Acceptance:* gate report pass/fail
  per criterion; failure = do not proceed to Step 2 on this design.

### 5.2 Step 1b — `crates/code-search` (fresh leaf; walker + literal search)

Files (4 + 1 test): `Cargo.toml` (deps: `code-core` for exclusion, `ignore`
for walking — WS-K keep-list), `src/lib.rs` (≤100, docs + explicit `pub use`),
`src/filter.rs` (≤250: include/exclude filtering over the core predicate),
`src/search.rs` (≤300: literal search, ranking, retention split),
`tests/search.rs`.

- [ ] **RP-S1 [FRESH] Walker + filter fresh.** Ignore-aware bounded walk;
  canonical containment (canonical target inside canonical root — eng 05/
  ref 10 principle); excluded names via `code-core`. *Acceptance:* escape/
  symlink/hidden-path tests fresh and green headless.
- [ ] **RP-S2 [FRESH] Literal search + ranking fresh.** Exact-substring
  semantics (published in F9 UI), ranking exact>prefix>name>path preserved
  for find-paths reuse; per-file/per-result caps bounded. *Acceptance:*
  large-file + many-match tests (million-line-scale fixture, hand-authored).
- [ ] **RP-S3 [FRESH] Collection/retention split.** Collection may gather
  more than retention returns; payload carries `omittedCount` + limit reason
  end-to-end (eng 05 items). *Acceptance:* omitted-count tests; caps are
  named constants, not magic numbers.
- [ ] **RP-S4 [FRESH] Proposed-overlay seam strength.** Crate accepts an
  explicit proposed-content overlay supplied by the host wrapper (RP-F7);
  with no overlay, proposed results are impossible by construction — the
  flag is derived from overlay membership, never a constant.
  *Acceptance:* tests: overlay-off ⇒ zero `proposed` hits; overlay-on ⇒
  flagged hits only from overlay files.
- [ ] **RP-S5 [FRESH] Crate exit gate.** Headless tests + §3 criteria
  (abbreviated: no command surface of its own). *Acceptance:* gate line in
  F1 report; host wrapper (RP-F7) is the only consumer.

### 5.3 Step 2 — `crates/code-review` (journal + staged-change core)

Files (5 + 1 test): `Cargo.toml` (deps `code-core`, `serde`, `serde_json`),
`src/lib.rs` (≤100; durability contract docs; explicit `pub use` — R3),
`src/journal.rs` (≤300: `Phase`, `StagedChange`, `EditJournal`, lock guard,
`reconcile`, save-iff-changed), `src/changes.rs` (≤300: stage→apply→undo
core over `&Path` + journal handle), `src/proposal.rs` (≤250: pure proposal
logic), `tests/journal_replay.rs`.
Host side (same completion): fresh adapters in `src-tauri/src/code/` for
`code_stage_document`, `code_changes`, `code_review`, `code_undo`,
`code_forget_edit` delegating to the crate.

- [ ] **RP-C1 [FRESH; format PIN] Gate record + golden freeze.** Score
  C1–C5/T1–T4; RP-A3 golden journals must open identically in the crate
  before host adapters switch. *Acceptance:* no format byte differs.
- [ ] **RP-C2 [FRESH; format PIN] Journal written fresh as one sealed unit.**
  `VERSION=1`, `MAX_RECORDS=120`, **`12 MiB` size cap (G-11)**, `scope_digest`
  naming (via `code-core`), lock discipline, phase machine
  Proposed→Applying→Applied→Undoing→Conflict. Oversize behaviour (named):
  a journal over 12 MiB is **rejected loudly at load** (typed error naming
  the scope + byte count) and quarantined by refusal to write — never
  silently truncated, never evicted (journal eviction of oldest terminal
  records and per-task soft caps are **[REJECTED] for v1**, T-09:
  `MAX_RECORDS=120` hard-fail is the pinned behaviour; revisit only with
  a journal-format decision note). *Acceptance:* format/phase tests
  written first, green headless, incl. an oversize-journal rejection
  fixture; replay scenario (stage→apply→undo, stale-proposal rejection
  leaves external edit untouched) passes — acceptance list from audit,
  tests authored fresh.
- [ ] **RP-C3 [PRINCIPLE] Changes core fresh; double-checked CAS.**
  Revision→phase→snapshot-equality checked before persisting `Applying`
  and again after. *Principle:* checked identity = mutated identity
  (ref 17 #3/#4). *Acceptance:* symlink/swap + stale-revision tests fail
  closed; adapters carry no core logic.
- [ ] **RP-C4 [FRESH] Proposal logic fresh.** `matches_disk`, chaining onto
  pending `after`, checked `revision` bump, exactly-one-match.
  *Acceptance:* unit tests per rule.
- [ ] **RP-C5 [FRESH] Reconcile + residual-race honesty.** `reconcile`
  settles Applying/Undoing vs disk (→Applied/Proposed/Conflict/drop;
  completed-undo record removal); crate docs state the residual
  check→rename race vs external writers verbatim in substance (plaintext
  snapshot equality, not hash — see RP-J3).
  *Acceptance:* direct Conflict + version-mismatch tests named in output.
- [ ] **RP-C6 [FRESH] Step exit gate.** §3 criteria incl. `lib.rs`
  registrations byte-identical in name/args. *Acceptance:* gate report.

### 5.4 Step 3 — `crates/code-vcs` (git core, largest)

Files (6 + 1 test): `Cargo.toml` (deps `code-core`, `serde`, `reqwest` for
`Url` — promote `url` per RP-K1 occasion), `src/lib.rs` (≤100),
`src/git.rs` (≤300 pure parsers), `src/github.rs` (≤200 pure parsing),
`src/pull_request.rs` (≤300 context prep), `src/worktrees.rs` (≤300 repo +
managed-worktree core over a git-runner trait), `tests/git_parsing.rs`.
Host: fresh `git/` adapters (`mod.rs`, `summary.rs`, `worktrees.rs`,
`pull_request.rs`) for the six git/PR/worktree commands.

- [ ] **RP-D1 [PRINCIPLE] Fresh `git_summary` ≤100-line rule (clippy gate).**
  Principle: no function >100 lines in new code (file-size map). The fresh
  host `summary.rs` is authored as ≤100-line helpers (worktree probe /
  status assembly / count assembly) from the start — this is a design rule
  for new code, not a split of anything. *Acceptance:*
  `cargo clippy … -W clippy::too_many_lines` = 0 for it; fresh git tests pass.
- [ ] **RP-D2 [FRESH] Gate record.** Step 3 only if Step 2 proved the pattern
  pays (map 16); weak C2 noted honestly. *Acceptance:* note cites RP-C6 +
  RP-A5 re-timing.
- [ ] **RP-D3 [FRESH] Parsers fresh first, runner trait second.** Numstat/
  porcelain incl. rename + special-char verbatim/reject rules; pure parsing
  tested headless before execution code. *Acceptance:* `cargo test -p
  redchats-code-vcs` passes with no repo and no Tauri.
- [ ] **RP-D4 [FRESH; names PIN] Six host adapters fresh** (`code_git_status`,
  `code_git_action`, `code_pull_request_context`, `code_open_pull_request`,
  `code_worktrees`, `code_switch_worktree`). *Acceptance:* zero renames;
  adapters thin.
- [ ] **RP-D5 [FRESH] Stop-after-Step-2 is complete.** If RP-D2 verdict is
  no, the crate is **[REJECTED]** with the gate rationale in the decision
  note and fresh host `git/` modules remain the implemented end state
  (F8 does not depend on the crate). *Acceptance:* decision note; no
  half-written crate left in tree (either fully gated-in or absent).
- [ ] **RP-D6 [FRESH] Step exit gate** (§3). *Acceptance:* gate report.
- [ ] **RP-D7 [CONDITIONAL on P14 ratification in 16a] Worktree-create
  (reopen-before-F8 slot in WS-D; flow-fix F-04).** Impl (only on
  ratification): `code_worktree_create {root, name, branch, baseRef}`
  — PLAN §1 pin, the 35th code pin — crate core in the existing firm
  `crates/code-vcs/src/worktrees.rs` + host adapter in the existing
  firm `src-tauri/src/code/git/worktrees.rs` (**no new manifest
  file**); guarded creation (fenced name/branch/baseRef, refuses an
  existing worktree, dirty ambiguity named, per-repo cap honoured).
  Sequenced **after P14 ratifies in 16a and lands before F8**'s
  creation UI; bridge wrapper is B-U5 leg A (`ports/versioning.ts`).
  If P14 refuses, this task closes by the recorded decision, the pin
  is deleted from §1, and switch-only is permanent. Until P14
  ratifies, review R-10 creation stays **blocked-on-P14**.
  *Acceptance:* ratified ⇒ command registered behind the `"main"`
  gate + create→list→switch round-trip fixture on a temp repo;
  refused ⇒ no `code_worktree_create` string in the tree (grep) and
  the decision note is linked.

### 5.5 Step 4 (CONDITIONAL) — `crates/code-checks`, and rejected crates

Host `checks/` modules (fresh, unconditional, WS-I): `mod.rs`, `sandbox.rs`,
`snapshot.rs`, `programs.rs`, `output.rs`, `denial.rs`, `seatbelt.rs`
(Linux bwrap runner + denial classification + Seatbelt generator). The
**crate** (8 files: `Cargo.toml`, `lib.rs`, `mod.rs`, `sandbox.rs`,
`snapshot.rs`, `catalog.rs`, `programs.rs`, `output.rs` over a sink trait)
is created only through its gate.

- [ ] **RP-E1 [FRESH] code-checks gate record.** Trigger fired (churn centre
  on checks, or macOS/Windows port scheduled — map 16 Step 4; R4: extracting
  before a port cements Linux as public API) + sink-trait design (checks
  output is a trait; Tauri `Channel` adaptation stays in fresh host adapter)
  + catalog-ownership decision. *Acceptance:* note records verdict; no crate
  files without a "create" verdict. **[CONDITIONAL on RP-E1 gate verdict,
  this folder; host modules proceed]**
- [ ] **RP-E2 [FRESH] Write `code-checks` fresh — only on RP-E1 create.**
  *Acceptance:* headless tests; host adapters preserve §1 shapes (capability
  payload except RP-I1 additions, which land host-side first).
  **[CONDITIONAL on RP-E1 gate verdict, this folder]**
- [ ] **RP-E3 [REJECTED] `code-runtime` crate — rejected with rationale.**
  As one crate (tickets+dispatch+checks) it would publish the
  `tools↔execution↔state` cycle instead of breaking it (map 16 §4, R5) and
  has no second consumer (C2). Corrected pure core instead: policy presets
  in `code-core` (RP-B4); dispatch/tickets are fresh host modules (§5.2/WS-F).
  Revisit only with a `Tool` trait seam **and** C2. *Acceptance:* decision
  note `docs/decisions/2026-12-06-runtime-agent-client-rejections.md`; no
  `crates/code-runtime/` created.
- [ ] **RP-E4 [REJECTED] `agent-client` crate — rejected with rationale.**
  Account half is TS `transportAccount` over surviving `src/runtime/**` +
  `src-tauri/src/api/**` proxy; a Rust crate today duplicates the TS client
  with no second consumer (C2). Local half **rejected under
  D-LOCAL=B** (RP-E8 rejected/absent, 2026-12-06) — account half only.
  Revisit only for a
  non-Tauri host, boundary drawn around `src/api`, after its own inventory.
  *Acceptance:* same decision note; zero files.
- [ ] **RP-E5 [REJECTED] No protocol/app-server/publishing crates** (map 16
  non-goals): one in-process channel behind the `"main"` gate; no JSON-RPC
  app-server; no versioning ceremony beyond RP-A1/A5.
  *Acceptance:* absent from workspace members.
- [ ] **RP-E6 [PIN] Non-Code host modules never extracted.** `api`/cookies,
  `browser`, `folders` stay host (cookies Rust-only is a security property,
  ref 18). *Acceptance:* `crates/` contains only sanctioned crates.
- [ ] **RP-E7 [FRESH] Local-profile decision record — final B recorded.**
  **D-LOCAL DECIDED B on 2026-12-06** (user: "drop it" — backend provides
  inference, account transport only; PLAN §2). Options were: A fresh
  local crate+adapter+commands [not chosen]; **B drop (amend §1 pins)
  [CHOSEN]**; C defer-with-seam [not chosen]. *Acceptance:*
  `docs/decisions/2026-12-06-local-profile-decision.md` records final
  **B** (Alternatives A/C rejected); RP-E8/E9 and F2/F4 local tasks are
  rejected/absent under B and reference it. **No local code is written —
  B is the end state, not a gate to clear.**
  *Recording ownership (flow-fix F-09, as superseded by B):* Folder 16a
  is the sole recording owner (PLAN §3.0); this task is the F1-side
  pointer that records final **B** in F1 (no temporary-C path).
- [ ] **RP-E8 [REJECTED — D-LOCAL=B] Fresh `local-model`
  crate designed from principles — NOT BUILT** (historical design record
  below, rejected/absent under B, 2026-12-06) (eng 10/d1/multi-01; research-gap (a)
  contract, G-28/G-29): loopback-only Ollama **native** transport
  (`127.0.0.1:11434` bind; non-loopback base URLs refused; no built-in
  auth — keyless by construction; account cookies **never** forwarded to
  the local endpoint, refusal-tested in RP-M4). *Endpoint census:*
  `POST /api/chat` (NDJSON streaming), `POST /api/show` (`capabilities[]`
  — the only capability source, never tags/model-id substrings),
  `GET /api/tags` (installed list only), `GET /api/ps` (loaded state /
  allocated context). *Accumulation duty:* partial streamed `content` /
  `thinking` / `tool_calls` are merged inside the adapter into one
  assistant item, and thinking + tool-call parts are retained verbatim
  for the next request (official accumulation rule). *Native-only
  decision:* the OpenAI-compat shim is not used for tools/vision —
  recorded gaps: no `tool_choice`, no URL images on the shim.
  *Recorded v1 rejections (G-29):* llama.cpp-server profile and LM
  Studio profile **[REJECTED]** (template-mediated undiscoverable tool
  calling; GUI-owned state) — revisit only on the map15 second-consumer
  trigger; **no model pull/create/delete/copy in v1** (discovery lists
  what exists). *Context resolution:* running (`/api/ps`) > configured
  `num_ctx` > **2,048 fallback** (documented Ollama default; 4,096 is an
  example value — eng-10 supplement/T-09), capped by the model maximum,
  minus reserve `clamp(window/4, 256, 8192)`, re-resolved at turn time;
  never send a `num_ctx` override; warn (via catalog) when model size ×
  quantisation exceeds half of system RAM where the platform reports it.
  *List rules (G-65):* `/api/show` must positively list `tools` for
  agent eligibility; names ending `-cloud`/`:cloud` and any
  `remote_host`/`remote_model` entry rejected; list sorted, deduped,
  capped at 64. *Deterministic serialisation (G-67):* request JSON keys
  sorted (BTreeMap-style), byte-stable prefix. Error classification at
  the adapter boundary into errors-E1 local codes
  (`local-unreachable`, `local-model-missing`,
  `local-capability-unsupported` — codes **rejected/absent under B**,
  errors E1 union unchanged). Scripted fake-server tests were the
  historical design. Files (historical, **not created**):
  `crates/local-model/{Cargo.toml,src/lib.rs,src/ollama.rs,
  src/transport.rs,src/definitions.rs}`.
  *Acceptance (B, decided):* crate absent, workspace has no
  `local-model` member, decision note (RP-E7) stands; no
  `cargo test -p redchats-local-model` target exists. No C-OBJECT
  transport seam is built.
- [ ] **RP-E9 [REJECTED — D-LOCAL=B] Fresh local host adapter — NOT
  BUILT** (historical record) (`src-tauri/src/code/local_model.rs`
  **absent under B**): would have registered `code_local_models`,
  `code_local_turn`, `code_cancel_local_turn`, Channel streaming
  with abort→cancel, tool definitions from the checks catalog seam.
  *Acceptance (B, decided):* pins removed by §1 amendment, adapter
  absent, no local command strings registered; former cancel fixtures
  are not built (account cancel paths are covered by RP-G2/RP-F*).

### 5.6 Seam discipline for fresh host modules (map 16 pre-extraction rules)

Applies to every fresh host module in WS-F…M. Each rule has a check:
1. New logic takes `&Path`/values; `State`/`AppHandle`/`Channel` only in the
   command fn. *Check:* diff review; pure cores test without host state.
2. New DTOs are serde structs `rename_all = "camelCase"`; TS twin (F2) in the
   same change. *Check:* bridge diff present.
3. Persistence via `code-core` path helpers only; journal format immutable
   without written migration. *Check:* grep call sites.
4. In-module `#[cfg(test)]` test in the same change. *Check:* every
   WS-F…M task names its test.
5. No new cycle edges; new `use` edges downward only.
   *Check:* `cargo check` + module-graph review.
6. **C-OBJECT + error-enum boundary (G-09/RP-A10):** object-safety vs
   generics decided per trait before writing it (`dyn` only on the
   ≥2-factor test, trait kept object-safe); handleable error enums
   inside crates (`Send + Sync`, never `()`), reporting-style types only
   at the host boundary. *Check:* RP-F1 seam-audit lines name each
   decision; grep for `()` error returns in new crate code = 0.

- [ ] **RP-F1 [FRESH] Seam audit of fresh host modules** as each lands
  (files/context/projects/search/execution/tools/state-store stay host by
  design, map 16 graph). *Acceptance:* dated audit lines in F1 gate report;
  violations fixed in-module, never by inventing a crate.

## 6. Workstream G — agent-loop rules 1–10 (eng 04 + ref 01)

Rust halves execute here; TS halves are owned by `session/` (F4) and named so
no rule is untraced. Commands `code_begin_run`, `code_prepare_tool`,
`code_execute_tool`, `code_end_run`, `code_project_context` are §1 pins.

- [ ] **RP-G1 [PIN] (Rule 1 — name the stop reason).** Budget-exhausted vs
  stopped vs error remain distinguishable in error strings returned to TS.
  Caps are pins: `CALL_LIMIT = 320` ids per run (reset only by a new Rust
  run on Continue — G-12). The three literals are the session §D2a
  constants (`BUDGET_EXHAUSTED`, `RUN_STOPPED` via settle marker,
  duplicate-id refusal below); maps name the distinction without quoting
  all three, so the literals are adopted there and pinned here.
  *Acceptance:* fresh host tests pin each string; F4 surfaces them distinctly.
- [ ] **RP-G2 [FRESH] (Rule 2 — cancellation wins).** `code_end_run` sets
  stopped + clears pending; in-flight execute settles cancelled, never runs
  after stop. *Acceptance:* tests: stop-during-pending ⇒ execute refused;
  stop-during-executing ⇒ delayed clear, no late attach.
- [ ] **RP-G3 [FRESH] (Rule 3 — steering step-boundary only).** No mid-batch
  draining on the Rust side; ticket batch sequential per run (parallel reads
  are RP-H7, gated). *Acceptance:* no code path consumes queued input between
  batched tool calls.
- [ ] **RP-G4 [PIN] (Rule 4 — two caps, one story).** `MAX_ROUNDS = 24`
  (TS rounds) and `CALL_LIMIT = 320` (Rust ids/run) reset together only
  on Continue-via-new-run. Call cap is replay protection (dedupe-by-id),
  **not** loop detection; the duplicate-id refusal literal is
  `Duplicate tool call id rejected (replay protection).` (session §D2a,
  adopted) and must not conflate duplicate-id with repeated-args. The
  doom-loop guard is **[FRESH] to-implement in this folder (WS-G)**:
  at `code_prepare_tool`, count identical (tool name, canonical-args
  SHA-256) pairs per run; the 4th identical prepare is refused with a
  distinct adopted literal (`Repeated identical tool call refused
  (doom-loop guard). Continue with a different step or stop.`), feeding
  the existing error return, no new command — eng-04 Transferable 4
  ("repeated-(name,arguments) count at `code_prepare_tool`… not a new
  command"; §Loop detection: no local source implements a semantic
  detector, guards are structural). Counter resets only on a new Rust
  run (Continue), never on a different call; counts are per-run
  in-memory state in the ticket discipline, never persisted.
  *Acceptance:* strings pinned; fixtures — 3 identical prepares pass,
  4th refused with the guard literal (not the duplicate-id literal),
  interleaved different call does not reset the count, Continue-via-
  new-run resets; CALL_LIMIT/dedupe behaviour unchanged.
- [ ] **RP-G5 [FRESH] (Rule 5 — settled before release).** Delay clearing the
  active run while executing (`code_end_run` + execute finally) stays
  load-bearing; neither Rust nor TS half simplified alone.
  *Acceptance:* end-while-executing ordering test; PR checklist item (F16).
- [ ] **RP-G6 [PIN] (Rule 6 — two-layer admission).** Single active run
  app-wide ("Wait for the current coding run to stop.") + ticket-match
  revalidation on execute. *Acceptance:* tests: second begin refused;
  mismatched ticket refused.
- [ ] **RP-G7 [PRINCIPLE] (Rule 7 — auxiliary work shares the slot).**
  Principle: one budget/lifecycle per run (ref 08). Any future background
  job runs inside the current run's ticket discipline or is refused while
  busy. *Acceptance:* constraint recorded; enforced by the F18 job
  registry (RP-U5, §14A) whose records land inside this discipline.
- [ ] **RP-G8 [PRINCIPLE] (Rule 8 — synthetic results, existing marker).**
  Cancelled-before-dispatch returns the settle-marker path with the
  pinned literal `The previous run ended before this tool result was
  saved.` (§1/session §D2a); not-started vs outcome-unknown stated
  honestly (ref 01/07), no new user-visible Rust strings invented beyond
  the adopted §D2a table. *Acceptance:* tests per outcome class.
- [ ] **RP-G9 [PIN] (Rule 9 — telemetry from persisted facts).** Tool results
  keep carrying permission/trace fields TS derives UI from; no live-only
  counters added Rust-side. *Acceptance:* result DTO unchanged or additive
  with F2 twin (§5.6 rule 2).
- [ ] **RP-G10 [REJECTED] (Rule 10 — retry honesty).** **No** silent
  request retries/backoff/escalation in this folder — eng-04 Rule 10
  forbids the silent form ("Do not add silent request retries without
  the Codex/DeepSeek apparatus"). The implemented alternative is the
  F14a apparatus (errors E2/PLAN F14-T2: closed eligibility, capped
  count, cancellation-wins wait, terminal bypass), TS-side; this folder
  adds no retry loop on any path. Tool failure = failed result; model
  decides next round. *Acceptance:* no retry loop in diff; rejection
  recorded here with the F14a alternative named.
- [ ] **RP-G11 [FRESH] (ref 01 — delivery-phase Rust half).** Rust mints no
  new steering persistence; any delivery-phase state folds into the existing
  run ticket / task record path (F4 owns the field). *Acceptance:* no new
  Rust persistence format for steering.
- [ ] **RP-G12 [PIN] (ref 01/05 + eng 06/08 — context boundary).**
  `code_project_context` instruction discovery stays a separate bounded read.
  *Chain constants (G-66):* per directory `AGENTS.override.md` then
  `AGENTS.md`, first hit wins, root-first; shared budget **12,288 B**;
  at most **8 files**; per-file budget **3,072 B** with `truncated` flag +
  notices; discovery reads only the selected folder chain + ancestors
  (trust gate scoped — accepted, session P8-4b). Checkpoint/synthesis
  triggers stay TS-side (F4); Rust context fetch must not consume pending
  follow-ups. *Acceptance:* signature/behaviour pinned by fresh test;
  constants incl. 3,072 B per-file and ≤8-file boundaries pinned
  (RP-M6); plan guidance shows the override-exclusivity sentence when an
  override file is the hit (session P8-3a surfacing half owns wording).
- [ ] **RP-G13 [FRESH] Truncation inversion (G-18/T-03).** The
  `code_project_context` producer drops whole broader instruction files
  **before** truncating the most specific file; every omission is named
  in `notices`; truncating the current file to the remaining budget is
  the last resort (never broadest-first truncation). Session halves:
  P8-3a (surfacing). *Acceptance:* fixture with three levels where the
  broadest file is dropped whole and the notice names it; RP-M6 overflow
  table at 12,288 B.
- [ ] **RP-G14 [FRESH] Local instruction framing (G-18).** Local
  instruction content is wrapped in explicit markers with the
  marker-close sequence neutralised inside the content, plus the
  subordination sentence (project instructions are subordinate to system
  instructions). Session P8-4a pass-through never does client string
  surgery. *Acceptance:* framing fixtures incl. a marker-close payload
  that cannot break out of the frame.

## 7. Workstream H — approvals, permissions, presets (ref 04 + ref 17)

- [ ] **RP-H1 [FRESH] Preset table, one Rust source (ref 17 #1).** Fresh
  `code-core/src/policy.rs` data (RP-B4) consumed by fresh host
  `execution/permissions.rs`: Ask/Plan read-only gates,
  `stage_edits`/`run_checks` toggles, Directory never granted; `custom`
  derived for display only, never stored. UI text, narration, enforcement
  share the table. *Acceptance:* fresh tests: full mode×kind×toggle matrix
  decided; directory prompts with both toggles on; lowercase serde names.
- [ ] **RP-H2 [PIN] (ref 04 #1) `code_prepare_tool` sole grant boundary.**
  `needs_approval && Automatic` refused; a human checkpoint is never
  satisfiable by automatic decision or another call's grant. Grant scope
  metadata only if task/run scopes diverge (recorded then).
  *Acceptance:* fresh tests pin every refusal path.
- [ ] **RP-H3 [FRESH] (ref 17 #2) Key-scoped `Always`.** Grants keyed by
  kind + canonical relative path (edits) / catalog-resolved program + args
  prefix (checks) — strictly narrower than whole-kind. Ticket flow and §1
  shapes unchanged. *Acceptance:* grant for `a.rs` ≠ `b.rs`; program grant ≠
  different argv; decline reason verbatim to model.
- [ ] **RP-H4 [PRINCIPLE] Fail-closed everywhere.** Missing answerer/timeout/
  rogue decision ⇒ deny; no automatic/Guardian-style review implied; bounded
  waiting via `code_end_run` pending-clear (unbounded receive is the
  anti-pattern). *Acceptance:* stop-during-pending + malformed-decision tests.
- [ ] **RP-H5 [PIN] (ref 04 #4) Recovery re-asks, never auto-approves.**
  Consumed ticket unreusable after recovery; `run_project_command` shape
  validation stays. *Acceptance:* second execute on consumed ticket refused.
- [ ] **RP-H6 [PRINCIPLE] Capability ≠ consent (ref 04 #3, ref 17 #5).**
  Capabilities payload (RP-I1) reports facts only, never grants.
  *Acceptance:* payload test asserts no grant field; F2 twin updated.
- [ ] **RP-H7 [FRESH] Parallel-reads admission (eng 09 Phase 1, Rust
  half) — PLAN F19.** Experiment first (inside F19): measure overlay-read
  lock contention on the journal lock (RP-F7) with a 4-read batch
  fixture; record whether serialisation is acceptably invisible or the
  lock must be re-proven (eng-09 line 94/T-08). Implementation: pending
  becomes a bounded ticket-keyed map (cap 4), overlap iff kind is
  exactly Read (`list_files/read_file/read_document/find_paths/
  search_files/project_matches/git_status/project_context`); Edit and
  Check are barriers (a write/check waits for in-flight reads to
  settle — C6 read-your-writes; checks exclusive regardless); prepare-
  time validations (id dedupe, `CALL_LIMIT` 320, mode gate) unchanged;
  cancelled-unstarted tickets settle synthetically; started reads
  drain bounded; results commit in ticket order. Scheduling half is
  session S2-14 (the session-spec amendment this task required; PLAN
  F19 sequences both halves in the same folder). *Acceptance:* barrier
  tests (no read during write/check; cancelled-unstarted settle
  synthetically; results commit in ticket order); contention finding
  recorded in the F19 gate report.
Approval extensions, sequenced (PLAN F17/F20/F21 — storage and
consumers are named per sub-task, not parked):
- [ ] **RP-H8a [FRESH] Turn-enclosed audit pair — PLAN F21.** `approval/
  asked` then `approval/decided` events keyed by one stable ticket/
  decision id, appended to a private Rust audit log
  (`<app-data>/code-audit/<scope_digest>/audit.jsonl`, `0700`, outside
  the model transcript), turn-enclosed so a bare ask with no decision
  is crash-tail garbage and is discarded on recovery (ref-04 pattern
  6: DeepSeek `approval/asked`/`approval/decided` pairing +
  invariants; a missing/uncommittable audit write denies, per the
  fail-closed rule). Storage decision recorded in the F21 gate note
  (this paragraph is that decision). *Acceptance:* audit fixtures —
  ask+decide pair committed before execute; crashed pair (ask only)
  discarded on load; no audit bytes in model-visible text; log
  rotation cap with the F21 tracing sink (RP-U15).
- [ ] **RP-H8b [FRESH] Per-host network approvals — PLAN F20.** For any
  network-granting surface (browser sidecar RP-U10; checks stay
  net-denied by default): session-cached decisions keyed
  `HostApprovalKey{environment, protocol, host, port}` (ref-17 network
  activation row), published exactly once including on drop/cancel;
  denial cancels execution; submit/pay/upload/delete and credential
  fields always escalate (eng-12b prerequisite 2). *Acceptance:*
  fixture — first contact prompts, cached allow/deny honoured per
  host, redirect to a new origin re-prompts, drop resolves denied.
- [ ] **RP-H8c [FRESH] Execpolicy prefix-rule engine — PLAN F17.**
  Beyond the fixed catalog (RP-I8 path-pinned programs): a
  `prefix_rule` evaluator over catalog-resolved absolute program paths
  — decisions `allow|prompt|forbidden`, strictest match wins,
  `Forbidden` short-circuits (ref-04 execpolicy; ref-17 #6); user
  amendments are data in `code-core/src/policy.rs` (RP-B4), never
  first-token allowlists. *Acceptance:* rule-table tests per decision
  incl. strictest-wins and forbidden-short-circuit; `/usr/bin/curl`
  style first-token evasion impossible by construction (rules key on
  resolved absolute paths).
- [ ] **RP-H8d [FRESH] Per-call grant intersection — PLAN F17.**
  Per-call additional paths/permissions intersect with standing
  grants: granted∩requested only, deny entries retained from both
  sides so a deny cannot be laundered through a wider grant (ref-17
  #7, `policy_transforms` intersection; union reserved for trusted
  composition roots and never used on the model path). *Acceptance:*
  intersection fixtures incl. deny-retention from each side and
  empty-intersection refusal.

## 8. Workstream I — sandbox matrix, enforcement, platform (eng 03 + ref 17 + audit)

Baseline to *re-prove fresh* (audit DONE rows are behaviours to re-derive,
not code to reuse): Linux bwrap runner with functional probe
(`bwrap -- /usr/bin/true` ≤3 s), `--unshare-all --unshare-user
--unshare-pid --unshare-net --die-with-parent --new-session --cap-drop
ALL --clearenv`, RO binds `/usr /lib /lib64 /bin` (func. probe set),
256 MiB tmpfs, fixed PATH, fd-anchored snapshot copy, `SYSTEM_PATHS`
program pinning. *Argv rule (G-13, normative):* writable commands run a
fixed POSIX `sh` bootstrap with user data passed **only as positional
arguments, never interpolated** into the bootstrap string. Off-Linux:
hard error + honest `unavailable` until below.

### Phase 1 — naming/probing (unconditional, Linux-first)
- [ ] **RP-I1 [FRESH] Enforcement reporting replaces boolean capabilities.**
  `code_execution_capabilities` payload gains `enforcement:
  full|partial|unavailable` + `backend` + reason per OS/probe (eng 03 P1;
  ref 17 #5); "available but no tools" ≠ "unavailable" (empty lists must not
  conflate them). F2 twin same change (bridge B-F6). *Phantom-field
  decision (G-25):* the TS twin's `directoryCreation` field, which the
  Rust struct never emits, is **deleted from the twin** — not emitted
  (bridge fixture asserts its absence). *Acceptance:* payload tests per
  branch (linux-probed / linux-unprobed / non-linux).
- [ ] **RP-I2 [PIN] Functional probes only.** Linux probe = real bwrap run;
  macOS reports `unavailable-by-policy` until RP-I5 verified; Windows
  `unavailable` (RP-I6/I7). *Acceptance:* probes are execution tests, not
  path-existence checks.
- [ ] **RP-I3 [FRESH] Denial classification (`checks/denial.rs`, fresh).**
  Per-backend signatures (bwrap RO-fs; Seatbelt `operation not permitted`
  when RP-I5 exists; Windows `Access is denied` when a runner exists);
  *runner-never-ran* classified before *confinement-denied*; bounded snippet.
  *Acceptance:* unit tests per signature + precedence; heuristics labelled.
- [ ] **RP-I4 [PIN] Linux fail-closed preserved.** No runner ⇒ no
  checks/commands; net-deny + cleared env unchanged. *Acceptance:*
  bwrap-absent tests assert empty lists + hard-error strings; argv
  inspection test (G-13): user data never appears in the bootstrap
  string, only in positional argv.

### Phase 2 — macOS Seatbelt (code unconditional; verification BLOCKED §9)
- [ ] **RP-I5 [FRESH] Seatbelt runner (`checks/seatbelt.rs`, fresh,
  `cfg(target_os="macos")`).** Mirror the fresh Linux `Invocation{writable}`
  shape: RO = deny-write + scratch under canonical temp; writable =
  allow-write snapshot root + canonical tmpdir only. Hard-coded
  `/usr/bin/sandbox-exec`; SBPL generated from the *same* writable-roots
  derivation as the in-process fence; native-realpath every grant
  (`/tmp`→`/private/tmp`); absolute pinned tools incl. both Homebrew
  prefixes; non-`/proc` snapshot variant (dirfd/`openat` or
  resolve+`symlink_metadata` with re-canonicalisation); profile generator
  isolated (Seatbelt deprecated — successor must slot in; risk in docs).
  *Acceptance (Linux host):* `cfg` cross-check where possible; SBPL pure
  tests. Live proof **[BLOCKED B-MAC]**.

### Phase 3 — Windows (fence now; runner BLOCKED on decision, §9)
- [ ] **RP-I6 [FRESH] Windows fence fixes (independent of runner, do now).**
  In `code-core` paths: reserved names (`CON/PRN/AUX/NUL/COM1–9/LPT1–9` incl.
  extensions), trailing dot/space rejection, case-folded duplicates,
  `\\?\` normalisation, banned chars `<>:"/\|?*`; sharing-violation retry
  around rename. *Acceptance (Linux host):* pure tests for every rule
  (`CON.txt`, `aux.rs`, trailing-dot, case variants rejected); POSIX
  behaviour unchanged. Live NTFS proof **[BLOCKED B-WIN]**.
- [ ] **RP-I7 [BLOCKED B-WIN — decision task] Windows runner decision
  task.** Options: restricted-token+ACL advertised `partial` (Everyone
  caveat, NTFS hard-link aliasing) + Job Objects vs MXC (probe-and-upgrade
  only; transitional-build lies) vs elevated helper (**rejected for
  unsigned**). Exit-127 + `windows-acl-run:` stderr contract if restricted-
  token chosen. *Acceptance:* decision note (chosen option or continued
  `unavailable`); `checks/windows_acl.rs` created **only** on a "build"
  verdict (COND §15). Until then: `unavailable` honestly; terminal never
  described as confined.
- [ ] **RP-I8 [PIN] Prefix-rule catalog stays path-pinned (ref 17 #6
  partial).** Check programs resolve only under canonical system prefixes;
  Windows `PATHEXT` shims (`.bat/.cmd` cwd-shadowing) designed inside
  RP-I7's note before any Windows catalog. *Acceptance:* no first-token
  allowlists; PATHEXT addressed in the note.

### PTY / clipboard / paths platform tasks
- [ ] **RP-I9 [FRESH] PTY hardening (eng 03 + eng 11 Rust half; host module
  RP-F9).** Selectable PowerShell (`pwsh`→`powershell.exe`→`cmd /D` floor)
  with predictable default; `PATHEXT` resolution where argv resolution needs
  it; macOS GUI `PATH` augmentation (both Homebrew prefixes, documented,
  never rewrite rc files); Windows close-kill beyond single-child kill
  addressed or honestly recorded (ConPTY orphan risk, no group kill).
  *Acceptance (Linux host):* selection/resolution pure tests; shell-profile
  logging (path only); zero rc-file writes (grep). ConPTY smoke **[BLOCKED B-WIN]**.
- [ ] **RP-I10 [FRESH] Clipboard files off Linux — MODIFY existing
  `src-tauri/src/clipboard.rs`.** Today non-Linux returns empty (verified in
  surviving platform). Implement macOS/Windows file-paste sources behind the
  existing `clipboard_files` seam; the off-Linux source is implemented
  under its `cfg` in F1 and live paste proof is sequenced on the
  RP-I13 CI legs (B-MAC/B-WIN, PLAN §2) — if a leg proves the OS API
  absent, that leg records a platform finding naming the exact missing
  API in the gate report. Caps preserved (20 files / 8 MiB each /
  16 MiB total — pins from surviving code's constants).
  *Acceptance:* per-OS source compiles under its `cfg`; Linux unchanged;
  live off-Linux paste **[BLOCKED B-MAC/B-WIN]**.
- [ ] **RP-I11 [PIN] CRLF discipline.** Preserve proposal bytes/endings
  exactly; normalisation only for comparison/digest. *Acceptance:*
  1-line-proposal-on-CRLF-file test in journal suite (RP-C2/RP-A3).
- [ ] **RP-I12 [BLOCKED B-SIGN] Signing/notarisation — blocker, not a task.**
  Apple Developer enrolment → notarise+staple; Windows OV/Azure Artifact
  Signing (+ WebView2 embed decision simultaneously). Steps enumerated in
  eng 03; execution needs paid credentials + macOS CI secrets.
  *Acceptance:* no signing secrets added by this folder; blocker text §9.
- [ ] **RP-I13 [FRESH] CI matrix commands (Rust side; workflows owned F16).**
  Per-OS verify (`cargo test`/clippy per OS — today Win/Mac `cfg` branches
  compile only at release time); per-OS smoke legs (Linux bwrap probe +
  fixture check; macOS Seatbelt probe when RP-I5 verified; Windows
  binary/WebView2 init); manual preview-workflow leg folded into main matrix;
  per-(os,target) Cargo cache; signing secrets only in publish jobs.
  *Acceptance:* workflow file(s) exist (F16); this folder supplies the
  probe/fixture commands they call (RP-I2/RP-A3). Native runners only.

## 9. Blockers for this folder (never hidden inside tasks)

- **B-MAC** — macOS verification absent: RP-I5 Seatbelt, RP-I9 GUI-PATH,
  RP-I6 APFS cases, RP-I10 macOS clipboard are code-complete at best,
  **unverified** until run on macOS. In-plan proof tasks: RP-I13 CI
  legs + RP-U14 (F_FULLFSYNC probe) + RP-U10/U11 (screenshot/actuation
  probes) — each §2 row points at its tasks, none parks work.
- **B-WIN** — Windows verification + RP-I7 runner decision (user/product;
  possibly signing interaction): rename semantics, ConPTY orphans, MXC
  availability need representative Windows machines. In-plan proof
  tasks: RP-I13 legs + RP-U14 (`windows-sys` Job Objects probe) +
  RP-U12 ConPTY leg.
- **B-SIGN** — signing/notarisation credentials (paid). Blocks
  first-launch-friction removal only; blocks no code task.
- **B-PLAN** — backend Plan mode (client system prompts rejected): blocks no
  Rust task here (guidance stays transcript-tail, F4), but blocks "real"
  Plan artifacts needing server cooperation. Owned in PLAN §2.
- **B-LIVE** — live account/OAuth/Work authorisation: no task requires it;
  replay fixtures are keyless.
- **B-CAT** — backend modality/limit catalog fields: RP-A2 shapes stay
  optional/tri-state; exact estimates gated. Owned in PLAN §2.
- **D-LOCAL** — **DECIDED B (2026-12-06, §5.5 RP-E7 records B)**: local
  profile dropped; RP-E8/E9 rejected/absent, `code_local_*` pins removed
  (§1). No longer a blocker — closed in PLAN §2. This spec builds
  account-only.

## 10. Workstream J — canonicalisation & CAS (ref 17 #3/#4 + audit split verdict)

Required end state (audit verdict restated as design: lexical fence alone
leaves a check-then-open TOCTOU; canonical containment is the fix):
- [ ] **RP-J1 [FRESH] Unified canonical host `resolve` (in `code-core`).**
  Canonicalise root once per operation set; require canonical target inside
  canonical root; keep every lexical rejection (empty/>1024 B/absolute/
  `..`/`.`/depth>32/excluded/symlink-component) on top — canonicalisation
  **adds** a fence, never replaces one. macOS `/tmp`→`/private/tmp`
  equivalence; APFS case-folded duplicate comparison; Windows rules RP-I6.
  *Acceptance:* audit-style counterexamples rejected as pure tests
  (`CON.txt`, trailing-dot, case-variant duplicate); remainder (TOCTOU
  window) narrowed by RP-J2 and stated in crate docs.
- [ ] **RP-J2 [PRINCIPLE] Re-canonicalise at mutation (checkedTarget).**
  Immediately before `snapshot`/`write_bytes`, re-resolve and mutate the
  fresh checked path so checked identity = mutated identity; snapshot
  copier keeps `O_NOFOLLOW` fd anchors. *Acceptance:* component-swap test
  (symlink swapped after first resolve) fails closed.
- [ ] **RP-J3 [PIN] Digest-CAS honesty.** CAS = plaintext snapshot equality
  over `before`/`after` (the digest-equivalent check at ≤64 KiB) and stays;
  `scope_digest` is a *naming* digest (account+root), not content CAS —
  docs must not conflate them. Content-hash CAS upgrade is sequenced
  in PLAN F21: additive optional `beforeDigest` (SHA-256 of `before`
  bytes, code-core `sha2` already pinned) per journal record —
  `VERSION = 1` unchanged, legacy records without a digest fall back
  to snapshot equality, new records write the digest and CAS checks
  digest equality under the journal lock in addition to snapshot
  equality (experiment first: measure snapshot-read cost at 64 KiB
  under the F21 harness; the digest is cheap insurance, not a
  downgrade — mtime is never used). *Acceptance:* `paths`/`journal`
  docs state both; RP-C5 consistent; legacy-fixture + digest-fixture
  replay both pass; a digest-mismatch fixture fails closed.
- [ ] **RP-J4 [FRESH] Duplicated-file hazard tests.** Case-variant proposals
  (`Foo.rs` vs `foo.rs`), 8.3-alias/NTFS-junction shapes rejected or
  normalised per RP-I6/J1 as pure Linux-host tests. *Acceptance:* named
  tests exist; live NTFS/APFS proof remains B-WIN/B-MAC.

## 11. Workstream K — dependencies (eng 02, occasion-gated)

Sequencing rule: re-check the eng-02 verdict table, adopt **exactly one**
row per change with `cargo tree` evidence (promotion vs addition), a
licence/MSRV line, and stated cfg placement.

- [ ] **RP-K1 [FRESH] Promote `url`** in F1 WS-F at the preview host
  (RP-F8 fresh `preview/` modules import URLs; surviving platform uses
  the `reqwest::Url` re-export in `browser.rs`/`api/state.rs`).
  *Acceptance:* `cargo tree` shows the direct edge; URL validation
  tests green.
- [ ] **RP-K2 [FRESH] Widen `tempfile` cfg** beyond linux-only before first
  win/mac checks build (snapshot code needs it). *Acceptance:* off-Linux
  `cargo check` compiles the snapshot path or a cfg-stub is recorded.
- [ ] **RP-K3 [FRESH] Promote `globset`/`memchr`** inside the PLAN F22
  search change that adds user globs and the raw-byte scanner
  (RP-U19/U20) — that folder is their named occasion. *Acceptance:*
  promotion lands in the F22 PR with its occasion named; before F22
  the crates are absent from manifests (grep = proof).
- [ ] **RP-K4 [FRESH] Lockfile dedupe debt:** base64 at two majors, schemars
  at three (eng 02) — attempt `cargo tree -d` at next lockfile touch; dedupe
  before either becomes direct. *Acceptance:* output recorded; dedupe landed
  or infeasibility recorded with pinning parent named.
- [ ] **RP-K5 [FRESH] Occasion-gated additions, sequenced** — each
  crate's occasion is a named PLAN folder below (no adoption earlier
  than its folder, none parked past it): `similar` (in-memory proposal diff —
  review folder), `notify` (external-change refresh; coalescing layer first
  — files folder), `regex` (designed regex search mode with limits — search
  folder), `tree-sitter`+pinned grammar (structural parsing only — apply
  path), `schemars` 1.x (Rust-generated tool schemas; fix ×3 debt first —
  bridge occasion), `tracing`+bounded redacting subscriber, **no otel**
  (errors-observability folder), `rusqlite`-first vs `sqlx` (storage design
  approved first; sqlx 0.9.1 needs Rust 1.94 > MSRV 1.92 — MSRV decision
  required), `thiserror`/`anyhow` (new crates only, never retrofit the
  `Result<T,String>` boundary), `uuid`/`chrono` (when Rust mints ids/times),
  `windows-sys` (named `cfg(windows)` feature only — RP-I7 occasion).
  *Version-selection rule (G-16):* each adoption records its chosen version
  + reason in the adopting change; `similar` starts on Codex-proven **2.x**
  behaviour, test-pinned before any 3.x consideration; `notify` adopts the
  then-current major; `tree-sitter` pins grammar + crate versions together.
  *Folder assignment (undefer revision):* `similar` → F19/RP-U9
  (in-memory proposal/overlay diff); `notify` → F22/RP-U19 (index
  invalidation behind its coalescing layer, never a bare watcher —
  eng-02: the coalescing/ref-counting layer is the asset); `regex` →
  F22/RP-U20; `tree-sitter`+grammar → F22/RP-U21; `schemars` → F17/
  RP-U2 (MCP tool schemas, after RP-K4 dedupe); `tracing` → F21/RP-U15;
  `rusqlite`-first → F18/RP-U5 (registry metadata experiment; `sqlx`
  **[REJECTED]** on MSRV — 0.9.1 needs Rust 1.94 > pin 1.92, eng-02);
  `thiserror`/`anyhow` → F17–F20 new crates only (RP-U1/U5/U10 areas,
  never retrofit the `Result<T,String>` boundary); `uuid`/`chrono` →
  F18/RP-U5/U6 (job/child ids + timestamps minted in Rust);
  `windows-sys` → F21/RP-U14 (named `cfg(windows)` job-objects probe,
  minimal features).
  *Acceptance:* each adoption = one eng-02 row with its folder +
  version named, landing in that folder's PR; before its folder the
  crate is absent (grep manifests = proof).
- [ ] **RP-K6 [REJECTED] Never list encoded.** `syntect` (JS highlight.js),
  `rayon` (tokio/`ignore` threads), `jsonschema` (serde + backend), direct
  `walkdir`/`glob` (superseded by `ignore`/`globset`), `nucleo` (MPL-2.0 —
  conscious choice required if ever proposed). *Acceptance:* none in
  manifests; PR checklist (F16) cites this task.
- [ ] **RP-K7 [PIN] Keep-list frozen.** tauri, tauri-build (build-time,
  required by the terminal/preview hosts — G-15 correction),
  reqwest-rustls, tokio (current features in surviving
  `src-tauri/Cargo.toml`), serde(_json), base64, sha2, futures-util,
  httpdate, rfd, `libc` cfg(unix), portable-pty (required by RP-F9
  terminal host — G-15 correction; `cfg` per RP-I9 platform rules),
  `ignore` (code-search), `tempfile` — additions only via RP-K5.
  *deny.toml trigger (G-27):* the lane fires at ~10 direct deps; the count
  already exceeds it, so the trigger is **evaluated at F1 exit** (the
  free-tier check is a separate recorded condition, F16/P5) — the trigger
  is not replaced by the free-tier condition. *Acceptance:* direct-dep
  diff = zero except RP-K1…K5 rows, and must not flag portable-pty /
  tauri-build retention.

## 12. Workstream L — clippy & file sizes (audit + file-size map)

Verified present: root `clippy.toml` (`too-many-lines-threshold = 100`,
`cognitive-complexity-threshold = 25`; placement proven in audit — single
root file, nearest-ancestor-wins) and `scripts/check-file-sizes.mjs`
(ratchet with dated baselines; new trees are walked by extending its globs,
F16-T3). No lint is enabled anywhere yet.

- [ ] **RP-L1 [FRESH] Enable the lints.** `[lints.clippy] too_many_lines =
  "warn"` in workspace/package manifests (RP-A1 inheritance where possible);
  pilot `cognitive_complexity = "warn"` only after RP-D1 lands (map order).
  *Acceptance:* `cargo clippy --manifest-path src-tauri/Cargo.toml -- -D
  warnings` green across workspace; exceptions only via
  `#[expect(clippy::too_many_lines, reason="…")]` dated.
- [ ] **RP-L2 [FRESH] Clippy gate dependency.** RP-D1's fresh `summary.rs`
  is the worked example: `too_many_lines` count = 0 at threshold 100 with no
  suppression for it. *Acceptance:* as RP-D1.
- [ ] **RP-L3 [PIN] No per-crate `clippy.toml` copies.** Root file only
  (copies shadow and drift — audit). *Acceptance:* exactly 1 (RP-A8).
- [ ] **RP-L4 [FRESH] Ratchet covers all new Rust.** Extend
  `scripts/check-file-sizes.mjs` globs to
  `crates/*/src/**`, `src-tauri/src/code/**`, `terminal/**`, `preview/**`;
  new files enter with **no baseline**. *Attribution (flow-fix F-10):*
  the walk-extension mechanism is practices **P6** (seeded in 16a;
  each folder extends the walk in its own PR — PLAN §3.0/§3.22), so
  this task extends the Rust globs in the PR that creates the Rust
  files; F16 does not own the edit. *Acceptance:* `npm run check:sizes`
  green; a >450-line new Rust file fails it.
- [ ] **RP-L5 [FRESH] Function-size cue in review.** >100 lines ⇒ split or
  recorded reason; 40–100 ⇒ author justifies staying whole.
  *Acceptance:* PR checklist (F16) carries the line; RP-D1 is the example.

## 13. Workstream M — Rust tests (audit gaps, all NOT-DONE rows)

Baseline discipline: fresh suites are authored with the code (RP-A6 rule 4);
counts are reported from `cargo test` output per OS, never from grep, and
never as "tests pass" unqualified (RP-M8). Surviving platform tests that
remain: cookies (3), browser URL (2), api origin (1) — RP-A7 keeps them green.

- [ ] **RP-M1 [FRESH] Sandbox/snapshot/programs tests.** Fresh bwrap probe,
  snapshot copy (fd anchors, symlink rejection), program resolution
  (canonical prefixes), capability probing. *Acceptance:* headless Linux
  tests for probe+snapshot+refusal; off-Linux compile-only recorded.
- [ ] **RP-M2 [FRESH] Terminal tests.** Shell selection (unix `$SHELL`/
  `/bin/sh`, Windows `%COMSPEC%`, PowerShell floor RP-I9), exit via `wait()`,
  unix EIO-EOF branch, generation-token removal. *Acceptance:* named tests;
  Windows/macOS execution remains B-WIN/B-MAC.
- [ ] **RP-M3 [FRESH] Preview tests.** Origin-lock lockout, no-IPC gate
  (secondary webview rejected), inspect-report shape/validation, size
  cross-check (eng 12a). *Acceptance:* headless tests for pure parts; live
  webview behaviour stated unverified-on-Linux-headless where untestable.
- [ ] **RP-M4 [REJECTED — D-LOCAL=B] Local-model tests — NOT BUILT**
  (historical scope, rejected/absent under B). Would have tested a
  scripted fake Ollama: transport errors, streaming framing + accumulation
  (partial content/thinking/tool_calls merged, retained next request),
  window resolution (running > `num_ctx` > 2048), `/api/show` gating,
  endpoint census (`/api/chat|show|tags|ps`), list rules (cap 64,
  cloud/remote rejected), non-loopback refusal, cookie-nonforwarding
  (G-29). *Acceptance (B, decided):* no local-model test target exists;
  task closed by the RP-E7 decision note; account streaming/cookie
  behaviour is covered by RP-M1/M6 account legs.
- [ ] **RP-M5 [FRESH] Journal edges.** `reconcile` Conflict path +
  version-mismatch rejection direct tests (= RP-C5 evidence).
  *Acceptance:* both named in output.
- [ ] **RP-M6 [FRESH] Dispatch-adjacent module tests.** Pure cores of
  files/context/projects/search-wrapper/tools/dispatch. *Per-module
  minimum cases (G-23 — one trivial test per module does not satisfy
  this task):* context — instruction walk at 12,288 B shared and 3,072 B
  per-file boundaries (exact-fit, one-byte-over both levels, drop-
  broadest notice per RP-G13); projects/worktrees — common-dir
  verification (valid, foreign, missing); tools — `deny_unknown_fields`
  arg parsing (unknown field rejected, valid parsed, missing required
  rejected); search-wrapper — ranking exact>prefix>name>path plus
  omitted-count/limit-reason payload; files — fence + snapshot edges.
  Residual risk beyond these minimums is recorded explicitly in the gate
  report, never implied covered. *Acceptance:* named tests per minimum
  above; Tauri-seam limits stated.
- [ ] **RP-M7 [FRESH] Per-OS runs.** Linux full suite here; macOS/Windows
  legs are B-MAC/B-WIN evidence via RP-I13 CI (incl. fate of Linux-gated
  replay tests off-Linux: run / cfg-skip-with-reason / rewrite).
  *Acceptance:* per-OS pass/skip/blocked table in gate report.
- [ ] **RP-M8 [FRESH] Test-count/evidence honesty.** Every gate report uses
  implemented / verified-on-Linux / verified-per-OS / live-verified columns;
  builds ≠ behaviour. *Acceptance:* format followed from WS-A onward.
- [ ] **RP-M9 [FRESH] Replay-fixture Rust side.** Golden journals +
  code-tools scenarios hand-authored; automation never rewrites oracles
  (d3/x3). First three scenarios + driver `code_tools_replay.rs` owned
  by F1 (PLAN F0-T6; fixtures/goldens here + RP-A3); F11 extends the
  harness, never creates it (flow-fix F-08).
  *Acceptance:* fixture diffs human-reviewed line-by-line; a
  regenerated-oracle change is rejected by checklist.

## 14. Workstream F (continued) — host-integration Rust tasks (ref 18)

(RP-F1 seam audit is §5.6. Platform pins RP-A7 are verified, not rebuilt.)

- [ ] **RP-F2 [PIN] `"main"`-webview gate at invoke dispatch.** Existing
  `src-tauri/src/lib.rs` gate (verified present) covers all §1 commands;
  preview data served via Rust handlers only, never a bypass path.
  *Acceptance:* single dispatch point by grep/diff audit at registration.
- [ ] **RP-F3 [PIN] Cookies Rust-only, forever.** Jar via `AppState`
  `OnceCell`, injected only in Rust, stripped from forwarded headers, 0o600
  unix store (Windows ACL guarantee stated honestly, eng 03). Existing
  cookies tests stay green. *Acceptance:* no JS exposure (grep `src/`).
- [ ] **RP-F4 [PIN] Reserve-before-await preserved.** Existing
  `api/commands.rs` pattern (verified present) is the template for any new
  async Code command: reserve id before await, store handle under lock.
  *Acceptance:* ordering test/review for each new async command.
- [ ] **RP-F5 [PRINCIPLE] Bounded queues / slow-consumer rule.** Stream
  consumers drop optional progress or disconnect the slow consumer — never
  block the process (existing `proxy.rs` channel-error break is the
  pattern). *Adopted capacities (G-20, v1 constants):* optional-progress
  channels cap **128** (drop-oldest progress first, per the mapped
  `transport.rs:176–188` rule; reference bounds 128 stdio / 32,768
  websocket class from set1-14 §Failure), required response/state
  channels cap **1,024** with disconnect-only-the-slow-consumer.
  *Acceptance:* no unbounded channel introduced in fresh code (grep);
  slow-consumer test: a stalled progress consumer drops progress while
  required responses still deliver and the process survives. Aligned
  with bridge B-S9 (firm, same caps); raising caps on measured volume
  is sequenced in PLAN F21 (RP-U16 measurement), not a precondition.
- [ ] **RP-F6 [PIN] Coalesced shutdown semantics.** Existing cancel seam
  (remove-then-abort, verified in `api/commands.rs`) is the constraint for
  fresh async work: aborted tasks cannot resurrect registry entries.
  *Acceptance:* behaviour pinned by existing tests + fresh-code review.
- [ ] **RP-F10 [FRESH] Window-close drain-then-force (G-21).** Wire the
  host window-close seam (`on_window_event` / close-when-main-closes):
  **first** close drains (cancel in-flight Code runs/requests via the
  RP-F6 seam, bounded), **second** close forces. Session HST-3 owns
  in-app stop only and must not claim this. *Acceptance:* close-during-
  run fixture/test: first close ⇒ drain observed (`endRun` reached, no
  new work admitted), second ⇒ forced exit path taken.
- [ ] **RP-F7 [FRESH] Search host wrapper + cancellation registry.** Fresh
  `src-tauri/src/code/search.rs` over RP-S crate: proposed overlay sourced
  from the journal/finder state (real source or no flag — eng 05), payload
  additive (`proposed`, `omittedCount`, limit reason), `Arc<AtomicBool>`
  cancel registry keyed by generation, literal semantics published to F9.
  *Overlay lock (T-08):* overlay reads take the journal lock per read and
  will serialise against writes in Phase 1 — accepted for Phase 1,
  revisited only with re-proven lock semantics; parallel reads are
  scheduled by session S2-14 in PLAN F19 (RP-H7 there). *Host state
  store (G-24):* this task also enumerates the
  §15 `state.rs` duty — `CodeState` fields are exactly: active run,
  journal handle, generation counter **plus** the `Arc<AtomicBool>`
  cancel registry keyed by generation, and project/account lock state;
  the host store owns the registry, crates never reference it.
  *Acceptance:* overlay-off ⇒ no unjustified `proposed` (the WS-S
  proposed-flag acceptance is discharged **here**, at the wrapper — not
  at WS-S exit, S-10); cancel stops collection; §1 names unchanged.
- [ ] **RP-F8 [FRESH; boundary PIN] Preview host module fresh**
  (`src-tauri/src/preview/{mod.rs,webview.rs,inspect.js}`). T0/T1-lite only
  (eng 12b): origin lock (only the preview origin's contents are readable),
  no-IPC gate (page JS gets no invoke access; fixed host JS + bounded
  validated return — three-rights boundary, eng 12a), pull-based console
  capture with honest overflow totals, validated inspect-report fields.
  Browser *actuation* (T2) is sequenced in PLAN F20 (RP-U10) behind
  eng-12b's 7 prerequisites as acceptance gates (sidecar process,
  per-origin policy, tab ownership, profile policy, observation
  budget, sandboxing, Code-only scope — listed verbatim in RP-U10);
  T3 **[REJECTED]** (free-tier cost, no CDP parity). *Acceptance:*
  lockout/gate tests (RP-M3); no actuation surface exists in F1.
- [ ] **RP-F9 [FRESH] Terminal host module fresh**
  (`src-tauri/src/terminal/{mod.rs,process.rs,session.rs}`). Owner-scoped
  session ids (ref 09), user terminal **never model-callable** (security
  rule: model surfaces get bounded one-shot checks via RP-I, never the
  user's PTY), exit via `wait()`, hidden-but-live lifecycle data for F11
  (retained transcript, re-fit on show), generation-token removal.
  *Acceptance:* tests RP-M2; id scoping proven (foreign id refused).
- [ ] **RP-F9a [FRESH] Terminal command pins (M-13).** Register the five
  additive terminal commands (§1): `terminal_start` (owner, project →
  owner-scoped id `(owner, project, generation)`), `terminal_write`,
  `terminal_resize`, `terminal_close`, `terminal_list`; caps: **≤4
  sessions**, retained transcript **≤1 MiB per session**, exit via
  `wait()`. Shapes live in `protocol.rs` (RP-A2) with the bridge
  `ports/terminal.ts` twin in the same change. *Acceptance:* command
  strings audited (bridge A-01 includes the 5); foreign-id refusal +
  caps tested.


## 14A. Workstream U — late phases sequenced by the undefer revision (PLAN F17–F22)

These tasks execute after F15 and before Folder 16b (PLAN §3.16–§3.21 in
execution order) — **except RP-U27**, which reopens the preview host in
F11 (before verification V-22 consumes it) and is listed first below
for that reason (flow-fix F-03). Each task sequences
**experiment → implementation** inside its folder; an experiment that
proves a platform impossibility records that finding in the folder gate
report and the affected surface reports `unavailable-by-platform` — a
recorded finding, never a parking status. Tags: [FRESH] unless noted.
Bridge/session halves are named per task (bridge B-U*, session
S2-12…/C6-8/D1-8/P8-7/P8-8/STR-7). Flow-fix host seams RP-U22…U28 each
state a command pin or an IPC-only justification (no new command
string; bridge wrappers in B-U5 leg B).

### F11 reopen — V-22 picker injection (before F17; flow-fix F-03)

- [ ] **RP-U27 [FRESH] V-22 picker injection (host half, IPC-only).**
  Impl in the existing firm `src-tauri/src/preview/webview.rs` (**no
  new file**, no new command string): user-gesture element-pick
  injection for the F11 preview surface — the injected picker runs
  only behind the existing preview inspect channel (RP-F8) on the
  locked preview origin, and returns a bounded, Rust-validated
  payload (tag/role/text bounds, origin re-checked host-side);
  agent-harvested picks stay RP-U10/F20, never this task. Bridge
  wrapper: B-U5 leg B over the existing preview wrappers.
  *Acceptance:* pick-payload fixtures (valid pick round-trips;
  oversize payload and foreign-origin pick refused); sequenced in
  F11 before verification V-22's user-driven pick ships.

### F17 — extensions (`src-tauri/src/code/extensions/**`)

- [ ] **RP-U1 [FRESH] Skills registry (host half).** Experiment (scripted
  fixtures first): project/user/bundled skill roots discovery returning
  `{name, description, path}` summaries; body re-read per load. Impl:
  `extensions/skills.rs` registry ≠ provider ≠ consumer (ref-13
  pattern 3) — discovery here, one capped model-facing rendering +
  retire-loudly entries in session P8-7, policy-as-data
  (`allowImplicitInvocation`, model/user-invocable flags; listed ≠
  loadable). *Acceptance:* three-root fixture; invalid skill file
  refused by name; removal fixture produces a retirement entry, not
  silent absence.
- [ ] **RP-U2 [FRESH] MCP supervised client (host half).** Experiment:
  scripted fake MCP server over stdio (initialize/tools/list/tools/
  call) proving generation swaps at step boundaries. Impl:
  `extensions/mcp.rs` — Rust-side only (secrets/env/headers/OAuth never
  in webview JS, cookies never forwarded), **default-off, opt-in per
  server**, long-lived supervised client (not spawn-per-call),
  server-qualified names `mcp__<server>__<tool>`, generation-or-none
  atomic swaps, tools-only v1 with per-call timeout stated to the
  model; `schemars` 1.x adopted here for tool schemas (RP-K5, after
  RP-K4 dedupe). *Acceptance:* fake-server suite green incl. server
  crash isolation (other servers unaffected), timeout, and swap
  atomicity; grep: no MCP credential material under `src/`.
- [ ] **RP-U3 [FRESH] Internal typed checkpoints (host half).** Impl:
  `extensions/hooks.rs` — `continue | block(reason) | addContext`
  checkpoints inside the ticketed prepare→execute path only (Codex
  `HookResult` shape minus external handlers; ref-13 pattern 6).
  Project `hooks.json` is **never read or executed** — cloned repos
  must not auto-run code; interception exists only as these internal
  checkpoints (session P8-8 consumes). *Acceptance:* block reason
  verbatim to model; a `hooks.json` fixture placed in a project root
  changes nothing (grep + behaviour test).
- [ ] **RP-U4 [FRESH] ACP host negotiation.** Experiment: scripted fake
  ACP agent (initialize/version/caps exchange). Impl:
  `extensions/acp.rs` — capability negotiation both ways, omitted =
  unsupported, unknown updates preserved generically with raw payload
  (p6 patterns 1/2/5); thread-kind recorded host-side mirroring
  session D1-8; ACP wire formats beyond negotiation (registry/
  marketplace) are **[REJECTED]** (p6 pattern 13: borrow invariants,
  keep Tauri commands/storage/journal). *Acceptance:* negotiation
  fixtures per omitted-capability branch; unknown update round-trips
  verbatim.

### F18 — delegation (registry, subagents, worktree-per-run)

- [ ] **RP-U5 [FRESH] Bounded run registry + job records.** Experiment:
  two-run concurrency proof over scripted transports (separate
  journals/proposals/checks per worktree root — `scope_digest(
  account+root)` keys them). Impl: replace `active_run: Option<Run>`
  with a bounded registry (`src-tauri/src/code/execution/registry.rs`,
  cap adopted 8 runs) keyed by run id; job records inside runs
  (ticket-keyed map `running|stopping|completed|failed`, per-job
  `Arc<AtomicBool>`, cap 10/run — ref-08 patterns 1/4/6); storage
  experiment decides metadata persistence: `rusqlite`-first sync store
  for registry metadata if a durable record is proven necessary
  inside the F18 PR (RP-K5; `sqlx` rejected on MSRV), otherwise
  in-memory + task-record folds only. `uuid`/`chrono` adopted here
  when ids/timestamps are minted (RP-K5). *Acceptance:* two concurrent
  runs in two worktrees complete independently; stop settles jobs
  before registry removal; crash leaves synthetic settlements.
- [ ] **RP-U6 [FRESH] Subagent spawn/result (host half).** Experiment:
  scripted child turn proving the v1 contract needs no backend
  child-session metadata (child = ordinary task via fork S2-8; backend
  contract for metadata, if later supplied, is additive — recorded as
  the F18 backend-request note, B-PLAN untouched). Impl:
  `execution/subagents.rs` — capability preflight at begin (against
  RP-I1 payload), reserve-before-create with rollback + durable parent
  link before child creation, result-only return `{output,
  structured?, diagnostic ≤4096 B sanitized, stopReason}`, depth as
  persisted monotone floor, versioned descriptor snapshot (ref-11 six
  patterns, in order). *Acceptance:* preflight refusal fixtures;
  reserve-drop releases capacity; partial child output is never
  reported non-success-free; depth survives resume.
- [ ] **RP-U7 [FRESH] Worktree-per-run allocate/setup/cleanup.**
  Impl (x4 F1): `crates/code-vcs/src/worktree_runs.rs` + host
  `git/checkpoint.rs` (shared with RP-U8) — allocate-on-dispatch
  creates/reuses a managed worktree (`redchats/<run-slug>`) selected
  for that run; opt-in repo setup command + copy of *named* gitignored
  files only (never `.env` by default — credential decision in Rust
  host config); cleanup refuses removal while a run is bound or the
  tree is dirty/unpushed, per-repo cap UI-surfaced (sibling review
  R-09). *Acceptance:* allocate/setup/cleanup fixtures; dirty-tree
  removal refused by name.
- [ ] **RP-U8 [FRESH] Checkpoint-commit + publish (host half).** Impl
  (x4 F2/F3): a checkpoint action committing a run's staged edits
  through the snapshot-guarded path (`CommitSnapshot` revalidated
  pre-commit), required-gate check pattern from the checks catalog,
  PR-body data (summary, gate evidence, base SHA, known conflicts)
  returned beside the existing compare handoff — client-side only, no
  token handling, no `gh`. Serial apply-worktree integration refuses
  auto-resolution on conflict (x4 F3). *Acceptance:* red required gate
  cannot mark ready; conflicting second apply fails closed with zero
  partial writes; PR-body fixture byte-stable.

### F19 — parallel editing (RP-H7 reads; CAS writes)

- [ ] **RP-U9 [FRESH] CAS-gated disjoint parallel staging + bundle
  preflight (host half).** Experiment: disjoint-target staging storm
  fixture proving the admission test (resolved targets disjoint,
  neither prefixes the other; same target chains same-task, rejects
  cross-task) under concurrent prepares. Impl: staging *computation*
  may overlap; *application* stays serial under the journal lock —
  stage requires `before==disk` (`matches_disk`), apply requires
  `snapshot==before` re-checked under lock + current `revision`
  (eng-09 Phase 2 CAS contract at full strength; mtime never used).
  Bundle apply over per-id `code_review`: preflight all files before
  any write (stale ⇒ touch nothing), then save `Applying` for all,
  write sorted saving `Applied` each, exact per-file outcomes
  (mid-bundle failure leaves earlier files applied; `reconcile()`
  repairs each) — UI half is sibling review R-17 (PLAN F19
  cross-request). `similar` 2.x adopted here (RP-K5) for in-memory
  proposal/overlay diffs only. *Acceptance:* CAS fixtures (stale
  snapshot, prefix-overlap, same-target cross-task) fail closed;
  bundle preflight-all fixture; no all-or-nothing claim anywhere.

### F20 — actuation (browser T2, screenshots, agent PTY)

- [ ] **RP-U10 [FRESH] Browser sidecar actuation (T2).** Experiment
  sequence first: (E1) per-platform Tauri/Wry probes — screenshot,
  console capture, a11y tree, any CDP/debugger bridge (eng-12b open
  Q4); (E2) sidecar prototype behind a flag (Playwright-style own
  Chromium or user Chrome via `--cdp-endpoint`) measuring snapshot
  tokens/page + actions/minute. Impl only on experiment pass:
  `preview/actuate.rs`, a Rust-owned dispatcher with the **closed
  action enum** `navigate|click|type|fill|select|press|snapshot|
  screenshot|console|network|tabs` (no arbitrary JS; `evaluate`/
  `run_code` default-off and separately approved if ever), satisfying
  all 7 eng-12b prerequisites as gates: (1) separate browser process,
  (2) origin + action-class policy rechecked every navigation/
  redirect/popup with per-host approvals (RP-H8b) and credential/
  submit escalation, login/CAPTCHA = human pause, (3) agent tabs
  only + visible presence + global stop + per-run budgets, (4)
  isolated/ephemeral profile default, wipe affordance, never the
  user's real profile/cookies, (5) observation budget + redaction +
  injection fixtures (hidden-text, redirect-to-evil, fake-login) in
  CI, (6) sandboxed browser process (no `--no-sandbox` default),
  downloads/permissions denied, uploads allowlisted, idle reaping,
  audit log without secrets, (7) Code workspace only. If E1/E2 prove
  a leg impossible on a platform, that leg ships
  `unavailable-by-platform` with the finding recorded — the tier is
  never faked on the webview. *Acceptance:* the 7 gates each have a
  named test/fixture; no CDP-parity claim for Tauri webviews anywhere.
- [ ] **RP-U11 [FRESH] Preview screenshot host.** Impl:
  `preview/screenshot.rs` — CSS-scale capture (never device-scale by
  default), downscale/opt-in, written under the private preview data
  dir with size caps, returned as a typed ref (bridge B-U3) feeding
  session STR-7/I2-6 evidence; secret/URL-param redaction is
  defence-in-depth with filename stripping (eng-12b prereq 5).
  *Acceptance:* CSS-vs-device pixel fixture; oversize refused by
  name; no screenshot bytes in logs.
- [ ] **RP-U12 [FRESH] Agent persistent PTY.** Impl:
  `terminal/agent_pty.rs` — separate store `kind=AgentPty`, owner
  `(account, project, run)`, minted id+generation, reserve-then-spawn
  rollback, fixed size 120×40 (no model resize), controlled prompt
  (OSC 133 where the backend owns the prompt, nonce markers for
  `cmd`/unknown), DeepSeek readiness reasons (`timeout`|
  `inferred_idle`, never claimed as exit), authority frozen at spawn,
  retained transcript ≠ consumed offset with newest-relative paging,
  interrupt-foreground vs awaited-close distinct; the model enters
  only via ticketed tools — Rust translates, model never calls
  `terminal_write` (eng-11 pattern 4). Dev-server jobs over this PTY
  (handle, probe-confirmed readiness, restart sequence) are the F20
  acceptance scenario. *Acceptance:* REPL fixture (python/node-style
  prompt discipline via scripted shell); foreign-run id refused;
  readiness reasons asserted, exits never fabricated.

### F21 — hardening & platform experiments

- [ ] **RP-U13 [FRESH] Parser fuzzing (parsers we own).** Impl: fuzz
  crate (`fuzz/Cargo.toml`) with targets `journal_parser`,
  `search_parser`, `path_parser` over the fresh parsers from WS-B/C/S
  (x1: "fuzz only parsers we own"; Bun's post-merge pattern scaled —
  bounded CI runs, no 24/7 claim). Seeds from RP-A3 golden journals +
  replay fixtures (RP-A12-gated). *Acceptance:* one bounded fuzz run
  per target in CI with corpus checked in; any crash reproduces as a
  failing unit test before fix; `cargo fuzz` unavailable-by-toolchain
  finding recorded honestly if the toolchain cannot run (fallback:
  proptest-style property tests in-crate, recorded).
- [ ] **RP-U14 [FRESH] OS-specific durability/platform probes.**
  (a) `F_FULLFSYNC`: experiment on the macOS CI leg (RP-I13) —
  `fsync` vs `F_FULLFSYNC` latency + power-loss semantics at journal
  sizes (eng-03 table/open Q3: negligible for 64 KiB edits, relevant
  to journal crash-recovery promises); impl `cfg(macos)` branch in
  `code-core` atomic write (fullfsync after `sync_all`+rename) behind
  the measured finding; Linux/Windows unchanged. (b) `windows-sys`
  minimal-feature probe for RP-I7 Job Objects (named `cfg(windows)`
  feature; RP-I7 decision remains the gate — this task only proves
  the API surface compiles/runs on the Windows leg). *Acceptance:*
  per-OS probe results recorded; no durability claim beyond the
  measured leg (B-MAC/B-WIN stay honest).
- [ ] **RP-U15 [FRESH] Bounded redacting `tracing` observability.**
  Adopt `tracing` + a bounded redacting subscriber (design per eng-02:
  facade alone is dead code; subscriber + caps + redaction, **no otel
  exporter, no network export**). Impl `src-tauri/src/code/
  observability.rs`: ring/file sink with byte caps, redaction of
  cookies/headers/tokens/secret-URLs (errors-seam discipline), call
  sites in execution/search/audit (RP-H8a) paths. *Acceptance:*
  fixture log output contains no secret shapes (gitleaks lane);
  sink caps enforced (oldest dropped, process never blocks);
  `cargo tree` shows the edge; thiserror adopted inside the new
  observability module only (RP-K5).
- [ ] **RP-U16 [FRESH] RSS + queue-volume measurement harness.**
  Experiment-as-task: a repeatable harness (script counted in PLAN §6
  non-code additions) measuring idle RSS + work-delta RSS over the
  F0-T6 replay scenarios, plus bounded-queue depths under replay
  load (targets from eng-10: idle <500 MB, work delta <300 MB —
  targets, not measurements, until this harness runs). Remediation
  inside F21 is scoped by findings: any buffer exceeding its cap is
  tightened in its owning module in the same folder; queue caps
  (128/1024, RP-F5/B-S9) are raised only on this measured evidence.
  *Acceptance:* dated per-OS table in the gate report
  (implemented / verified-on-Linux / verified-per-OS columns);
  harness reruns green in CI lanes.
- [ ] **RP-U17 [FRESH] Protocol crate extraction.** After F17–F20 land
  (second Rust consumers exist: extensions, delegation registry,
  actuation, spill/search hosts), extract `crates/code-protocol`
  (`Cargo.toml`, `src/lib.rs`) holding the RP-A2 payload types;
  `src-tauri/src/code/protocol.rs` becomes a re-export shim, bridge
  twins untouched, command shapes byte-identical (eng-01 scaling
  trigger 1, now fired). Re-score C1–C5 in the gate note.
  *Acceptance:* `cargo tree` shows ≥2 consumers; contract tests
  (RP-A3) green unchanged; no shape diff.

### F22 — media & search completion

- [ ] **RP-U18 [FRESH] Private spill store (host).** Impl:
  `src-tauri/src/code/spill.rs` — oversized tool/check outputs saved
  whole under `<app-data>/code-spill/<scope_digest>/` (`0700`,
  session-hashed subdirs), startup sweep deleting entries older than
  30 days (ref-05 spill-local; eng-10 disk rows), `saveText →
  {locator, bytes, retrievalHint}`, retrieval via the one additive
  pin `code_read_spill` (PLAN §1; bridge B-U4; session C6-8 prices the
  preview inside 16 KiB and exempts locator reads from re-spilling).
  Search-result spill (eng-05 pattern 6) rides the same store.
  *Acceptance:* round-trip fixture (write→preview→read-back identical);
  sweep fixture; store root path never inside a project tree; failure
  degrades to marker-only.
- [ ] **RP-U19 [FRESH] Local incremental search index + BM25.**
  Experiment first: BM25-over-code vs current walk-order tiering on a
  large-tree fixture (eng-05 open Q7: unmeasured today — measure,
  then decide); index design per eng-13 lesson 3 (local-first,
  commit-tied, stored in local app state keyed by lockfile/env +
  content hash with last-good fallback, hard-ignore and soft-skip
  semantics both kept, index state + resync surfaced). Impl:
  `crates/code-search/src/index.rs` + `src/bm25.rs` inside the
  existing crate (no server index, no embeddings upload — free-tier);
  `notify` adopted here behind its coalescing layer for invalidation
  events only (RP-K5; eng-10: no re-indexing watcher). Session S7-5
  rebuild rule is the corruption counterpart. *Acceptance:*
  experiment table recorded either way; index-corrupt → quarantine +
  rebuild fixture; stale-index results are labelled, never silent.
- [ ] **RP-U20 [FRESH] Regex search mode.** Impl in `code-search`
  over the promoted `regex` crate (linear-time engine): additive
  mode parameter defaulting to literal, stated pattern-length bound,
  excluded()/containment gate in front, pattern errors join the
  existing budget/page UX; in-process only (packaged-`rg` sidecar
  only on profiling evidence, then DeepSeek argv discipline). LSP
  precision aid stays sibling search/task SE-13's shape — this task
  is the host regex half. *Acceptance:* regex fixtures (bound,
  backtracking-safe pattern, invalid pattern error shape); literal
  default unchanged.
- [ ] **RP-U21 [FRESH] AST/structural search (one grammar).**
  Experiment: `tree-sitter` + exactly one pinned grammar chosen by
  the F22 experiment (starting point: invocation parsing for
  bash/PowerShell per eng-02's verified Codex use — structural
  *parsing*, not code understanding; a code grammar joins only if the
  experiment proves the occasion). Grammar + crate versions pinned
  together (eng-02). *Acceptance:* pin recorded; structural mode
  fixtures for the chosen grammar; failure to prove the occasion
  records a finding and the mode reports `unavailable-by-platform`
  for that grammar — never a fake AST result.

### F21/F22 — flow-fix host seams (RP-U22…U26, RP-U28; F-03)

- [ ] **RP-U22 [FRESH] Speech seam (PLAN F21, IPC-only — no new
  command string).** Experiment first: per-OS/webview recognizer
  probe table (what the Tauri webview + host can actually capture).
  Impl: `src-tauri/src/code/host/speech.rs` internal seam (capture
  source pluggable, capability fact only); capability rides the
  existing execution-capabilities payload as an additive field and
  transcripts enter through the existing turn path — bridge B-U5
  leg B. **IPC-only justification:** dictation needs no new host
  command; a platform without a recognizer reports
  `unavailable-by-platform` and conversation C-32's strip shows its
  named no-capability end state for v1. *Acceptance:* probe table
  recorded per OS; capability fixture; grep proves no new command
  string.
- [ ] **RP-U23 [FRESH] External-editor seam (PLAN F21, additive pin
  `code_open_external_editor`).** Impl: `src-tauri/src/code/host/editor.rs`
  registering the §1 additive pin — fenced path resolution via
  `code-core` paths (same ≤1024 B/depth rules), editor binary from
  recorded user configuration only (never model-supplied argv),
  detached spawn, named failure with remedy. Bridge: B-U5 leg B,
  sole occurrence in `ports/hostSeams.ts` (A-01). *Acceptance:*
  fake-editor fixture records exact argv; path-escape and
  missing-editor fixtures refuse loudly.
- [ ] **RP-U24 [FRESH] Typed `FolderResult` seam (PLAN F22, IPC-only
  — no new command string, no new file).** Impl: `FolderResult
  {kind: "folder"|"cancelled"|"unavailable", path?, reason?}` DTO in
  the existing firm `src-tauri/src/code/protocol.rs`, returned by
  the existing folder pick/open commands in place of the `''`
  collapse (multimodal M-19); bridge B-U5 leg B shapes. This is the
  F22 leg of the `HostApp.tsx` ownership transfer (PLAN §6 F15 row).
  *Acceptance:* DTO fixtures per kind; grep for `''` folder returns
  in host folder paths = 0.
- [ ] **RP-U25 [FRESH] LSP host (PLAN F22, IPC-only — no new command
  string).** Experiment first: scripted fake LSP server over stdio.
  Impl: `src-tauri/src/code/host/lsp.rs` internal client (server
  spawn from pinned recorded config, initialize, hover/definition/
  references/diagnostics requests); results ride existing
  search/read responses as additive fields — bridge B-U5 leg B;
  a dedicated channel may be added only by a recorded pin amendment
  **before** code, never silently. Absent/failing server reports
  `unavailable-by-platform` (search SE-13's named end state).
  *Acceptance:* fake-server fixtures per request kind; server-absent
  fixture; no new command string without the amendment.
- [ ] **RP-U26 [FRESH] Second-window host seam (PLAN F21, IPC-only —
  no new command string).** Impl: `src-tauri/src/code/host/window.rs`
  owning the pop-out descriptor validation (label, bounds, title)
  for shell S-16/S-17's live second window; window creation itself
  uses the platform Tauri window API from the host app shell behind
  the same `"main"`-gate discipline — no custom command. Bridge:
  B-U5 leg B (descriptor shapes only). *Acceptance:* descriptor
  fixtures (valid/invalid label+bounds); label-gate audit line in
  the F21 gate report.
- [ ] **RP-U28 [FRESH] Native drag-drop fallback seam (PLAN F22,
  IPC-only — no new command string).** Experiment first (files F-12:
  prove/refute `webkitGetAsEntry()` path capture in the webview).
  Impl: `src-tauri/src/code/host/dragdrop.rs` fallback seam used
  only when platform drag-drop events carry no paths — host-side
  clipboard/path probe behind the internal seam, results via the
  existing intake shapes (bridge B-U5 leg B); a refuted experiment
  records the finding and the surface keeps its named refusal.
  *Acceptance:* experiment table recorded either way; fallback
  fixture or recorded `unavailable-by-platform` finding; no new
  command string.

## 15. File manifest roll-up for this folder (CREATE unless noted)

Firm CREATEs (56): `crates/code-core/{Cargo.toml,src/lib.rs,src/paths.rs,
src/dto.rs,src/excluded.rs,src/policy.rs}` (6) · `crates/code-search/
{Cargo.toml,src/lib.rs,src/search.rs,src/filter.rs}` (4) · `crates/code-review/
{Cargo.toml,src/lib.rs,src/journal.rs,src/changes.rs,src/proposal.rs}` (5) ·
`crates/code-vcs/{Cargo.toml,src/lib.rs,src/git.rs,src/github.rs,
src/pull_request.rs,src/worktrees.rs}` (6) · `src-tauri/src/code/{mod.rs,
protocol.rs,state.rs,projects.rs,files.rs,context.rs,search.rs}` (7) ·
`src-tauri/src/code/execution/{mod.rs,tools.rs,permissions.rs}` (3) ·
`src-tauri/src/code/git/{mod.rs,summary.rs,worktrees.rs,pull_request.rs}` (4) ·
`src-tauri/src/code/checks/{mod.rs,sandbox.rs,snapshot.rs,programs.rs,
output.rs,denial.rs,seatbelt.rs}` (7) · `src-tauri/src/terminal/{mod.rs,
process.rs,session.rs}` (3) · `src-tauri/src/preview/{mod.rs,webview.rs,
inspect.js}` (3) · `src-tauri/tests/{contract.rs,paths_journal.rs}` (2) ·
`crates/code-core/tests/paths.rs`, `crates/code-search/tests/search.rs`,
`crates/code-review/tests/journal_replay.rs`, `crates/code-vcs/tests/
git_parsing.rs` (4) · `src-tauri/capabilities/main.json` (1, RP-A11) ·
`src-tauri/tests/code_tools_replay.rs` (1, Phase-0 oracle driver below the
Tauri seam — counted here under F1, not F11/M-05). Budgets: Rust ≤300
(watch 450); `lib.rs` homes ≤100. Duty note (G-24):
`src-tauri/src/code/state.rs` = host `CodeState` store — fields: active
run, journal handle, generation counter + cancel registry
(`Arc<AtomicBool>` keyed by generation), project/account lock state;
host-owned, crates never reference it (RP-F7).
CONDITIONAL (8): `crates/code-checks/{Cargo.toml,src/lib.rs,
src/sandbox.rs,src/snapshot.rs,src/catalog.rs,src/programs.rs,src/output.rs}`
(7, RP-E1 — the orphan `src/mod.rs` is removed, G-31; the host
`checks/mod.rs` above is the module file) ·
`src-tauri/src/code/checks/windows_acl.rs` (1, RP-I7 build verdict).
**REJECTED/absent under D-LOCAL=B (not CONDITIONAL rows, not created):**
`crates/local-model/{Cargo.toml,src/lib.rs,src/ollama.rs,src/transport.rs,
src/definitions.rs}` + `src-tauri/src/code/local_model.rs`.
Late-phase CREATEs (29, WS-U above): F17 `src-tauri/src/code/
extensions/{mod.rs,skills.rs,mcp.rs,hooks.rs,acp.rs}` (5) · F18
`src-tauri/src/code/execution/{registry.rs,subagents.rs}` +
`src-tauri/src/code/git/checkpoint.rs` +
`crates/code-vcs/src/worktree_runs.rs` (4) · F19
`src-tauri/src/code/execution/parallel.rs` (1) · F20
`src-tauri/src/preview/{actuate.rs,screenshot.rs}` +
`src-tauri/src/terminal/agent_pty.rs` (3) · F21
`crates/code-protocol/{Cargo.toml,src/lib.rs}` (2, RP-U17 extraction;
host `protocol.rs` becomes a shim) +
`src-tauri/src/code/observability.rs` (1) +
`crates/code-review/src/digest.rs` (1, RP-J3) +
`fuzz/{Cargo.toml,fuzz_targets/journal_parser.rs,
fuzz_targets/search_parser.rs,fuzz_targets/path_parser.rs}` (4) +
flow-fix host seams `src-tauri/src/code/host/{speech.rs,editor.rs,window.rs}`
(3, RP-U22/U23/U26) · F22 `src-tauri/src/code/spill.rs` +
`crates/code-search/src/{index.rs,bm25.rs}` (3) +
`src-tauri/src/code/host/{lsp.rs,dragdrop.rs}` (2, RP-U25/U28).
Zero-new-file flow-fix tasks (existing firm files extended, counted
already): RP-D7 (`crates/code-vcs/src/worktrees.rs` +
`src-tauri/src/code/git/worktrees.rs`, reopen-before-F8), RP-U24
(`src-tauri/src/code/protocol.rs`), RP-U27
(`src-tauri/src/preview/webview.rs`, F11 reopen). Every late-phase file
enters the size ratchet unbaselined in its folder's PR (RP-L4).
MODIFY existing platform (6): root `Cargo.toml`, `src-tauri/Cargo.toml`,
`src-tauri/src/lib.rs` (registrations behind existing gate),
`src-tauri/src/clipboard.rs` (RP-I10), `src-tauri/tauri.conf.json`
(RP-A11 explicit capability list), `src-tauri/src/api/state.rs` (RP-A9
origin loudness). DELETE (not counted as CREATE): `src-tauri/capabilities/
default.json` (replaced by `main.json`, RP-A11). (`api/{events,proxy,mod}.rs`
+ `src/runtime/**` modifications are F14a's, counted in PLAN §6; cookies /
`browser.rs` / `folders.rs` / `main.rs` frozen-verify.)
Non-code manifest (counted separately in PLAN §6): golden journals
`crates/code-review/tests/fixtures/journals/*.json` (RP-A3/G-22 home);
replay fixtures `src-tauri/tests/fixtures/code-tools/**` (Phase-0 slice,
RP-M9) — enumerated at build time in the gate report, each with its
RP-A12 provenance manifest entry.

## 16. Folder done definition

Folder 1 is complete when: WS-A + WS-F…WS-M (incl. RP-F8/F9 fresh host
modules) are done with gate reports; each crate step is either created
fresh with its exit gate passed or rejected with its gate rationale
recorded and fresh host modules standing as the implemented
alternative; RP-E3/E4 rejection notes and RP-E7's D-LOCAL **B** record
exist (RP-E8/E9/RP-M4 rejected/absent); §9 blockers are listed unhidden in the final gate report. The
WS-U late phases (F17–F22) complete separately after F15 and before
F16b; Folder 1's own completion never claims them, and theirs never
reopens Folder 1's pins. "Complete"
never means live-verified on macOS/Windows or against a live backend
(B-MAC/B-WIN/B-LIVE/B-CAT).

## 17. Exhaustive traceability — transferable items → task or verdict

### Map 16 (`16-crate-split-plan-ours`)
C1–C5 + scoring → RP-B1/C1/D2/E1 gate records [FRESH] · triggers T1–T4 →
§3 [FRESH] · Step 1 code-core minimal (paths+leaf DTOs; excl.
StagedChange/Phase/store/transcript DTOs) → WS-B (RP-B2/B3) [FRESH] ·
Step 1b fresh search leaf (former crate gone; exclusion single-homed) →
WS-S [FRESH] · Step 2 code-review sealed journal unit, tests first →
RP-C1…C6 [PIN format + FRESH] · Step 3 code-vcs; stop-after-2 respectable →
RP-D2…D6 [FRESH] · Step 4 code-checks optional + sink trait → RP-E1/E2
[BLOCKED gate] · code-runtime rejected (cycle R5); pure policy core salvaged
→ RP-B4 + RP-E3 **[REJECTED crate]** · agent-client rejected; account=TS,
local=**[REJECTED under D-LOCAL=B]** → RP-E4/E8 **[REJECTED crate/local]** · dependency graph +
rules a/b/c → §3 graph, RP-A1, adapters fresh [FRESH] · seam rules 1–5 →
§5.6 + RP-F1 [FRESH] · per-step exit criteria → §3 [FRESH] · R1 drift →
RP-A2/F2 twins [FRESH] · R2 god-crate charter → RP-B* lib docs [FRESH] ·
R3 explicit pub use → RP-C/D lib requirements [FRESH] · R4 platform shape →
RP-E1 [FRESH] · R6 opportunity cost → §0 [FRESH] · non-goals (chat-ui
snapshot, TS stays modules, no protocol crates, no publishing ceremony,
non-Code host modules stay) → RP-E5/E6 + PLAN [REJECTED/PIN] · open Q1 C5
timings → RP-A5 [FRESH] · open Q2/Q3 external counts → **quarantined**
(no task relies on them) **[REJECTED as evidence]** · open Q4 agent-client
inventory → RP-E4 (own inventory required to reopen) [FRESH] · open Q6 P2
backend DTO risk → B-PLAN §9 [BLOCKED] · open Q7 non-Linux schedule →
RP-E1 input [FRESH] · open Q8 sibling reconciliation → §2 (01→WS-A, 02→WS-K)
[FRESH].

### Map 01 (`01-folder-structure-large-projects`)
Root workspace + `[workspace.package]`/`[workspace.dependencies]` → RP-A1
[FRESH] · one protocol home; protocol crate on the 2nd consumer → RP-A2 +
RP-U17 (F21, consumer created by F17–F20) [FRESH] · `tests/` homes, no top-level
`snapshots/` yet → RP-A3/A4/M9 [FRESH] · chat-ui snapshot left alone; drift
guard in CI → named F16 task in PLAN §3.22 (`npm run ui:sync` drift check
fails the build on snapshot divergence, G-26; no Rust task) [FRESH] · shared
golden-journal fixture home → RP-A3 crate-owned fixtures [FRESH] · no
`apps/`/Bazel/Turbo/per-feature
packages/vendor/tidiness moves → RP-E6 + PLAN discipline **[REJECTED]** ·
god-hook split → F4 session spec (not Rust; named in PLAN traceability)
[FRESH].

### Map 02 (`02-rust-crates-dependencies`)
Every verdict-table row → WS-K: keep RP-K7 [PIN] · promote `url` RP-K1 ·
`tempfile` widen RP-K2 · `globset`/`memchr` RP-K3 · occasion adds
(`similar`, `notify`, `regex`, `tree-sitter`, `schemars`, `tracing`,
`rusqlite|sqlx`, `thiserror`/`anyhow`, `uuid`/`chrono`, `windows-sys`) →
RP-K5 [FRESH sequenced: `similar` F19, `notify`/`regex`/`tree-sitter` F22, `schemars` F17, `tracing` F21, `rusqlite` F18, error/id crates F17–F21] · never (`syntect`, `rayon`,
`jsonschema`, direct `walkdir`/`glob`, `nucleo`) → RP-K6 **[REJECTED]** ·
base64×2/schemars×3 debt → RP-K4 [FRESH] · sqlx MSRV rejection → RP-K5
[BLOCKED on MSRV decision] · `deny.toml` at ~10 direct deps → RP-K7 trigger
evaluated at F1 exit (G-27; deps already exceed it) → F16 COND lane
(PLAN §6) · `similar` 2.x-first / `notify` current-major version rules →
RP-K5 [FRESH] · keep-list portable-pty + tauri-build → RP-K7 [PIN].

### Map 03 (`03-cross-platform-win-linux-mac`)
Phase 1 enforcement `full|partial|unavailable`+backend, fail-closed → RP-I1/
I2/I4 [FRESH/PIN] · denial dialects, never-ran-first → RP-I3 [FRESH] ·
Phase 2 Seatbelt (hard-coded sandbox-exec, SBPL-from-fence, realpath grants,
Homebrew pinning, non-/proc snapshot) → RP-I5 **[BLOCKED B-MAC]** [FRESH] ·
Phase 3 Windows options/127-contract/Job Objects/MXC-probe-only + fence-now
→ RP-I6/I7/I8 **[BLOCKED B-WIN/decision]** [FRESH] · signing roadmap →
RP-I12 = B-SIGN **[BLOCKED]** · CI matrix → RP-I13 [FRESH] · PTY hardening
(ConPTY smoke, PowerShell, GUI PATH, PATHEXT) → RP-I9 **[BLOCKED B-WIN/B-MAC
for live parts]** · CRLF → RP-I11 [PIN] · per-OS failure modes (AppImage,
SmartScreen, Gatekeeper, TCC) → evidence for RP-I12/I13/B-blockers, no code
task claims to fix vendor behaviour [FRESH] · open Qs (MXC, rename semantics,
F_FULLFSYNC → RP-U14 (F21 macOS-leg experiment + `cfg(macos)` impl),
Seatbelt longevity → generator isolation RP-I5, WebView2 mode → RP-I12
decision) **[BLOCKED B-MAC/B-WIN/B-SIGN for live legs]**.

### Map 04 (`04-agent-loop-deep`) — rules 1–10
Rules 1–10 → RP-G1…G10 individually (TS halves → F4) [PIN/FRESH; G10
**[REJECTED]** (silent form; F14a apparatus is the alternative), G4
doom-loop guard → RP-G4 [FRESH, this folder]] · supporting findings
(one-active-run RP-G6, finalize-in-machine RP-G5, step-boundary RP-G3,
caps story RP-G1/G4, retry layers RP-G10, telemetry RP-G9,
auxiliary-slot RP-G7) · open questions (cap contradictions, provider retry
numbers) → quarantined evidence **[REJECTED as evidence]**.

### Map 05 (`05-code-search-deep`) + ref 10
Proposed-flag source decision + end-to-end → RP-S4/F7 [FRESH] ·
collection/retention split + omitted → RP-S3 [FRESH] · cancellation →
RP-F7 [FRESH] · literal semantics → RP-S2 (+F9 UI) [FRESH] · regex/AST/
semantic/BM25 modes → RP-U19 (BM25 local index, experiment-gated) +
RP-U20 (regex) + RP-U21 (one pinned grammar) [FRESH, PLAN F22]; no
server index/embeddings (eng-05 pattern 7 decision recorded here:
local-only, privacy statement in F16 SECURITY.md).

### Maps 06/07/08 (context, model selection, prompts — Rust seams only)
148K outer-bound phases + effective-window semantics → RP-G12 seam + F4
[FRESH; per-model fields **BLOCKED B-CAT**] · smallest-route resolver facts
→ F4-T7 (no Rust task claimed) · refresh-on-touch/prefix stability →
RP-G12 [FRESH] · account system-prompt block → B-PLAN **[BLOCKED]**.

### Map 09 (parallel editing)
Parallel reads behind tickets → RP-H7 [FRESH, PLAN F19] · byte-exact
CAS + disjoint write concurrency → RP-U9 [FRESH, PLAN F19; CAS contract
at full strength, proof bar = the F19 fixtures] · worktree agents →
RP-U5…U8 [FRESH, PLAN F18] (PLAN row 47).

### Map 10 (efficiency/memory)
Budget sub-caps (anchor ≤7% / checkpoint ≤18%) → F4 §D3 (Rust seam RP-G12)
[FRESH] · Ollama fallback → **2,048** adopted (T-09) in RP-E8
**[REJECTED — D-LOCAL=B]** (local-only historical; not built) · journal eviction/soft caps → RP-C2 **[REJECTED
v1]** · grep-vs-LSP 188k/33k claim → quarantined **[REJECTED as evidence]**.

### Map 11 (terminals) + ref 09
Hardened user PTY, shell profiles → RP-F9/I9 [FRESH] · owner-scoped ids →
RP-F9 [FRESH] · agent persistent PTY → RP-U12 [FRESH, PLAN F20;
bounded one-shots via checks remain the non-REPL path].

### Maps 12a/12b (browser tiers)
T0/T1-lite inside three-rights boundary (origin lock, no-IPC, pull console,
honest overflow, size cross-check) → RP-F8 [FRESH; boundary PIN] ·
T2 actuation → RP-U10 [FRESH, PLAN F20; eng-12b 7 prerequisites as
acceptance gates, `unavailable-by-platform` only per recorded
experiment findings] ·
T3 hosted → **[REJECTED]** (free tier; no CDP parity).

### Maps 13/14 (Cursor/Windsurf powerful features) — Rust-relevant rows
Local-first search (no server index) → RP-U19 [FRESH, PLAN F22;
local incremental index, eng-13 lesson 3] · Rules-not-Memories →
F7/F16 (no Rust task) · retrieval
pointers-not-summaries → RP-S2 payload shape [FRESH] · vendor tok/s/pricing
claims → quarantined **[REJECTED as evidence]**.

### Map 15 (best practices, large agent)
AGENTS.md growth, decision notes, prompt pins, SECURITY.md, replay harness
→ F16/F11 (Rust-side fixture duties RP-M9 + redaction gate RP-A12)
[FRESH]. x1 port-process items → PLAN §3 rules (T-13).

### Ref 01 (agent loop)
Delivery phase RP-G11 · priority admission RP-G6 (Rust half) · cancellation
waits RP-G5 · compaction boundaries RP-G12 · synthetic aborts RP-G8 ·
budget-aware continuation RP-G1/G4.

### Ref 04 (approvals) + ref 17 (security) — items 1–7
Sole boundary RP-H2 · presets RP-H1 · key-scoped Always RP-H3 ·
capability≠consent RP-H6 · recovery RP-H5 · bounded waiting/fail-closed
RP-H4 · audit pair RP-H8a (F21) + network approvals RP-H8b (F20) +
execpolicy engine RP-H8c + intersection RP-H8d (F17) [all FRESH] ·
checkedTarget RP-J2 · digest-CAS honesty + upgrade RP-J3 [FRESH F21] ·
enforcement RP-I1 · prefix catalog RP-I8 (partial; engine RP-H8c).

### Ref 05 (context) / ref 07 (recovery)
Producer stamps/shadow-compaction → F4 (Rust: RP-G12 boundary only) ·
not-started vs unknown → RP-G8 + WS-C reconcile **[PRINCIPLE]**.

### Ref 14 (streaming) + ref 18 (host integration)
Reserve-before-await RP-F4 [PIN] · status-gates-body → F14/F4 (Rust: RP-F5
bounded queues) [PRINCIPLE] · `"main"` gate RP-F2 [PIN] · cookies RP-F3
[PIN] · shutdown RP-F6 [PIN] · no localhost-server/extraction RP-E6.

### d1 (config/providers deep)
Advisory origin-stamped catalog facts → RP-A2/F2 shapes [FRESH] · effective
window 3-number semantics → RP-E8 **[REJECTED under B]** (historical) + F4 account legs · tools-unknown tri-state →
RP-A2 shapes [FRESH; backend fields **BLOCKED B-CAT**].

### d2 (errors/observability deep)
Coded/phased error classification (Rust half) → RP-I1 seam + F14 [FRESH] ·
retry honesty → RP-G10 **[REJECTED for now]** · bounded redacting sink →
RP-K5 `tracing` → RP-U15 [FRESH, PLAN F21; bounded redacting sink,
no otel].

### d3 (testing infrastructure deep)
Scripted fixtures, hand-authored oracles, no live models → RP-A3/M9 [FRESH] ·
per-file coverage-gate machinery at DeepSeek scale → **[REJECTED]** (scale
mismatch; smallest-harness rule adopted instead).

### multi-07 (modality capabilities)
Tri-state client schema (optionals never invented) → RP-A2/F2 [FRESH] ·
backend catalog supply → B-CAT **[BLOCKED]**.

### Audit (`rust-status-audit.md`) — every NOT-DONE row
macOS Seatbelt → RP-I5 · Windows sandbox → RP-I7 (+RP-I6 fence) · enforcement
reporting → RP-I1 · clippy enablement → RP-L1 · sandbox/terminal/preview/
local-model test coverage → RP-M4 **[REJECTED under B]** (absent; account legs RP-M1/M2/M3/M6) · reconcile-Conflict +
version tests → RP-M5/RP-C5 · files/search/context/worktrees/projects/tools/
dispatch tests → RP-M6 · per-OS runs → RP-M7 · unified canonicalisation →
RP-J1/J2 · PTY hardening → RP-I9 · Windows fence/APFS → RP-I6/RP-J1 ·
clipboard off-Linux → RP-I10. DONE-row behaviours (bwrap runner shape,
capability advertising, journal CAS, lexical fence, ratchet, clippy config,
platform tests) are re-derived fresh and re-proven (RP-B2/C2/I2/I4/L*),
never regressed; gate-rejected rows (P6 crates, runtime,
agent-client) → §0 + RP-E3/E4 [REJECTED form, alternative implemented]. The audit's historical host line-counts are
**not** cited as current state anywhere above (tree verified §1/A7 instead).

### File-size map (Rust-relevant)
Budgets §5/§15 · ratchet-first RP-L4 · clippy thresholds RP-L1/L3 ·
function cue RP-L5 · TS/CSS budgets owned by frontend folders (PLAN §6).
