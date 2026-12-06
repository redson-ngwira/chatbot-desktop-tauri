# Tasks — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `blocked` / `rejected` (done = 0). No task is parked.
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.
Binding root (G-01): this folder creates `src/code-mode/tasks/` only. PLAN
§3.10/§6 `*Next` names under `src/code-next/` are superseded pending the
coordinator's PLAN reconciliation — do not create both trees; this manifest is
the path/count authority for this folder until PLAN is regenerated from it.

## Purpose

The left activity rail: a persistent task list with honestly derived status,
and a pending-decision inbox aggregating what needs the user across tasks
(approvals awaiting answers, parked follow-ups). Status is derived in one pure
place with action-required precedence; nothing is ever labelled "hung", and no
completion percentage is ever invented.

## Source maps

All paths verified to exist 2026-12-06.

| Code | Exact path |
|---|---|
| RED | `docs/code-agent-redesign.md` |
| U5 | `docs/second-agent-map/u5-conversation-steering/map.md` |
| U6 | `docs/second-agent-map/u6-inspector-panels/map.md` |
| M15 | `docs/reference-agent-map/15-ui-shell-interaction/map.md` |
| IDX1 | `docs/reference-agent-map/README.md` |
| IDX2 | `docs/second-agent-map/README.md` |
| IDX4 | `docs/multimodal-masscode-map/README.md` |
| P0 | `docs/code-rewrite-p0.md` |

## Greenfield file manifest

Folder: `src/code-mode/tasks/`. Budgets: `.tsx` ≤300, `.ts` ≤300, `.css` ≤400.

| Path | Responsibility |
|---|---|
| `src/code-mode/tasks/TaskRail.tsx` | Rail surface for the shell slot: task list, new-task action, empty state, text filter + sorts + favorites (T-11) |
| `src/code-mode/tasks/MissionControl.tsx` | T-09 cross-workspace fleet view: task cards + subagent roster, rendered only from scheduler-supplied records |
| `src/code-mode/tasks/GoalChip.tsx` | T-16 goal chip: objective label + `Round n/max` text, arming controls; renders nothing when no goal is armed/completed |
| `src/code-mode/tasks/TaskRow.tsx` | One task row: title, derived status text + dot, elapsed, pending count |
| `src/code-mode/tasks/taskStatus.ts` | Pure status derivation (precedence, honest unknown/stale wording) shared by rail + inbox |
| `src/code-mode/tasks/PendingInbox.tsx` | Cross-task pending decisions grouped by task, each jumping to its owning step |
| `src/code-mode/tasks/tasks.css` | Rail, row, inbox styles |

## Complete traced task checklist

16 tasks: 16 to-implement, 0 blocked, 0 rejected. (done = 0, greenfield)

