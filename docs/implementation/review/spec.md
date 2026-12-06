# review — implementation spec (folder 6: proposed changes, git, worktrees, PR)

Status: **spec complete; implementation not started.** Written 2026-12-06.
Folder order per `docs/implementation/README.md`: … shell (4) → conversation (5) →
**files / review / search / tasks / verification (6)** → artifacts (7) → …
This spec is new (no prior `review/spec.md` existed).

> **Greenfield mandate (binding).** This folder is designed new from the
> principles and acceptance criteria below, traced to the researched maps.
> The current `src/code-next/features/review/` components and the old
> `src/code/**` tree are **existing tree (to be replaced folder-by-folder,
> NOT copied)**. The previous frontend rewrite’s port-by-copying-old-behavior
> is the named anti-pattern (implementation README, “Why this exists”). No
> task below is justified by “match current file X”. Legitimate reads of
> existing code are limited to **frozen contracts**: command names
> (`code_changes`, `code_review`, `code_undo`, `code_forget_edit`,
> `code_git_status`, `code_git_action`, `code_pull_request_context`,
> `code_open_pull_request`, `code_worktrees`, `code_switch_worktree`),
> journal `VERSION=1` + `scope_digest` file naming, phase names
> (Proposed→Applying→Applied→Undoing→Conflict), and the `ChangeView` shape
> (`docs/code-rewrite-p0.md`; set1-06 transferable preamble).

Status vocabulary: `done — preserve` = frozen contract already satisfied,
must survive the rebuild (not folder completion); `to-implement` = greenfield
build (including copy-port-only behaviors); `deferred` = out of phase with
reason + trigger; `blocked` = named external dependency/decision.

## Purpose

Own the inspector’s trust surface: **proposed edits** (the journalled
before→after proposals a human applies, discards, undoes, or forgets),
**git changes** (working tree + index with stage/unstage/commit), **worktrees**
(list/open/create/switch), and the **pull-request** handoff (context, remote
selection, publish confirmation). Two diff sources live here on purpose and
must never be conflated: journal proposals are *decisions pending*, git
patches are *repository state* (set1-06).

## Source maps (exact paths; read in full before writing code here)

Read at large: the four set indexes, `docs/delegation-playbook.md`,
`docs/code-rewrite-p0.md`, `docs/code-agent-redesign.md` (§§2–6: review pane
in the inspector, P2 diff-bundle artifact, P3 files, exit criteria),
`docs/implementation/README.md`, `docs/file-size-guidelines/map.md`.

Read in full:

- `docs/reference-agent-map/06-diff-review-undo/map.md` — proposed vs
  committed deltas, net-diff-by-construction, call-time vs applied cards,
  exactness/conflict as first-class state, two-phase apply ordering,
  transferable list (hunk rendering from `before/after`, viewer toggle,
  AI-review shape).
- `docs/second-agent-map/u6-inspector-panels/map.md` — separate the two
  diffs visually, label the seam, line-comment→agent-feedback tempo,
  open-by-event review flow.
- `docs/second-agent-map/u2-toolcall-rendering/map.md` — intended vs applied
  diff swap, unified (not side-by-side) rendering in narrow panes, stats.
- `docs/multimodal-masscode-map/05-agent-output-files-media/map.md` — file
  change is not a sent file; binary/untracked generated files get named rows,
  never fake diffs; preview-only vs project-bound lifecycle visibility in
  review; spill-with-locator for large output.

## Current code verified — existing tree (to be replaced folder-by-folder, NOT copied)

Measured 2026-12-06 (`wc -l`). Inventory only — presence is not completion:

