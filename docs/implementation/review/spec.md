# Review — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `blocked` / `rejected` (done = 0). No task is parked.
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
| `src/code-mode/review/ProposalReview.tsx` | Journalled proposals grouped pending / conflicts / applied; Apply, Discard, Undo, Forget + Apply-all preflight bundle action (R-23) |
| `src/code-mode/review/HunkDiff.tsx` | Pure 3-context hunk computation from `before`/`after` + capped unified rendering |
| `src/code-mode/review/GitChanges.tsx` | Git status list, expandable per-file unified diff, stage/unstage toggles, +/− stats |
| `src/code-mode/review/CommitPanel.tsx` | Commit message + commit action with disabled reasons + Generate-from-staged-diff action (R-22) |
| `src/code-mode/review/AiReview.tsx` | R-13 AI-review pass surface: run action, findings list (separate from the git pane), hunk links |
| `src/code-mode/review/WorktreePanel.tsx` | Worktree list, current marker, guarded switch, creation form (R-10) |
| `src/code-mode/review/PullRequestPanel.tsx` | PR context display (pinned branch/commit) + open/publish handoff |
| `src/code-mode/review/review.css` | Proposal, git, worktree, PR styles |

## Complete traced task checklist

23 tasks: 22 to-implement, 0 blocked, 1 rejected. (done = 0, greenfield)

