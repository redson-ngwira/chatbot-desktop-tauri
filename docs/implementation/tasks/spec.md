# tasks — implementation spec (folder 6: inspector panes)

Status: **spec complete, not implemented.** Date: 2026-12-06.
Folder order per `docs/implementation/README.md`: rust-platform (1) → bridge (2) →
state/session (3) → shell (4) → conversation (5) → files/review/search/tasks (6).
This folder consumes finished session truth; it owns no task persistence.

## Greenfield rule (binding)

New files in this folder are designed from this spec's acceptance criteria and
the cited research maps. Current `src/code-next/features/tasks/` and old
`src/code/` files are **existing tree (to be replaced folder-by-folder, NOT
copied)** — read only as evidence of current behaviour and of the P0 frozen
contracts (`docs/code-rewrite-p0.md`: IndexedDB `redchats-desktop-code`/
`histories`, scope `redchats:code-tasks:v1:…`, task/turn shapes mirrored at the
bridge). No layout, component structure, or state shape is ported from them.
Every checklist item traces to a named source map.

## Purpose

The left activity rail: saved projects, the task list for the active project,
and the **pending-decision inbox** (approvals, recovered approvals, plans
awaiting review). Also the read-only home for checklist (todo) progress when a
producer exists. Design law from the maps: checklists are agent-owned
whole-list snapshots rendered as **counts, never a completion %**; plans are
user-reviewable artifacts; goals are a separate durable objective — three
artifacts, never merged into one checkbox list (set2 `u4`).

## Source maps

Read in full for this spec:

- `docs/second-agent-map/u4-todo-plan-ui/map.md` — checklist vs plan vs goal
  anatomy, whole-list replacement semantics, no-% rule, plan-review shapes,
  transferable patterns (todo-row summary, dock strip, Keep-planning, editable
  plan, goal split), backend blocker.
- `docs/second-agent-map/u8-background-indicators/map.md` — precedence
  (action-required > running > done-unseen), honest stale language, badge-first
  notification policy, elapsed/motion rules.
