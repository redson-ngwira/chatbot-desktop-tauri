# state — implementation spec (ephemeral store, layout persistence, readiness seam)

Status: **greenfield spec complete; implementation not started.** Date: 2026-12-06.
Folder: `src/code-mode/store/` (new tree; see §Greenfield rule).

## Greenfield rule (binding)

All previous Code-mode implementations are deleted. They are **not sources**:
do not read them from git history, do not copy them, and do not mirror their
file structures. This folder is designed fresh from the markdown corpus in
§Evidence base, organized by the lifetime of what it holds — persisted
preferences, ephemeral selection, readiness, derived summaries — not by any
earlier layout. The one layout value shape named in §Frozen contract is a
contract this spec freezes for the new implementation (key from P0; shape
and numeric bounds are this spec's recorded design parameters), not a
description of deleted code.

## Purpose

`store/` is the Code workspace's **ephemeral client store**: what the shell
remembers while the window lives — selected task/project/panel, shell view,
persisted pane layout — plus the **readiness seam** other folders await
before issuing session-needing commands. It is deliberately *not* a second
database: task histories, checkpoints, approvals, and runs are owned by the
session folder (IndexedDB) and the future Rust host (journal/tickets), and
credentials never enter this store at all.

Four kinds of state, four lifetimes — the manifest is built on exactly this
distinction:

| Kind | Examples | Lifetime | Owner in this spec |
|---|---|---|---|
| Persisted preference | Pane layout per profile | Across restarts, one key per profile | `preferences` + `preferenceAdapter` |
| Ephemeral selection | Active task/project, open panel, view | Window lifetime; re-derived on profile change | `selection` |
| Readiness | Session bootstrap latch + scoped error | Until first ready/failed transition | `readiness` |
| Derived view | Task/project summaries for lists and badges | Recomputed from session truth; never persisted here | `summaries` |

Design drivers: one composition root frozen before mount, an explicit
initialized latch, capability filtering, and host-vs-session plane ownership
(set1-18 §Transferable); lazy mounting with host-kept state (set1-18 bullet
9); derived-state rebuild and lazy materialization (set1-07
§Transferable 4–6); events-are-a-view recovery discipline (set1-02
§Transferable); profile re-keying on account/local switch (set3-07
§Activation occasions, profile-switch row); seam-first and
characterisation-first discipline (delegation playbook rules 2–4).

## Evidence base (paths verified to exist, 2026-12-06)

Indexes and governing docs:

- `docs/reference-agent-map/README.md` (set-one index)
- `docs/second-agent-map/README.md` (set-two index; u9 states row — scoped
  banners/readiness postures rather than one global string)
- `docs/engineering-deep-map/README.md` (set-three index)
- `docs/multimodal-masscode-map/README.md` (set-four index)
- `docs/delegation-playbook.md` (store is a coordinator-only seam, rule 2;
  interface before implementation, rule 3; fixtures before rewrite, rule 4)
- `docs/code-rewrite-p0.md` (layout prefs key; cookie/label/path invariants)

Maps read in full (short citations below: set1 = reference-agent-map,
set3 = engineering-deep-map):

- `docs/reference-agent-map/02-session-turn-model/map.md` (set1-02)
- `docs/reference-agent-map/05-context-management/map.md` (set1-05)
- `docs/reference-agent-map/07-persistence-recovery/map.md` (set1-07)
- `docs/reference-agent-map/14-streaming-events-protocol/map.md` (set1-14)
- `docs/reference-agent-map/18-host-integration/map.md` (set1-18)
- `docs/engineering-deep-map/06-context-windows-models/map.md` (set3-06)
- `docs/engineering-deep-map/07-model-selection-places/map.md` (set3-07)
- `docs/engineering-deep-map/08-system-prompts-deep/map.md` (set3-08)
- `docs/multimodal-masscode-map/01-input-text-only/map.md` (set4-01)
- `docs/multimodal-masscode-map/02-input-images-vision/map.md` (set4-02)
- `docs/multimodal-masscode-map/07-model-modality-capabilities/map.md` (set4-07)
- `docs/second-agent-map/d1-config-providers-deep/map.md` (set2-d1)

Existing host platform (not Code mode; read for host contracts only):
`src/runtime/{api,request,events,retry,encoding,diagnostics,id}.ts`
(the frozen client-configuration seam the composition root consumes) and
`src/host/HostApp.tsx` (currently mounts Chat/Work only; the future Code
surface mounts behind this folder's readiness latch, §ST-07).

Status vocabulary for every task: `to-implement` / `blocked`, always
with the reason where it is not `to-implement`. No state task carries a
parking status (2026-12-06 undefer revision, PLAN §9); this folder had
none to sequence — its only former use of the word was the name of the
set1-07 §Transferable 6 technique, renamed lazy materialization (ST-04).

## Frozen contract — layout persistence (implement against this)

Source: `docs/code-rewrite-p0.md` §Persistence for the key; shape and
bounds below are this spec's frozen v1 design parameters.

- **Key:** `redchats:code-layout:v1:<profile>` in `localStorage`, one key
  per profile identity. No rename, no second layout key, no migration
  during the rewrite.
- **Shape:** `{ width: number, inspector: boolean, tasks: boolean }` —
  inspector-pane width in px and the two pane-visibility **stored
  preferences**. Unknown extra fields on read are ignored for derivation
  **and preserved verbatim on the next write** (the writer never rewrites
  the record from the three-field shape alone — G-43/X-07: a shell-side
  field such as a future `percent` must round-trip, never be silently
  dropped by a state write); missing fields take defaults.
- **Stored vs derived visibility (G-43, recorded alternative — percent
  and derived state do NOT live here):** `inspector`/`tasks` are stored
  user preferences only. Concession-derived closed/open is **computed
  ephemeral view state owned by the shell solver** (`RegionLayout.ts`)
  and is never persisted by this folder; a percent-of-viewport value, if
  the shell adopts one, is likewise shell-ephemeral input to the solver,
  not a state-persisted field in v1. This is the recorded branch of
  G-43/X-07: either the state shape grows (rejected) or percent/derived
  state lives entirely in shell (adopted).
- **Bounds (recorded design parameters):** `width` is rounded and clamped
  to 320–760, default 460; visibility flags default to visible (`true`).
  These numbers are this spec's choice for the new implementation; changing
  them later is a recorded design change, not a migration.
- **Malformed-read outcomes (G-45, exact per row):** missing key → all
  defaults; bad JSON → all defaults; `width` out of range (finite
  number) → **clamped** to 320–760 (not defaulted); `width` wrong-typed
  or non-finite → 460; a visibility flag wrong-typed → `true` for that
  flag only; extra unknown fields → preserved (above); storage denial →
  defaults, no throw. Valid sibling fields are always kept.
- **Scope discipline:** task histories live under IndexedDB scope
  `redchats:code-tasks:v1:` + `JSON[accountId, root]` (P0 §Persistence,
  owned by the session spec). This folder's profile tag and that scope are
  different namespaces; a profile switch re-derives both (§ST-13), and
  neither may leak into the other's key.
- **Security invariants inherited from P0:** cookies only in Rust, `main`
  webview only — this folder holds neither and invokes nothing (§ST-08).

## Complete task list

22 tasks: 22 `to-implement`, 0 `blocked` (revised 2026-12-06 flow-fix:
+ST-22 `keymapOverrides` (K8), sequenced for PLAN F21; earlier +ST-20,
ST-21; ST-07 pulled into Folder 3a per S-06/X-14).

### Persisted preference: layout (ST-P)

- [ ] **ST-01** Freeze and implement the v1 layout contract exactly as in
  §Frozen contract: key `redchats:code-layout:v1:<profile>`, shape
  `{width, inspector, tasks}`, defaults width 460 / both flags visible.
  — P0 §Persistence (key); shape/bounds recorded in this spec. —
  status: to-implement.
- [ ] **ST-02** Profile-tagged writes: store state carries its owning
  profile; a write for profile B bases on B's freshly-read layout and
  touches only B's key — one profile's layout can never land in another
  profile's key. — P0 layout scoping; set1-07 §Transferable 4 (revision/
  owner discipline inside existing records). — status: to-implement.
- [ ] **ST-03** Tolerant, total read per the §Frozen contract malformed
  table (exact outcome per row: clamp vs default vs per-field default),
  never throwing. Unknown extra fields are preserved verbatim through
  the next write. Layout is *derived* state — rebuild-to-default is the
  sanctioned recovery; canonical task or journal data is never rebuilt
  by this folder. — set1-07 §Transferable 5 (backup-and-rebuild only for
  derived state). — status: to-implement.
- [ ] **ST-04** Lazy materialization: reading a profile — including
  first mount of the provider — must not create or rewrite its storage
  key. Persistence happens only after an actual layout change. — set1-07
  §Transferable 6 (don't write until first real state exists). —
  status: to-implement.

### Composition root & readiness (ST-R)

- [ ] **ST-05** One composition root, frozen before mount: the provider
  receives all configuration as immutable construction props (profile,
  initial collections, selection, panel, view, initial layout read). No
  mutable module-global config is read mid-session; no second entry
  point; no pane-local providers. — set1-18 §Transferable bullet 1. —
  status: to-implement.
- [ ] **ST-06** Explicit **initialized latch** as observable store state:
  `readiness: "pending" | "ready" | "failed"` plus a scoped error
  (§ST-15). *Frozen action names (G-45/X-14):* `readiness/ready` and
  `readiness/failed` (plus `readiness/reset` on profile change, ST-13).
  **Setter: the session bootstrap only** — it fires exactly one of
  ready/failed after account-scope load settles or fails (IndexedDB-open
  failure maps to `failed` + scoped error, ST-20); the store owns the
  state, never the setter. Session-needing commands (folder pick, Code
  open, session load) await it instead of firing unchecked invokes.
  Prefetch may still swallow-and-continue so first paint never blocks,
  but readiness must be visible state, not a swallowed promise. —
  set1-18 §Transferable bullet 2. — status: to-implement.
- [ ] **ST-07** Provider placement contract: a single provider instance
  mounts once above the shell for the window; pane unmount/remount never
  resets selection or layout because the provider — not a pane — owns
  them. This folder defines the requirement and exposes no remount hooks;
  the shell folder wires placement. *Sequencing (S-06/X-14):* pulled
  into Folder 3a as a requirement built/tested here; live placement is
  re-checked with fixture panes in Folder 5 — the former sequencing
  note is superseded by Folder 3a placement. — set1-18 bullets 1, 9
  (lazy mounting,
  host-kept state). — status: to-implement.
- [ ] **ST-08** Plane separation, store side: this store holds only
  selection/view/layout/readiness/summaries. It must never hold cookies,
  credentials, run tickets, run keys, abort controllers, pending
  approvals, or task histories — those stay in Rust stores and IndexedDB
  respectively. — set1-18 §Transferable bullet 6. — status:
  to-implement (enforced by type audit, §A-07).
- [ ] **ST-09** Shutdown seam: provider unmount is a no-op for runs and
  storage — it cancels nothing, clears nothing, and persists layout at
  most once (§ST-04). *Write semantics (G-48), stated once:*
  **coalesced-immediate** — `preferenceAdapter.ts` owns exactly one
  pending slot; a change schedules one immediate write, a further change
  before it lands coalesces into that same pending write, and unmount
  flushes the pending write exactly once (max one write, never zero if a
  change is pending, never two). Drain/force-escalation (`cancel_request`
  remove-first, window close) is owned by session + Rust (RP-F10), never
  by store teardown. — set1-18 §Transferable bullet 8. — status:
  to-implement.

### Selection, summaries & scoped status (ST-S)

- [ ] **ST-10** Summaries are derived views, single-sourced:
  `TaskSummary`/`ProjectSummary` shapes here are projections of
  session-owned records (one shape, derivation owned with the session
  spec); this store never persists task history itself and is never a
  second writer to IndexedDB. Recovery re-derives truth from persisted
  session records; store summaries are a view. *Field lists (G-44,
  normative):* `TaskSummary { id, title, projectId?, derivedStatus,
  elapsedMs?, pendingCount, updatedAt? }` where `derivedStatus` and
  `elapsedMs` are pure derivations of persisted turn facts (never
  stored booleans); `ProjectSummary { id, root, label?, taskCount }`.
  Derivation function lives in `summaries.ts`; its **inputs** (record
  fields above) are owned/guaranteed by session `record/schema.ts`.
  *Structural-inputs rule (flow-fix F-12):* F3a `summaries.ts` defines
  its input structurally from this field list and imports nothing from
  `session/`; F4a `record/schema.ts` must satisfy that shape (checked
  by A-08 at Folder 4 end).
  *Catalog boundary (research-gap a):* this folder never holds or
  persists catalog/modality fields — local capability fields flow
  bridge → session → picker data; summaries carry derived run facts
  only. — set1-02 §Transferable ("Events are a view"); set1-07 writer
  discipline. — status: to-implement.
- [ ] **ST-11** Removal clears selection: removing the active task or
  project also nulls the matching active id; the reducer alone never
  leaves a dangling selection pointing at a removed row. — set1-18
  bullet 9 (host-kept, coherent state). — status: to-implement.
- [ ] **ST-12** `showView` semantics: showing the inspector/tasks pane
  also un-hides that pane's layout visibility flag; plain view changes
  never touch visibility flags. Pane identity survives toggles. —
  set1-18 bullet 9. — status: to-implement.
- [ ] **ST-13** Profile switch re-derives selection: when the profile
  prop changes, active task/project/panel/layout re-derive from the new
  profile (fresh read or new initials); profile A's selection must never
  render under profile B, whose task scope is re-keyed by account/root.
  *Owner (G-46):* the re-read + `readiness/reset` dispatch lives in
  `provider.tsx` (profile-change effect) — one named place, never
  per-pane effects. — set3-07 §Activation occasions (profile-switch
  row); set1-18 bullet 9. — status: to-implement.
- [ ] **ST-14** Run/busy state stays out of the store: single-flight run
  ownership lives in the session loop; the store exposes at most derived
  pending flags for badges, never a second run registry or controller.
  — set1-02 (one active run; Rust single active run); set1-18 bullet 6.
  — status: to-implement.
- [ ] **ST-15** Scoped status, not one global string: readiness and
  storage errors are typed, scoped fields with inert/blocked/ready
  postures, replacing any single-string global error. *Banner rule
  (G-49/X-13), one type one owner:* errors-observability defines
  `Banner = {id, scope, message, retryAction?: {label, actionId},
  dismissible}` (data only — no callbacks ever in store state; the shell
  maps `actionId` to its handler registry). This store holds banner
  *slices* of that type (push/dismiss/retry-action dispatch here,
  rendering owned by errors' `BannerStack.tsx` mounted by shell).
  `readiness.error` is exactly `{code, message, scope: "readiness"}`
  (G-45) — a banner with that scope, not a second shape; `code` carries
  errors-E1 codes where applicable (bridge `faults.ts` mirror). Panes
  own their local messages; per-surface slots are added by owning
  folders as banners of the one type. — set-two index u9 headline
  (scoped banner stacks, designed states); set1-18 bullet 2 (observable
  readiness). — status: to-implement.
- [ ] **ST-16** Revision discipline for persisted-adjacent values: the
  profile tag is the revision analogue for layout (§ST-02); any future
  persisted field added here must carry its scope tag — no write without
  its scope, no cross-scope overwrite. Cross-window writer locking has
  no `localStorage` analogue and is explicitly not invented here. —
  set1-07 §Transferable 4 (including its unverified-lock caveat). —
  status: to-implement.

### Seam discipline & governance (ST-G)

- [ ] **ST-17** Seam first: store types, selector signatures, layout
  actions, and readiness transitions land as the typed interface before
  shell/session consumers build against it; consumers use selectors,
  never raw dispatch shapes. — delegation playbook rule 3. — status:
  to-implement.
- [ ] **ST-18** Characterisation fixtures before greenfield files:
  hand-authored goldens for layout read/bounds/profile-isolation,
  removal-clears-selection, `showView`, profile re-derivation, and
  readiness transitions. Oracles are written from §Frozen contract and
  the maps (deleted code cannot be captured) and are never
  auto-regenerated. — delegation playbook rule 4 (adapted oracle). —
  status: to-implement.
- [ ] **ST-19** Coordinator-only ownership and size discipline: this
  folder is a coordinator-owned seam (delegation rule 2 names the store
  explicitly); worker agents consume it, never co-edit it. Implementing
  PR ≤ ~600 changed lines excluding fixtures; preference codec,
  persistence adapter, selection reducer, readiness machine, and
  provider are separate files from the start so none crosses its budget
  as features land. — delegation playbook rules 2, 5. — status:
  to-implement (process gate on the implementing PR).
- [ ] **ST-20** Latch setter wiring + failure table (G-46): session
  bootstrap dispatches exactly one of `readiness/ready` /
  `readiness/failed`; failure-mode table — IndexedDB-open failure ⇒
  `failed` + scoped error `{code:"storage-unavailable",…}`; account-scope
  load failure ⇒ `failed` with cause class; success ⇒ `ready`. The
  dispatch site is the session bootstrap (HST-1 consumer side); this
  folder owns only the transition + guard. — status: to-implement.
- [ ] **ST-21** Concrete profile ids + choice persistence (G-47):
  account profile id = the account id string supplied in the frozen
  construction props (opaque to this folder; **sole live profile**);
  former local profile id `redchats:desktop-local:v1` (historically
  shared with session LP-5) is **REJECTED/historical under D-LOCAL=B
  (decided 2026-12-06)** — no local profile is created, session LP-5
  rejected, id never instantiated. **Persistence
  decision (recorded):** no profile choice is persisted — a restart
  reverts to the account profile (former account/local-choice text
  historical under B); no silent local resurrection. —
  status: to-implement (account id; local id retagged rejected/B).
- [ ] **ST-22** `keymapOverrides` preference (K8, PLAN F21):
  user keybinding overrides on stable action ids, persisted via
  `preferenceAdapter.ts` under its own profile-tagged key
  `redchats:code-keymap:v1:<profile>` (shape
  `{overrides: Record<string,string>}`; absent = no overrides;
  malformed or wrong-typed entries are dropped per entry, never
  thrown). **The frozen layout shape `{width, inspector, tasks}` and
  its key are untouched** — overrides are a separate preference
  record owned by the same adapter, never extra layout fields.
  Sequenced at PLAN F21 start as the K8 remapping prerequisite
  (keyboard K8 consumes via selectors; the keyboard-owned binding
  table stays the only action-id source). — keyboard-focus K8
  (stable ids); set1-18 §Transferable (persisted-preference
  lifetime). — status: to-implement (F21).

## File manifest (greenfield — new structures, not copies)

Grouping principle: one file per lifetime in §Purpose; pure modules
(codec, reducers, latch machine, derivation) contain no React and no
storage I/O; exactly one file touches storage; exactly one file is React.
This spec's own size rule: ≤300 lines target per file (review at 400).

| New file | Responsibility (tasks) | Budget |
|---|---|---|
| `src/code-mode/store/index.ts` | Public barrel: provider, selector hooks, types. No logic (§ST-17). | ≤60 |
| `src/code-mode/store/preferences.ts` | Layout codec, pure: defaults, clamp/round, tolerant parse of unknown input (§ST-01, §ST-03). No React, no I/O. | ≤200 |
| `src/code-mode/store/preferenceAdapter.ts` | Keyed persistence edge: profile-tagged read, write-on-change only (§ST-02, §ST-04, §ST-16); also owns the ST-22 `keymapOverrides` preference under its own profile-tagged key (layout shape untouched). The only file that touches `localStorage`. | ≤200 |
| `src/code-mode/store/selection.ts` | Pure selection reducer: active task/project, panels, view, removal-clears, `showView`, profile-change reset (§ST-11…§ST-13). No React, no storage. | ≤300 |
| `src/code-mode/store/readiness.ts` | Readiness latch machine + scoped-error shape + await-guards (§ST-06, §ST-15). Pure transitions, named actions. | ≤200 |
| `src/code-mode/store/summaries.ts` | Pure derivation of task/project summaries from session records; the single summary shape (§ST-10, §ST-14). | ≤250 |
| `src/code-mode/store/provider.tsx` | Composition wiring only: frozen props, reducer+adapter+latch assembly, persist-on-change effect (coalesced-immediate flush, §ST-09), profile-change re-read + reset dispatch (§ST-13), no-op unmount. Single instance (§ST-07). | ≤250 |
| `src/code-mode/store/useStore.ts` | Selector hooks (`useCodeStore`, layout/view/panel/task/project/readiness selectors); throws outside provider (§ST-17). | ≤250 |
| `src/code-mode/store/*.test.ts` (beside modules) | Hand-authored fixture tables (§ST-18). | ≤300 each |

No other file may be created here. Forbidden in this folder: IndexedDB,
`invoke` (bridge/session own host calls), cookies/headers, run
controllers, task-history types beyond the derived summaries (§ST-10),
`packages/chat-ui` imports (shared-UI needs are website-first,
delegation playbook §Boundaries).

## Boundaries (frozen contract)

1. **Layout key/shape frozen** (§Frozen contract): key per profile,
   `{width, inspector, tasks}` (stored preferences; derived visibility
   and percent are shell-ephemeral, never persisted here), recorded
   bounds/defaults, unknown fields preserved on write. A rename needs
   a recorded decision plus migration note per P0.
2. **Plane separation** (§ST-08/§ST-14): no credentials, tickets, runs,
   approvals, or histories in this store — ever. A future feature that
   seems to need one belongs to Rust/session; the store holds a derived
   badge at most.
3. **Single writer per persisted value**: session owns IndexedDB
   histories; this folder owns only the layout key (§ST-10). Two writers
   to one value is a defect.
4. **Provider singular and frozen-propped** (§ST-05/§ST-07): no global
   mutable config, no second mount, no pane-local providers.
5. **Readiness observable, not swallowed** (§ST-06): prefetch may fail
   quietly for first paint, but latch state must say so, scoped
   (§ST-15).

## Acceptance criteria (checkable)

- [ ] **A-01** Layout round-trip: a pre-seeded
  `redchats:code-layout:v1:<profile>` value reads back as identical
  `{width, inspector, tasks}`; a record carrying an unknown extra field
  round-trips it unchanged through a state write (G-43); a pure
  read/mount leaves the `localStorage` key set unchanged (§ST-01, §ST-04).
- [ ] **A-02** Profile isolation: change layout under profile A, switch
  `profile` prop to B — rendered layout is B's, B's key untouched until a
  B change, A's key unchanged throughout; selection re-derives with no
  A-row visible under B (§ST-02, §ST-13).
- [ ] **A-03** Malformed-storage table with exact expected result per
  row (§Frozen contract/G-45): missing key → defaults; bad JSON →
  defaults; oversize/negative width → clamped 320/760; wrong-typed
  width → 460; wrong-typed flag → `true` (that flag only); extra fields
  → preserved; storage denial → defaults; no throw in any row (§ST-03).
- [ ] **A-04** Readiness transitions: starts `pending`;
  `readiness/ready` fires exactly once (repeat is a tested no-op);
  `readiness/failed` carries `{code, message, scope:"readiness"}`;
  session-needing guard blocks while `pending`; profile change fires
  `readiness/reset` (§ST-06, §ST-15, ST-20).
- [ ] **A-05** Removal: removing the active task nulls `activeTaskId`,
  removing a non-active task leaves it; same for projects (§ST-11).
- [ ] **A-06** `showView("inspector")` sets view and `inspector:true`;
  plain `setView` leaves both flags untouched (§ST-12).
- [ ] **A-07** Type/dependency audit: grep for
  `cookie|ticket|RunKey|AbortController|indexedDB|invoke(` under
  `src/code-mode/store/` returns nothing (§ST-08, §ST-14, manifest
  bans).
- [ ] **A-08** Exactly one `TaskSummary`/`ProjectSummary` definition
  exists across `store/` + `session/` — checked at **Folder 4 end**, not
  Folder 3 (S-06: derivation inputs land with session) (§ST-10).
- [ ] **A-09** Unmount test: provider unmount calls no cancel/clear and
  flushes a pending coalesced write exactly once (never zero with a
  pending change, never two) (§ST-04, §ST-09/G-48).
- [ ] **A-10** All manifest files within budget (§ST-19); typecheck/build
  green; combined-tree gate on the integration branch green before any
  "done" claim — implemented-unverified until then (delegation playbook
  §Execution loop).
- [ ] **A-11** `keymapOverrides` round-trip (ST-22): overrides set under
  profile A read back identical under A and absent under B; malformed
  entries dropped per entry; the layout record under
  `redchats:code-layout:v1:<profile>` is byte-identical before/after
  (frozen layout shape untouched).

## Status

Spec complete 2026-12-06. Greenfield implementation not started.
**22 tasks: 22 to-implement, 0 blocked** (ST-22 sequenced in PLAN F21 as
the K8 prerequisite). Everything else is implementable in this folder once the
bridge seam types it consumes are frozen; readiness *consumption* by
session is owned by the session spec (its HST tasks), readiness *state*
is owned here.
