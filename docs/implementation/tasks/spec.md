# Tasks — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.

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
| `src/code-mode/tasks/TaskRail.tsx` | Rail surface for the shell slot: task list, new-task action, empty state |
| `src/code-mode/tasks/TaskRow.tsx` | One task row: title, derived status text + dot, elapsed, pending count |
| `src/code-mode/tasks/taskStatus.ts` | Pure status derivation (precedence, honest unknown/stale wording) shared by rail + inbox |
| `src/code-mode/tasks/PendingInbox.tsx` | Cross-task pending decisions grouped by task, each jumping to its owning step |
| `src/code-mode/tasks/tasks.css` | Rail, row, inbox styles |

## Complete traced task checklist

12 tasks: 9 to-implement, 2 deferred, 1 blocked.

| ID | Task | Status | Source |
|---|---|---|---|
| T-01 | Task rail in the shell slot: active/recent grouping, derived titles, new-task action, why+one-action empty state | to-implement | RED §4/§6-P5; U5 §Transferable-6 (title derivation) |
| T-02 | `taskStatus` pure derivation: precedence action-required > running > idle/done/failed/unknown; honest stale/unknown wording (never "hung"); motion only for running, with reduced-motion fallback | to-implement | IDX2:34/53 (u8 precedence summary); M15 §Derived-status |
| T-03 | Row content: status as text + dot (never colour-only), elapsed when the seam supplies it, pending-decision count, click opens the task at its latest step | to-implement | RED §3.1; U5 §States-approval-waiting |
| T-04 | PendingInbox: approvals awaiting answer and parked follow-ups across tasks, grouped by owning task, each row jumps to the exact step; honest empty state | to-implement | RED §3.5/§4-Inbox; U5 §Anatomy-pending-input |
| T-05 | Background indicators derived from session-seam events at render time — no stored boolean flags anywhere in this folder | to-implement | M15 §Derived-status (hand-kept-flag caution) |
| T-06 | No completion % and no check-off affordance in rail or inbox (agent checklists are snapshots owned by artifacts/todo) | to-implement | IDX2:30/49 (u4 summary) |
| T-07 | Restart recovery of rail + inbox buckets from session storage: pending decisions reappear in their pre-restart buckets; a restart-interrupted turn shows interrupted/unknown, never running-forever | to-implement | U5 §States-restart-recovery |
| T-08 | Task switch resets per-task scroll-follow and derives inspector closed via the shell seam (no stale cross-task chrome) | to-implement | M15 §Activation-session-switch; U6 §Transferable-1 |
| T-09 | Parallel-agent / Mission-Control surfaces — deferred; the rail must never imply parallel write agents exist | deferred | RED §7-parallel-agents; IDX4:29 (x4: registry later, no client merge queue) |
| T-10 | True background-job registry UI (owner/id/drain, completion notices) — blocked until the session seam has job records and a multi-run need exists | blocked | IDX1:31 (ref-08 row: only DeepSeek has a true job registry); U5 §Flows-queue-lifecycle |
| T-11 | Rail text filter by title/status when list volume justifies it | deferred | RED §4-Mission-Control (later surface) |
| T-12 | Rail visibility/collapse persisted through the shell layout record (frozen key) — no new storage key from this folder | to-implement | P0 §Persistence-layout; U6 §States-persistence |

## Boundaries

- **P0 frozen contracts only**: task persistence keys owned by the session
  folder (`redchats-desktop-code` / `redchats:code-tasks:v1:` scope); layout
  shape via the shell folder under `redchats:code-layout:v1:<profile>`.
  This folder changes no key, adds no command, and derives all status from
  session-seam projections.
- Shell folder owns the slot and concession behaviour this rail sits in;
  conversation folder owns the decisions the inbox merely points at.
- Forbidden: stored status booleans, "% complete" anywhere, subagent/fleet
  surfaces that pretend to run, `chat-ui`/GPUI edits, new storage keys.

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