- `docs/second-agent-map/u9-states-onboarding/map.md` — pane-scoped error
  triad, banner stacks vs one global string, approval timeout as a state,
  composer postures (rail's disabled-reason duties).
- `docs/reference-agent-map/08-background-work-jobs/map.md` — job records,
  completion notices, wake budget (deferred items).
- `docs/reference-agent-map/11-subagents-delegation/map.md` — subagents are
  P5+, prerequisites that do not exist (deferred items).
- `docs/multimodal-masscode-map/x4-parallel-agents-pr-factories/map.md` —
  run registry / worktree-per-run factory deferred items.

Read at large (indexes): the four set indexes, `docs/delegation-playbook.md`
(P5 = task rail/inbox; parallel agents explicitly not in P5),
`docs/code-rewrite-p0.md` (frozen persistence + task model types).

## Existing tree (to be replaced folder-by-folder, NOT copied) — verified 2026-12-06

| Path | Lines | Verified behaviour | Verified gap |
|---|---|---|---|
| `src/code-next/features/tasks/ActivityRail.tsx` | 272 | Fully props-driven: projects (active synthesised first when unsaved), tasks for active project, inbox with count; loading suppressed-empty, error `role="alert"` + in-pane Retry, `aria-current`, active project click does not re-fire reopen. Wired in `CodeWorkspaceNext.tsx:196-214`. | Inbox fed only current-task approval + recovered (see below); no plan-review entries, no done-unseen/running derivation. |
| `src/code-next/features/tasks/TaskRow.tsx` | 63 | Status union `idle/running/awaiting-approval/paused/failed/completed`; explicit `status` wins over legacy `pending`; badge text (not colour-only); `idle` deliberately badge-less. | Producer passes only `pending → awaiting-approval` (`CodeWorkspaceNext.tsx` tasks map); running/failed/completed/paused never derived. No elapsed, no motion. |
| `src/code-next/CodeWorkspaceNext.tsx` (host wiring) | 426 total | `pendingApprovals` = `[session.approvals[0], session.recovered]` for the **current** task only; plan shown as bare `<pre>` + Approve-and-build in conversation column (no Keep-planning, no edit); errors funnel to one dismissible string. | Other tasks' pending approvals invisible; plan is not an inbox decision; no approval expiry. |
| `src/code-next/features/session/*` (truth this folder consumes) | — | `pendingApproval` persisted per task, `recoverApproval` on load, `settleInterruptedTurns` phrasing, `queuedPrompt` single-slot, `CodePlan{text,approved}` capped 10,000 chars (`historyReconcile.ts`, `storageValidation.ts`). Approvals single-flight by documented limitation (`executeSend.ts:10-11`). | No todo/goal records; `POST /api/agent/turn` rejects client system prompts (backend blocker, set2 `u4`). |
| `src/code-next/shell/InspectorTabs.tsx` | 58 | Badges only Review pending count. | No running/failed counts on Trace tab (u8 gap). |
| `src/code-next/styles/features/tasks.css` | 306 | Per-feature sheet exists for rail. | No reduced-motion rule verified for running rows. |

## Complete traced task checklist

Status key: **done** = already true of finished session/contract or a decided
design; greenfield code preserves + proves it. **to-implement** = new
greenfield behaviour. **deferred** = recorded future option + trigger.
**blocked** = named decision/dependency missing.

### Task list and status derivation

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| T-01 | Rail sections: actions (New task/Open folder), Projects, Tasks (active project only), Inbox with count; tasks scoped by integrator, rail fetches nothing | done | u4 dock order Todo→Goal→Queue adapted to rail; presentation contract verified in existing tree (behaviour preserved, structure redesigned). |
| T-02 | Status precedence on every row/badge: **pending-decision > running > done-unseen > idle**; pending-decision always wins over running | to-implement | u8 states table + DeepSeek precedence (`Rows.tsx:230-268` via map). Greenfield `taskBadges.ts` derivation; `done-unseen` added to the status union. |
| T-03 | Producer derivation for running / failed / completed / paused rows (today only pending maps) | to-implement | Session folder owns truth (last-turn settle state); tasks folder owns the pure derivation + labels. Interrupted-on-restart renders interrupted, never stuck `queued` (u8 resume paragraph; session `settleInterruptedTurns` already supplies the fact). |
| T-04 | Done-unseen dot/label cleared on open; local viewing state only, nothing persisted | to-implement | u8 done-unseen semantics (`tree.ts:38` via map). No new IndexedDB key (P0 freeze). |
| T-05 | Running indication honours the single-flight truth: at most the current task shows running; no fabricated multi-task running states | done | Set1 `11` blocker evidence: one `active_run`, one TS `active` ref. Guard acceptance below. |
| T-06 | Completion % is never rendered for tasks, todos, plans, or goals — counts + named active item only | done | u4: no verified product renders %; totals change under whole-list replacement. Acceptance greps for `%` progress UI. |
| T-07 | Running rows: elapsed ticking while running (not only after success) + motion glyph with `prefers-reduced-motion` static fallback | to-implement | u8 transferable 1–3. Elapsed source is session `executionStarted` (verification spec threads it); rail consumes `startedAt` prop. No in-app motion toggle in this slice. |
| T-08 | Honest stale language: "no output for Ns" phrasing, never "hung"; queued state never persists across restart for live calls | to-implement | u8 transferable 7; u8 unverified 6 (no product labels work hung). Presentation rule lands with T-07. |

### Pending-decision inbox

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| T-09 | Inbox derives decisions from **all** tasks in the active project (live approval, recovered approval), not only the open task | to-implement | Current wiring shows current task only. Derivation is pure over session task summaries (folder 3 truth). |
| T-10 | Recovered approvals labelled distinctly ("Recovered approval") and routed to the task's recovery surface on open | done | Behaviour exists in wiring + `RecoveredApproval` card (conversation folder); rail labelling preserved in redesign. |
| T-11 | Plan-awaiting-review entries in inbox with the warning precedence of T-02; opening one lands on the plan artifact (artifacts spec) | to-implement | u4 plan-review invariants (blocking review); u8 precedence. Plan truth is session `CodePlan`. |
| T-12 | Opening an inbox entry never answers the decision by itself: approval/plan actions happen on their own cards; rail navigation only switches task + scrolls | done | u9 F6 (approval card owns the surface); separation preserved by design. |
| T-13 | Approval timeout/expiry is a defined state: "not approved — task paused" with Resume/Discard affordances, never auto-approve, never spin forever | to-implement | u9 F6 + transferable ("Approval timeout is a state"). Copy must be defined + tested here; no source specifies it. Execution of resume belongs to conversation/session. |
| T-14 | Inbox empty/loading/error triad pane-scoped: loading `role="status"`, error `role="alert"` + in-pane Retry, empty suppressed while loading | done | u9 triad; rail behaviour verified in existing tree. |
| T-15 | Disabled actions state their reason (New task title "Open a project first" pattern kept; busy reasons named, per u9 composer-posture rule applied to rail) | done | u9 transferable (inert vs blocked reasons). Rail-side duty only; composer postures are conversation folder. |

### Checklist (todo) — presentation now, producer blocked

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| T-16 | Read-only todo summary `{done}/{total} complete · {first active} +{N}` from the latest whole-list snapshot; zero segments omitted; glyph **and** text status | to-implement | u4 transferable checklist (a): DeepSeek `todo-row` shape via map. Pure derivation over ToolStep snapshot arguments (defensive parse; truncated saved JSON tolerated). |
| T-17 | Collapsed dock strip above composer (Todo slot in Todo→Goal→Queue order), finished list kept until next user turn then retired; lifecycle stated in code | to-implement | u4 transferable (b). Host slot is conversation/shell; component + derivation owned here. Empty until producer exists — renders nothing, no placeholder chrome. |
| T-18 | Checklist is **read-only** in UI: no check-off/reorder controls until a write-back path exists (local check-off diverging on next whole-list write is split-brain) | done | u4 interaction flows: no verified product offers direct checklist editing; corrections route via composer → agent rewrites snapshot. Guarded by design + acceptance. |
| T-19 | Real `todo_write` producer tool + server plan policy | blocked | **Backend decision required:** `POST /api/agent/turn` rejects client-supplied system prompts (set1 `12` via u4 blocker; playbook "known blockers"). Client-side rendering (T-16/T-17) ships without it; nothing here may fake a producer. |
| T-20 | Persisting a todo snapshot on the task beside `plan` (bounded, enumerated statuses, restore-validated, no new key) — only if a producer lands | deferred | u4 transferable (b) conditional. Trigger: T-19 unblocked. |

### Plan artifact decisions (inbox/rail duties; card owned by artifacts spec)

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| T-21 | "Keep planning" entry action beside Approve-and-build: focuses composer, leaves plan unapproved, typed feedback becomes the next plan turn superseding the stored plan; all busy/recovered/queued guards apply to both buttons | to-implement | u4 transferable Plan (a). Rail duty: inbox entry (T-11) exposes the same two actions via callbacks; conversation owns focus/send. Queued follow-up must never count as approval (u4; session clears plan on queued drain — preserved). |
| T-22 | Editable plan text (phase 2): edit seeded from stored plan, save writes back **unapproved**, length-capped + restore-validated identically to load | to-implement | u4 transferable Plan (b); caps already exist in session validation (10,000 chars). Editor widget owned by artifacts/conversation; rail duty is the inbox state flip to "edited, awaiting approval". |
| T-23 | Plan-as-workspace-file (watcher, editor-pane, save-to-workspace semantics) | deferred | u4: defer plan-as-file. Trigger: files-folder editor seams + a product decision. |
| T-24 | Goal bar: durable `{objective, phase, revision}`, activation never persisted (load disarmed), explicit Resume re-arms, `Round n/max` text, no % bar, completed renders nothing | deferred | u4 Goal transferable ("only if ever"). Blocked in practice by the same backend scheduler as T-19; recorded so a future goal UI copies the split instead of inventing persistence. |

### Background work, subagents, notifications (recorded boundaries)

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| T-25 | Background job completion notices surface in activity/inbox (settled-unreported, deduped by job id in turns, consecutive-wake budget default 3 reset only on user input) | deferred | Set1 `08` transferable 2. Trigger: job records inside Rust `Run` (rust-platform folder). No job surface exists today; rail must not invent one. |
| T-26 | Subagent roster/activity rows | deferred | Set1 `11`: out of scope until P5+ prerequisites (native multi-run scheduler + backend child-session metadata). Playbook: parallel agents explicitly not in P5. |
| T-27 | Worktree-per-run factory records (run registry rows: branch/base/evidence) in inbox | deferred | Set4 `x4` F1–F3: human-coordinated factory; run registry + serial apply-worktree are rust-platform/artifacts items. Rail duty when they land: one row per run, evidence-carrying. |
| T-28 | Notification policy if ever added: in-app badge first, OS notification opt-in + unfocused-only, "needs approval" always distinct from "finished"; expose silent/notify choice, not a boolean bell | deferred | u8 transferable 6 (Cursor reduced-push lesson; Gemini enum). No notification code is built in this folder now. |
| T-29 | Inspector tab badges with precedence counts (Trace: N running / N failed) | to-implement | u8 transferable 4. Counts derived here (pure), rendered by shell `InspectorTabs` (folder 4, already sequenced before this folder). Failures visible without opening the pane. |

**Checklist count: 29 items — done 8 (T-01, T-05, T-06, T-10, T-12, T-14, T-15, T-18), to-implement 13 (T-02, T-03, T-04, T-07, T-08, T-09, T-11, T-13, T-16, T-17, T-21, T-22, T-29), deferred 7 (T-20, T-23, T-24, T-25, T-26, T-27, T-28), blocked 1 (T-19).**

## File manifest and budgets

Budgets: component ≤250 target (watch 400), pure `.ts` ≤300, hook ≤300,
per-feature CSS ≤400. One exported component per file.

Owned (greenfield, under `src/code-next/features/tasks/` unless noted):

| Path | Responsibility | Budget |
|---|---|---|
| `ActivityRail.tsx` | Projects + tasks + inbox sections; triad states; reasoned disables. Props-only, fetches nothing. | ≤300 (justified: three sections, declarative JSX) |
| `TaskRow.tsx` | One task row: title, precedence badge (T-02 union incl. `done-unseen`), elapsed slot (T-07). | ≤150 |
| `taskBadges.ts` (pure) | Status derivation (T-02/T-03), label/icon maps, inbox entry derivation (T-09/T-11), inspector counts (T-29). No I/O. | ≤300 |
| `TodoStrip.tsx` | Read-only checklist strip (T-16/T-17): counts header, collapsed-by-default, glyph+text. Renders nothing without a snapshot. | ≤250 |
| `todoSnapshot.ts` (pure) | Defensive parse of whole-list snapshot arguments; `{done,total,active,extra}` summary; retirement at next user turn. | ≤200 |

Styles: `src/code-next/styles/features/tasks.css` (replaced in place, greenfield
content) ≤400, including the `prefers-reduced-motion` rule for running rows
(T-07) — reduced motion is an OS setting, no in-app toggle.

Host wiring (shell/conversation folders own the composition): the integrator
passes scoped tasks, derived inbox entries use `taskBadges.ts`, composer hosts
`TodoStrip` in the dock slot. This folder ships no host edits.

## Boundaries

- Frozen (P0): IndexedDB keys/store, task record shape at the storage seam,
  `CodePlan` caps. **No new storage keys** — done-unseen (T-04) and counts are
  in-memory derivations; a persisted todo snapshot (T-20) is deferred and would
  ride the existing task record.
- Rail fetches nothing and decides nothing: approvals/plans are answered on
  their own cards (T-12); session folder owns truth, conversation owns sending.
- No completion % anywhere (T-06). No "hung" claims (T-08). No job/subagent/
  notification surfaces before their deferred triggers (T-25–T-28).
- Single-flight honesty: parallel-agent presentation is forbidden until a
  multi-run scheduler exists (T-05/T-26).

## Acceptance criteria

1. Row states: fixture tasks covering pending+running, running, done-unseen,
   failed, idle render badges in T-02 precedence; done-unseen clears on open
   and is not persisted (reload restores pre-open set from derivation only).
2. Inbox: two tasks with pending approvals (one not open) both appear; opening
   an entry switches task without answering; recovered entry is distinctly
   labelled; plan-awaiting-review entry appears with warning precedence.
3. Expiry: an approval left past the defined timeout shows "not approved —
   task paused" with Resume/Discard; nothing auto-executes. (Timeout value +
   copy defined in this folder's PR and tested.)
4. Todo strip: with a fixture snapshot, header reads counts (never %), active
   item named, `+N` for parallel actives; zero segments omitted; no edit
   controls exist; strip retires after the next user turn. Without a snapshot:
   nothing rendered.
5. Motion/elapsed: running row shows ticking elapsed; under
   `prefers-reduced-motion: reduce` the glyph is static and text remains.
6. Triad + reasons: loading/empty/error distinct with correct roles; disabled
   New task names its reason.
7. Evidence: `npm run build` + `cargo test` (session suites untouched) pass;
   visual check desktop + narrow recorded or explicitly not verified. Folder
   stays `implemented-unverified` until then.