| Path | Lines | Existing-tree contents (do not transcribe) |
|---|---|---|
| `features/review/ReviewPaneNext.tsx` | 130 | Composition: proposed + git sections, refresh, busy/disabled split (mutations vs navigation). |
| `features/review/ProposedChangesNext.tsx` | 207 | Pending/conflict/applied grouping (applied+conflict listed once), Apply/Discard, Undo, Forget behind inline confirm, New-file/Needs-inspection/Revision badges, `<details>` diff per row. No bundle totals header. |
| `features/review/DiffView.tsx` | 214 | `DiffView` (before/after hunks, 3-line context, show-all) + `PatchView` (verbatim git patch; line-number columns always blank — `@@` numbers not reconstructed). |
| `features/review/diffLines.ts` | 147 | Pure LCS line diff with prefix/suffix trim, 250k-cell cap degrading to full replacement (`capped` labelled), 2,000-row render cap constants. |
| `features/review/GitChangesNext.tsx` | 306 | Working/staged lists, filter, branch + totals header, stage/unstage, commit form with hidden-index/missing-snapshot notices, deleted-file Open suppression. |
| `features/review/useCodeGitNext.ts` | 145 | Fetches **both** summaries independently (one failure nulls only its list), scope-keyed, single-flight `act`, commit notice. |
| `features/review/useCodeChangesNext.ts` | 106 | Scope-keyed list, single-flight mutations, refresh+notify on success/failure. |
| `features/review/WorktreePanelNext.tsx` + `useWorktreesNext.ts` | 203 + 116 | List (branch/detached, primary/linked, Current), Open switch, create form (trimmed, ≤48, failure keeps name+form), generation-guarded listing. Create affordance hidden when the list is empty. |
| `features/review/PullRequestPanelNext.tsx` + `usePullRequestNext.ts` | 280 + 121 | Toggle→load-on-expand, remote defaults (origin/upstream), publish confirm naming branch/commit/repo, edit-dismisses-confirm, ready gate. Hook’s `open()` silently returns when remotes cannot resolve (panel gate mostly covers it; no spoken reason). |
| `styles/features/review.css` / `pr.css` / `worktrees.css` | 514 ✗ / 227 / 249 | review.css exceeds the 400 per-feature budget — split by section in the rebuild. |

Verified Rust/journal facts (set1-06, re-checked): `stage()` chains repeat
edits onto the proposal’s `after`, guards `before == disk`, bumps a checked
`revision`; `code_review` re-checks revision/phase and byte-exact
`snapshot == before`, saves Applying, re-snapshots, atomic-writes, saves
Applied; `code_undo` inverts only while `snapshot == after`; `reconcile()`
repairs crashed Applying/Undoing on open. This durable net-diff is stronger
than any reference’s in-memory tracker — preserved whole, presentation only
changes here.

## Principles

1. **Greenfield from principles** (mandate above); journal format, command
   names, and phase semantics are frozen contracts, not behavior to copy.
2. **The reviewed diff is the applied diff.** Proposal rows render hunks
   computed from the same `ChangeView.before/after` bytes `code_review`
   will snapshot-check and write — never a recomputed “current” diff
   (set1-06), especially in conflict.
3. **Exactness is a first-class state.** Conflict means “no longer matches
   either saved version”: show that, offer Forget/Discard routes, and never
   paper over it with a fresh-looking diff (set1-06; Codex `exact` lesson).
