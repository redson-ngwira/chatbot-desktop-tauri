# Rewrite playbook for desktop-tauri Code mode

## Scope and sources

**Decision honoured, mechanism contested.** The user has decided Code mode will be
completely rewritten. *Complete* means: no legacy component, hook wiring, CSS
or layout survives by inertia — the endpoint is the new `shell/ features/
state/ bridge/ styles/` structure (redesign §5) — while the *path* there is a
strangler migration, not a big-bang discard of the validated bridge, journal
and persistence formats. Below makes that distinction operational for a solo
developer working with agents.

Primary sources, in authority order:

1. `docs/code-agent-redesign.md` (full) — target architecture, P0–P7 phasing,
   exit criteria and open dependencies (§7). This playbook sequences that plan;
   it does not replace it.
2. `docs/engineering-deep-map/16-crate-split-plan-ours/map.md` — measured Rust
   inventory, crate-extraction criteria C1–C5, steps 1–4 gated at P6, and the
   "start producing code after P0, create no crate yet" rule.
3. `docs/reference-agent-map/README.md`, cross-cutting lessons (§43–50) — log
   calls before execution and state unknown outcomes; compaction is projection,
   not deletion; sandbox ≠ approval policy; background work needs owner, id and
   a drain rule; verification must be replayable evidence; borrow behaviours and
   invariants, never import architectures (no event-sourcing store, app-server
   protocol or plugin system), and keep Tauri command names, IndexedDB keys and
   journal format stable.
4. `docs/second-agent-map/d3-testing-infrastructure-deep/map.md` — the
   recorded-fixture replay harness design (§290–347): scenario tool-call scripts,
   `workspace/` seeds, hand-authored `workspace.expected/` oracles that are never
   auto-rewritten, normalized journal/results expectations, read-only replay by
   default, and `assertConsumed()`-style completeness checks.
5. Official pattern literature fetched directly: Fowler, "Strangler Fig" and
   "Parallel Change" (expand → migrate → contract), and Cartwright/Horn/Lewis,
   "Patterns of Legacy Displacement" (Transitional Architecture, Branch by
   Abstraction, Feature Parity as anti-pattern, Stop-the-World cutover) —
   martinfowler.com. Tavily/websearch were quota-exhausted (432/402; Open
   questions), so no further web corroboration is claimed.

Out of scope, permanently: the GPUI client in `../desktop/`; `packages/chat-ui/`
(52,284 lines / 398 files), a verbatim snapshot of the website repo synced by
`npm run ui:sync` and edited only there — forking it here creates the forbidden
two copies; non-Code host modules except where they mount in the shell; and any
new dependency, paid service or billable model request without authorization.

## Current-state inventory (measured)

Measured on this working tree, 2026-12-06 (`wc -l`, `find`). Totals reconcile
exactly with map 16, which is reassuring, but the tree currently carries
uncommitted changes, so P0 (§Phases) must re-measure from committed files —
repo rule: build from committed files so untracked dependencies cannot hide a
broken release.