| ID | Task | Status | Source |
|---|---|---|---|
| R-01 | Pure hunk derivation from `ChangeView.before`/`after`: 3 context lines, `oldText: null` for insertions, malformed data falls back to whole-file/generic and never throws; rendered hunks/lines capped UI-side only — stored text never truncated (undo depends on it). Fidelity (G-44): hunks render through the files-viewer highlighting pipeline (no second highlighter in this folder); intraline emphasis (word-level changed-span emphasis) is implemented in this task within the same budget — when the budget trips, emphasis drops first and hunks remain; rendering is line-capped with no stall — invalidates rather than stall (100 ms render budget per M06) — measured by the B1 500-line acceptance | to-implement | M06 §Transferable-net-diff/§End-to-end-5/§Context (100 ms cap) |
| R-02 | Net diff semantics: repeat edits collapse to one durable baseline→current proposal row per file | to-implement | M06 §Transferable-net-diff/§State-model |
| R-03 | Apply/Discard/Undo/Forget via frozen commands only; revision/phase staleness disables Apply with a stated reason and refetch — never applies a stale diff | to-implement | M06 §Transferable-call-time-card; P0 §Commands |
| R-04 | Conflict as first-class state: `before` ≠ disk shows the conflict, not a recomputed "current" diff; fix path is Discard/Forget exactly as the journal defines | to-implement | M06 §Transferable-exactness |
| R-05 | Intended vs applied presentation: pending rows show the intended diff, applied rows swap to the applied diff, fallback intended/generic on missing meta | to-implement | U2 §Transferable-5; M06 §End-to-end-5 |
| R-06 | Labelled seam between journalled proposals and git working/staged state, with their different trust semantics stated in each header; never one undifferentiated scroll | to-implement | U6 §Transferable-6; M06 §Transferable-don't-conflate |
| R-07 | GitChanges: status via `code_git_status`, per-file expandable unified diff, stage toggles via `code_git_action`, +/− stats per file | to-implement | RED §2/§5; P0 §Commands; U2 §Anatomy (DiffFile current) |
| R-08 | CommitPanel: message input, commit via `code_git_action`, disabled with reasons (nothing staged), refresh status on success; never auto-commits | to-implement | P0 §Commands; RED §5-review |
| R-09 | WorktreePanel: list via `code_worktrees`, current marked, switch via `code_switch_worktree` guarded by busy/dirty state with the reason spoken; creation-at-creation-only rule displayed | to-implement | P0 §Commands; IDX4:29 (x4 worktree pipeline) |
| R-10 | Worktree **creation** UI, to-implement sequenced on practices P14's Phase-0 gate (the `2026-12-06-worktree-creation-contract.md` proposal, gate recorded before Folder 8 starts): the proposed contract is `code_worktree_create` with args `{root, name, branch, baseRef}` → result `{path, branch}`, coded errors via errors E1, creation-time-only (chosen at task creation, immovable after session start, R-20/P3), dirty-workspace warning required, setup copies only an explicit named-file allowlist with a secret-sprawl warning, no arbitrary setup-command execution — this folder consumes that P14 shape verbatim and invents no second shape. If the coordinator ratifies in the P14 note, implementation follows the named downstream sequence (rust-platform **RP-D7** in its reopen-before-F8 slot + bridge **B-U5 leg A** wrapper in `ports/versioning.ts`, PLAN §1 35th pin `code_worktree_create` — then this creation UI; until P14 ratifies this task stays blocked-on-P14); if P14 is refused, switch-only (R-09) is the permanent recorded end state and this task closes as that refusal with no creation form. Until a ratified command lands the form renders disabled with the reason naming the pending contract; setup commands/`$ROOT_WORKTREE_PATH` copies surface here at creation time only (R-20) | to-implement | P0 §Commands (absence — contract addition requested); P3 §Subagents-worktrees |
| R-11 | PullRequestPanel: context via `code_pull_request_context`, open via `code_open_pull_request`; pinned branch + commit SHA + remote always displayed; actions disabled with reasons off-branch/without remote; no invented PR polling | to-implement | P0 §Commands; RED §2-PR-panels |
| R-12 | Per-hunk line comments on proposals append a queued follow-up message to the task (comments are task messages, not journal records), labelled as feedback to the agent | to-implement | U6 §Transferable-6 |
| R-13 | AI review pass, to-implement sequenced in PLAN F21-T7 (frontend completion slice) after the session read-only spawn seam (producer: session task **S2-19** read-only spawn + model-call policy seam — session folder, pre-F21-T7 prerequisite sequence, strictly earlier than F21-T7: spawned review run with approval-never / no-write-tools enforcement and a model-call policy owned by the session folder; checked at the PLAN F21-T7 gate). **Review-pass schema (binding, T-05; aligned with verification V-17 and artifacts A-05):** `findings[] {severity: P0\|P1\|P2\|P3, confidence (numeric, rendered verbatim), priority (numeric), path, line}`, plus top-level `overallVerdict` and `overallExplanation` (ref-16 rubric: prioritized discrete newly-introduced findings with P0–P3 tags, numeric priority, per-finding confidence, overall correctness verdict; `ReviewOutputEvent {findings, overall_explanation}`). Design (M06 shape): "AI review" action on the proposals header spawns the read-only pass over the current proposal set; findings return as conversation items and render in `AiReview.tsx` as a section **kept separate from the git pane**, each finding linking its file/hunk; parsing is defensive JSON → substring-JSON → plain text, never throwing on malformed output — malformed reviewer JSON degrades to plain-text `overallExplanation`, never to silent absence of findings; a finding is a lead to verify in the proposal diff, never an auto-applied edit. The schema, UI and parsing land now in F21 against scripted fixtures; the spawned reviewer's own model call is billable and runs only on the user's explicit button press inside the PLAN §2 B-LIVE authorised window (no automatic/background review turn is ever fired) | to-implement | M06 §Transferable-AI-review; ref-16 §Review-pass/§Transferable (severity/confidence/verdict contract) |
| R-14 | Binary/untracked generated files get named rows (path, size, type) with Open/Download — never a fake diff. Generated documents: semantic per-page diff is files F-21 (to-implement, per-page text hash + thumbnails, sequenced on the M-16 read path); no bytewise PDF diff is ever rendered here | to-implement | X05 §Transferable-3; X03 §Transferable-10 |
| R-15 | Partial-failure honesty + exactness flag (G-41): per-edit outcomes shown individually (applied / failed / inexact); earlier committed edits stay, failures listed, no rollback claimed that did not happen. Exactness semantics binding: `AppliedPatchDelta {changes, exact}` with exactness **monotone** — any failed write, unreadable/binary overwritten target, or symlink destination flips the delta/bundle to `exact = false`; the tracker/bundle then invalidates (in this journal model: the net diff clears) rather than presenting a trustworthy net diff — inexact bundles are labelled as such (artifacts A-03/A-21) and partial per-file outcomes remain individually listed. Sequential per-hunk application with an exactness flag is the honest semantics; never present an inexact net diff as exact | to-implement | M06 §State-model/§Failure-partial/§Transferable-two-phase |
| R-16 | Every mutation refetches phases from `code_changes`/`code_git_status`; the UI never invents an optimistic phase locally | to-implement | M06 §State-model (journal phases) |
| R-17 | Review pane empty states + triad (G-08): why + one action per pane — proposals: "No proposed edits" paired with what creates one (stage an edit), with the **filtered-empty vs truly-empty distinction** (a filter matching nothing ≠ no proposals exist); git: clean working tree named as such; loading/error/empty triad, errors `role=alert`, loading `role=status` | to-implement | U9 §Transferable-empty-panes (Changes pairs "No proposed edits" with what creates one; triad per pane) |
| R-18 | File-change kind presentation + root freezing (G-40): created / deleted / moved render as **distinct row kinds** (move shows origin→destination; a mid-move failure "correctly reports only the committed destination half" — destination written first, then source removed); rename origins are carried by the tracker; **display roots freeze on first sight** per environment so a steer cannot rebase published paths mid-turn; a proposal whose net diff becomes empty **drops its row** (empty diff clears a shown one) instead of rendering empty hunks | to-implement | M06 §End-to-end-3/§End-to-end-6/§Activation-patch-end |
| R-19 | Exactness invalidation UI, bundle level (G-41, companion to R-15): when any constituent delta flips `exact = false`, the per-task bundle/net presentation in this folder clears or is labelled **inexact** — it must never present a trustworthy-looking net diff built from a partial apply; the inexact label is textual (not colour-only) and per-file outcomes stay listed | to-implement | M06 §State-model/§Failure-partial (tracker invalidates; UI turn diff disappears rather than lying) |
| R-20 | Worktree setup/cleanup surface statements (G-42): creation is R-10 (sequenced on its contract), and the panel must state its cleanup regime in words — **never delete uncommitted/unpushed work silently: dirty check first** (copy the warning, not the policy: cleanup "does not read git status, so uncommitted/unpushed work … is deleted" is the hazard being refused); relative-path build-breakage warning text shown when a worktree is chosen; where setup will surface when creation unblocks is named now: setup commands via `worktrees.json` (`setup-worktree-unix`/`-windows`/generic) and `$ROOT_WORKTREE_PATH` copies (e.g. `.env`) — surfaced in this panel, creation-time-only, immovable after session start | to-implement | P2 §Agents-Window-worktrees (setup via `worktrees.json`, `$ROOT_WORKTREE_PATH`; cleanup warning); P3 §Subagents-worktrees (chosen at session start only, immovable; relative-path warning) |
| R-21 | Checkpoint/Compare architecture — **REJECTED forms** (b): shadow-Git checkpoints, timeline checkpoint-bookmark restore, and three-axis restore (Restore Files / Restore Task Only / Restore Files & Task) are rejected for this client (rationale: journalled proposals are the stronger, exact restore surface — P2 §Transferable-6 checkpoints are files-only shadow snapshots honestly labelled local-not-git, and ours never claims shadow state we do not journal; reintroducing a second restore truth would fork the exactness model R-15/R-19). Safe alternatives to-implement/existing: journalled proposal Apply/Discard/Undo in this folder (R-03), conversation-only message edit (C-28, never implies files restored), and compare-two-marked-files reading in files F-24 | rejected | P2 §Transferable-6; P5 §UI/UX-checkpoint-row/§Transferable-2 |
| R-22 | Generate-commit-message from staged diff, to-implement sequenced in PLAN F21-T7 after the session model-call policy seam (producer: session task **S2-19** read-only spawn + model-call policy seam — session folder, pre-F21-T7 prerequisite sequence, strictly earlier than F21-T7: a named policy allowing this one user-pressed generation call — staged diff as input, no other call sites; checked at the PLAN F21-T7 gate). Design: `CommitPanel` "Generate message" button (enabled only with staged changes, disabled reason otherwise) fills the message input with the generated text for the user to edit — never auto-commits, never stages; focus returns to the commit input after generation (keyboard-focus K2); generation failure leaves the manual input untouched with the reason stated | to-implement | P5 §Composer (Generate Commit Message from staged diff); U7 §Transferable-pane-grammar |
| R-23 | Bundle Apply-all with preflight-all (the bundle item PLAN F12-T2/F19-T3 calls review R-17 — this spec's R-23 is that item, renumbered here; one item, two names, no second task), to-implement in two sequenced halves: (a) per-click serial apply over per-id `code_review` in F8/F12 (preflight each file at click time — PLAN F12-T2, earlier folders); (b) **preflight-all-then-touch-nothing in PLAN F19-T3** (parallel-editing folder, rust RP-U9 host half — a later folder, so this half reopens here in F19 and is checked at the PLAN F19 gate, never claimed at F8 end): preflight **every** proposal in the bundle (`snapshot==before`, revision current) before touching anything — any stale preflight refuses the whole Apply-all with per-file reasons and zero writes; then save `Applying` for all in one journal save (format unchanged), write per file in sorted order saving `Applied` each, and report exact per-file outcomes (earlier files stay applied on mid-bundle failure; `reconcile()` repairs each). The promise is "fail before touching anything" for the stale case only — never all-or-nothing across a crash (R-15 exactness governs the bundle label). UI: "Apply all" in `ProposalReview` beside per-file Apply; artifacts A-03's bundle card links here | to-implement | eng-09 §Transferable-Phase-2 (preflight all before touching anything); M06 §Failure-partial; PLAN F19-T3/RP-U9 |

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
  (R-21 rejected forms: no shadow checkpoints, no checkpoint-linked Compare,
  no three-axis restore). PR handoff rendering is artifacts A-16's card; this
  folder owns the pinned context (R-11) it renders from.

## Acceptance criteria

Visual:
- V1. Proposal section and Git section are visually separate with distinct headers stating their semantics; a pending proposal row shows multi-hunk diff, an applied row shows its applied state.
- V2. Conflict rows are unmistakably distinct (not styled like pending) and offer Discard/Forget, not Apply.

Behavioural:
- B1. Stage a scattered multi-hunk edit: review shows each hunk correctly (not a single prefix/suffix excerpt), with intraline emphasis on the changed spans inside changed lines (R-01); on a ≥500-line edit rendering caps apply (emphasis drops first, hunks remain, no stall past the 100 ms budget) while Undo still restores the full file byte-exactly.
- B2. Modify the file on disk after staging: row becomes Conflict, Apply disabled with reason; Discard/Forget clears it; no recomputed diff pretends to be the proposal.
- B3. Apply a proposal: row moves to Applied with the applied diff; Undo (while snapshot still matches) restores the original bytes.
- B4. Stage/unstage and commit in GitChanges: stats update from refetched status; Commit disabled with reason when nothing is staged.
- B5. Switch worktree while a run is active or editor dirty: refusal states the blocker. PR panel on a detached/no-remote state disables actions with reasons and always shows the pinned SHA when available.
- B6. Add a hunk comment: it appears as a queued follow-up in the conversation, and the journal gains no new record type.
- B7. `npm run build` passes; no new Tauri command name appears in this folder (grep against the boundary list).
- B8. Empty states: no proposals shows "No proposed edits" + what creates one; a filter matching nothing says filtered-empty distinctly; induced error carries `role=alert`.
- B9. Move with a forced mid-move failure: only the committed destination half is reported (origin→destination row); a proposal edited back to an empty net diff drops its row. Partial apply with a failed write: bundle labelled inexact (or cleared), per-file outcomes still individually listed, no trustworthy net diff shown.
- B10. Worktree panel states the cleanup regime verbatim in substance ("never deletes uncommitted/unpushed work silently — dirty check first") and the relative-path breakage warning; no shadow-checkpoint/Compare/three-axis-restore control exists in this folder (grep).

- B11. AI review (R-13): running the pass spawns a read-only review whose findings appear as conversation items in the separate AI-review section (git pane unchanged), each finding rendering its `severity` (P0–P3), `confidence`, `path`/`line`, with the pass's `overallVerdict` and `overallExplanation` shown — the same field names verification V-17/artifacts A-05 carry (T-05); a malformed-findings fixture still renders via the plain-text `overallExplanation` fallback, never throws, and never silently drops the review.
- B12. Generate commit message (R-22): with staged changes, Generate fills the editable message input and commits nothing; with nothing staged it is disabled with that reason; a generation failure leaves typed text intact.
- B13. Bundle preflight (R-23, F19 half): with one stale proposal in the bundle, Apply-all writes nothing and lists the stale file; with all current, files apply in sorted order with per-file outcomes; a mid-bundle write failure leaves earlier files applied and the bundle labelled inexact (R-19).
- B14. Worktree creation (R-10, sequenced on the contract): the form is disabled naming the pending P14-ratified `code_worktree_create` contract until it lands (or the P14 refusal is recorded and no form exists), then creation honors creation-time-only + dirty-guard rules.

## Deferred-status closure (revision)

| ID | Was | Now |
|---|---|---|
| R-01 (intraline) | deferred sub-item | to-implement (inside existing render budget) |
| R-10 | blocked (internal contract) | to-implement (sequenced on practices P14 gate + ratified `code_worktree_create` shape; switch-only end state if refused) |
| R-13 | deferred | to-implement (sequenced PLAN F21-T7 after session S2-19 read-only spawn seam (session folder, pre-F21-T7, strictly earlier); checked at PLAN F21-T7 gate; schema named in row, live turn under B-LIVE) |
| R-21 | statement-only row | rejected (shadow-checkpoint forms; journal restore alternative) |
| R-22 | deferred | to-implement (sequenced PLAN F21-T7 after session S2-19 model-call policy seam (session folder, pre-F21-T7, strictly earlier); checked at PLAN F21-T7 gate) |
| R-23 | absent (PLAN's R-17 bundle item) | to-implement (preflight-all Apply-all; serial half F8/F12, preflight-all half PLAN F19-T3/RP-U9) |