4. **Two trust semantics, labelled seam.** Journal proposals (pending
   human decision) and git working/index state (repository fact) are
   visually and verbally distinct sections (u6#6).
5. **No fake diffs.** Binary, untracked-generated, and patch-unavailable
   files get named rows with status/type and Open — never an invented diff
   (set4-05).
6. **Mutations are single-flight; navigation never locks.** While a review/
   git/worktree mutation runs, mutating controls disable; expanders, filter,
   and Open stay usable (existing semantic, restated as principle from
   u6 evidence flow).

## Complete task checklist

### Proposed changes (journal diff bundle)

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| RV-01 | Pure hunk derivation `before/after → add/remove/context rows` with line numbers, common-prefix/suffix trim + LCS middle, removals-before-additions per block | set1-06 net-diff bullet; u2#6 | to-implement | Client-side pure function; no Rust/journal change. Degraded mode (>cap) labelled full-replacement — faithful listing, honest label. |
| RV-02 | Render discipline: 3 context lines around changes, long unchanged runs collapsed to one “N unchanged lines” row with Show-all, hard render cap with omission count | set1-06 bounded-basis lesson; u2#1 | to-implement | Cap the *rendering*, never the stored text undo depends on. |
| RV-03 | Created files render all-additions with “New file” meta; empty/no-change states render explicit lines, never a blank box | set1-06 | to-implement | Includes created-but-empty file. |
| RV-04 | Pending rows: Apply/Discard wired to the frozen revision-guarded commands (`code_review(id, revision, approve)`); stale revision surfaces the guard error via refresh, never a blind retry | set1-06; frozen contract | done — preserve | Command names, revision check, and snapshot re-validation are frozen Rust behavior; the rebuild wires the same calls and must not invent a Client-side apply path. |
| RV-05 | Conflict rows: “no longer matches either saved version” alert, **no** Apply/Discard, no recomputed diff; resolution routes are Forget (and re-edit via a fresh proposal) exactly as the journal allows | set1-06 exactness bullet | to-implement | Presentation rebuild; semantics frozen in Rust. |
| RV-06 | Applied rows: Undo (snapshot-guarded) + Forget behind inline confirm (“project files stay as they are”); applied-and-conflicted records list **once**, under conflicts | set1-06 | to-implement | Confirm copy restates that forgetting a record never touches files. |
| RV-07 | Grouping: pending (counted in heading + shell badge), conflicts (open disclosure), applied (collapsed disclosure) | u6#6; set1-06 | to-implement | Rebuild; grouping derived, never stored. |
| RV-08 | **Diff-bundle header:** bundle-level summary over pending changes — file count, total additions/deletions, per-file +/- stats — so the task’s whole change set is reviewable as one artifact (redesign P2) | redesign §3.2/§6 P2; u6 review flow | to-implement | New presentation over existing `ChangeView`s; counts from RV-01 derivations. This is the “diff bundle”, not a new server artifact. |
| RV-09 | Labelled seam: “Proposed edits” (journal, pending decision) vs “Git changes” (working tree / index) sections with distinct headings and trust copy | u6#6; set1-06 | to-implement | Headings exist in the copy-port; rebuild must keep the seam explicit in copy, not just order. |
| RV-10 | Supply before/after to the Files viewer toggle (FI-11): review owns *which* change is selected, files owns rendering disk/proposed/original | set1-06 viewer bullet | to-implement | Cross-folder interface: `ChangeView` by path from this folder’s hook state. |
| RV-11 | Per-hunk/row line comments → queued follow-up: a comment box on proposal rows appends a task message (presentation only; comments are task messages, never edit records) | u6#6 (Claude/Cline tempo) | to-implement | Dep: conversation queue semantics (CO-02/08 single-slot replace). No journal change; comment text must be visibly marked as feedback-to-agent, not as an edit. |
| RV-12 | AI review pass (spawned read-only reviewer, findings as conversation items, defensive parse JSON→substring→plain) | set1-06 last bullet | deferred | Needs a subagent/run-slot backend decision (delegation P5+). Keep strictly separate from the git pane when it lands; never a button that pretends to review today. |

### Git changes (working tree + index)

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| RV-13 | Both views load independently on every refresh (`gitStatus(false)` + `gitStatus(true)`); one failure nulls only its list and shows its own message; `null` (loading) never renders as “no changes” | u6#4 derived honesty | to-implement | Rebuild the hook contract from this spec. |
| RV-14 | Stage/unstage per file, single-flight; while mutating, mutation controls disable but expand/filter/Open remain usable | u6 evidence flow | to-implement | Principle 6 above. |
| RV-15 | Commit block guards: partial-index (`hiddenStagedFiles > 0`) and missing-snapshot states render their explanatory notices and offer no commit; message clears **only** on confirmed success; success notice names the short commit | set1-06 (snapshot discipline) | to-implement | Snapshot token comes from the frozen `GitSummary.commitSnapshot`; UI never fabricates one. |
| RV-16 | Git patch rendering verbatim (meta/`+`/`-`/context) **with old/new line numbers reconstructed from `@@` headers** | u2 unified-diff anatomy | to-implement | Existing renderer leaves number columns blank. Pure parsing in a new `patchLines.ts`; presentation only, patch bytes untouched. |
| RV-17 | Branch + working-tree totals header, path filter, per-file status, +/- stats with spoken labels | u6 anatomy | to-implement | Rebuild; totals derived from whichever summary is loaded, labelled as such. |
| RV-18 | Deleted files (`+++ /dev/null`) suppress Open; empty patch renders “text diff unavailable”, never a blank expander | set4-05 honest previews | to-implement | Rebuild the state handling. |
| RV-19 | Binary / untracked-generated files: named rows (path, status, type/size when the bridge provides it) with Open — no fake diff, no `+0 −0` lie | set4-05#3 | to-implement | Dep: bridge may additively expose size/binary flag on `GitFile`; until then status+patch-emptiness is the honest minimum and copy must not claim more. |

### Worktrees

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| RV-20 | List rows: branch or “Detached HEAD”, primary vs linked, path, Current marked (`aria-current`), Open for non-current; loading/error/empty states distinct | u6 anatomy | to-implement | Rebuild; generation-guarded listing. |
| RV-21 | Create: branch-name form (trimmed, required, ≤48), starts-from-current-commit hint (“uncommitted changes stay in their checkout”), success closes+clears, failure keeps form **and typed name** with the error | u6; frozen `code_switch_worktree` | to-implement | Validation messages spoken, not just disabled buttons. |
| RV-22 | Switch semantics: single-flight; success hands the new root to Files (`adoptRoot`) so listing/tabs/drafts reset per FI-20; blocked whenever the shell’s folder-switch guard is (busy/dirty) | shell SH-29; FI-20 | to-implement | This folder calls the frozen command; root adoption is Files-owned. |
| RV-23 | Create affordance when the loaded list is empty (non-error) | u6 anatomy | deferred | Existing behavior hides create until a non-empty list loads. Keep deferred until a real zero-worktree repo state is observed; empty ≠ error must still render honestly (RV-20). |

### Pull request handoff

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| RV-24 | Collapsed toggle; first expand loads context (branch, commit, remotes); no push-capable remote ⇒ “add a GitHub remote…” guidance, not a broken form | u6 evidence flow | to-implement | Rebuild; load errors get Refresh-details retry. |
| RV-25 | Form defaults: head = `origin` else first push remote; base = `upstream` else head; base branch re-seeded from chosen base remote; form keyed by commit so a new HEAD resets selection | frozen context shape | to-implement | Rebuild semantics; never persist a stale selection across commits. |
| RV-26 | Ready gate with **spoken reason**: blank base branch, unresolvable remote, or head-branch == base-branch on the same repository disables actions *and says why* next to them | u2 state honesty | to-implement | Existing gate is silent-disabled; rebuild adds the reason text. |
| RV-27 | Publish is a two-step confirm naming branch, short commit, and head push repository; editing any field dismisses the confirm; “Open comparison” needs no confirm | u6 review tempo | to-implement | Rebuild; publishing single-flight with “Waiting for Git…” status. |
| RV-28 | No silent drops: when the hook cannot resolve remotes at submit time, surface that as an error instead of returning void | u2#8 honesty | to-implement | Hook contract change (result union or thrown message) inside this folder. |

### Cross-cutting

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| RV-29 | Generated-asset lifecycle visibility: preview-only generations copied into the workspace appear here as untracked rows until accepted/staged — that visibility *is* the acceptance affordance; the chat report names the final path (conversation-owned copy) | set4-05#4 | to-implement | Acceptance is joint with FI-18/RV-19: asset rows visible, no diff implied. |
| RV-30 | Spill locator for oversized diffs/patches (full text addressable beyond the render cap) | set4-05#5; set1-10 spill | deferred | Needs the same spill-store design as FI-32. Until then: omission counts (RV-02) + Open-in-viewer, stated honestly. |
| RV-31 | Refresh discipline: every mutation success **or failure** refreshes from the journal/git (never optimistic-paints a phase change); results scope-keyed so a previous project’s rows never surface under a new one; parent notified via `onChanged` | set1-06 reconcile honesty | to-implement | Rebuild hook contracts; stale-scope suppression unit-checked. |

Checklist totals: **31 tasks — 1 done–preserve (RV-04), 27 to-implement,
3 deferred (RV-12, RV-23, RV-30), 0 blocked.**

## File manifest and budgets

Budgets (`docs/file-size-guidelines/map.md`): component ≤250 / watch 250–400 /
>400 review; pure logic ≤300; hook ≤300; per-feature CSS ≤400.

| File | Responsibility | Current | Budget | Disposition |
|---|---|---|---|---|
| `features/review/ReviewPaneNext.tsx` | Section composition + refresh (RV-09 seam) | 130 | ≤250 | Replace |
| `features/review/ProposedChangesNext.tsx` | Proposal bundle: header (RV-08), groups, rows, comments (RV-11) | 207 | ≤250 | Replace; split `ChangeRow` if comments grow it |
| `features/review/DiffView.tsx` | Hunk view + patch view presentation | 214 | ≤250 | Replace |
| `features/review/diffLines.ts` | Pure before/after hunk derivation (RV-01) | 147 | ≤300 | Replace |
| `features/review/patchLines.ts` | **New.** Pure `@@` parsing → line numbers for git patches (RV-16) | — | ≤300 | New |
| `features/review/GitChangesNext.tsx` | Working/index lists + commit (RV-13…19) | 306 (watch) | ≤250 | Replace; split commit form if needed |
| `features/review/useCodeChangesNext.ts` | Journal list + mutations (RV-31) | 106 | ≤300 | Replace |
| `features/review/useCodeGitNext.ts` | Dual git summaries + actions (RV-13/15) | 145 | ≤300 | Replace |
| `features/review/WorktreePanelNext.tsx` | Worktree list/create (RV-20/21) | 203 | ≤250 | Replace |
| `features/review/useWorktreesNext.ts` | Worktree listing/switching (RV-22) | 116 | ≤300 | Replace |
| `features/review/PullRequestPanelNext.tsx` | PR toggle/form/confirm (RV-24…27) | 280 (watch) | ≤250 | Replace; split form if needed |
| `features/review/usePullRequestNext.ts` | PR context/open (RV-28 no-silent-drop) | 121 | ≤300 | Replace |
| `styles/features/review.css` | Review + diff styles | 514 ✗ | ≤400 | Replace; split by section (proposed/diff/git) |
| `styles/features/pr.css` | PR panel | 227 | ≤400 | Replace |
| `styles/features/worktrees.css` | Worktrees | 249 | ≤400 | Replace |

Rust/bridge items traced but not owned here: journal/`changes.rs` semantics
and `git.rs` parsing (rust-platform folders 1c/1d), additive `GitFile`
size/binary field if RV-19 needs it (bridge folder 2). No new command names;
no journal fields — presentation only, per set1-06.

## Boundaries

- **Frozen contracts:** command names above; journal file naming
  (`code-review/{scope_digest}.json` + lock), `VERSION=1`, phases,
  revision/snapshot guards; `ChangeView`/`GitSummary`/`GitFile` wire shapes
  (additive only); two-phase Apply/Undo ordering in Rust.
- **Owned here:** all rendering, grouping, counting, and client mutation
  state machines in the manifest; the pure diff/patch derivations.
- **Not owned:** journal/git execution (Rust), viewer rendering (files —
  RV-10 is an interface, not a viewer fork), queue admission for comments
  (conversation/session — RV-11), shell mounting/badges (shell), trace
  “Outputs” filter (verification), GPUI `desktop/` (untouched).
- **Forbidden:** direct `invoke`; writing proposals from the UI; recomputing
  a “current” diff over a conflict; side-by-side diff rendering in the
  narrow inspector (u2: unified + stats); a second diff renderer for git
  patches (RV-16 extends the one renderer); optimistic phase painting (RV-31).

## Acceptance criteria (checkable)

Proposed bundle:

1. Fixture `ChangeView` set (pending multi-hunk, created, applied, conflicted,
   applied+conflicted): hunks show 3 context lines, scattered edits render as
   multiple hunks (not one excerpt), counts in the bundle header match the
   rows (RV-01/02/08).
2. Apply on a pending row calls the frozen command with the row’s revision;
   a forced stale-revision error refreshes the list and shows the error —
   the row never flips to Applied optimistically (RV-04/31).
3. Conflict row shows the alert, no Apply/Discard, no recomputed diff;
   Forget confirm states files stay untouched; Undo on applied restores the
   `before` bytes (fixture journal) (RV-05/06).
4. Show-all reveals collapsed unchanged runs; a >cap fixture renders the
   labelled degraded listing with omission count (RV-01/02).
5. A line comment on a proposal appears as a queued follow-up in the
   conversation (labelled feedback), and the journal is byte-unchanged
   (RV-11) — asserted against a fixture task record.

Git:

6. Working and staged lists render under opposite failures independently
   (stubbed bridge: working ok/staged rejected and vice versa) (RV-13).
7. Commit with `hiddenStagedFiles > 0` and with missing snapshot shows the
   notices and no commit button; successful commit clears the message and
   shows the short-hash notice; failed commit keeps the message (RV-15).
8. A multi-hunk git patch shows correct old/new numbers after each `@@`
   (RV-16, fixture patches incl. additions-only and deletions-only hunks).
9. Deleted file has no Open; binary/untracked rows are named with status and
   **no** diff expander (RV-18/19).

Worktrees & PR:

10. Create with a blank/over-long name is refused with a spoken reason;
    failed create keeps the typed name + form; successful create switches
    root and the Files pane resets (RV-21/22, joint with FI-20).
11. PR: same-repo same-branch selection shows the ready-gate reason (RV-26);
    Publish confirm names branch/commit/repo and is dismissed by any edit
    (RV-27); unresolvable-remote submit surfaces an error, never silence
    (RV-28).

Visual checks (retained screenshots):

12. Review pane at floor width and wide: bundle header, pending/conflict/
    applied groups, hunk colors + line numbers, git sections with totals,
    commit block in all three guard states, worktrees, PR form + confirm —
    light and dark. Implemented vs verified reported separately; no live
    git/PR backend is claimed verified by these checks.

## Status

Spec complete. **31 tasks: 1 done–preserve, 27 to-implement (greenfield),
3 deferred, 0 blocked.** Starts after conversation (5); RV-10/RV-11 are
joint interfaces with files/conversation and sequence with them.
