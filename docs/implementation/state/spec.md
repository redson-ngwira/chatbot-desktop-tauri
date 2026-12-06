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
9); derived-state rebuild and deferred materialization (set1-07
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

Status vocabulary for every task: `to-implement` / `deferred` / `blocked`,
always with the reason where it is not `to-implement`.

## Frozen contract — layout persistence (implement against this)

Source: `docs/code-rewrite-p0.md` §Persistence for the key; shape and
bounds below are this spec's frozen v1 design parameters.

- **Key:** `redchats:code-layout:v1:<profile>` in `localStorage`, one key
  per profile identity. No rename, no second layout key, no migration
  during the rewrite.
- **Shape:** `{ width: number, inspector: boolean, tasks: boolean }` —
  inspector-pane width in px and the two pane-visibility flags. Unknown
  extra fields on read are ignored (forward-compatible); missing fields
  take defaults.
- **Bounds (recorded design parameters):** `width` is rounded and clamped
  to 320–760, default 460; visibility flags default to visible (`true`).
  These numbers are this spec's choice for the new implementation; changing
  them later is a recorded design change, not a migration.
- **Scope discipline:** task histories live under IndexedDB scope
  `redchats:code-tasks:v1:` + `JSON[accountId, root]` (P0 §Persistence,
  owned by the session spec). This folder's profile tag and that scope are
  different namespaces; a profile switch re-derives both (§ST-13), and
  neither may leak into the other's key.
- **Security invariants inherited from P0:** cookies only in Rust, `main`
  webview only — this folder holds neither and invokes nothing (§ST-08).

## Complete task list

19 tasks: 18 `to-implement`, 1 `deferred`, 0 `blocked`.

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
- [ ] **ST-03** Tolerant, total read: missing key, malformed JSON,
  out-of-range width, wrong-typed fields, or storage denial all yield
  defaults (or the valid subset) and never throw. Layout is *derived*
  state — rebuild-to-default is the sanctioned recovery; canonical task
  or journal data is never rebuilt by this folder. — set1-07
  §Transferable 5 (backup-and-rebuild only for derived state). —
  status: to-implement.
- [ ] **ST-04** Deferred materialization: reading a profile — including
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
  (§ST-15), set once by the host/session bootstrap. Session-needing
  commands (folder pick, Code open, session load) await it instead of
  firing unchecked invokes. Prefetch may still swallow-and-continue so
  first paint never blocks, but readiness must be visible state, not a
  swallowed promise. — set1-18 §Transferable bullet 2. — status:
  to-implement.
- [ ] **ST-07** Provider placement contract: a single provider instance
  mounts once above the shell for the window; pane unmount/remount never
  resets selection or layout because the provider — not a pane — owns
  them. This folder defines the requirement and exposes no remount hooks;
  the shell folder wires placement. — set1-18 bullets 1, 9 (lazy
  mounting, host-kept state). — status: deferred (depends on the shell
  folder, which follows store/session in folder order; sequencing is the
  sanctioned alternative to stubs — delegation playbook rule 3).
- [ ] **ST-08** Plane separation, store side: this store holds only
  selection/view/layout/readiness/summaries. It must never hold cookies,
  credentials, run tickets, run keys, abort controllers, pending
  approvals, or task histories — those stay in Rust stores and IndexedDB
  respectively. — set1-18 §Transferable bullet 6. — status:
  to-implement (enforced by type audit, §A-07).
- [ ] **ST-09** Shutdown seam: provider unmount is a no-op for runs and
  storage — it cancels nothing, clears nothing, and persists layout at
  most once (§ST-04). Drain/force-escalation (`cancel_request`
  remove-first, window close) is owned by session + Rust, never by store
  teardown. — set1-18 §Transferable bullet 8. — status: to-implement.

### Selection, summaries & scoped status (ST-S)

- [ ] **ST-10** Summaries are derived views, single-sourced:
  `TaskSummary`/`ProjectSummary` shapes here are projections of
  session-owned records (one shape, derivation owned with the session
  spec); this store never persists task history itself and is never a
  second writer to IndexedDB. Recovery re-derives truth from persisted
  session records; store summaries are a view. — set1-02 §Transferable
  ("Events are a view"); set1-07 writer discipline. — status:
  to-implement.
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
  — set3-07 §Activation occasions (profile-switch row); set1-18 bullet 9.
  — status: to-implement.
- [ ] **ST-14** Run/busy state stays out of the store: single-flight run
  ownership lives in the session loop; the store exposes at most derived
  pending flags for badges, never a second run registry or controller.
  — set1-02 (one active run; Rust single active run); set1-18 bullet 6.
  — status: to-implement.
- [ ] **ST-15** Scoped status, not one global string: readiness and
  storage errors are typed, scoped fields (e.g. `readiness.error`,
  per-surface slots added by owning folders) with inert/blocked/ready
  postures, replacing any single-string global error. This folder owns
  the shape; panes own their messages. — set-two index u9 headline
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

## File manifest (greenfield — new structures, not copies)

Grouping principle: one file per lifetime in §Purpose; pure modules
(codec, reducers, latch machine, derivation) contain no React and no
storage I/O; exactly one file touches storage; exactly one file is React.
This spec's own size rule: ≤300 lines target per file (review at 400).

| New file | Responsibility (tasks) | Budget |
|---|---|---|
| `src/code-mode/store/index.ts` | Public barrel: provider, selector hooks, types. No logic (§ST-17). | ≤60 |
| `src/code-mode/store/preferences.ts` | Layout codec, pure: defaults, clamp/round, tolerant parse of unknown input (§ST-01, §ST-03). No React, no I/O. | ≤200 |
| `src/code-mode/store/preferenceAdapter.ts` | Keyed persistence edge: profile-tagged read, write-on-change only (§ST-02, §ST-04, §ST-16). The only file that touches `localStorage`. | ≤200 |
| `src/code-mode/store/selection.ts` | Pure selection reducer: active task/project, panels, view, removal-clears, `showView`, profile-change reset (§ST-11…§ST-13). No React, no storage. | ≤300 |
| `src/code-mode/store/readiness.ts` | Readiness latch machine + scoped-error shape + await-guards (§ST-06, §ST-15). Pure transitions, named actions. | ≤200 |
| `src/code-mode/store/summaries.ts` | Pure derivation of task/project summaries from session records; the single summary shape (§ST-10, §ST-14). | ≤250 |
| `src/code-mode/store/provider.tsx` | Composition wiring only: frozen props, reducer+adapter+latch assembly, persist-on-change effect, no-op unmount (§ST-05, §ST-09). Single instance (§ST-07). | ≤250 |
| `src/code-mode/store/useStore.ts` | Selector hooks (`useCodeStore`, layout/view/panel/task/project/readiness selectors); throws outside provider (§ST-17). | ≤250 |
| `src/code-mode/store/*.test.ts` (beside modules) | Hand-authored fixture tables (§ST-18). | ≤300 each |

No other file may be created here. Forbidden in this folder: IndexedDB,
`invoke` (bridge/session own host calls), cookies/headers, run
controllers, task-history types beyond the derived summaries (§ST-10),
`packages/chat-ui` imports (shared-UI needs are website-first,
delegation playbook §Boundaries).

## Boundaries (frozen contract)

1. **Layout key/shape frozen** (§Frozen contract): key per profile,
   `{width, inspector, tasks}`, recorded bounds/defaults. A rename needs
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
  `{width, inspector, tasks}`; a pure read/mount leaves the
  `localStorage` key set unchanged (§ST-01, §ST-04).
- [ ] **A-02** Profile isolation: change layout under profile A, switch
  `profile` prop to B — rendered layout is B's, B's key untouched until a
  B change, A's key unchanged throughout; selection re-derives with no
  A-row visible under B (§ST-02, §ST-13).
- [ ] **A-03** Malformed-storage table (missing key, bad JSON, negative
  or oversize width, wrong-typed flags, extra unknown fields): defaults
  or exact valid subset per §Frozen contract; no throw in any row
  (§ST-03).
- [ ] **A-04** Readiness transitions: starts `pending`; named action →
  `ready` exactly once (repeat set is a tested no-op); failure carries
  the scoped error; session-needing guard blocks while `pending`
  (§ST-06, §ST-15).
- [ ] **A-05** Removal: removing the active task nulls `activeTaskId`,
  removing a non-active task leaves it; same for projects (§ST-11).
- [ ] **A-06** `showView("inspector")` sets view and `inspector:true`;
  plain `setView` leaves both flags untouched (§ST-12).
- [ ] **A-07** Type/dependency audit: grep for
  `cookie|ticket|RunKey|AbortController|indexedDB|invoke(` under
  `src/code-mode/store/` returns nothing (§ST-08, §ST-14, manifest
  bans).
- [ ] **A-08** Exactly one `TaskSummary`/`ProjectSummary` definition
  exists across `store/` + `session/` after cutover (§ST-10; session
  spec owns derivation inputs).
- [ ] **A-09** Unmount test: provider unmount calls no cancel/clear and
  writes layout at most once for a pending change (§ST-04, §ST-09).
- [ ] **A-10** All manifest files within budget (§ST-19); typecheck/build
  green; combined-tree gate on the integration branch green before any
  "done" claim — implemented-unverified until then (delegation playbook
  §Execution loop).

## Status

Spec complete 2026-12-06. Greenfield implementation not started.
**19 tasks: 18 to-implement, 1 deferred (ST-07 shell placement), 0
blocked.** Everything else is implementable in this folder once the
bridge seam types it consumes are frozen; readiness *consumption* by
session is owned by the session spec (its HST tasks), readiness *state*
is owned here.
