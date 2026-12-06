# state — implementation spec (folder 3a: client store, layout persistence, readiness seam)

Status: **spec complete, greenfield implementation not started.** Date: 2026-12-06.
Governs: `src/code-next/state/` only. Order: folder 3 in
`docs/implementation/README.md` (`state/` + `session/`; this spec is the
`state/` half, `docs/implementation/session/spec.md` is the `features/session/` half).

> **Greenfield rule (binding, coordinator order 2026-12-06).** This folder is
> implemented **greenfield from the researched principles cited below** — new
> files and structures designed from this spec. It is **NOT a port** of the
> current `src/code-next/state/` files or of any old `src/code/` files. The
> existing tree may be cited only for **frozen contracts** (the layout storage
> key/shape in `docs/code-rewrite-p0.md`, and command names where the store
> must never duplicate them). Every task below is derived from a transferable
> item in a cited map, not from the current file structure. Status
> `done-in-current-tree` means only that the frozen contract / behavior is
> already evidenced in the existing tree; the greenfield files must still be
> written fresh from this spec and re-prove it under Acceptance criteria.
> Existing files are deleted folder-by-folder at cutover, never copied.

## Purpose

`state/` is the Code workspace's **ephemeral client store**: what the shell
remembers while the window lives — selected task/project/panel, shell view,
and the persisted pane layout — plus the **readiness seam** other folders
await before issuing session-needing commands. It is deliberately *not* a
second database: task histories, checkpoints, approvals, and runs are owned
by `features/session/` (IndexedDB) and Rust (journal/tickets), and credentials
never enter this store at all.

Design drivers: one composition root frozen before mount, an explicit
initialized latch, capability filtering, and host-vs-session plane ownership
(`docs/reference-agent-map/18-host-integration/map.md` §Transferable);
lazy mounting with host-kept state (`18` bullet 9); the frozen layout key and
profile scoping (`docs/code-rewrite-p0.md` §Persistence); committed-prefix /
revision discipline applied to the one persisted thing this folder owns
(`docs/reference-agent-map/07-persistence-recovery/map.md` §Transferable 4, 6);
derived-views-not-truth for task lists
(`docs/reference-agent-map/02-session-turn-model/map.md` §Transferable,
"Events are a view"); coordinator-only seam discipline and
characterisation-first (`docs/delegation-playbook.md` rules 2–4;
`docs/implementation/README.md` rules 1–6). Budgets from
`docs/file-size-guidelines/map.md`.

## Source maps (exact paths — read in full before writing this folder)

At-large indexes (all four sets + governing docs):

- `docs/reference-agent-map/README.md` — set-one index; lessons 1–6 (esp. 1: background work needs owner/id/drain; 6: borrow behaviors, keep keys stable).
- `docs/second-agent-map/README.md` — set-two index (u9 states row: scoped banners/readiness posture vs one global string; u10 row: per-run frozen mode).
- `docs/engineering-deep-map/README.md` — set-three index.
- `docs/multimodal-masscode-map/README.md` — set-four index.
- `docs/delegation-playbook.md` — store is a **coordinator-only file** (rule 2); freeze seam first (rule 3); fixtures before rewrite (rule 4).
- `docs/code-rewrite-p0.md` — layout prefs `redchats:code-layout:v1:<profile>`; cookies/label/path invariants.
- `docs/implementation/README.md` — folder 3 depends on bridge; stubs for unfinished folders forbidden.

Fully read, governing this spec:

- `docs/reference-agent-map/18-host-integration/map.md` — §Transferable bullets 1, 2, 6, 8, 9 are this folder's spine; boundaries (label gate, cookie plane).
- `docs/reference-agent-map/02-session-turn-model/map.md` — §Transferable: events are a view; recovery re-derives from persisted turns; writer discipline.
- `docs/reference-agent-map/07-persistence-recovery/map.md` — §Transferable 4 (revision-checked writes), 5 (rebuild derived only), 6 (deferred materialization).
- Supporting: `docs/reference-agent-map/14-streaming-events-protocol/map.md` (store must not own stream state beyond ephemeral view), `docs/file-size-guidelines/map.md` (component/hook budgets), `docs/engineering-deep-map/07-model-selection-places/map.md` (profile switch re-keys scope — store selection must not leak across profiles, §Activation/profile-switch row).