| Surface | Measured | Notes |
|---|---:|---|
| `src/code/` (the rewrite target) | **8,215 lines, 84 files** | `.tsx` 3,140 · `.ts` 2,981 · `.css` 2,094 |
| Largest frontend files | `hooks/useCodeSession.ts` 513, `CodeWorkspace.tsx` 310, `styles/files.css` 355, `styles/chat.css` 298, `styles/review.css` 277 | 11 hooks are passed wholesale as props into one composition root |
| `src-tauri/src/code/` | **3,957 lines, 29 files** | git 756, checks 736, changes 431 are the mass centres (map 16 §2) |
| `crates/` (existing) | **851 lines, 7 files** | `code-search` 343, `local-model` 508 — the seam-first precedent |
| `src-tauri/src/lib.rs` | 75 lines, registers **34 unique `code_*` names** | 30 in `src-tauri/src/code/` proper + 4 preview commands owned by `preview.rs`; all behind the `"main"`-webview guard (`lib.rs:65`) |
| `packages/chat-ui/` | **52,284 lines, 398 files** | **Not rewritten.** Map 16 recorded 52,230/395; the drift is snapshot churn, handled by `ui:sync`, never by editing here |
| Tests | **12 `#[test]` functions total** (5 in `src/code` Rust scope per map 16's count: git 2, paths 2, policy 1; `code-search` 1; rest in cookies/browser/api) | No frontend tests, no `npm test` script, no integration-test directory (D3) |

The honest summary: the rewrite surface is the 8,215-line TypeScript tree.
The Rust tree (3,957 + 851) is mostly *kept and later moved* (map 16: ~2,200–
2,500 lines move into at most four gated P6 crates, ~1,500–1,700 stay host).
Anyone budgeting "12k lines to rewrite" is double-counting the snapshot and
mis-counting Rust. Realistic sizing: one frontend rewrite (2,094 of those
lines are CSS mostly deleted/re-authored, not ported), one test harness that
does not exist yet, and Rust file moves. No calendar estimates; the phase
gates below are the honest sizing form.

### Contracts to freeze at P0 (the "do not break" list)

These four contracts are the seams the strangler hangs on. Freezing them is
P0's exit deliverable (`docs/code-agent-redesign.md:92,106`):

1. **Tauri commands.** The 34 `code_*` names in `generate_handler!`, their
   argument shapes as wrapped in `src/code/api.ts`, `execution.ts`,
   `localModel.ts` and `executionCapabilities.ts`, serde `camelCase` DTOs and
   their hand-written TS twins (`src/code/types.ts`, hooks), the approval
   ticket flow (`code_begin_run → code_prepare_tool → code_execute_tool →
   code_end_run`), `Channel`-streamed tool/local-model output, and the
   `"main"`-webview-only guard. New UI concepts get *new* commands only via
   expand–contract (§Data migration); existing names never change meaning.
2. **IndexedDB task history.** Database `redchats-desktop-code` v1, store
   `histories`, key = scope = `` `redchats:code-tasks:v1:` + JSON.stringify([accountId, root]) ``
   (`taskStorage.ts:3–4`, `taskHistory.ts:30–32` — note: the *exact* string,
   spacing included, is the key). Payload shape `TaskHistory {activeId, tasks}`
   validated by `isTask` on read, with write coalescing in `pendingWrites`
   and `strict` durability for durable saves (`taskStorage.ts:56–66`) — a
   rewrite that loses the coalescing loses queued writes. The legacy
   `localStorage` fallback under the same scope key (`taskHistory.ts:83–87`)
   is the existing migration precedent: dual-read, copy to new store, leave
   the old copy readable by older builds.
3. **Rust review journal.** `EditJournal {version: 1, edits: BTreeMap<id,
   StagedChange>}` (`journal.rs:28–32`), on disk at
   `code-review/<scope_digest(account + "\0" + root)>.json` with lock
   `<scope_digest(root)>.lock` (`journal.rs:41–52`), phases
   `Proposed → Applying → Applied → Undoing → Conflict` (snake_case serde),
   caps `MAX_RECORDS = 120` and 12 MiB (`journal.rs:15–16`), and `reconcile()`
   on open resolving interrupted `Applying`/`Undoing` against disk snapshots
   (`journal.rs:114–141`). Changing `scope_digest` or `VERSION` without a
   migration orphans every user's undo history silently (map 16, R1).
4. **Pure-logic behaviours that look like bugs.** Characterise before fixing:
   `folderReady` vs `canSwitchFolder` disagreement, hidden-but-mounted
   terminal keeping sessions alive, `settleInterruptedTurns` wording,
   checkpoint/synthesis validity rules in `readHistory`, byte-budget trace
   caps and model-history projection in `src/code/context/`. The reference
   lessons apply directly: interrupted tool calls get an honest recorded
   outcome (never silent absence), and a checkpoint *shadows* history, it
   never deletes it.

## Rewrite strategy decision (strangler vs big-bang, evidence)

**Decision: strangler-fig migration with branch-by-abstraction seams,
parallel-change (expand → migrate → contract) for every contract change, and
a single flag-gated cutover of the shell at the end — explicitly not a
big-bang replacement, and explicitly not "stop-the-world".** The complete
rewrite happens module by module inside that migration; by P7 no legacy
component remains, but at every intermediate commit the shipped app works.

Evidence. Fowler's Strangler Fig summary of the displacement literature is
blunt: the "simple replacement" plan — specify the old system, rebuild it
better, switch over — "go[es] down in flames most of the time", because
existing behaviour is hard to specify completely, much of it is not actually
wanted, and users cannot wait for the duration. The Patterns of Legacy
Displacement hub names the failure mode the *Legacy Replacement Treadmill*:
repeated multi-year programmes, each defined up-front, each overtaken by
changing needs mid-flight, each abandoned at crisis point with the legacy
still in production. Its most relevant warning for us is **Feature Parity**
as a starting commitment: promising to replicate today's behaviour exactly,
in a new structure, behind one cutover, is what forces the big-bang plan and
the enormous specification effort. The documented working alternatives are
exactly the ones available here:

- **Find seams first** (a "town plan" pass, not a rewrite): ours already
  exist and are unusually clean — the Tauri command surface, the
  `bridge/` wrapper modules (`api.ts`, `execution.ts`), and the two
  persistence formats. Map 16 §2 shows Tauri coupling is concentrated in
  command signatures; cores take `&Path`/values. We do not need to invent
  seams, only to refuse to break the ones we have.
- **Transitional architecture is a budgeted cost, not waste:** the flag,
  adapter wrappers and (for one soak) the old shell are code whose scheduled
  deletion is part of the plan (P7) — Fowler explicitly frames this as
  value-of-risk-mitigation vs cost-of-transitional-architecture.
- **Branch by abstraction:** insert the new shell/store *behind* the
  existing command/props seams and swap pane by pane. With no HTTP router
  to divert at, `CodeWorkspace.tsx` and the bridge wrappers are the
  diversion point.
- **Segmented rollout, not stop-the-world:** opt-in per preference during
  soak (maintainer's daily use first), then default, then delete the old
  shell. One maintainer-canary is proportionate for a single-host desktop
  app; no canary machinery needed.

Why big-bang is especially wrong *here*, beyond the generic literature:

1. **Behaviour is under-specified by measurement.** 12 Rust tests, zero
   frontend tests; the riskiest semantics (journal reconcile, path scoping,
   checkpoint validity, steering, interruption settling) live in code, not
   a spec. Big-bang would rediscover them by reading, with no running old
   system to diff against. Characterisation first (P0) makes them
   executable oracles while the old code still runs.
2. **The strongest part is the part a rewrite understands least.** The
   redesign calls the bridge "the strongest part" (`:43`): path scoping,
   approval tickets, snapshot validation, bounded output. Rewriting it
   alongside the UI risks regressing security invariants for zero user
   benefit — hence map 16's order (UI on frozen contracts, crates at P6).
3. **Solo dev + agents amplifies divergence.** A big-bang branch maintained
   by agents for weeks accumulates merge debt against a moving `main`, and
   agent-generated "complete new implementations" are exactly where
   plausible-but-wrong behaviour (invented DTO fields, dropped edge cases)
   hides. Small per-module worktrees merged serially behind a flag keep
   every agent change reviewable against one fixture set (§Agent/worktree).
4. **Requirements are still moving.** Plan mode/artifacts may need a server
   change (`POST /api/agent/turn` rejects client-supplied system prompts,
   redesign §7); parallel agents are deferred to P5+. A frozen-up-front
   replacement spec would be wrong in the places that matter most.

What "complete rewrite" therefore concretely means, phase by phase: the
frontend component tree, hook-object wiring, state model, CSS and layout are
all replaced (new `shell/features/state/bridge` per redesign §5); pure
business logic (task-history validation, checkpoint rules, steering,
trace caps) is *ported* under characterisation tests, not re-derived; the
Rust command implementations are *moved* (P6 crates) or kept, with semantics
unchanged; the two existing crates and the chat-ui snapshot are untouched.
If, at P0, characterisation reveals a Rust module whose behaviour cannot be
pinned by fixtures, that module is the one candidate for genuine
reimplementation — decided on evidence there, not assumed now.

## Phases and gates

Phases keep the redesign's P0–P7 numbering so the two documents never
disagree; this playbook adds the rewrite-specific entry/exit gates. No phase
starts until the previous phase's exit gate is green on a committed tree.
The standing verification standard for every phase (redesign `:115`, repo
`README`): `npm run build`, `cargo test --manifest-path src-tauri/Cargo.toml`,
`npm run tauri -- build --debug --no-bundle`, plus the phase's replay/visual
checks. **A green build is never reported as proof of live model, Work or
OAuth behaviour** — those need explicit authorization and a configured
backend, and live runs use the free-tier-compatible configuration only.

| Phase | Rewrite work | Entry gate | Exit gate (all required) |
|---|---|---|---|
| **P0 Baseline & contract freeze** | Commit/clean the tree; re-measure inventory from HEAD; capture visual baseline screenshots (current display, all panes/tabs, light theme as-is); write the frozen-contract doc (34 commands + DTO table, IDB keys, journal format + `scope_digest`); harvest/derive first replay fixtures; record build/test timings | User decision recorded; this playbook reviewed | Contract doc committed; **3 D3 replay scenarios green against current code** (`write-apply-undo`, `stale-proposal-conflict`, `escape-and-oversize-rejected`); TS pure-function goldens for `taskHistory` validators, checkpoint rules, steering, trace caps; screenshot baseline committed; timings recorded for map-16 C5 |
| **P1 Shell & design system** | New three-region resizable shell, activity rail, inspector tabs, persisted layout, light/dark tokens, keyboard model — **mounting existing panes behind adapters**; old shell remains default, new shell behind flag | P0 exit; test-runner decision for frontend (see Open questions) | Every existing pane reachable in new shell with no feature loss; flag flips both ways on same data; build+tests+replay green; visual diff vs baseline reviewed pane-by-pane |
| **P2 Conversation & artifacts** | Grouped steps, task-list/plan/diff/check/walkthrough artifact cards, review policies, comments, approval keyboard shortcuts; queued follow-up, checkpoints, Continue/Retry ported unchanged in semantics | P1 exit; **backend Plan-mode decision made** (redesign §7) before wire shapes harden | A full task runs and is reviewable end-to-end (prompt → diff bundle → apply/undo) without opening raw tool logs; artefacts persist across restart; interruption/approval-recovery goldens still green |
| **P3 Files & quick-open** | File tree, Ctrl+P quick-open, editor tabs, staging editor with unsaved-state handling, reusing `code-search` crate | P1 exit (P2 may run parallel in a separate worktree, §workflow) | No file/editor state lost on pane switches or shell-flag flips; command palette covers frequent actions; finder ranking goldens (from current `file_finder`) unchanged |
| **P4 Verification surfaces** | Terminal, browser preview, isolated checks as inspector tabs; results attached to artifacts as evidence; explicit hidden-terminal lifecycle (owner/id/drain per reference lesson 4) | P1 exit | Check failure and browser finding both visible as artifact evidence; Stop cancels run and terminal cleanly; no double-mounted xterm/preview when flag flips |
| **P5 Task manager & inbox** | Persistent cross-folder task list, pending-decision inbox, background/completed states; re-score crate criteria C2 (a scheduler/headless consumer may now exist) | P2 exit | Two tasks left in different states resume accurately after restart, including pending approval and queued prompt; IDB goldens (incl. legacy `localStorage` dual-read) green |
| **P6 Rust extraction (map 16 steps 1–4)** | Module-by-module moves: `code-core` → `code-review` → `code-vcs` → (`code-checks` only if triggered). **Moves, not rewrites**; command wrappers stay in host | P2 DTOs settled; replay fixtures green in host; per-step trigger check (map 16 T1–T4) | Per step: command names/args byte-identical (`lib.rs` diff = delegation only); journal `VERSION`/`scope_digest` unchanged, proven by carried-over golden tests; `cargo test -p <crate>` headless green; full standard green. Stopping after step 2 is a complete end state |
| **P7 Cutover, cleanup, docs** | Soak new shell as default; then delete old shell, dead components (`TaskPanel.tsx`, 61 lines, unreferenced), stale CSS; contract phase of parallel change; update README/plan with verified vs unverified | P1–P5 exit; soak criteria (§Data migration) met | Old shell deleted in its own PR after soak; zero references to legacy wiring; contract doc updated to "v2 shell is the only shell"; docs distinguish implemented/verified/planned |

Two sequencing rules: **P6 is deliberately last** — P1–P5 feature code
follows map-16 seam discipline (logic takes `&Path`/values, Tauri types only
in command fns, in-module test in same change), so extraction is a move. And
**P2's backend decision gates wire shapes**: DTOs invented before the
Plan-mode decision will be reshaped; either decision is acceptable, drifting
is not.

## Agent/worktree/PR workflow per phase

Designed for one human maintainer plus agent subagents. The governing
principle from the displacement literature — deliver parts continuously, keep
the transitional architecture explicit — translates here into: **merge
serially to `main` behind the shell flag; never maintain a long-lived
rewrite branch.** A long-lived `code-v2` branch *is* a big-bang rewrite
wearing a strangler costume: it diverges for weeks, integrates in one
terrifying merge, and cannot be rolled back pane by pane.

Per module slice (the unit of work is one pane/feature, e.g. "files pane",
"approval card", "journal fixture", never "the frontend"):

1. **Worktree:** one git worktree per slice, branched from current `main`,
   named `rewrite/<phase>-<module>` (e.g. `rewrite/p3-quick-open`).
   Independent panes (P3 files vs P4 verification) may proceed in parallel
   worktrees because they meet only at the frozen bridge; anything touching
   `CodeWorkspace.tsx`, the store, or `taskStorage` is serial and
   maintainer-only — no two agents edit the composition root concurrently.
2. **Agent brief (attached to the worktree/PR):** the P0 contract doc
   excerpt for the touched surface; the relevant fixtures and their
   expected paths; explicit non-goals ("do not rename commands, do not bump
   journal `VERSION`, do not change IDB keys, do not edit `packages/chat-ui`,
   do not run live model calls"); and the goldens that must stay green.
   Agents implement inside the seam; they do not renegotiate it mid-slice.
3. **Fixture rule for harvested tasks:** fixtures derived from current
   tasks are *anonymised, hand-reduced* scenarios only — minimal workspace
   seeds, `{{root}}`/`{{id1}}` normalisation, timestamps dropped, prompt
   text/account ids/tokens/absolute paths scrubbed (guard test rejects
   unnormalized paths in committed JSON, per D3). Synthetic scenarios are
   preferred; there is no export feature, so harvesting is a manual
   maintainer step, never automated exfiltration into the repo.
   `workspace.expected/` is hand-authored and **never** rewritten by
   `refresh` — replay is read-only by default, `refresh` touches only
   results/journal expectations, every diff is reviewed, and
   `assertConsumed` semantics apply (every scripted call exactly once, in
   order).
4. **Verification per PR:** the standing standard (build, `cargo test`,
   debug build) **plus** the fixtures touching the slice, **plus** a visual
   check against the P0 baseline for anything user-visible (screenshot of
   the pane in both shells where feasible). PR description states plainly
   what was verified and what was not; "builds green" is not accepted as a
   behaviour claim.
5. **Merge & flag:** merge to `main` serially, one slice at a time, in
   dependency order (bridge/store seams first, panes after). The shell
   flag (persisted preference, e.g. layout version) ships in P1 and is the
   rollback mechanism until P7 deletes the old shell. Delete the worktree
   branch on merge; the flag, not the branch, is the transitional
   architecture.
6. **Rust slices (P6)** follow map 16 exactly: one crate step per PR,
   command surface byte-identical, golden journal/path tests carried over
   and passing headless (`cargo test -p <crate>`) before the move is
   accepted. An agent proposing *new* crate boundaries mid-slice is out of
   brief — boundaries change only at a P6 step gate.

## Data migration and rollback

The headline property: **if the P0 freeze holds, there is no data migration
at all.** New shell, new store and moved crates all read and write the same
34 commands, the same IndexedDB database/store/keys and the same journal
files. Saved tasks and pending undo records survive every phase boundary
unchanged, and — critically — so does rollback: the previous binary opens
data written by the new one, because the formats never changed. This is the
whole economic argument for freezing instead of "cleanly redesigning the
formats now and migrating once": a one-time migration is also a one-way
door.

Where change is genuinely needed, use parallel change (expand → migrate →
contract) in miniature, following the two precedents already in the tree:

- **IndexedDB / task payloads:** the `localStorage → IndexedDB` dual-read in
  `readHistory` is the template. Expand: new optional fields read tolerantly
  (validators already default/recover); migrate: new writes include the
  field, old builds ignore it; contract: a field becomes required only
  after P7 — any required-shape change needs a written migration and a scope
  prefix bump (`…:v1:` → `v2:`) with dual-read during soak. DB version bumps
  only via additive `onupgradeneeded`.
- **Journal:** `VERSION = 1` stays through P6. If a future phase ever needs
  a v2, the procedure is: dual-read old files (reader accepts v1 and v2,
  writer emits v2 only after cutover), golden fixtures for both, a
  pre-upgrade copy of the `code-review/` directory taken by the developer
  during soak (there is today **no** in-app journal backup/export — flagged
  in Open questions), and rollback = previous binary + the copied directory.
  `scope_digest` never changes; it is the address of the user's history.
- **Commands/DTOs:** expand with optional/alias surface, migrate callers in
  the bridge, contract (delete the old shape) in P7 after soak. TS twins and
  Rust serde structs change in the same PR, always.

**Cutover criteria** (P1 flag default → P7 deletion), all required:
(1) replay suite green on new shell for every P0 scenario plus P2–P5
additions; (2) the manual acceptance script passes on the new shell —
write→apply→undo, stale-proposal conflict, escape rejection, Stop
mid-run, restart with pending approval and queued prompt, terminal/browser
evidence attached; (3) visual diff vs P0 baseline accepted by the
maintainer pane-by-pane; (4) a soak period of daily use on the new shell
with no data-loss or journal-conflict surprises (length is the
maintainer's call — it is a human gate, not a number invented here);
(5) rollback rehearsed once: flip flag off, quit, relaunch old shell, open
the same task and journal successfully.

**Rollback shapes by failure:** UI regression → flip the shell flag (same
data, same binary). Rust extraction regression → revert that one P6 step
PR; command surface is byte-identical so nothing else moves. Data-format
mistake (should be impossible under the freeze) → previous binary plus,
for journals, the pre-upgrade directory copy; for IndexedDB, the v1
dual-read path means the older build still reads its own writes. What
rollback must never require: a database downgrade, a journal rewrite, or
re-creating tasks — if a proposed change needs any of those, it is not a
rewrite slice, it is a migration project and gets its own plan.

## Risks

- **R1 Contract drift (highest).** Hand-written TS twins of Rust DTOs drift
  silently once a crate boundary stops eyeball review (map 16 R1). Mitigation:
  P0 DTO table, twin-and-struct in the same PR, replay fixtures asserting
  result strings. Sharpest edge: `scope_digest` + journal format.
- **R2 Characterising bugs as features.** P0 goldens will happily pin the
  `folderReady`/`canSwitchFolder` disagreement or hidden-terminal retention.
  Mitigation: goldens record *observed* behaviour with the discrepancy named
  in the fixture manifest; "fixing" it is a separate, explicit slice with
  its own expected-change fixture diff — never smuggled into a move.
- **R3 Tauri/IPC specifics.** The `"main"`-webview guard rejects every other
  webview (`lib.rs:65`): the new shell must render only in main, and preview
  webviews must never inherit approval/command access. `Channel` streaming
  serialisation for tool/local-model output is part of the frozen contract.
  Adding a command means `generate_handler!` + capability surface together;
  a half-registered command fails only at runtime in the webview.
- **R4 IndexedDB specifics.** `onversionchange` closes the connection
  (`taskStorage.ts:16–19`): a second window/tab on an old build during soak
  can force-close the new shell's database — the new store must re-open
  lazily exactly as today. Losing `pendingWrites` coalescing or `strict`
  durability loses tasks silently; both are golden-tested behaviours, not
  implementation details. The scope key is a JSON-stringified tuple — any
  "cleaner" key format orphans all saved tasks.
- **R5 Journal/lock specifics.** `JournalPath::open` takes a file lock and
  *mutates on open* via `reconcile()` (`journal.rs:54–94,114–141`). Running
  old and new builds alternately against one journal during soak is safe
  only because `VERSION`/phases are frozen; a replay harness must use temp
  data dirs, never the real `code-review/` directory. Double-apply is the
  standing fear: apply/undo replay scenarios (D3) are the guard.
- **R6 Double-mounting live surfaces.** Terminal (up to 4 xterm sessions)
  and preview webviews are stateful native neighbours. Flag-flipping must
  unmount exactly one shell; hidden-but-mounted retention across tabs is
  today's accidental lifecycle and must become an explicit owner/id/drain
  design in P4 (reference lesson 4), tested by the Stop/cancel acceptance.
- **R7 Security regression.** Path scoping (escape/`../`/private-path
  rejection), snapshot-before-apply, Linux sandbox checks and key-scoped
  approvals are invariants, not features. The D3
  `escape-and-oversize-rejected` scenario promotes the one existing paths
  unit test to behaviour level at P0; no P1–P5 slice may weaken it, and
  sandbox ≠ approval policy must stay separate in the new UI (reference
  lesson 3). Cookies stay Rust-only; the webview JS never sees them.
- **R8 Agent-shaped failure modes.** Plausible invented DTO fields,
  silently dropped edge cases (interrupted turns, oversize writes),
  fixtures "refreshed" to match wrong output, and huge unreviewable PRs.
  Mitigations are procedural (§workflow): frozen-brief slices, hand-authored
  `workspace.expected/`, refresh-is-reviewable, one pane per PR.
- **R9 Platform shape.** `checks` sandbox/snapshot are Linux/unix-only
  (map 16 R4); extracting or rewriting them before a port is scheduled
  cements Linux as public API. P6 step 4 stays trigger-gated.
- **R10 Opportunity cost.** The real costs are the harness and
  characterisation, not the typing. If P0 fixtures cannot pin a behaviour,
  that is a risk finding, not a scheduling detail — respond with a smaller
  first slice (redesign §8: P1+P2 vertical slice), not a bigger rewrite.

**Keep vs delete, explicitly.** *Keep (freeze or port under tests):* all 34
`code_*` commands and bridge wrappers; path scoping, approval tickets,
snapshot validation, bounded search/output; journal format, phases, caps and
reconcile; IndexedDB keys and the localStorage dual-read; task-history
validators, checkpoint/steering/interruption semantics; `code-search` and
`local-model` crates; `chat-ui` snapshot via `ui:sync`. *Delete (at P7, or
when its replacement passes gates):* the old shell/layout and hook-object
prop drilling; the overloaded Review-tab nesting (replaced by explicit
inspector tabs); dead `TaskPanel.tsx` and stale CSS selectors (named in the
redesign); single-string error/notice channels per pane (replaced by the
typed store's per-pane status); light-only tokens. *Never delete silently
mid-phase:* anything reachable from the old shell stays until its pane has a
green replacement — deletion PRs are their own slices.

## Open questions / unverified claims

1. **Web research quota.** Tavily (HTTP 432) and the bundled websearch
   (HTTP 402) were exhausted for this map; external evidence rests on the
   two Fowler/Thoughtworks pages fetched directly (URLs in §Scope). Claims
   about industry practice beyond those pages are unverified here and are
   not relied on for any gate.
2. **Frontend test runner undecided.** There is no `npm test` today. P0
   must choose the smallest runner that can execute TS pure-function
   goldens (and later component checks) without a new framework commitment;
   until chosen, `tsc` build success must not be reported as frontend test
   evidence. Unverified which runner the maintainer prefers.
3. **Backend Plan mode (carried from redesign §7).** Whether artifact/plan
   wire shapes need a server change on `POST /api/agent/turn` is undecided;
   P2 cannot harden DTOs until it is. Client-only prompt phrasing is the
   documented fallback.
4. **C5 timings unmeasured (carried from map 16).** No `cargo`/build timings
   were taken for this map either; P0 records them so P6 step decisions use
   measurements, not assumptions about compile parallelism.
5. **Journal backup path does not exist.** No in-app backup/export of
   `code-review/` or IndexedDB was found; the §Data-migration soak copy is a
   manual developer procedure. Whether a user-facing export is wanted
   before any future `VERSION` bump is an open product question.
6. **Fixture harvesting has no source feature.** There is no task-export
   mechanism today, so "harvested from current tasks" means
   maintainer-hand-reduced, anonymised scenarios. Consent/privacy handling
   beyond scrubbing (no raw prompts, paths, ids or secrets in the repo) is
   policy the maintainer must ratify at P0; synthetic-first is the
   recommendation here.
7. **Baseline measurements are from a dirty tree.** Line counts reconcile
   with map 16, but uncommitted changes exist in `src/code`, `src-tauri` and
   `crates/code-search`. P0 re-measures from HEAD; if counts move, the
   contract doc (not this map's table) is authoritative thereafter.
8. **Command count reconciliation.** `lib.rs` today registers 34 unique
   `code_*` names including the 4 preview commands; map 16 says 30. This
   map attributes the difference to preview ownership (`preview.rs`,
   outside `src/code/`). P0's generated command table settles the frozen
   list definitively.
9. **Non-Linux `checks` schedule unknown** (carried from map 16): if a
   Windows/macOS port becomes scheduled, P6 step 4 changes from "extract
   later" to "design the seam first".
10. **Visual baseline not yet captured.** P0 requires launching the built
    app on the existing display; no screenshot was taken for this
    documentation-only map, so all visual-gate language here is procedure,
    not evidence.
11. **Sibling maps x2/x3/x4 were empty** at writing time; if they later
    recommend different evidence or workflows, reconcile §Agent/worktree/PR
    workflow with them explicitly. The measurements stand regardless.
