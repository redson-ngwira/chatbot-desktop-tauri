# Review — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.
Binding root (G-01): this folder creates `src/code-mode/review/` only. PLAN
§3.8/§6 `*Next` names under `src/code-next/` (e.g. `ProposedChangesNext.tsx`)
are superseded pending the coordinator's PLAN reconciliation — do not create
both trees; this manifest is the path/count authority for this folder until
PLAN is regenerated from it.

## Purpose

Two different diffs, kept visibly apart: (1) journalled **proposals**
(stage → review → apply/undo, durable net diff), and (2) **git working-tree**
state (status, stage toggles, commit), plus worktree switching and PR handoff.
The reviewed proposal diff is byte-identical to what apply will write; conflicts
are first-class states, never recomputed into plausibility.

## Source maps

All paths verified to exist 2026-12-06.

| Code | Exact path |
|---|---|
| M06 | `docs/reference-agent-map/06-diff-review-undo/map.md` |
| U2 | `docs/second-agent-map/u2-toolcall-rendering/map.md` |
| U6 | `docs/second-agent-map/u6-inspector-panels/map.md` |
| X05 | `docs/multimodal-masscode-map/05-agent-output-files-media/map.md` |
| RED | `docs/code-agent-redesign.md` |
| P0 | `docs/code-rewrite-p0.md` |
| IDX4 | `docs/multimodal-masscode-map/README.md` |

## Greenfield file manifest

Folder: `src/code-mode/review/`. Budgets: `.tsx` ≤300, `.ts` ≤300, `.css` ≤400.
`HunkDiff.tsx` also exports the pure hunk model reused by the artifacts folder.

| Path | Responsibility |
|---|---|
| `src/code-mode/review/ProposalReview.tsx` | Journalled proposals grouped pending / conflicts / applied; Apply, Discard, Undo, Forget actions |
| `src/code-mode/review/HunkDiff.tsx` | Pure 3-context hunk computation from `before`/`after` + capped unified rendering |
| `src/code-mode/review/GitChanges.tsx` | Git status list, expandable per-file unified diff, stage/unstage toggles, +/− stats |
| `src/code-mode/review/CommitPanel.tsx` | Commit message + commit action with disabled reasons |
| `src/code-mode/review/WorktreePanel.tsx` | Worktree list, current marker, guarded switch |
| `src/code-mode/review/PullRequestPanel.tsx` | PR context display (pinned branch/commit) + open/publish handoff |
| `src/code-mode/review/review.css` | Proposal, git, worktree, PR styles |

## Complete traced task checklist

22 tasks: 19 to-implement, 2 deferred, 1 blocked. (done = 0, greenfield)