Verified frozen-contract endpoints (exist, read 2026-12-06):
`src-tauri/src/lib.rs` (78 lines; `.manage()` registries + label gate),
`src/runtime/api.ts` (48; `configureClient` seam the composition root freezes),
`src/code-next/state/layoutStorage.ts` (60 — cited for the frozen key/shape
and width bounds only, see Current code).

## Current code — existing tree (to be replaced folder-by-folder, NOT copied)

Measured 2026-12-06 (`wc -l`). Cited solely for frozen contracts (layout key,
shape, bounds) and replacement scale; the greenfield manifest below is a new
structure, not a copy of this layout.

| Existing file (replaced, not copied) | Lines | Frozen-contract evidence extracted |
|---|---|---|
| `src/code-next/state/types.ts` | 132 | `LayoutState{width,inspector,tasks}`, `ShellView`, `InspectorPanel`, summary shapes. |
| `src/code-next/state/layoutStorage.ts` | 60 | Key `redchats:code-layout:v1:<profile>`; width clamp 320–760, default 460; tolerant read (missing/malformed → defaults, never throws). |
| `src/code-next/state/store.tsx` | 390 | Profile-tagged layout reducer (a profile switch never writes one profile's layout into another's key); remove-task/project also clears selection; `showView` un-hides the requested pane. Watch-size (>300) per file-size guidelines. |

Verified gaps the task list closes (evidence only): no initialized/readiness
state exists anywhere in `state/` (grep for latch/readiness = 0 hits — ST-06);
selection (`activeTaskId/activeProjectId`) is `useState` seeded once from
props, so a `profile` prop change does **not** re-derive selection (ST-24);
the provider persists layout on mount even when nothing changed, i.e. read
materializes storage (ST-15); a duplicate task-summary shape also lives in
the session tree (ST-11).

## Complete task list

Every transferable item governing `state/` from the cited maps is one task.
Items whose producer lives elsewhere (HostApp latch wiring, shell mounting)
are stated as seam requirements with the owning folder named — this folder
defines the observable state; it does not reach into `shell/` or `src/host/`.

### Frozen layout persistence (P0)