| ID | Task | Status | Source |
|---|---|---|---|
| T-01 | Task rail in the shell slot: active/recent grouping, derived titles, new-task action, why+one-action empty state | to-implement | RED §4/§6-P5; U5 §Transferable-6 (title derivation) |
| T-02 | `taskStatus` pure derivation: precedence **action-required > running > completed-unread (`done-unseen`) > idle/done/failed/unknown**, with `plan-awaiting-review` (T-15) holding action-required rank under its own label (amber "Plan awaiting review" in rail + inbox); `done-unseen` is a derived state — completed while not selected, **cleared by viewing/opening the task**, purely local viewing state, never stored truth; honest stale/unknown wording (never "hung" — T-14 replaces it with a stated silence duration); motion only for running, with reduced-motion fallback | to-implement | IDX2:34/53 (u8 precedence summary); U8 §Per-product-DeepSeek (precedence pending > running > completed-unread, cleared by viewing)/§Transferable-4; M15 §Derived-status |
| T-03 | Row content: status as text + dot (never colour-only), elapsed when the seam supplies it, pending-decision count, click opens the task at its latest step **and clears `done-unseen`**; running rows show the no-output readout past the T-14 threshold; a stopping task shows the `Stopping…` posture (T-14) until settlement records | to-implement | RED §3.1; U5 §States-approval-waiting; U8 §Transferable-4/5/7 |
| T-04 | PendingInbox: approvals awaiting answer and parked follow-ups across tasks, grouped by owning task, each row jumps to the exact step; honest empty state | to-implement | RED §3.5/§4-Inbox; U5 §Anatomy-pending-input |
| T-05 | Background indicators derived from session-seam events at render time — no stored boolean flags anywhere in this folder. Notification derivation (G-12 companion to shell S-24): the rail/inbox badge **is** the v1 notification channel; no OS/sound derivation exists in this folder, and approval-needed is never derived with the finished wording/signal | to-implement | M15 §Derived-status (hand-kept-flag caution); U8 §Transferable-6/§Anatomy-7 |
| T-06 | No completion % and no check-off affordance in rail or inbox (agent checklists are snapshots owned by artifacts/todo). Rationale stated (G-48 companion): totals change between whole-list writes, so a % would jump unrelated to progress and hide whether one or ten items remain; checklist items have no stable ids, which is also why no click-to-jump attaches to them — counts + the named active item are the honest surface (artifacts A-06 owns the TodoStrip format) | to-implement | IDX2:30/49 (u4 summary); U4 §Anatomy-Completion-percentage/§Transferable-checklist |
| T-07 | Restart recovery of rail + inbox buckets from session storage: pending decisions reappear in their pre-restart buckets; a restart-interrupted turn shows interrupted/unknown, never running-forever | to-implement | U5 §States-restart-recovery |
| T-08 | Task switch resets per-task scroll-follow and derives inspector closed via the shell seam (no stale cross-task chrome) | to-implement | M15 §Activation-session-switch; U6 §Transferable-1 |
| T-09 | Parallel-agent / Mission-Control surfaces, to-implement sequenced in PLAN F18-T3 (delegation folder) on the multi-run scheduler seam (cross-folder requests: rust RP-U5 bounded run registry + RP-U6 subagents, session S2-12 child loop — earlier folders when F18 runs; result-only returns with diagnostic ≤4,096 B and stop reason, partial ≠ success, per ref-11; no client merge queue — merge/admission stays scheduler-owned, IDX4:29). `MissionControl.tsx` is a separate view (RED Mission Control: task cards across workspaces with filters + inbox), status derivation shared with T-02, per-agent global stop routed through the scheduler seam. Roster card fields are exactly the scheduler-supplied projection (ref-11 list-children shape): name/path, mode, live/inactive activity, parent task link — no field is derived client-side from a copied title. Honesty rule: the roster renders **only** scheduler-supplied records — before the F18 registry lands it renders the named empty state ("no parallel agents"), and the rail never implies agents absent from the registry exist | to-implement | RED §7-parallel-agents/§71-Mission-Control; IDX4:29; ref-11 §List-children; PLAN F18 |
| T-10 | True background-job registry UI (owner/id/drain, completion notices), to-implement sequenced in PLAN F18-T1/T3 on session S2-13 + rust RP-U5 (cross-folder requests: job records `{id, kind, label, state, reported}` inside the run, cap 10/run per ref-08, ticket-keyed map owned by the rust registry; settled-unreported notices drained before `queuedPrompt` with wake budget 3 — session-owned truth, this folder renders projections only and invents no persisted job shape: its draft `{ownerTaskId, id, kind, label, outputTailRing, settlement}` is superseded by the S2-13 fields, with `ownerTaskId` read from the owning task/run the record is projected under and settlement read from `state`). Card anatomy (G-57, U8 pattern 5): kind+label, id, elapsed ticking, output tail rendered at the **8 KB live cap** (U8: desktop trace already streams live output capped 8 KB — a render cap on the legible tail, not a persisted ring this folder owns), Stop button whose label tracks settlement (`Stop` → `Stopping…` → gone; never claim killed on request — kill returns `requested`/`already-finished`, stopped claimed only at settlement, S2-13), and a `reported`/unread marker so completion is reported once; host surface = TracePane "Background" filter (verification V-20, sequenced with this task in F18); composer grammar = owner + id + visibility toggle + list + kill (P4 §Transferable-13) | to-implement | IDX1:31; U5 §Flows-queue-lifecycle; U8 §Transferable-5; P4 §Transferable-13 |
| T-11 | Rail filter/sort/favorites, **built now** (the 50-task mark is a UX default-on point only, never a build trigger): `TaskRail` always renders the filter input; typing filters by title/status text immediately, and fuzzy search across prompts/responses/code/filenames runs through the session content-search seam (cross-folder request: task-content query returning matching task ids + snippet provenance). Sorts: recent (newest/oldest both directions) / status-precedence / title, plus most-relevant ordering for fuzzy query results only. The P5 cost sorts (most-expensive / most-tokens) are handled honestly rather than faked: they render disabled with the named reason ("cost/token figures unavailable") unless the session seam supplies exact per-task fields (errors E7/E20, B-CAT) — no invented cost sort. Favorites: star per T-13's session favorite flag — favorites-first sort option and a favorites-only toggle. At ≥50 tasks in rail scope the rail auto-expands the filter and defaults to favorites-first + recent (the named UX threshold); below it the same controls exist collapsed to the filter input | to-implement | RED §4-Mission-Control; P5 §Task-list (history fuzzy search across prompts/responses/code/filenames, sorts, favorites) |
| T-12 | Rail visibility/collapse persisted through the shell layout record (frozen key) — no new storage key from this folder | to-implement | P0 §Persistence-layout; U6 §States-persistence |
| T-13 | Task lifecycle interactions (G-10), each with its session-seam prerequisite named: **rename** (titles auto-generated, click-to-edit, persisted; regenerable; auto-generation disable-able with first-message-line fallback — prerequisite: session title field write-back); **archive vs delete as distinct verbs** (archive reversible/restore; delete permanent, confirms; **a running task cannot be archived or deleted** until it settles — prerequisite: session archive/trash records); **duplicate/fork** only if the session seam supports branching a task record (named prerequisite; never faked client-side over a copied title); **star/favorite** protecting a task from deletion, and refused-delete states say so (prerequisite: session favorite flag). No lifecycle verb ships without its seam | to-implement | P6 §Threads (click-to-edit titles, archive reversible vs trash permanent, running threads unarchivable); P3 §Transferable-9 (rename/duplicate/group cheap wins); P5 §Transferable-6 (favorites protect from deletion) |
| T-14 | Done-unseen, stopping, stale-no-output (G-11): `done-unseen` derived state per T-02 (cleared on open); **stopping posture** — Stop label tracks settlement "`Stop` → `Stopping…` → gone; never claim killed on request", busy kept until the run records settlement (conversation seat follows the same posture); **stale readout** — past a named threshold (**>30 s without output chunks**) a running tool/rail row shows "Running · no output for Ns" stating the silence duration with Stop emphasised, never the word "hung" | to-implement | U8 §Transferable-4/5/7 (done-unseen dot; Stop→Stopping…→gone; stale = "Running · no output for 12s") |
| T-15 | Plan-awaiting-review precedence (G-49 tasks side): `plan-awaiting-review` is an **action-required** rail/inbox state with its own label (amber "Plan awaiting review") outranking running in T-02's derivation; dismissal (Esc, "user wants to speak") ≠ rejection — the row returns to conversation wording and **stays in plan mode**, never clearing to idle/done. Conversation/artifacts own the review surface (C-47/A-04); this folder owns only precedence + label + inbox routing | to-implement | U4 §Interaction-plan-review (session row amber "Plan awaiting review"; Esc ≠ rejection) |
| T-16 | Goal rounds surface, to-implement sequenced after session **S2-22** goal record (producer task in session §U, sequenced at F21 start before this half's check at the F21 gate: durable per-task `{objective, phase, revision}` persisted; **activation is never persisted** — load is disarmed, an explicit human Resume/Start gesture re-arms; checked at that later-folder gate, not at this folder end). `GoalChip` in the rail shows the objective short label (full text in tooltip/title), the goal phase label (`active\|paused\|blocked\|complete` axis — never reused as a todo status), a blocked reason when blocked, and `Round n/max` as text (no % bar); controls are pause/resume/edit/clear with disable-on-first-click state and the inline error code on CAS rejection (revision from the persisted `{objective, phase, revision}` record; only a top-level interactive run may complete/resume a goal); completed goals render nothing; auto-resume on load is the **rejected** form (rationale: U4 §Transferable-goal — persisted activation would silently spend user runs after restart) | to-implement | U4 §Anatomy-goal/§Transferable-goal |

## Boundaries

- **P0 frozen contracts only**: task persistence keys owned by the session
  folder (`redchats-desktop-code` / `redchats:code-tasks:v1:` scope); layout
  shape via the shell folder under `redchats:code-layout:v1:<profile>`.
  This folder changes no key, adds no command, and derives all status from
  session-seam projections.
- Shell folder owns the slot and concession behaviour this rail sits in;
  conversation folder owns the decisions the inbox merely points at.
- Forbidden: stored status booleans, "% complete" anywhere, subagent/fleet
  surfaces rendering anything beyond scheduler-supplied records (T-09),
  `chat-ui`/GPUI edits, new storage keys.
- Notification policy (G-12): OS notifications/sound are **REJECTED**
  (shell S-24 owns the policy statement); this folder's badge/inbox is the
  only channel, and approval-needed never reuses the finished signal.
- Goals (G-50): T-16 owns the chip; activation is never persisted (load
  disarmed, human Resume re-arms) and the counter is `Round n/max` text, no %.

## Acceptance criteria

Visual:
- V1. Rail rows show status word + dot; a task awaiting a decision outranks a running one visually; reduced-motion setting replaces spinner motion with a static marker.
- V2. Inbox badge count on the rail equals the number of pending rows; empty inbox says so in words.

Behavioural:
- B1. Two tasks left in different states (one awaiting approval, one running), app restarted: both reappear with correct derived status and inbox routing; interrupted turn reads interrupted, not running.
- B2. Approve the pending decision from its conversation: inbox row and rail count clear without a manual refresh.
- B3. No string "hung" and no "%" completion text exists in this folder (grep-verifiable); elapsed text appears only when the seam supplies a real value, else the row shows no invented number.
- B4. Collapse the rail, reload: preference restored from the frozen layout record; no new localStorage/IndexedDB key created by this folder.
- B5. `npm run build` passes; status derivation is exercised by unit fixtures covering every precedence pair.
- B6. Task completes unseen: row shows `done-unseen`; opening it clears the state without a refresh. Stop pressed: label reads `Stopping…` and busy styling stays until settlement, then disappears — never "killed" on request. A running row silent >30 s reads "Running · no output for Ns" (grep: no "hung").
- B7. Rail filter (T-11): with 60 tasks, typing a filename fragment fuzzy-matches the owning tasks with snippet provenance; favorites-only shows starred tasks only; at ≥50 tasks the filter auto-expands (below 50 it is present but collapsed) — controls exist at every count. Mission Control (T-09, F18): with no scheduler records it shows its named empty state ("no parallel agents"); with two scheduler-supplied records it renders exactly those two cards (name/path, mode, live/inactive activity, parent link from the records), a per-agent Stop routes through the scheduler seam and tracks settlement, and no card appears for any agent absent from the registry. Goal (T-16): arming a goal then restarting loads it disarmed (chip shows Resume, no run started); `Round n/max` text only, no %.
- B7b. Rename persists across restart; archive hides reversibly, delete confirms and purges, and both refuse while the task is running with the reason spoken; a favorited task refuses deletion with its protection stated. A plan-awaiting task outranks a running one and reads "Plan awaiting review".
- B8. Background jobs (T-10/F18): with a settled-unreported job record `{id, kind, label, state, reported:false}` the card shows kind+label, id, ticking elapsed, output tail capped at 8 KB, and the unread marker; Stop reads `Stopping…` until the record's state settles, then the card is gone (never "killed" on request); once reported, the completion never re-notifies; a run with >10 job records shows the cap honestly (no 11th card invented client-side).

## Deferred-status closure (revision)

| ID | Was | Now |
|---|---|---|
| T-09 | deferred | to-implement (sequenced PLAN F18-T3 on RP-U5/U6 + session S2-12 scheduler/registry) |
| T-10 | blocked (internal session seam) | to-implement (sequenced PLAN F18 on session S2-13 + rust RP-U5 job records) |
| T-11 | deferred (50-task trigger) | to-implement built now (50 = UX default-on point only) |
| T-16 | deferred | to-implement (auto-resume form rejected; disarmed-on-load chip; checked at the F21 gate that lands session **S2-22**, not at this folder end) |
