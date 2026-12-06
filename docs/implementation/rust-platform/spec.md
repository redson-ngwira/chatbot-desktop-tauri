# rust-platform — implementation spec (folder 1: Rust ground up) — COMPLETE

Status: **spec complete, no code started by this document.** Date: 2026-12-06.
**Greenfield mandate (coordinator order, binding):** every crate/file below is
written fresh from this spec's principles and acceptance criteria. Old code
(`src-tauri/src/code/**`, `src/code-next/**`, git history) may be read **only**
for frozen contracts — command names/shapes, IndexedDB keys, journal format,
error strings and limits pinned by tests (`docs/code-rewrite-p0.md`, §1).
Porting/copying old files or their internal structure/behaviour is forbidden;
where only old behaviour beyond a frozen contract is the source, the task is
marked **[PRINCIPLE: redesign from principle X]**. The existing
`src/code-next/**` tree is replaced folder-by-folder as each new folder
completes, never copied (PLAN §1). In this spec, map-16 words
"extract/move" mean: *write the crate fresh to this spec, then retire the old
host module at the gate* — never file movement. §17 tags rows [PIN]/[FRESH]/
[PRINCIPLE]/[BLOCKED]/[DEFERRED]/[REJECTED].
Governing method: `docs/implementation/README.md` (spec before code; one folder
at a time; folder 1 = Rust). This spec expands the earlier partial draft to
cover **every** transferable Rust item in the mandated source maps. Every item
is traced in §10 to a task ID below or to an explicit deferred/blocked/rejected
verdict. Nothing from those maps is silently dropped.

## 0. Reconciliation of the two governing orders (read first)

Two documents order crate work differently; both are honoured here by making
the *sequence* come from `docs/implementation/README.md` and the *crate
verdicts and gates* come from the map that README itself cites:

- `docs/implementation/README.md` puts `rust-platform/` first (folder 1) and
  lists, inside it, `code-core → code-runtime → code-review → code-vcs →
  agent-client` "per `16-crate-split-plan-ours`".
- `docs/engineering-deep-map/16-crate-split-plan-ours/map.md` (map 16), read in
  full, actually decides: **no new crates now; feature code starts in the host
  monolith after P0; extraction at P6, trigger-gated, in the order
  paths/types (`code-core`) → review (`code-review`) → VCS (`code-vcs`),
  with an optional fourth `code-checks`; `code-runtime` as one crate and
  `agent-client` are rejected** until a concrete second consumer (C2/T1).

Resolution adopted by this spec (binding for folder 1):

1. Folder order is README's: Rust first, crates complete one at a time before
   the frontend folders. ✔