- [ ] **ST-01** Persisted layout keeps the frozen key `redchats:code-layout:v1:<profile>` and JSON shape `{width, inspector, tasks}`; no migration, no rename. — `docs/code-rewrite-p0.md` §Persistence. — status: done-in-current-tree (contract evidenced above; greenfield re-proves under A-01).
- [ ] **ST-02** Layout writes are profile-tagged: state carries its owning profile, a write for profile B bases on B's freshly-read layout, and the persistence effect writes only the current profile's key — one profile's layout can never land in another's key. — P0 layout scoping; set-one `07` §Transferable 4 (revision/owner discipline inside existing records). — status: done-in-current-tree.
- [ ] **ST-03** Layout read is tolerant and total: width rounded/clamped 320–760 (default 460), visibility flags default visible, any missing/malformed/storage-denied input yields defaults and never throws. Corrupt layout is *derived* state — rebuild-to-default is the sanctioned recovery; canonical task/journal data is never rebuilt by this folder. — set-one `07` §Transferable 5 (backup/rebuild only for derived state). — status: done-in-current-tree.
- [ ] **ST-04** Deferred materialization for layout: reading a profile (including first mount) must not create/rewrite its storage key; persistence happens only after an actual user pane change. — set-one `07` §Transferable 6 (don't write until first real state exists). — status: to-implement (existing provider writes on mount — evidence above).

### Composition root & readiness seam (set-one 18)

- [ ] **ST-05** One composition root, frozen before mount: the store provider receives all configuration as immutable props at construction (`profile`, initial collections/selection/panel/view); no mutable module-global config is read mid-session, and there is no second entry point. — set-one `18` §Transferable bullet 1. — status: done-in-current-tree (state half; shell placement is ST-07).
- [ ] **ST-06** Explicit **initialized latch** as observable store state: `readiness: "pending"|"ready"` (plus scoped error, ST-23), set once by the host's session bootstrap; session-needing commands (folder pick, Code open, session load) await it instead of firing unchecked invokes. Prefetch stays swallow-and-continue so first paint never blocks, but readiness becomes visible state, not a swallowed promise. — set-one `18` §Transferable bullet 2. — status: to-implement (verified absent).
- [ ] **ST-07** Provider placement contract: `CodeStoreProvider` mounts once above the shell (single instance for the window); pane unmount/remount never resets selection or layout because the provider — not a pane — owns them. Shell folder (order 4) wires this; state defines the requirement and exposes no remount hooks. — set-one `18` bullets 1, 9 (lazy mounting, host-kept state). — status: deferred-with-reason (depends on the `shell/` folder, which follows state/session per `docs/implementation/README.md` order; sequencing is the sanctioned alternative to stubs).
- [ ] **ST-08** Host-vs-session plane, store side: this store holds only ephemeral selection/view/layout/readiness. It must never hold cookies, run tickets, `RunKey`s, credentials, pending approvals, or task histories — those stay in Rust `.manage()` stores and IndexedDB respectively. — set-one `18` §Transferable bullet 6. — status: done-in-current-tree (type audit: `CodeStoreState` = summaries + view only).
- [ ] **ST-09** Shared registries remain host-owned: the store exposes no registry keyed by task/run for credentials/tickets; any future cross-surface registry is a Rust `.manage()` store, with React holding only the ephemeral mirror. — set-one `18` bullet 6. — status: done-in-current-tree (design rule recorded; verified host side in `lib.rs`).
- [ ] **ST-10** Shutdown seam: provider unmount is a no-op for runs/storage — it cancels nothing, clears nothing, and writes layout at most once (ST-04). Drain/force-escalation (`cancel_request` remove-first, window-close) is owned by session + Rust, never by store teardown. — set-one `18` §Transferable bullet 8. — status: to-implement (behavior is absence-of-handlers today; the contract + test are new).
- [ ] **ST-11** Summaries are derived views, single-sourced: `TaskSummary/ProjectSummary` in the store are projections of session/bridge data (one shape, one derivation owned with the session spec); the store never persists `TaskHistory` itself and never becomes a second writer to IndexedDB. — set-one `02` §Transferable ("Events are a view"; future feeds re-read IndexedDB as truth); set-one `07` writer discipline. — status: to-implement (duplicate summary shape exists in the session tree today — evidence above).

### Selection, profile switching & scoped status

- [ ] **ST-12** Removal clears selection: `removeTask/removeProject` also null the matching active id when it pointed at the removed row; raw reducer removes alone never leave a dangling selection. — set-one `18` bullet 9 (host-kept, coherent state); delegation rule 2 (seam correctness). — status: done-in-current-tree.
- [ ] **ST-13** `showView` semantics: showing `inspector`/`tasks` also un-hides that pane's layout flag; `setView` never touches visibility. Narrow-layout region identity survives pane toggles. — set-one `18` bullet 9. — status: done-in-current-tree.
- [ ] **ST-14** Profile switch re-derives selection: when the `profile` prop changes, active task/project/panel/layout re-derive from the new profile (fresh read or new initials); stale selection from profile A must never render under profile B, whose task scope is re-keyed by `[accountId, root]`. — set3 `07` §Activation (profile switch), set-one `18` bullet 9. — status: to-implement (verified gap above).
- [ ] **ST-15** Busy/run state stays out of the store: single-flight run ownership (`active` controller/key) lives in the session hook; the store exposes at most derived `pending` flags for badges, never a second run registry. — set-one `02` (one `active{controller,key}`; Rust single `active_run`), set-one `18` bullet 6. — status: done-in-current-tree (audit rule for greenfield types).
- [ ] **ST-16** Scoped status instead of one global string: readiness/storage errors are typed, scoped fields (`readiness.error`, per-surface slots added by owning folders) replacing the single-string global error pattern; the store owns the *shape*, panes own their messages. — set-two index u9 headline (scoped banner stacks, inert/blocked/ready postures); set-one `18` bullet 2 (observable readiness). — status: to-implement.
- [ ] **ST-17** Revision discipline for store-held persisted-adjacent values: layout writes carry the profile tag as their revision analogue (ST-02); any future persisted field added here must follow the same rule — no write without its scope tag, no cross-scope overwrite. Cross-window writer locking has no localStorage analogue and is explicitly not invented here. — set-one `07` §Transferable 4 (incl. its unverified-lock caveat). — status: done-in-current-tree (ST-02 instance; rule for extensions).

### Seam discipline, fixtures & budgets (delegation playbook)

- [ ] **ST-18** Frozen seam first: `CodeStoreContextValue`, selector-hook signatures, and layout actions are landed as the typed interface before shell/conversation consumers build against it; consumers use selectors, never raw dispatch shapes. — `docs/delegation-playbook.md` rule 3. — status: done-in-current-tree (interface exists; greenfield must land it first in its own slice).
- [ ] **ST-19** Characterisation fixtures before greenfield rewrite: hand-authored goldens for layout read/bound/profile-isolation, removal-clears-selection, `showView`, and readiness transitions; oracles never auto-regenerated. — `docs/delegation-playbook.md` rule 4. — status: to-implement.
- [ ] **ST-20** Coordinator-only ownership: `state/` is a coordinator-owned seam (delegation rule 2 names the store explicitly); worker agents consume it, never co-edit it. PR ≤ ~600 changed lines excl. fixtures. — `docs/delegation-playbook.md` rules 2, 5. — status: to-implement (process gate on the implementing PR).
- [ ] **ST-21** Size budgets enforced by structure: provider, reducers, layout persistence, and selectors are separate files from the start so no file crosses the watch line as features land (the existing 390-line provider is the anti-pattern evidence). — `docs/file-size-guidelines/map.md` (component ≤250 target/400 review; hook ≤300/450). — status: to-implement (manifest below).
- [ ] **ST-22** No `packages/chat-ui/**` dependency: store types/hooks are Code-local; shared-UI needs go website-first in their own slice. — `docs/delegation-playbook.md` §Boundaries; `docs/code-rewrite-p0.md` decision. — status: done-in-current-tree (zero imports from chat-ui in this folder — audit rule).
- [ ] **ST-23** Readiness/error transitions are reducer-explicit (no ad-hoc setters scattered by consumers): `pending → ready`, `pending → failed(scoped error)`, and profile-change reset are named actions with tests. — set-one `18` bullet 2 (named latch); set-two u9 (designed states). — status: to-implement (with ST-06/ST-16).
- [ ] **ST-24** Mount-time needs flow through the latch, not fresh unchecked invokes: any store action that would trigger folder/session work declares its readiness precondition in its type/guard. — set-one `18` bullet 9. — status: to-implement (depends ST-06; shell/session wiring in their specs).

## File manifest with budgets (greenfield — new structures, NOT copies)

| New file | Responsibility (derived from tasks above) | Budget |
|---|---|---|
| `src/code-next/state/storeShape.ts` | All types: summaries, `LayoutState`, view/panel, readiness + scoped-error shape, context value, actions (ST-05, ST-08, ST-16, ST-18, ST-23). | ≤300 |
| `src/code-next/state/layout.ts` | Layout key/bounds/defaults, tolerant read, profile-tagged write decisions (ST-01…ST-04, ST-17). Pure — no React. | ≤200 |
| `src/code-next/state/reducer.ts` | Collections + layout + readiness reducers; removal-clears-selection; profile-change reset (ST-12…ST-14, ST-23). Pure — no React, no storage. | ≤300 |
| `src/code-next/state/provider.tsx` | `CodeStoreProvider` only: wires reducers, frozen props, mount-time layout read, persist-on-change effect (ST-04, ST-05, ST-10). | ≤250 |
| `src/code-next/state/selectors.ts` | Selector hooks (`useCodeStore`, layout/view/panel/task/project selectors); throws outside provider (ST-18). | ≤300 |
| `src/code-next/state/readiness.ts` | Latch actions/guards consumed by host + session (`awaitReady` precondition shape, ST-06, ST-24). | ≤150 |
| `src/code-next/state/*.test.ts` | Fixture tables: layout/profile/readiness/removal/showView (ST-19). | ≤300 each |

No other file may be created here. Forbidden in this folder: IndexedDB,
`invoke` (bridge/session own host calls), cookies/headers, run controllers,
task-history types beyond the derived summaries (ST-11).

## Boundaries (frozen contract)

1. **Layout key/shape frozen** (ST-01): `redchats:code-layout:v1:<profile>`,
   `{width, inspector, tasks}`, bounds 320–760/default 460. Renames need a
   recorded decision + migration note per P0.
2. **Plane separation** (ST-08/ST-09/ST-15): no credentials, tickets, runs, or
   histories in this store — ever. If a future feature seems to need one, it
   belongs to Rust/session, with the store holding a derived badge at most.
3. **Single writer per persisted value**: session owns IndexedDB histories;
   this folder owns only the layout key (ST-11). Two writers = defect.
4. **Provider is singular and frozen-propped** (ST-05/ST-07); no global
   mutable config, no second mount, no pane-local providers.
5. **Readiness is observable, not swallowed** (ST-06): prefetch may fail
   quietly for first paint, but the latch state must say so.

## Acceptance criteria (checkable)

- [ ] **A-01** Fixture: pre-seeded `redchats:code-layout:v1:acct` value →
  greenfield provider reads identical `{width,inspector,tasks}`; `localStorage`
  keys set is unchanged by a pure read/mount (ST-04).
- [ ] **A-02** Profile isolation fixture: layout change under profile A, then
  `profile` prop → B: rendered layout is B's, B's key untouched until a B
  change, A's key unchanged throughout (ST-02, ST-14).
- [ ] **A-03** Malformed-storage table (missing key, bad JSON, negative width,
  `inspector:false` valid, extra unknown fields): defaults or exact values per
  ST-03; no throw in any row.
- [ ] **A-04** Readiness transitions: store starts `pending`; named action →
  `ready` exactly once (second set is a no-op/tested); failure carries scoped
  error; session-needing guard blocks while `pending` (ST-06, ST-23, ST-24).
- [ ] **A-05** `removeTask` on the active id nulls `activeTaskId`; on a
  non-active id leaves it; same for projects (ST-12).
- [ ] **A-06** `showView("inspector")` sets view + `inspector:true`; `setView`
  leaves flags untouched (ST-13).
- [ ] **A-07** Type audit: `grep -rn "cookie\|ticket\|RunKey\|AbortController\|indexedDB\|invoke(" src/code-next/state` returns nothing (ST-08, manifest ban).
- [ ] **A-08** Exactly one `TaskSummary`/`ProjectSummary` definition exists
  across `state/` + `features/session/` after cutover (ST-11; session spec owns the derivation).
- [ ] **A-09** Unmount test: provider unmount calls no cancel/clear/write
  beyond a single pending layout persist (ST-10).
- [ ] **A-10** All manifest files within budget (ST-21); `npm run build` green;
  combined-tree gate on `rewrite/integration` green before any "done" claim —
  implemented-unverified until then (`docs/implementation/README.md` rule 5).

## Status

Spec complete 2026-12-06. Greenfield implementation not started. Deferred:
ST-07 (shell placement, folder order). No backend blocker: every other task
is implementable in this folder once the bridge seam (folder 2) is frozen.