| ID | Task | Status | Source |
|---|---|---|---|
| R-01 | Pure hunk derivation from `ChangeView.before`/`after`: 3 context lines, `oldText: null` for insertions, malformed data falls back to whole-file/generic and never throws; rendered hunks/lines capped UI-side only — stored text never truncated (undo depends on it). Fidelity (G-44): hunks render through the files-viewer highlighting pipeline (no second highlighter in this folder); intraline emphasis is optional/**deferred by name**; rendering is line-capped with no stall — invalidates rather than stall (100 ms render budget per M06) — measured by the B1 500-line acceptance | to-implement | M06 §Transferable-net-diff/§End-to-end-5/§Context (100 ms cap) |
| R-02 | Net diff semantics: repeat edits collapse to one durable baseline→current proposal row per file | to-implement | M06 §Transferable-net-diff/§State-model |
| R-03 | Apply/Discard/Undo/Forget via frozen commands only; revision/phase staleness disables Apply with a stated reason and refetch — never applies a stale diff | to-implement | M06 §Transferable-call-time-card; P0 §Commands |
| R-04 | Conflict as first-class state: `before` ≠ disk shows the conflict, not a recomputed "current" diff; fix path is Discard/Forget exactly as the journal defines | to-implement | M06 §Transferable-exactness |
| R-05 | Intended vs applied presentation: pending rows show the intended diff, applied rows swap to the applied diff, fallback intended/generic on missing meta | to-implement | U2 §Transferable-5; M06 §End-to-end-5 |
| R-06 | Labelled seam between journalled proposals and git working/staged state, with their different trust semantics stated in each header; never one undifferentiated scroll | to-implement | U6 §Transferable-6; M06 §Transferable-don't-conflate |
| R-07 | GitChanges: status via `code_git_status`, per-file expandable unified diff, stage toggles via `code_git_action`, +/− stats per file | to-implement | RED §2/§5; P0 §Commands; U2 §Anatomy (DiffFile current) |
| R-08 | CommitPanel: message input, commit via `code_git_action`, disabled with reasons (nothing staged), refresh status on success; never auto-commits | to-implement | P0 §Commands; RED §5-review |
| R-09 | WorktreePanel: list via `code_worktrees`, current marked, switch via `code_switch_worktree` guarded by busy/dirty state with the reason spoken; creation-at-creation-only rule displayed | to-implement | P0 §Commands; IDX4:29 (x4 worktree pipeline) |
| R-10 | Worktree **creation** UI — no create command exists in the frozen P0 list; blocked until a recorded contract addition defines its shape | blocked | P0 §Commands (absence) |
| R-11 | PullRequestPanel: context via `code_pull_request_context`, open via `code_open_pull_request`; pinned branch + commit SHA + remote always displayed; actions disabled with reasons off-branch/without remote; no invented PR polling | to-implement | P0 §Commands; RED §2-PR-panels |
| R-12 | Per-hunk line comments on proposals append a queued follow-up message to the task (comments are task messages, not journal records), labelled as feedback to the agent | to-implement | U6 §Transferable-6 |
| R-13 | AI review pass (spawned read-only findings as conversation items, defensive JSON→substring→plain parsing) kept separate from the git pane | deferred | M06 §Transferable-AI-review |
| R-14 | Binary/untracked generated files get named rows (path, size, type) with Open/Download — never a fake diff. Generated documents: semantic per-page diff is deferred to files F-21 (per-page text hash + thumbnails) on the backend read path; no bytewise PDF diff is ever rendered here | to-implement | X05 §Transferable-3; X03 §Transferable-10 |
| R-15 | Partial-failure honesty + exactness flag (G-41): per-edit outcomes shown individually (applied / failed / inexact); earlier committed edits stay, failures listed, no rollback claimed that did not happen. Exactness semantics binding: `AppliedPatchDelta {changes, exact}` with exactness **monotone** — any failed write, unreadable/binary overwritten target, or symlink destination flips the delta/bundle to `exact = false`; the tracker/bundle then invalidates (in this journal model: the net diff clears) rather than presenting a trustworthy net diff — inexact bundles are labelled as such (artifacts A-03/A-21) and partial per-file outcomes remain individually listed. Sequential per-hunk application with an exactness flag is the honest semantics; never present an inexact net diff as exact | to-implement | M06 §State-model/§Failure-partial/§Transferable-two-phase |
| R-16 | Every mutation refetches phases from `code_changes`/`code_git_status`; the UI never invents an optimistic phase locally | to-implement | M06 §State-model (journal phases) |
| R-17 | Review pane empty states + triad (G-08): why + one action per pane — proposals: "No proposed edits" paired with what creates one (stage an edit), with the **filtered-empty vs truly-empty distinction** (a filter matching nothing ≠ no proposals exist); git: clean working tree named as such; loading/error/empty triad, errors `role=alert`, loading `role=status` | to-implement | U9 §Transferable-empty-panes (Changes pairs "No proposed edits" with what creates one; triad per pane) |
| R-18 | File-change kind presentation + root freezing (G-40): created / deleted / moved render as **distinct row kinds** (move shows origin→destination; a mid-move failure "correctly reports only the committed destination half" — destination written first, then source removed); rename origins are carried by the tracker; **display roots freeze on first sight** per environment so a steer cannot rebase published paths mid-turn; a proposal whose net diff becomes empty **drops its row** (empty diff clears a shown one) instead of rendering empty hunks | to-implement | M06 §End-to-end-3/§End-to-end-6/§Activation-patch-end |
| R-19 | Exactness invalidation UI, bundle level (G-41, companion to R-15): when any constituent delta flips `exact = false`, the per-task bundle/net presentation in this folder clears or is labelled **inexact** — it must never present a trustworthy-looking net diff built from a partial apply; the inexact label is textual (not colour-only) and per-file outcomes stay listed | to-implement | M06 §State-model/§Failure-partial (tracker invalidates; UI turn diff disappears rather than lying) |
| R-20 | Worktree setup/cleanup surface statements (G-42): creation stays blocked (R-10), but the panel must state its cleanup regime in words — **never delete uncommitted/unpushed work silently: dirty check first** (copy the warning, not the policy: cleanup "does not read git status, so uncommitted/unpushed work … is deleted" is the hazard being refused); relative-path build-breakage warning text shown when a worktree is chosen; where setup will surface when creation unblocks is named now: setup commands via `worktrees.json` (`setup-worktree-unix`/`-windows`/generic) and `$ROOT_WORKTREE_PATH` copies (e.g. `.env`) — surfaced in this panel, creation-time-only, immovable after session start | to-implement | P2 §Agents-Window-worktrees (setup via `worktrees.json`, `$ROOT_WORKTREE_PATH`; cleanup warning); P3 §Subagents-worktrees (chosen at session start only, immovable; relative-path warning) |
| R-21 | Checkpoint/Compare architecture statement (G-43): **journalled proposals in Review are the only restore surface** — shadow-Git checkpoints are rejected (our journal is stronger; add transcript semantics, not shadow Git). Timeline checkpoint bookmarks, Compare-in-native-diff for applied proposals, and three-axis restore (Restore Files / Restore Task Only / Restore Files & Task) are **not tasked in v1** (recorded rejection/deferral with this rationale; conversation Boundaries carries the same line); message-edit-with-restore stays conversation-only (C-28) and never implies files restored | to-implement | P2 §Transferable-6 (checkpoints tied to timeline messages, files-only restore, preview-before-restore, honestly labelled local-not-git); P5 §UI/UX-checkpoint-row/§Transferable-2 |
| R-22 | Generate-commit-message from staged diff (G-39): **explicitly deferred** — CommitPanel message stays manual input in v1 (a generation affordance needs a model-call policy this folder does not own); the deferral is named here so the manual-only state reads as a decision, with focus-return to the commit input governed by keyboard-focus K2 when adopted | deferred | P5 §Composer (Generate Commit Message from staged diff); U7 §Transferable-pane-grammar |

## Boundaries

- **P0 frozen contracts only**: `code_stage_document`, `code_changes`,
  `code_review`, `code_undo`, `code_forget_edit`, `code_git_status`,
  `code_git_action`, `code_pull_request_context`, `code_open_pull_request`,
  `code_worktrees`, `code_switch_worktree`. Journal `VERSION=1` +
  `scope_digest` file naming unchanged; no new journal fields from this folder.
- Files folder owns staging the edit buffer; artifacts folder consumes the
  exported hunk model for the diff-bundle card (single derivation, no copy).
- Forbidden: conflating proposal and git diffs in one list, truncating stored
  `before`/`after`, inventing a worktree-create or PR-API command, `chat-ui`
  edits (website-first), GPUI `desktop/` changes, auto-commit/auto-stage.
- Restore surface (G-43): this folder's journal is the only restore surface
  (R-21) — no shadow checkpoints, no Compare surface, no three-axis restore
  in v1. PR handoff rendering is artifacts A-16's card; this folder owns the
  pinned context (R-11) it renders from.

## Acceptance criteria

Visual:
- V1. Proposal section and Git section are visually separate with distinct headers stating their semantics; a pending proposal row shows multi-hunk diff, an applied row shows its applied state.
- V2. Conflict rows are unmistakably distinct (not styled like pending) and offer Discard/Forget, not Apply.

Behavioural:
- B1. Stage a scattered multi-hunk edit: review shows each hunk correctly (not a single prefix/suffix excerpt); rendering caps apply while Undo still restores the full file byte-exactly.
- B2. Modify the file on disk after staging: row becomes Conflict, Apply disabled with reason; Discard/Forget clears it; no recomputed diff pretends to be the proposal.
- B3. Apply a proposal: row moves to Applied with the applied diff; Undo (while snapshot still matches) restores the original bytes.
- B4. Stage/unstage and commit in GitChanges: stats update from refetched status; Commit disabled with reason when nothing is staged.
- B5. Switch worktree while a run is active or editor dirty: refusal states the blocker. PR panel on a detached/no-remote state disables actions with reasons and always shows the pinned SHA when available.
- B6. Add a hunk comment: it appears as a queued follow-up in the conversation, and the journal gains no new record type.
- B7. `npm run build` passes; no new Tauri command name appears in this folder (grep against the boundary list).
- B8. Empty states: no proposals shows "No proposed edits" + what creates one; a filter matching nothing says filtered-empty distinctly; induced error carries `role=alert`.
- B9. Move with a forced mid-move failure: only the committed destination half is reported (origin→destination row); a proposal edited back to an empty net diff drops its row. Partial apply with a failed write: bundle labelled inexact (or cleared), per-file outcomes still individually listed, no trustworthy net diff shown.
- B10. Worktree panel states the cleanup regime verbatim in substance ("never deletes uncommitted/unpushed work silently — dirty check first") and the relative-path breakage warning; no shadow-checkpoint/Compare/three-axis-restore control exists in this folder (grep).