2. Crate *creation* follows map 16: each extraction step 1–4 must pass criteria
   C1–C5 (§3) and fire a trigger T1–T4 (§3), recorded in a decision note
   (`practices-docs/` folder) before writing begins. If no trigger fires, the step is
   **deferred with the host-module seam discipline of §5.2 applied instead** —
   that is a complete end state for the folder, not a failure (map 16: "stop
   after Step 2 is a complete end state"; stopping after Step 0, below, is too).
3. `code-runtime` and `agent-client` are **not created** in this folder. Their
   transferable content is traced: policy/ticket semantics stay host-side
   (§6–§7, tasks RP-H*, RP-G*); the Ollama half already shipped as
   `crates/local-model`; the account half lives in TS + `src-tauri/src/api/`
   (closure tasks RP-E5/RP-E6). The earlier partial draft's "corrected pure
   `code-runtime` crate with `executor.rs`" is **withdrawn**: map 16 §4 shows
   that shape would publish the `tools↔execution↔state` cycle instead of
   breaking it (risk R5). A `Tool` trait seam may be revisited only with C2.
4. "Rust first" therefore means, concretely: WS-A (workspace, protocol home,
   test homes, clippy, seam discipline, loop/approval/sandbox *host-module*
   fixes) is executed first and unconditionally; crate extractions WS-B…WS-E
   follow in map-16 order, each gate-checked. Frontend folders consume the
   frozen host command surface either way, so no folder is blocked by a
   deferred extraction.

## 0.5 Greenfield rule (how every task below is executed)

1. **Write fresh.** Crate files, host adapters, tests, and fixes are authored
   from §§3–16 principles + acceptance criteria and the cited research maps.
   Similarity to an old file is not a goal; satisfying the acceptance checks
   is. Reviewers reject diffs whose structure is recognisably the old
   module's internal structure with names changed.
2. **Contract pins are the only carry-over.** Command names/shapes, IndexedDB
   keys, journal `VERSION=1` + `scope_digest` naming, and error strings/limits
   pinned by tests enter new code as *values to honour* (§1) — re-derived in
   fresh code, proven by fresh tests asserting those pinned values. Test
   *code* is not copied; pinned expected values may be reused as oracles.
3. **Retire at the gate.** When a crate step's gate passes, the superseded
   host module is deleted/replaced by a fresh minimal command adapter written
   for the frozen command surface. Until the gate passes, host modules are
   either untouched or changed only by fresh spec-task implementations
   (WS-F…WS-M) — never "prepared" by reshaping them into crate-shaped copies.
4. **Old behaviour beyond a pin = redesign.** E.g. journal CAS double-check
   is implemented because ref-17/eng principles require checked=mutated
   identity (RP-J2), not because the old `changes.rs` did it that way; the
   acceptance test asserts the principle (swap fails closed), not the old
   file's call order.
5. **Existing trees are replaced, not edited into compliance.**
   `src/code-next/**` (frontend folders) is superseded folder-by-folder;
   `crates/code-search`/`crates/local-model` are the two sanctioned existing
   crates — audited and modified only by spec tasks (RP-A5/F7/M3/K*), not
   rewritten wholesale under this folder.

## 1. Frozen contracts constraining every task here

From `docs/code-rewrite-p0.md` (verified against the tree 2026-12-06: 30
`code_*` + 4 `preview::*` registrations in `src-tauri/src/lib.rs`):

- 34 command names/shapes unchanged; extraction changes `lib.rs` by delegation
  only (map 16 per-step exit criteria).
- IndexedDB `redchats-desktop-code`/`histories`, scope
  `redchats:code-tasks:v1:…`; layout `redchats:code-layout:v1:<profile>`.
- Review journal `VERSION = 1`, file named by `scope_digest(account\0root)`,
  `<scope_digest(root)>.lock`; `MAX_RECORDS = 120` (audit). Version mismatch
  rejected. No format change without a written migration (practices decision).
- Path fence semantics and error strings pinned by host tests; 64 KiB editor
  limit; ≤1024 B path, depth ≤32; single-use prepare→decide→execute tickets;
  synthetic abort marker string verbatim (`settleInterruptedTurns` text).
- Security invariants: session cookies only in Rust (never webview JS/logs);
  only the `"main"` webview may invoke (`lib.rs` label gate); sandbox ≠
  approval policy (ref 04/17); fail-closed when no sandbox runner exists.
- MSRV `rust-version = "1.92"`, edition 2024, `publish = false` (existing
  crate manifests). No paid services; no new dependency without an occasion
  from map 02 (§8, WS-K).

## 2. Source maps (authority order for this folder)

Read in full before any code in this folder (per README rule 4):

| Map | What this spec takes from it |
|---|---|
| `docs/engineering-deep-map/16-crate-split-plan-ours/map.md` | Crate order, C1–C5, T1–T4, rejected shapes, seam discipline, measured inventory (3,957-line host `src-tauri/src/code/`, 851 crate lines at map time) |
| `docs/engineering-deep-map/01-folder-structure-large-projects/map.md` | Root workspace + `[workspace.package]` lift; one protocol home; `tests/` homes; rejected: Bazel/Turbo/`apps/`/per-feature TS packages |
| `docs/engineering-deep-map/02-rust-crates-dependencies/map.md` | Dependency verdicts table (keep/promote/occasion/never); MSRV 1.92 rejects sqlx 0.9.1 (needs 1.94); base64×2 / schemars×3 debt |
| `docs/engineering-deep-map/03-cross-platform-win-linux-mac/map.md` | Subsystem×OS matrix; enforcement reporting Phase 1; macOS Seatbelt Phase 2; Windows Phase 3 (blocked decision); signing roadmap; CI matrix; PTY hardening |
| `docs/engineering-deep-map/04-agent-loop-deep/map.md` | Transferable rules 1–10 (WS-G); stop/budget/retry/admission semantics |
| `docs/reference-agent-map/01-agent-loop/map.md` | Single-flight admission, step-boundary steering, cancellation-waits, compaction boundaries (Rust parts in WS-G) |
| `docs/reference-agent-map/04-approvals-permissions/map.md` | Sandbox≠approval; sole grant boundary; fail-closed; recovery re-asks (WS-H) |
| `docs/reference-agent-map/17-security-sandbox/map.md` | Preset table; key-scoped `Always`; re-canonicalise at mutation; digest-CAS; enforcement-not-bool; prefix-rule catalog; grant intersection (WS-H/I/J) |
| `docs/reference-agent-map/18-host-integration/map.md` | Composition root facts: `"main"`-webview gate, cookies Rust-only, reserve-before-await, bounded queues, coalesced shutdown (WS-F) |
| `docs/rust-status-audit.md` | DONE / DEFERRED-BY-DECISION / NOT-DONE inventory — every NOT-DONE row is a task in WS-I…WS-M (§10 traces each) |
| `docs/file-size-guidelines/map.md` | Budgets: Rust target ≤300, watch 300–450, must-review >450; function cue 40–100; ratchet |
| `docs/code-rewrite-p0.md` | Frozen contract (§1) and P0 exit gate |

## 3. Extraction gates (map 16, binding)

A crate is created only if **all** pass; failing one = stay a host module with
§5.2 discipline. Record the scoring in a decision note before moving code.

- **C1** Testable without a webview: `cargo test -p <crate>` headless, no
  `tauri`/`State`/`Channel`/`CodeStore`; inputs `&Path`/plain DTOs.
- **C2** Real second consumer exists or is scheduled (not hypothetical reuse).
- **C3** Dependencies acyclic and downward: host → feature crates → leaf
  crates → std/third-party; no arrow back to host, none sideways.
- **C4** Size/churn justify overhead: ≳400–600 stable lines or churn ≫
  neighbours (`git`+`worktrees` 987, `checks` 736, `changes`+`journal` 577 at
  map-16 measurement pass; `file_finder`/`search`/`state` at 79 fail).
- **C5** Compile benefit measured, not assumed: time host `cargo test` vs
  `-p` lanes cold+incremental before Step 1 (map 16 open question 1 — still
  unmeasured; task RP-A6).

Triggers (any one suffices; "calendar reached P6" alone does not):
**T1** second consumer scheduled (headless harness, CLI, P5 scheduler);
**T2** measured C5 edit–test-loop pain a `-p` lane fixes;
**T3** candidate crosses ~1,000 lines or churn couples to unrelated edits;
**T4** audit demanding isolated fuzz/property tests for `paths`/`journal`.
Feature pressure in frontend phases is explicitly **not** a trigger.

Per-step exit criteria (no exceptions): command names/args unchanged
(`lib.rs` diff = delegation only); journal `VERSION` + `scope_digest`
algorithm unchanged, proven by golden tests carried from host; new crate
tests pass headless; `npm run build`, `cargo test`, `cargo clippy` (WS-L),
`npm run check:sizes`, debug Tauri build green — builds are not proof of live
behaviour (repo standard, stated in every gate report).

Dependency graph (target, map 16 §4): host `src-tauri` → `code-review`,
`code-vcs`, `code-checks` (optional) → `code-core` → `code-search` (existing);
`local-model` (existing, host adapter stays host). No sideways edges between
feature crates; shared types sink to `code-core` or stay host.

## 4. Workstream A — workspace, protocol home, test homes, timings

Verified current state: root `Cargo.toml` exists (members `src-tauri`,
`crates/code-search`, `crates/local-model`, resolver 2 — landed in `8585ba3`
per audit) but repeated `edition`/`rust-version`/`license` have **not** been
lifted; no `src-tauri/tests/` or `crates/*/tests/` dirs exist; no
`src-tauri/src/code/protocol.rs` exists (payload types live in
`state.rs` DTOs + per-module structs, mirrored by hand in TS).

- [ ] **RP-A1 Root workspace lift (eng 01 #1).** Add `[workspace.package]`
  (`edition`, `rust-version = "1.92"`, `license`, `publish = false`) and
  `[workspace.dependencies]` for shared pins (`serde`, `serde_json`,
  `reqwest` features as actually shared); switch the 3 package manifests to
  `workspace = true` inheritance. Separate change from any crate creation
  (map 16 rule b). *Acceptance:* `cargo metadata` shows one workspace, 3
  members; `cargo test --manifest-path src-tauri/Cargo.toml` and both
  standalone crate manifests green; no `Cargo.lock` churn beyond inheritance.
- [ ] **RP-A2 Protocol home inside the host (eng 01 #3) [FRESH, shapes PIN].**
  Create
  `src-tauri/src/code/protocol.rs` fresh as the single declared home of Code
  payload types (`FileEntry`, `ChangeView`, `GitSummary`, `ProjectContext`,
  execution-capabilities payload, search result payloads) — shapes taken only
  from the frozen command contracts (§1), definitions written fresh, old
  per-module definitions deleted as consumers switch;
  `lib.rs` handler list remains the single registry. TS mirror stays in
  `bridge/` (folder 2) — updated in the same change wherever a shape lands.
  *Acceptance:* no payload struct defined twice across `src-tauri/src/code/`
  (grep per type = 1 definition); command shapes byte-identical;
  `bridge/` types compile against the same shapes. `crates/code-protocol`
  extraction is **deferred** until a second Rust consumer (scaling trigger 1,
  eng 01) — recorded D-series item, not built now.
- [ ] **RP-A3 `src-tauri/tests/` home (eng 01 #4, d3) [FRESH tests; pinned
  values PIN].** Create
  `src-tauri/tests/contract.rs` (command-surface + journal golden: `VERSION=1`
  file naming via `scope_digest`, reapplies hand-authored fixture journals) and
  `src-tauri/tests/paths_journal.rs` (fresh fence + CAS-replay integration
  tests written from §1 pins + RP-J principles, scripted fixtures, no live
  models; expected error strings/limits reused only as pinned oracle values).
  *Acceptance:*
  `cargo test` runs them headless; fixtures are hand-authored oracles, never
  auto-regenerated (d3/x3 rule); deleting a fixture fails the suite loudly.
- [ ] **RP-A4 Per-crate `tests/` homes as crates are created.** Each new crate
  (WS-B…WS-E) gets `tests/` beside inline `#[cfg(test)]` (Codex miniature
  pattern, eng 01 #4). No top-level `snapshots/` tree until the replay harness
  in `practices-docs/` consumes it. *Acceptance:* each created crate has
  `tests/` or a recorded reason it needs none; inline tests still pass.
- [ ] **RP-A5 Existing crates audited, not re-created.** `crates/code-search`
  (DONE per audit: canonical containment, budgets) and `crates/local-model`
  (DONE transport) keep manifests via RP-A1 inheritance. Code-search
  behavioural fixes are WS-F/search tasks (proposed flag, cancellation —
  owned with the `search/` folder; Rust half RP-F7). *Acceptance:* both
  crates' existing tests pass unchanged through RP-A1.
- [ ] **RP-A6 C5 timing measurement (map 16 open Q1, gate for WS-B).** Time
  cold + incremental `cargo test` for the host vs `-p redchats-code-search`
  and `-p redchats-local-model`; record in the WS-B decision note, re-time
  after each extraction. *Acceptance:* a dated timing table exists in the
  decision note; "parallel compile will speed us up" is never asserted
  without it.

## 5. Workstream B–E — crate extractions (map-16 order, gate-checked)

### 5.1 Manifests and budgets (all steps)

Budgets (file-size map): Rust files target ≤300 lines, watch 300–450,
**>450 forbidden without a dated baseline entry** in
`scripts/check-file-sizes.mjs`; functions cue at 40–100 (clippy threshold
100, WS-L). Sizes below are map-16 estimates of each responsibility's scale;
the ratchet is the authority at landing time. All files written fresh (§0.5);
old host modules retire at the gate, never move.

#### Step 1 — `crates/code-core` (paths + leaf types only)

Files to create fresh (4):

| File | Responsibility | Budget |
|---|---|---|
| `crates/code-core/Cargo.toml` | `redchats-code-core`, workspace-inherited edition/MSRV/license, `publish=false`; deps: `redchats-code-search` (excluded names), `serde` only if a DTO needs it, `sha2` for `scope_digest` (owned here — RP-B2) | — |
| `crates/code-core/src/lib.rs` | Crate docs stating the closed charter (R2 god-crate guard): paths, leaf DTOs, scope digest — nothing needing `CodeStore`/`Run`/Channel | ≤80 |
| `crates/code-core/src/paths.rs` | `resolve` (relative-only, `Normal`-component walk, excluded-name rejection, symlink-component rejection, depth ≤32, ≤1024 B), `snapshot` (regular file ≤64 KiB, missing→`None`), UTF-8 `text` gate, `atomic_write`/`atomic_write_private` (temp-sibling+`sync_all`+rename, 0o600 private on unix, permissions preserved public), `id`, `scope_digest` with frozen constants/values | ≤300 |
| `crates/code-core/src/dto.rs` | Fresh leaf DTO definitions matching frozen shapes: `FileEntry`, `ChangeView` (serde camelCase). Explicitly **not**: `StagedChange`/`Phase` (Step 2), `CodeState`/`CodeStore` (host), transcript/tool DTOs (live in TS; duplicating manufactures drift — map 16) | ≤200 |

Host seam (same completion): root `Cargo.toml` gains the member;
`src-tauri/Cargo.toml` gains the path dep; old host `paths.rs` retires,
replaced by a fresh minimal adapter (`root_of` wrapper needing host store —
account check stays host-side, fixing C3). Adapter carries no old code
beyond [PIN] strings/limits.

- [ ] **RP-B1 Gate record.** Score C1–C5 + T1–T4 for Step 1 in a decision
  note (`docs/decisions/`, practices folder); do not start writing without
  it. *Acceptance:* note exists with timings from RP-A6; verdict recorded.
- [ ] **RP-B2 Write `paths` + digest fresh [FRESH code; constants/strings
  PIN].** As manifest above; frozen constants
  (`MAX_FILE_BYTES`, `MAX_PATH_BYTES`, `MAX_DEPTH`) and exact error strings
  honoured as pinned values. *Acceptance:* fresh crate tests cover escapes,
  private/dependency paths, symlink, nested traversal, atomic replace
  (audit inventory as acceptance list, tests authored from spec);
  `scope_digest` golden values identical; old host path tests (unmodified)
  still pass against the retired adapter during transition.
- [ ] **RP-B3 Write leaf DTOs fresh.** `FileEntry`/`ChangeView` defined in
  `dto.rs`; old host definitions deleted at gate (`state.rs` store remains,
  `StagedChange` until Step 2). *Acceptance:* TS twins in `bridge/` unchanged
  in shape; serde names pinned by a fresh crate test.
- [ ] **RP-B4 C3 fix.** `root_of` takes `&Path`; account/root consistency
  check stays in the host wrapper. *Acceptance:* `code-core` has no
  `CodeState`/`Run`/`Channel` reference (grep); dependency graph acyclic.
- [ ] **RP-B5 Step exit gate.** Full §3 per-step criteria + crate tests
  headless (`cargo test -p redchats-code-core`, no Tauri build).
  *Acceptance:* gate report lists each criterion pass/fail honestly;
  failure = revert the step, host modules remain the end state.

#### Step 2 — `crates/code-review` (journal + staged-change core)

Files to create fresh (5):

| File | Responsibility | Budget |
|---|---|---|
| `crates/code-review/Cargo.toml` | deps: `code-core`, `serde`, `serde_json` | — |
| `crates/code-review/src/lib.rs` | Docs: durability contract (`VERSION=1`, `MAX_RECORDS=120`) stated; explicit `pub use` surface mirroring today's host surface (R3 leakage guard) | ≤100 |
| `crates/code-review/src/journal.rs` | `Phase`, `EditJournal`, `JournalPath`, lock guard, `reconcile` (Applying/Undoing vs disk → Applied/Proposed/Conflict/drop), save-iff-changed | ≤300 (split `reconcile.rs` if >300 — record choice) |
| `crates/code-review/src/changes.rs` | Fresh non-command core: stage→apply→undo transactions over `&Path` + journal handle; revision→phase→snapshot-equality CAS checked twice [PRINCIPLE: checked identity = mutated identity, ref 17] (before persisting `Applying`, again after) | ≤300 |
| `crates/code-review/src/proposal.rs` | Pure proposal logic: `matches_disk`, chaining onto pending `after`, checked `revision` bump, exactly-one-match | ≤250 |

Host gains fresh command adapters for the five frozen commands
(`code_stage_document`, `code_changes`, `code_review`, `code_undo`,
`code_forget_edit`) over `State<CodeStore>` delegating to the crate; old
host `journal.rs`/`changes.rs`/`proposal.rs` retire at the gate.

- [ ] **RP-C1 Gate record** (as RP-B1, incl. R1 journal-drift warning: freeze
  `VERSION` + `scope_digest` before Step 2; golden fixture journals from
  RP-A3 must pass against the crate before the host switches).
  *Acceptance:* golden journals produced by the host open identically in the
  crate (test); no format byte changes.
- [ ] **RP-C2 Write journal fresh as one sealed unit** (`Phase`,
  `StagedChange`, `EditJournal`, `JournalPath`, transaction type)
  [FRESH; format VERSION=1/files PIN].
  *Acceptance:* format/phase/conflict tests written first in the new crate
  pass headless; fresh replay tests (stage→apply→undo, stale-proposal
  rejection leaves external edit untouched — audit cases as acceptance
  list) pass; unmodified old host replay tests still pass during transition.
- [ ] **RP-C3 Write changes core fresh; adapters written fresh host-side.**
  Core takes `&Path` + journal handle (no `State`). *Acceptance:* `lib.rs`
  commands delegate to the crate with names/args/schemas unchanged; no old
  code copied into either side.
- [ ] **RP-C4 Residual-race honesty.** Equality is plaintext-snapshot, not
  hash; check→rename window vs external writers remains (audit). No change
  claimed here beyond preserving double-check; any hash-CAS upgrade is a
  separate decision (ref 17 item 4 — see RP-J3). *Acceptance:* crate docs
  state the residual race verbatim in substance.
- [ ] **RP-C5 `reconcile` Conflict + version-mismatch direct tests** (audit
  gap: reached only indirectly today). *Acceptance:* unit tests cover
  Conflict reachability, record removal on completed undo, and
  version-mismatch rejection — each named in `cargo test -p` output.

#### Step 3 — `crates/code-vcs` (git core, largest, least urgent)

Files to create fresh (6): `Cargo.toml` (deps `code-core`, `serde`,
`reqwest` for `Url`), `src/lib.rs` (≤100, explicit surface),
`src/git.rs` (fresh pure parsers: numstat/porcelain incl. rename +
special-char verbatim/reject rules; fresh tests covering the audit's 9 git
cases as acceptance list; ≤300),
`src/github.rs` (fresh pure parsing; ≤200),
`src/pull_request.rs` (fresh context prep; ≤300, split if needed),
`src/worktrees.rs` (fresh repository + managed-worktree core over a small
git-runner trait so parsing is testable without a repo; ≤300).
Pre-step (host, before any crate work):

- [ ] **RP-D1 Fresh `git_summary` design rule (clippy, WS-L detail).**
  The audit's sole host warning — old `git_summary` at 110/100 lines
  (`src-tauri/src/code/git.rs:157`) — is evidence for the principle "no
  function >100 lines in new code", **not** a file to split/port. Any fresh
  git-summary implementation (host today, `code-vcs` later) is authored as
  ≤100-line helpers (worktree probe / status assembly / count assembly).
  *Acceptance:* `cargo clippy … -W clippy::too_many_lines` reports 0 for
  the fresh implementation; fresh git tests pass. Applies **whether or not**
  Step 3 fires.
- [ ] **RP-D2 Gate record.** Step 3 only if Step 2 proved the pattern pays
  (map 16); weak C2 noted honestly. *Acceptance:* decision note cites RP-C5
  gate results + timing re-measure (RP-A6 method).
- [ ] **RP-D3 Write parsers fresh first, runner trait second.** Pure parsing
  written and tested headless before any command-execution code; git
  execution behind the trait. *Acceptance:* `cargo test -p redchats-code-vcs`
  passes with no repo and no Tauri; fresh host adapters delegate to the
  crate with zero command renames.
- [ ] **RP-D4 Six adapters written fresh host-side** (`code_git_status`,
  `code_git_action`, `code_pull_request_context`, `code_open_pull_request`,
  `code_worktrees`, `code_switch_worktree` — names/shapes [PIN]).
  *Acceptance:* zero command renames; old host `git/`+`worktrees/` retire
  at the gate.
- [ ] **RP-D5 Stop-after-Step-2 is complete.** If RP-D2 verdict is no, record
  it and close Step 3 deferred; old host modules remain untouched by this
  folder (frontend folders do not depend on the crate). *Acceptance:*
  decision note recorded; no half-written crate left in tree.

#### Step 4 (optional, trigger-gated) — `crates/code-checks`

Only if P4-equivalent churn centres on checks, or a macOS/Windows port is
scheduled (map 16 Step 4 preconditions; R4: creating the crate before a port
cements Linux as public API). Files to write fresh (8): `Cargo.toml`,
`src/lib.rs`, `src/mod.rs` (fresh orchestration over a sink trait designed
from ref-17/eng-03 principles — output streaming is a trait, Tauri `Channel`
adaptation lives in a fresh host adapter), `src/sandbox.rs` (fresh bwrap
runner, linux-cfg; flags are eng-03 principle implementations, not copies),
`src/snapshot.rs` (fresh fd-anchored copier), `src/catalog.rs` (fresh
catalog; ownership decided in gate note so `local_model/definitions` keeps
working), `src/programs.rs`, `src/output.rs` (over the sink trait).

- [ ] **RP-E1 Gate record** incl. R4 platform-shape assessment and sink-trait
  design. *Acceptance:* note records trigger fired (T1–T4) or verdict
  deferred; no crate written without it.
- [ ] **RP-E2 Write fresh with sink trait.** *Acceptance:* crate tests
  headless; fresh adapters preserve frozen command behaviour (capabilities
  payload shape except WS-I2 additions — RP-I1 is itself the fresh-design
  task); old host `checks/` retires at the gate.

#### Explicitly not created (closure tasks)

- [ ] **RP-E3 `code-runtime` rejection recorded.** No crate combining
  tickets+dispatch+checks (map 16 §4, R5). Policy *types* (`policy.rs`, 69
  lines) may be defined fresh in `code-core` **only** as part of Step 1's gate scoring
  if a second consumer needs them; dispatch (`tools.rs` 154 + `execution`
  238) stays host modules. Revisit only with a `Tool` trait seam **and** C2.
  *Acceptance:* decision note `docs/decisions/…code-runtime-rejected.md`
  exists; no `crates/code-runtime/` directory created by this folder.
- [ ] **RP-E4 `agent-client` rejection recorded.** Ollama half shipped as
  `crates/local-model` (508 lines at map-16 measurement); account half is
  TS `transport.ts` (`POST /api/agent/turn`) over Rust `src-tauri/src/api/`
  proxy — a Rust crate today duplicates the TS client, no second consumer.
  Revisit only when a non-Tauri host is scheduled (C2), boundary drawn
  around `src/api`, not `src/code` (map 16 open Q4: account stack needs its
  own inventory first). *Acceptance:* decision note recorded; zero files.
- [ ] **RP-E5 No protocol/app-server crates** (map 16 non-goals): one
  in-process channel behind the `"main"` guard; no JSON-RPC app-server, no
  publishing/versioning ceremony beyond RP-A1/RP-A6 measurements.
  *Acceptance:* no such crates added; `lib.rs` registration unchanged in
  shape.
- [ ] **RP-E6 Non-Code host modules never extracted** (`api`/cookies,
  `terminal`, `preview`, `browser` stay host; cookies Rust-only is a
  security property, ref 18/map 16). *Acceptance:* `crates/` contains only
  sanctioned crates (§5 graph); grep `crates/` for cookie/store code = none.

### 5.2 Seam discipline for everything that stays host (map 16, pre-P6 rules)

Applies to all host-module work in WS-F…WS-M and to frontend phases until/unless
extractions land. Each rule has a check:

1. New logic takes `&Path`/values; `State`/`AppHandle`/`Channel` only in the
   command fn. *Check:* review diff; new pure functions compile in tests
   without constructing host state.
2. New DTOs are serde structs `rename_all = "camelCase"`; TS twin updated in
   the same change. *Check:* `bridge/` diff in same PR.
3. Persistence via `paths` helpers only; journal `VERSION` unchanged without
   written migration. *Check:* grep new persistence call sites.
4. In-module `#[cfg(test)]` test in the same change (fix the scarce baseline
   alongside WS-M). *Check:* every WS-F…WS-M task names its test.
5. No new cross-module cycle edges (today's `tools↔execution` is the warning).
   *Check:* `cargo check` module graph review; new `use` edges downward only.

Stay-host modules (map 16 graph): `files` (278), `context` (140), `projects`
(123), `search` (79), `file_finder` (79), `tools` (154), `execution` dispatch
(238), `local_model` adapter (246), state-store remainder.

- [ ] **RP-F1 Audit stay-host list against §5.2** as each module is next
  touched by WS-G…WS-M; record violations found. *Acceptance:* a dated note
  in the folder gate report; violations fixed in-module (no crate created
  as a shortcut).

## 6. Workstream G — agent-loop rules 1–10 as tasks (eng 04 + ref 01)

Rust-owned parts execute here; TS-owned parts are listed with their owning
folder (`session/`) so the rule is never untraced. Contracts frozen (§1):
commands `code_begin_run`, `code_prepare_tool`, `code_execute_tool`,
`code_end_run`, `code_project_context` unchanged.

- [ ] **RP-G1 (Rule 1 — name the stop reason).** Rust: ensure budget-exhausted
  (`CALL_LIMIT`) vs stopped vs error remain distinguishable in existing error
  strings returned to TS. *Acceptance:* host tests pin each string; TS
  `session/` surfaces budget-exhausted as Continue-able, user-stop silent,
  model-error via `onError` (session folder acceptance).
- [ ] **RP-G2 (Rule 2 — cancellation wins).** Rust: `code_end_run` sets
  stopped + clears pending; an in-flight execute settles as cancelled, never
  executes after stop. TS check-after-every-await invariant is session-
  folder's. *Acceptance:* host test: stop during pending → execute refused;
  stop during executing → deferred clear, no late attach (audit: already
  true — pin it).
- [ ] **RP-G3 (Rule 3 — steering step-boundary only).** Rust: no mid-batch
  draining exists to add; ticket batch stays sequential per run (parallel
  reads are WS/eng-09 Phase 1, grapated in RP-H7). *Acceptance:* no code
  path consumes queued input between tool calls in a batch.
- [ ] **RP-G4 (Rule 4 — two caps, one story).** Rust: `CALL_LIMIT = 320`
  dedupe-by-id is replay protection, **not** loop detection (eng 04); error
  string must not conflate duplicate-id with repeated-args. Optional future
  doom-loop guard = repeated-(name,args) count at `code_prepare_tool`
  feeding the existing error return — **deferred** until a product decision
  (recorded; new command forbidden). *Acceptance:* current strings pinned by
  test; deferral recorded in gate report.
- [ ] **RP-G5 (Rule 5 — settled before release).** Rust half: defer clearing
  `active_run` while `executing` (`code_end_run` + execute finally) stays
  load-bearing; TS `send()` finally re-awaiting `endRun` is session-folder's
  half — neither half simplified alone. *Acceptance:* host test covers
  end-while-executing ordering; review checklist item added to PR template
  note in practices folder.
- [ ] **RP-G6 (Rule 6 — two-layer admission).** Rust: `active_run.is_some()`
  rejection ("Wait for the current coding run to stop.") + ticket-match
  revalidation on execute stay; do not weaken to bare run-key check (ref 01
  admission revalidation). *Acceptance:* host tests: second `begin_run`
  refused app-wide; execute with mismatched ticket refused.
- [ ] **RP-G7 (Rule 7 — auxiliary work shares the slot).** Rust: any future
  background job (ref 08 job records) runs inside the current run's ticket
  discipline or is refused while busy; no second budget/lifecycle pair.
  *Acceptance:* design constraint recorded; applies when/if tasks-folder job
  records land (deferred item D-08 in PLAN traceability).
- [ ] **RP-G8 (Rule 8 — synthetic results, existing marker).** Rust: unknown/
  not-started outcomes stated honestly in results returned to TS (ref 01/07:
  DeepSeek `TOOL_NOT_STARTED`/`TOOL_OUTCOME_UNKNOWN` analogue) without new
  marker strings in transcripts. *Acceptance:* cancelled-before-dispatch
  tool returns the existing settle marker path; no new user-visible string
  invented in Rust.
- [ ] **RP-G9 (Rule 9 — telemetry from persisted facts).** Rust: tool results
  keep carrying `permissions`/trace fields TS derives UI from; no live-only
  counters added in Rust. *Acceptance:* result DTO shape unchanged (or
  additive-only with bridge twin, §5.2 rule 2).
- [ ] **RP-G10 (Rule 10 — retry honesty).** Rust: **no** silent request
  retries, backoff, or tool escalation added in this folder. Any future retry
  requires the full Codex/DeepSeek apparatus (closed eligibility list,
  capped count, cancellation-wins wait, terminal-outcome bypass) as its own
  decision (eng 04). Tool-layer semantics stay: failure = failed result,
  model decides next round. *Acceptance:* diff contains no retry loop;
  deferral recorded.
- [ ] **RP-G11 (ref 01 — delivery-phase/priority data, Rust half).** If the
  session folder adds a task-level delivery-phase field via the existing
  task-record path (no new IndexedDB key), Rust needs no change; if Rust
  ever mints run-scoped phase state it must fold into the existing run
  ticket, never a new store. *Acceptance:* no new Rust persistence format
  introduced by this folder for steering.
- [ ] **RP-G12 (ref 01 — compaction boundaries, Rust half).** `code_project_context`
  instruction discovery (12,288 B budget) stays a separate, bounded read;
  checkpoint/synthesis triggers remain TS-side (session folder). Rust must
  not consume pending follow-ups during context fetch. *Acceptance:* context
  command signature/behaviour unchanged; budget constants pinned by test.

## 7. Workstream H — approvals, permissions, presets (ref 04 + ref 17)

- [ ] **RP-H1 Preset table, one Rust source (ref 17 #1).** Expose
  `AgentMode`×`Permissions` as one Rust preset table in
  `src-tauri/src/code/execution/policy.rs` (Ask/Plan read-only gates,
  `stage_edits`/`run_checks` toggles, Directory never granted); `custom`
  derived for display only, never stored. UI text, narration, enforcement
  share it. *Acceptance:* existing 9 policy tests (audit: mode×kind matrix,
  directory prompts with both toggles on, grant sets, lowercase serde,
  `begin_run` defaults) pass, plus table-completeness test (every
  mode×kind×toggle cell decided).
- [ ] **RP-H2 `code_prepare_tool` sole grant boundary (ref 04 #1).** Keep
  `needs_approval && Decision::Automatic` refusal; human checkpoint never
  satisfiable by automatic decision or another call's grant. Scope metadata
  on `Permissions` only if task- vs run-scoped grants diverge (decision
  recorded then). *Acceptance:* host tests pin refusal paths (audit
  inventory) + new scope tests if metadata added.
- [ ] **RP-H3 Key-scoped `Always` (ref 17 #2).** Replace per-`ToolKind`
  whole-kind grant with `ApprovalCacheKey`-shaped entries: kind + canonical
  relative path (edits); catalog-resolved program + args prefix (checks).
  Strictly narrower; `Decision`/ticket flow and command shapes unchanged.
  *Acceptance:* tests: grant for `a.rs` does not auto-approve `b.rs`;
  program-prefix grant does not cover different argv; decline reason still
  returned verbatim to model.
- [ ] **RP-H4 Fail-closed everywhere (ref 04/17).** Missing answerer/timeout/
  rogue decision ⇒ deny; Guardian-style automatic review does not exist here
  and must not be implied. Bounded waiting: `code_end_run` clearing pending
  is the cancellation seam (OpenCode unbounded receive is the anti-pattern).
  *Acceptance:* tests for stop-during-pending (RP-G2) + malformed decision
  rejection; no unbounded wait introduced.
- [ ] **RP-H5 Recovery re-asks, never auto-approves (ref 04 #4).** Rust half:
  a consumed ticket can never be reused after recovery; `run_project_command`
  shape validation stays. TS `approvalRecovery` checks are session-folder's.
  *Acceptance:* host test: second execute on consumed ticket refused.
- [ ] **RP-H6 Capability ≠ consent (ref 04 #3, ref 17 #5).** Execution
  capabilities payload reports facts only; never grants. WS-I2 extends it
  with enforcement fields — still no consent semantics.
  *Acceptance:* payload test asserts no grant field exists; bridge twin
  (`types-execution.ts`) updated in same change.
- [ ] **RP-H7 Parallel-reads admission gate (eng 09 Phase 1, Rust half).**
  ONLY if the session folder schedules parallel reads: `pending` becomes a
  bounded ticket-keyed map (cap e.g. 4), overlap allowed iff `ToolKind` is
  exactly `Read`; Edit/Check are barriers; checks stay exclusive. This is
  **gated**: no product decision in the maps mandates it now — task executes
  only when scheduled, else recorded deferred. *Acceptance (when run):*
  barrier tests (no read admitted during write/check in flight; cancelled
  unstarted settle synthetically; results commit in ticket order).
- [ ] **RP-H8 Deferred approval extensions (explicit).** Turn-enclosed
  asked/decided audit pair (ref 04 #6), per-host network approvals
  (ref 17), execpolicy `prefix_rule` engine beyond the fixed catalog
  (ref 17 #6 partial — catalog path-pinning exists via `programs.rs`
  `SYSTEM_PATHS`), and per-call grant intersection (ref 17 #7) are
  **deferred**: each needs a product/backend decision (audit pair needs
  storage decision; network approvals need a network-granting feature that
  does not exist). Recorded in §10; none built speculatively.
  *Acceptance:* deferrals named in gate report with unblock condition.

## 8. Workstream I — sandbox matrix, enforcement, platform (eng 03 + ref 17 + audit NOT-DONE)

Verified baseline (audit): Linux bwrap DONE (functional probe,
`--unshare-all`, cap-drop ALL, RO binds, 256 MiB tmpfs, fixed PATH);
off-Linux `Capabilities::default()` + hard error. macOS Seatbelt NOT DONE;
Windows runner NOT DONE; structured enforcement reporting NOT DONE; PTY
hardening NOT DONE; Windows fence specifics NOT DONE; clipboard off-Linux
NOT DONE (returns empty).

### Phase 1 — naming/probing (unconditional, Linux-first)

- [ ] **RP-I1 Enforcement reporting replaces boolean capabilities.**
  `code_execution_capabilities` payload gains `enforcement:
  full|partial|unavailable` + `backend` name + reason, per OS/probe
  (eng 03 Phase 1; ref 17 #5). Linux+bwrap probed ⇒ `full`/`bwrap`;
  available-but-no-tools distinguished from unavailable (today's empty lists
  conflate them — audit). TS twin `bridge/types-execution.ts` updated same
  change (also remove/emit the phantom optional `directoryCreation` the
  audit found declared-but-never-emitted — emit honestly or delete the
  field, recorded). *Acceptance:* payload tests per branch (linux-probed,
  linux-unprobed, non-linux); UI fallbacks (`noExecution`) unchanged in
  behaviour; no OS claims isolation it does not have.
- [ ] **RP-I2 Functional probes only.** macOS: `sandbox-exec` probe reported
  `unavailable-by-policy` until RP-I5 lands (never claim Seatbelt before it
  runs); Windows: `unavailable` (RP-I6). Linux probe stays a real
  `bwrap -- /usr/bin/true` within 3 s. *Acceptance:* probe functions are
  execution tests, not path-existence checks (audit pattern preserved).
- [ ] **RP-I3 Denial classification (`checks/denial.rs`, new).** Per-backend
  signature tables + runner-failure rules (eng 03 cross-cutting; ref 17):
  classify *runner never ran* before *confinement denied*; raw OS errors
  mapped to typed reasons with bounded snippet. Backends: bwrap
  (`read-only file system`), Seatbelt (`operation not permitted`, when
  RP-I5 exists), Windows (`Access is denied`, when a runner exists).
  *Acceptance:* unit tests per signature + never-ran precedence; exit-code
  heuristics documented as heuristic (Codex `denial.rs` honesty).
- [ ] **RP-I4 Linux fail-closed preserved.** No runner ⇒ no checks/commands;
  net-deny (`--unshare-net`, cleared env) unchanged. *Acceptance:*
  capabilities-off-Linux/bwrap-absent tests assert empty tool lists +
  hard-error strings unchanged.

### Phase 2 — macOS Seatbelt (code unconditional; verification BLOCKED §9)

- [ ] **RP-I5 Seatbelt runner (`checks/seatbelt.rs`, new, `cfg(target_os =
  "macos")`).** Mirror Linux `Invocation{writable}`: read-only = deny-write
  + scratch under canonical temp; writable = allow-write snapshot root +
  canonical `tmpdir()` only. Hard-code `/usr/bin/sandbox-exec` (never PATH);
  SBPL generated from the **same** `writableRoots` derivation as the
  in-process fence (grants cannot drift); native-realpath every grant
  (`/tmp`→`/private/tmp`); tools pinned absolute incl. both Homebrew
  prefixes. Snapshot copier non-`/proc` variant (`openat` dirfds or
  resolve+`symlink_metadata` per entry with re-canonicalisation, closing
  the ref-17 race). Isolate the profile generator (Seatbelt deprecated —
  successor must slot in; risk stated in code docs, eng 03 open Q4).
  *Acceptance (Linux-host):* `cfg` compiles via cross-check where possible;
  SBPL generation unit-tested as pure function; live macOS verification is
  **Blocker B-MAC** (§9) — folder does not claim it.

### Phase 3 — Windows (fence now; runner BLOCKED on decision, §9)

- [ ] **RP-I6 Windows fence fixes (independent of runner, do now).** In
  `paths` (and `code-core` if Step 1 has landed — same task, one home):
  reserved names (`CON/PRN/AUX/NUL/COM1–9/LPT1–9` incl. extensions),
  trailing dot/space rejection, case-folded duplicate detection, `\\?\`
  normalisation, banned chars `<>:"/\|?*`; sharing-violation retry around
  rename in `atomic_write` (Windows mode copy ≈ read-only bit; Rust
  `fs::rename` vs `MoveFileEx(WRITE_THROUGH)` behaviour is eng-03 open Q2 —
  empirical test on Windows is Blocker B-WIN). *Acceptance (Linux-host):*
  pure-function unit tests for every rule above (`CON.txt`, `aux.rs`,
  trailing-dot, case-variant pairs all rejected — audit's counterexamples);
  POSIX behaviour unchanged (host suite green).
- [ ] **RP-I7 Windows runner — decision task, not a build task.** Options
  recorded: restricted-token+ACL advertised `partial` (Everyone caveat,
  NTFS hard-link aliasing — DeepSeek honesty) + Job Objects (kill-on-close)
  vs MXC (probe-and-upgrade only; symbols lie on transitional builds) vs
  elevated helper (Codex model — **rejected for unsigned**, heavy even
  signed). Exit 127 + `windows-acl-run:` stderr contract if restricted-
  token chosen. *Acceptance:* decision note in `docs/decisions/` with the
  chosen option or explicit continued-`unavailable`; `checks/windows_acl.rs`
  is created **only** on a "build" verdict (conditional file, §11). Until
  then Windows honestly reports `unavailable` (RP-I1) and terminal is never
  described as confined.
- [ ] **RP-I8 Prefix-rule catalog stays path-pinned (ref 17 #6 partial).**
  Check programs resolve only under canonical system prefixes
  (`programs.rs` DONE Linux); Windows `PATHEXT` shims (`.bat/.cmd` cwd-
  shadowing hazard) must be designed in RP-I7's note before any Windows
  catalog exists. *Acceptance:* no first-token allowlists introduced;
  `PATHEXT` handling explicitly addressed in the RP-I7 note.

### PTY / shell / clipboard / paths platform tasks (audit NOT-DONE)

- [ ] **RP-I9 PTY hardening (eng 03 + eng 11 Rust half).** Selectable
  PowerShell (`pwsh`→`powershell.exe`→`cmd /D` floor) keeping a predictable
  default; `PATHEXT` resolution where argv resolution needs it; macOS GUI
  `PATH` augmentation (both Homebrew prefixes when absent, documented,
  never rewrite rc files); Windows close-kill beyond `ChildKiller::kill`
  addressed or honestly recorded as orphan-risk (ConPTY, no group kill).
  ConPTY smoke (spawn cmd, echo, resize, kill; exit via `wait()`, no
  orphans) is Blocker B-WIN verification. *Acceptance (Linux-host):*
  resolution/selection pure functions unit-tested; shell-profile logging
  (path only) present; no rc-file writes anywhere (grep).
- [ ] **RP-I10 Clipboard files off Linux (audit NOT DONE).** `clipboard.rs`
  returns empty off Linux today; implement macOS/Windows file-paste sources
  behind the existing seam, or record a platform-blocked deferral with the
  exact missing OS API. TS consumer is multimodal/bridge (`clipboardFiles`
  seam) — Rust half here. *Acceptance:* per-OS source compiles under its
  `cfg`; Linux behaviour unchanged; live off-Linux paste verification under
  B-MAC/B-WIN.
- [ ] **RP-I11 CRLF discipline.** Preserve proposal bytes/endings exactly;
  CRLF normalisation only for comparison/digest, never wholesale rewrite
  (eng 03). *Acceptance:* 1-line-proposal-on-CRLF-file test in journal
  suite (RP-C2/RP-A3 fixtures).
- [ ] **RP-I12 Signing/notarisation — blocker, not a task.** macOS
  (Developer enrolment, `APPLE_CERTIFICATE`/`APPLE_SIGNING_IDENTITY`,
  notarise+staple) and Windows (OV/Azure Artifact Signing, WebView2 embed
  decision simultaneous) need paid credentials + macOS CI secrets.
  Release-engineering steps are enumerated in eng 03; execution is
  **Blocker B-SIGN** (§9). Until then: `docs/releases.md` warnings stay;
  test first-launch on clean VMs when hardware exists.
  *Acceptance:* no signing secrets added by this folder; blocker text in
  §9 is the deliverable.
- [ ] **RP-I13 CI matrix additions (practices-enforced, Rust-tested).**
  Per-OS verify workflow (`cargo test`/`clippy` per OS — today Win/Mac
  `cfg` branches compile only at release time); per-OS smoke legs (Linux
  bwrap probe + fixture check; macOS Seatbelt probe when RP-I5 verified;
  Windows binary/WebView2 init); fold `windows-preview.yml` into main
  matrix as manual leg; per-(os,target) Cargo cache; post-signing verify
  gating (secrets only in publish jobs). Native runners only — every `cfg`
  branch compiled by its named OS. *Acceptance:* workflow file(s) exist;
  Rust side supplies the probe/fixture commands they call (RP-I2/RP-A3).
  Workflow ownership: `practices-docs/` folder; listed here because the
  commands are this folder's.

## 9. Blockers for this folder (never hidden inside tasks)

- **B-MAC — macOS verification.** No Mac hardware/CI-run evidence in this
  environment: Seatbelt runner (RP-I5), GUI-PATH (RP-I9), APFS case/clipboard
  (RP-I6/I10) are code-complete at best, **unverified** until run on macOS.
- **B-WIN — Windows verification + runner decision.** RP-I7 decision needed
  (user/product, possibly paid signing interaction); `fs::rename` semantics,
  ConPTY orphans, MXC availability all need representative Windows machines.
- **B-SIGN — signing/notarisation credentials** (Apple Developer paid
  enrolment; Windows OV/Azure). Blocks first-launch-friction removal only;
  blocks no code task.
- **B-PLAN — backend Plan mode** (`POST /api/agent/turn` rejects client
  system prompts, redesign §7/ref 12): does not block any Rust task here
  (mode guidance stays transcript-tail, session folder), but blocks "real"
  Plan artifacts needing server cooperation. Owned in PLAN §2.
- **B-LIVE — live account turn authorisation:** any live model/OAuth/Work
  exercise needs explicit user authorisation and a configured backend
  (repo agreement). No task here requires it; replay fixtures are keyless.

## 10. Workstream J — canonicalisation & CAS (ref 17 #3/#4 + audit split verdict)

Audit verdict restated: host `paths::resolve` does **not** canonicalise
(lexical + symlink walk; check-then-open TOCTOU); `code-search` **does**
canonicalise both sides; project selection canonicalises root. Journal CAS
(revision+phase+snapshot equality, double-check, reconcile) DONE with stated
residual race.

- [ ] **RP-J1 Unified canonical host `resolve`.** Canonicalise root once per
  operation set, require canonical target inside canonical root (code-search
  pattern), keep every existing lexical rejection (empty/>1024 B/absolute/
  `..`/`.`/depth>32/excluded/symlink-component) on top — canonicalisation
  **adds** a fence, never replaces one. macOS: `/tmp`→`/private/tmp`
  equivalence; APFS case-folded duplicate comparison; Windows items in RP-I6.
  *Acceptance:* audit counterexamples rejected (`CON.txt` on Windows rules,
  trailing-dot, case-variant duplicate on APFS/NTFS semantics as pure
  functions); existing host tests green; TOCTOU window explicitly narrowed
  (re-canonicalise at mutation, RP-J2) and any remainder stated in crate docs.
- [ ] **RP-J2 Re-canonicalise at mutation (checkedTarget, ref 17 #3).**
  Immediately before `snapshot`/`write_bytes`, re-resolve and mutate the
  fresh checked path so checked identity = mutated identity; snapshot
  copier keeps `O_NOFOLLOW` fd anchors (stronger than resolve — preserved).
  *Acceptance:* symlink-swap-between-check-and-write test (swap component
  after first resolve) fails closed; no existing rejection relaxed.
- [ ] **RP-J3 Digest-CAS honesty (ref 17 #4).** Today CAS is plaintext
  snapshot equality over `before`/`after` (audit) — that **is** the digest-
  equivalent check for ≤64 KiB files and it stays. `scope_digest` is a
  *naming* digest (account+root), not content CAS — docs must not conflate
  them. A content-hash upgrade is deferred (no measured need; would touch
  journal-adjacent staging). *Acceptance:* `paths`/`journal` docs state
  both facts; RP-C4 residual-race note consistent.
- [ ] **RP-J4 Duplicated-file hazard tests.** Case-variant proposals
  (`Foo.rs` vs `foo.rs`) and 8.3-alias/NTFS-junction shapes rejected or
  normalised per RP-I6/J1 rules as pure tests on Linux host.
  *Acceptance:* named tests exist; live NTFS/APFS proof remains B-WIN/B-MAC.

## 11. Workstream K — dependencies (eng 02, occasion-gated)

Sequencing rule (eng 02): re-check the verdict table, adopt **exactly one**
row per change with `cargo tree` evidence (promotion vs addition), a
licence/MSRV line, and stated cfg placement.

- [ ] **RP-K1 Promote `url` 2.5.9** at the next URL-import change (manifest-
  only; today `reqwest::Url` re-export). *Acceptance:* `cargo tree` shows
  direct edge; preview/browser/github URL behaviour tests green.
- [ ] **RP-K2 Widen `tempfile` cfg** beyond linux-only before first win/mac
  checks build (snapshot code needs it). *Acceptance:* `cargo check` for
  the relevant targets compiles the snapshot path off-Linux (or cfg-gated
  stub recorded with reason).
- [ ] **RP-K3 Promote `globset`/`memchr`** only inside a change that adds
  user globs / a raw-byte scanner. Until then: no-op (recorded).
  *Acceptance:* promotion PR names its occasion feature.
- [ ] **RP-K4 Lockfile dedupe debt:** base64 at two majors (0.22 direct +
  0.23.1 via reqwest), schemars at three — attempt `cargo tree -d` at next
  lockfile touch; dedupe before either becomes direct. *Acceptance:*
  `cargo tree -d` output recorded; dedupe landed or infeasibility recorded
  with pinning parent named.
- [ ] **RP-K5 Occasion-gated additions (each its own future задача/task):**
  `similar` (first in-memory proposal diff without git tree; start on
  Codex-proven 2.x behaviour, test-pinned) → review folder occasion;
  `notify` (external-change refresh; coalescing/ref-counting layer designed
  first, not raw `RecommendedWatcher`) → files folder occasion;
  `regex` (designed regex search mode with pattern limits/timeouts) →
  search folder; `tree-sitter`+exactly-pinned grammar (structural patch
  parsing only) → apply-path occasion; `schemars` 1.x (Rust generates tool
  schemas; address ×3 debt first) → bridge occasion; `tracing`+subscriber
  (observability slice, bounded/redacting sink, **no otel exporter**) →
  errors-observability folder; `rusqlite`-first vs `sqlx` (Rust-side storage
  design must be approved first; sqlx 0.9.1 needs Rust 1.94 > MSRV 1.92 —
  adopting sqlx requires an explicit MSRV decision, bundled-SQLite pin
  discipline) → storage decision; `thiserror`/`anyhow` (new crates only, no
  retrofit of `Result<T,String>` Tauri-boundary contract), `uuid`/`chrono`
  (when Rust mints ids/times) → crate-creation tasks; `windows-sys`
  (named `cfg(windows)` feature only, minimal features — Job Objects if
  RP-I7 chooses restricted-token) → RP-I7 occasion.
  *Acceptance:* each adoption lands as exactly one row of eng-02's table
  with its occasion named; until its occasion ships, the crate is absent
  (grep manifests = proof).
- [ ] **RP-K6 Never list encoded.** `syntect` (JS highlight.js does it),
  `rayon` (tokio/`ignore` threads; zero Codex uses), `jsonschema` (serde +
  backend), direct `walkdir`/`glob` (superseded by `ignore`/`globset`),
  `nucleo` (MPL-2.0 — conscious-choice required if ever proposed).
  *Acceptance:* manifests contain none of these; PR template note in
  practices folder cites this task.
- [ ] **RP-K7 Keep-list frozen.** tauri, reqwest-rustls, tokio (current
  features), serde(_json), base64, sha2, futures-util, httpdate, rfd,
  portable-pty, `libc` cfg(unix), `ignore` (code-search), `tempfile` —
  complete today (eng 02). Additions only via RP-K5.
  *Acceptance:* direct-dep diff = zero except RP-K1…K5 rows.

## 12. Workstream L — clippy & file sizes (audit + file-size map)

Verified (audit): root `clippy.toml` DONE (`too-many-lines-threshold = 100`,
`cognitive-complexity-threshold = 25`; placement proven by sentinel probes —
single root file, nearest-ancestor-wins, cwd-independent). At adopted
thresholds: host `too_many_lines` = **1** (`git_summary` 110/100, RP-D1);
cognitive complexity = 0 everywhere. Ratchet `scripts/check-file-sizes.mjs`
DONE (audit snapshot showed one TSX breach; current tree re-verified at
PLAN writing — baselines in the script carry dated reasons).

- [ ] **RP-L1 Enable the lints.** Add `[lints.clippy] too_many_lines = "warn"`
  (and pilot `cognitive_complexity = "warn"` only after RP-D1 lands, per
  file-size map step 2 order) to the workspace/package manifests (via
  RP-A1 inheritance where possible). Audit deliberately did **not** enable
  these — this is the separate decision it deferred. *Acceptance:*
  `cargo clippy --manifest-path src-tauri/Cargo.toml -- -D warnings` green
  (or `-W` clean with the exact agreed flag recorded); exceptions only via
  `#[expect(clippy::too_many_lines, reason = "…")]` with dated reason.
- [ ] **RP-L2 `git_summary` split** = RP-D1 (executed in WS-D pre-step;
  duplicated here only as the clippy gate's dependency).
  *Acceptance:* as RP-D1; clippy count for `too_many_lines` = 0 at
  threshold 100 without suppressions added for this function.
- [ ] **RP-L3 No per-crate `clippy.toml` copies.** Root file only (audit
  conclusion: copies shadow and drift; `src-tauri/`-only copy misses
  crates). *Acceptance:* `find . -name clippy.toml` = exactly 1 (root),
  excluding target dirs.
- [ ] **RP-L4 Size budget enforcement for new Rust.** Ratchet covers
  `crates/*/src/**/*.rs` + `src-tauri/src/code/**/*.rs`; new files enter
  with no baseline. Terminal/preview/api Rust files — extend ratchet glob
  or record why they stay out. *Acceptance:* `npm run check:sizes` green;
  a >450-line new Rust file fails it.
- [ ] **RP-L5 Function-size cue in review.** New functions >100 lines need
  split or recorded reason (clippy threshold); 40–100 cue = author
  justifies staying whole. *Acceptance:* PR checklist (practices folder)
  carries the line; RP-D1 is the worked example.

## 13. Workstream M — Rust tests (audit gaps, all NOT-DONE rows)

Baseline (audit, recount before citing): 39 test functions at audit snapshot
(38 host + 1 code-search, 0 local-model) incl. concurrent additions; paths/
journal-replay/policy(9)/git(9)/api(9)/cookies(3)/browser(2)/search(1)
covered. A simple `#[test]` grep at PLAN-writing time differs — the gate
report for this workstream must recount by `cargo test` output, not grep.

- [ ] **RP-M1 Sandbox/snapshot/programs tests.** Bubblewrap probe, snapshot
  copy (fd anchors, symlink rejection), program resolution
  (`SYSTEM_PATHS` prefixes), `run_snapshot` capability probing — none tested
  today (live runs only). *Acceptance:* Linux tests exercise probe +
  snapshot + refusal paths headlessly where the host permits; off-Linux
  `cfg` keeps the suite compiling (compile-only recorded, not claimed run).
- [ ] **RP-M2 `terminal` tests.** Process/session on all OSes: shell
  selection (unix `$SHELL`/`/bin/sh`, Windows `%COMSPEC%`), exit via
  `wait()`, EIO-EOF unix branch, generation-token removal.
  *Acceptance:* named tests per behaviour; Windows/macOS execution remains
  B-WIN/B-MAC-verified, Linux run claimed only.
- [ ] **RP-M3 `local-model` tests (0 today).** Ollama transport error paths,
  streaming framing, context-window resolution (running > `num_ctx` > 4096,
  caps/reserve — audit/d1 facts), `/api/show` capability gating — with a
  scripted fake server/transport, no live Ollama required for the core
  cases. *Acceptance:* `cargo test -p redchats-local-model` > 0 tests,
  green, keyless.
- [ ] **RP-M4 Journal edges.** `reconcile` Conflict path + version-mismatch
  rejection direct tests (= RP-C5 if Step 2 lands; host-side until then).
  *Acceptance:* both paths named in test output.
- [ ] **RP-M5 Dispatch-adjacent modules.** `files`/`search` (host wrapper)/
  `context`/`worktrees`/`projects`/`tools`/execution dispatch beyond
  `policy`: direct tests for pure cores (instruction discovery walk +
  budgets, worktree common-dir verification, tool parsing
  `deny_unknown_fields`, search ranking) — seam-discipline rule 4.
  *Acceptance:* each module has ≥1 named pure-core test or a recorded
  reason; Tauri-seam limitations stated (equivalent-logic tests below the
  seam, as audit notes for journal replay).
- [ ] **RP-M6 Per-OS test runs.** Linux full suite here; macOS/Windows runs
  are B-MAC/B-WIN evidence tasks (CI legs RP-I13), incl. the 4 Linux-gated
  journal-replay tests' off-Linux fate (run, skip-with-cfg-reason, or rewrite fresh for that OS).
  *Acceptance:* gate report lists per-OS pass/skip/blocked per suite;
  never "tests pass" unqualified.
- [ ] **RP-M7 Fixture discipline.** Golden journals/fixtures hand-authored;
  automation never rewrites oracles (d3/x3); replay scenarios for Rust tools
  feed the `practices-docs/` harness (write-apply-undo, stale-conflict,
  escape-oversize first three). *Acceptance:* fixture diffs in PRs are
  human-reviewed line-by-line; a regenerated-oracle PR is rejected by
  reviewer checklist.
- [ ] **RP-M8 Test-count honesty in gate reports.** Report
  implemented / verified-on-Linux / verified-per-OS / live-verified as
  separate columns; builds ≠ behaviour. *Acceptance:* every WS gate report
  uses the four columns.

## 14. Host-integration Rust tasks (ref 18 — only the Rust-owned parts)

- [ ] **RP-F2 `"main"`-webview gate stays at invoke dispatch** (`lib.rs`
  label check ≡ Codex rpc gate): no command, boot payload, or preview data
  path may bypass it; preview data served via Rust handlers only.
  *Acceptance:* gate test/grep shows single dispatch point; diff audit.
- [ ] **RP-F3 Cookies Rust-only, forever.** Jar loaded via `AppState`
  `OnceCell`, injected only in Rust (`api/headers.rs`), stripped from
  forwarded headers, `0600` unix store (Windows ACL guarantee stated
  honestly, eng 03). No crate extraction (RP-E6), no JS exposure in any
  form. *Acceptance:* cookies tests (3, audit) green; grep `src/` frontend
  for cookie header use = none.
- [ ] **RP-F4 Reserve-before-await preserved.** `api/commands.rs` reserves
  request id before any await, stores handle under lock (ref 18 pattern).
  *Acceptance:* unchanged or test-pinned ordering; Code long commands reuse
  the pattern if ever async-ified.
- [ ] **RP-F5 Bounded queues / slow-consumer rule.** `proxy.rs` breaks on
  channel error today; if Code streaming grows, drop optional progress,
  disconnect only the slow consumer — never block the process. Recorded
  constraint on `api/proxy.rs` evolution (owned with errors-observability
  folder for events work). *Acceptance:* no unbounded channel introduced
  by this folder.
- [ ] **RP-F6 Coalesced shutdown semantics.** First close drains
  (`cancel_request` seam, `on_window_event`), second forces; cancellation
  removes-then-aborts so aborted tasks cannot resurrect registry entries.
  *Acceptance:* behaviour pinned by existing tests/review; no change
  proposed here (constraint for future async work).
- [ ] **RP-F7 Code-search Rust fixes (with `search/` folder).** Proposed-flag
  source decision + end-to-end flag, collection/retention separation with
  `omittedCount`, UI cancellation wiring (`Arc<AtomicBool>` registry),
  literal-semantics publication — eng 05 items 1–4 Rust halves (full text
  owned by search folder spec; Rust payload changes additive only).
  *Acceptance:* `ProjectMatch` gains `proposed` only with a real overlay
  source (never `&BTreeMap::new()` feint — eng 05 verified bug); existing
  command names unchanged; code-search test (million-line search) green.

(RP-F1 in §5.2; numbering kept contiguous here by design.)

## 15. File manifest roll-up for this folder (detail in PLAN §6)

Firm creates (21): `crates/code-core/{Cargo.toml,src/lib.rs,src/paths.rs,
src/dto.rs}` (4) · `crates/code-review/{Cargo.toml,src/lib.rs,
src/journal.rs,src/changes.rs,src/proposal.rs}` (5) · `crates/code-vcs/
{Cargo.toml,src/lib.rs,src/git.rs,src/github.rs,src/pull_request.rs,
src/worktrees.rs}` (6) · `src-tauri/src/code/protocol.rs` (1) ·
`src-tauri/src/code/git/summary.rs` (1, RP-D1 — folds into `code-vcs/src/git.rs`
if Step 3 lands first) · `src-tauri/src/code/checks/denial.rs` (1) ·
`src-tauri/src/code/checks/seatbelt.rs` (1) ·
`src-tauri/tests/{contract.rs,paths_journal.rs}` (2).
Conditional creates (9): `crates/code-checks/{Cargo.toml,src/lib.rs,
src/mod.rs,src/sandbox.rs,src/snapshot.rs,src/catalog.rs,src/programs.rs,
src/output.rs}` (8, RP-E1 gate) · `src-tauri/src/code/checks/windows_acl.rs`
(1, RP-I7 "build" verdict only).
Modifies/verifies (50): root `Cargo.toml`, `src-tauri/Cargo.toml`,
`src-tauri/src/lib.rs`, `crates/code-search` (3 files),
`crates/local-model` (6), `src-tauri/src/code/**` (30), `src-tauri/src/
terminal/**` (3), `src-tauri/src/clipboard.rs` (1), `src-tauri/src/api/
{mod,commands,state,headers}.rs` (4). (`api/{events,proxy}.rs` counted under
errors-observability; `preview/**` under verification; cookies frozen-verify,
unmodified.)

## 16. Folder done definition

Folder 1 is complete when: WS-A + WS-F…WS-M tasks are done with gate reports;
each of WS-B/C/D/Either deferred-with-decision-note or extracted-with-exit-
gate (§3); RP-E3/E4 rejection notes recorded; blockers §9 listed unhidden in
the gate report. "Complete" never means live-verified on macOS/Windows or
against a live backend (B-MAC/B-WIN/B-LIVE).

## 17. Exhaustive traceability — transferable items → task or verdict

Tag legend (§0.5): **[PIN]** frozen-contract value honoured in fresh code ·
**[FRESH]** written fresh from spec principles/acceptance criteria ·
**[PRINCIPLE: X]** redesign from principle X — old behaviour beyond a pin is
explicitly not copied (X names the principle) · **[BLOCKED B-…]** §9 ·
**[DEFERRED]** recorded with unblock condition · **[REJECTED]**.
Untagged dispositions inherit their task's tag from §§4–16 (every WS task
carries its tag in its heading or acceptance where the distinction matters);
rows whose *only* source would be old behaviour are tagged [PRINCIPLE].

### Map 16 (`16-crate-split-plan-ours`)
| Item | Disposition |
|---|---|
| Start code after P0 in monolith; extractions at P6 gated | §0 resolution + §3 gates; P0 exit is PLAN Phase 0 (practices) [FRESH] |
| C1–C5 criteria; scoring table (core first-minimal, review 2nd, vcs 3rd, runtime no, agent-client reject) | RP-B1/C1/D2/E3/E4 gate records [FRESH] |
| Step 1 code-core minimal (paths+leaf DTOs; excl. StagedChange/Phase/CodeState/transcript DTOs) | WS-B manifest + RP-B2/B3 [FRESH] |
| Step 2 code-review sealed journal unit; format tests first | RP-C1/C2/C3 [PIN+FRESH] |
| Step 3 code-vcs; stop-after-2 respectable | RP-D2–D5 [FRESH] |
| Step 4 code-checks optional; sink trait; catalog sink question | RP-E1/E2 [FRESH] |
| code-runtime rejected (cycle); policy types may be defined fresh in code-core; Tool seam + C2 to revisit | RP-E3 **[REJECTED/quarantined]** |
| agent-client rejected; local-model is the shipment; boundary `src/api` if ever | RP-E4 **[REJECTED/quarantined]** |
| Dependency graph + rules a/b/c (no back/sideways; workspace separate decision; wrappers are fresh adapters, never relocated old code) | §3 graph; RP-A1 (separate change); RP-C3/D4 [FRESH] |
| Seam discipline rules 1–5 | §5.2 + RP-F1 [FRESH] |
| Triggers T1–T4; feature pressure not a trigger | §3; every gate record [FRESH] |
| Per-step exit criteria | §3 + RP-B5 etc. [FRESH] |
| R1 contract drift / TS twins | RP-A2, §5.2 rule 2, RP-B3/C1 [FRESH] |
| R2 god-crate charter | WS-B `lib.rs` docs requirement [FRESH] |
| R3 surface leakage explicit `pub use` | WS-C/D `lib.rs` requirement [FRESH] |
| R4 platform shape (checks extraction timing) | RP-E1 gate [FRESH] |
| R5 cycle relocation | RP-E3 [FRESH] |
| R6 opportunity cost; stop early respectable | §0.2, RP-D5 [FRESH] |
| Non-goals: chat-ui snapshot permanent; React stays TS modules; no protocol/app-server crates; no publishing ceremony; non-Code host modules stay | RP-E5/E6; chat-ui/React = practices/bridge folders (PLAN traceability) [FRESH] |
| Open Q1 C5 timings | RP-A6 [FRESH] |
| Open Q2/Q3 Codex/DeepSeek counts | **Evidence quarantined** — no task relies on exact counts (§2 uses map 16's local measurements only) **[REJECTED/quarantined]** |
| Open Q4 agent-client unsized | RP-E4 (own inventory required to reopen) [FRESH] |
| Open Q6 P2 backend may reshape DTOs | B-PLAN §9; DTO definitions gated after backend decision where touching Plan shapes **[BLOCKED]** [FRESH] |
| Open Q7 non-Linux checks schedule | RP-E1/R4 gate input [FRESH] |
| Open Q8 sibling maps 01/02 reconcile | This spec §2 (01→WS-A, 02→WS-K) — reconciled here explicitly [FRESH] |

### Map 01 (`01-folder-structure-large-projects`)
| Item | Disposition |
|---|---|
| Root workspace + `[workspace.package]`/`[workspace.dependencies]` lift; Bazel rejected | RP-A1 **[REJECTED/quarantined]** |
| Split god hook `useCodeSession.ts` (frontend) | **Not Rust** — session folder (already split in `src/code-next`: `executeSend.ts`/`runModelLoop.ts` exist; session spec re-audits vs budgets) [FRESH] |
| One protocol home; `crates/code-protocol` only on 2nd consumer | RP-A2 (+deferred extraction) **[DEFERRED]** |
| `tests/` homes (`src-tauri/tests/`, `crates/*/tests/`); no top-level snapshots/ yet | RP-A3/A4, RP-M7 [FRESH] |
| chat-ui snapshot left structurally alone; drift guard is scripts | practices folder (CI `diff -qr` guard option) — no Rust task [FRESH] |
| No `apps/`, per-feature TS packages, `vendor/`, tidiness relocations of preview/terminal | RP-E6 + PLAN folder discipline [FRESH] |

### Map 02 (`02-rust-crates-dependencies`)
Every row of the verdict table → WS-K: keep (RP-K7), promote `url` (RP-K1),
`tempfile` widen (RP-K2), `globset`/`memchr` (RP-K3), occasion adds
`similar`/`notify`/`regex`/`tree-sitter`/`schemars`/`tracing`/`rusqlite|sqlx`/
`thiserror`/`uuid`/`chrono`/`windows-sys` (RP-K5, each with its occasion +
owner folder), never `syntect`/`rayon`/`jsonschema`/direct `walkdir`/`glob`
(RP-K6), base64×2/schemars×3 debt (RP-K4), sqlx MSRV rejection (RP-K5),
`ignore`/`libc` kept (RP-K7), `deny.toml`-at-scale → **deferred** until
~10 direct deps (recorded here; practices folder owns if triggered).

### Map 03 (`03-cross-platform-win-linux-mac`)
| Item | Disposition |
|---|---|
| Phase 1 enforcement `full|partial|unavailable`+backend; fail-closed Linux | RP-I1/I2/I4 [FRESH] |
| Phase 2 macOS Seatbelt: hard-coded sandbox-exec, SBPL from fence derivation, realpath grants, Homebrew pinning, non-/proc snapshot | RP-I5 (+B-MAC) **[BLOCKED]** [FRESH] |
| Phase 3 Windows: options, partial honesty, 127 contract, Job Objects, MXC probe-only; fence fixes independent | RP-I6/I7/I8 (+B-WIN) **[BLOCKED]** [FRESH] |
| Denial dialect tables; never-ran before denied | RP-I3 [FRESH] |
| Signing roadmap (mac/win/linux) | RP-I12 = Blocker B-SIGN (steps enumerated there) **[BLOCKED]** [FRESH] |
| CI matrix (verify workflow, smoke legs, preview-workflow fold-in, caches, signing gates) | RP-I13 [FRESH] |
| PTY hardening: ConPTY smoke, PowerShell selectable, macOS PATH, CRLF | RP-I9/I11 (+B-WIN/B-MAC) **[BLOCKED]** [FRESH] |
| Failure modes per OS (AppImage glibc/WebKitGTK, SmartScreen, Gatekeeper, TCC…) | Evidence for RP-I12/I13 + B-blockers; no separate code task claims to "fix" OS vendor behaviour [FRESH] |
| Open Qs 1–8 (MXC, rename semantics, F_FULLFSYNC, Seatbelt longevity, WebView2 mode, PATH/PATHEXT assertions, reference internals, no live verification) | B-WIN/B-MAC/B-SIGN + RP-I5 generator isolation + RP-I13 assertions; F_FULLFSYNC: **deferred** (immaterial at 64 KiB edit scale per map; journal durability claim must not exceed it — RP-C4 docs) **[BLOCKED]** [FRESH] |

### Map 04 (`04-agent-loop-deep`) — rules 1–10
Rules 1–10 → RP-G1…G10 individually (TS halves named to `session/`).
Supporting findings traced: one-active-run admission (RP-G6), finalize-in-
machine (RP-G5), step-boundary steering (RP-G3), `MAX_ROUNDS`/`CALL_LIMIT`
story (RP-G1/G4), three retry layers + cancellation-wins + terminal bypass
(RP-G10 — **not building** retries is the traced disposition), per-step
telemetry-from-facts (RP-G9), auxiliary-shares-slot (RP-G7). Open questions
(Cursor cap contradiction, provider retry numbers, TurnWork stubs) →
evidence quarantined; no task depends on them.

### Ref 01 (`01-agent-loop`)
Delivery phase (RP-G11), priority-gated admission (RP-G6 — Rust half;
queue UX = session/conversation), cancellation waits (RP-G5), compaction
boundaries (RP-G12), synthetic abort results (RP-G8), budget-aware
continuation as checked transition (RP-G1/G4). Contract boundaries
(no renames/keys/journal) = §1.

### Ref 04 (`04-approvals-permissions`)
Items 1–6 → RP-H2 (sole boundary), RP-H1/H3 (scopes/keys; UI ticket shape =
conversation folder), capability≠consent RP-H6, recovery RP-H5, bounded
waiting RP-H4, audit pair **deferred** RP-H8. Fail-closed closed-outcome
union → RP-H4.

### Ref 17 (`17-security-sandbox`)
Items 1–7 → RP-H1 (presets), RP-H3 (key-scoped Always), RP-J2 (checkedTarget),
RP-J3 (digest-CAS honesty — equality already the mechanism), RP-I1
(enforcement), RP-I8 (prefix-rule catalog partial), RP-H8 (intersection
deferred until per-call additional paths exist). Fail-closed/probe/denial
findings → RP-I2/I3/I4. Cookies/capabilities narrowing preserved (§14 RP-F3).

### Ref 18 (`18-host-integration`)
Rust-owned: RP-F2 (main gate), RP-F3 (cookies), RP-F4 (reserve-before-await),
RP-F5 (bounded queues), RP-F6 (shutdown), RP-E6 (no localhost server / no
extraction of host services). TS-owned (named latch, lazy mount) →
shell/session folders in PLAN traceability; no Rust task claims them.

### Audit (`rust-status-audit.md`) — every NOT-DONE row
macOS Seatbelt → RP-I5 · Windows sandbox → RP-I7 (+RP-I6 fence) · enforcement
reporting → RP-I1 · clippy enablement → RP-L1 · sandbox/terminal/local-model
test coverage → RP-M1/M2/M3 · reconcile-Conflict/version tests → RP-M4 ·
files/search/context/worktrees/projects/tools/dispatch tests → RP-M5 ·
per-OS runs → RP-M6 · unified canonicalization → RP-J1/J2 · PTY hardening
(PowerShell/PATHEXT/GUI PATH) → RP-I9 · Windows fence/APFS case → RP-I6/RP-J1 ·
clipboard off-Linux → RP-I10. DONE rows (bwrap, capabilities advertising,
journal CAS, lexical fence, ratchet, clippy config, existing tests) are
preserved/pinned by the tasks above, never regressed. DEFERRED-BY-DECISION
rows (P6 crates, code-runtime, agent-client) → §0 + RP-E3/E4.
`git_summary` 110/100 → RP-D1/RP-L2. TS twin phantom `directoryCreation` →
RP-I1.

### File-size map (Rust-relevant)
Budgets §5.1/WS-L; ratchet-first enforcement (RP-L4); clippy thresholds
(RP-L1/L3); function cue (RP-L5); tx/tsx/css budgets owned by frontend
folders (PLAN manifest).
