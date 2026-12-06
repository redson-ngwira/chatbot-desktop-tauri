# Review — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.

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

16 tasks: 14 to-implement, 1 deferred, 1 blocked.

| ID | Task | Status | Source |
|---|---|---|---|
| R-01 | Pure hunk derivation from `ChangeView.before`/`after`: 3 context lines, `oldText: null` for insertions, malformed data falls back to whole-file/generic and never throws; rendered hunks/lines capped UI-side only — stored text never truncated (undo depends on it) | to-implement | M06 §Transferable-net-diff |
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
| R-14 | Binary/untracked generated files get named rows (path, size, type) with Open/Download — never a fake diff | to-implement | X05 §Transferable-3 |
| R-15 | Partial-failure honesty: per-edit outcomes shown individually (applied / failed / inexact); earlier committed edits stay, failures listed, no rollback claimed that did not happen | to-implement | M06 §Failure-partial-application |
| R-16 | Every mutation refetches phases from `code_changes`/`code_git_status`; the UI never invents an optimistic phase locally | to-implement | M06 §State-model (journal phases) |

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
