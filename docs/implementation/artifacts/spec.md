# Artifacts — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.

## Purpose

Reviewable deliverables instead of raw tool noise: a typed artifact registry
with one-line collapsed cards and evidence-expanded bodies for the three
Code deliverable kinds — **diff bundle**, **plan**, **check result** — plus
todo snapshot, walkthrough summary, and tool-returned media. Artifacts are
projections of typed references; the underlying truth stays in the journal,
git, checks, and workspace files.

## Source maps

All paths verified to exist 2026-12-06.

| Code | Exact path |
|---|---|
| RED | `docs/code-agent-redesign.md` |
| M06 | `docs/reference-agent-map/06-diff-review-undo/map.md` |
| X05 | `docs/multimodal-masscode-map/05-agent-output-files-media/map.md` |
| U2 | `docs/second-agent-map/u2-toolcall-rendering/map.md` |
| U6 | `docs/second-agent-map/u6-inspector-panels/map.md` |
| IDX2 | `docs/second-agent-map/README.md` |
| P0 | `docs/code-rewrite-p0.md` |

## Greenfield file manifest

Folder: `src/code-mode/artifacts/`. Budgets: `.tsx` ≤300, `.ts` ≤300, `.css` ≤400.

| Path | Responsibility |
|---|---|
| `src/code-mode/artifacts/ArtifactRegistry.ts` | Typed registry: kind → renderer + ref shapes (`diff`/`plan`/`check`/`todo`/`walkthrough`/`media`), unknown-kind generic card |
| `src/code-mode/artifacts/ArtifactCard.tsx` | Card shell: collapsed one-line (kind + title + status), expanded evidence body, provenance/versioning label |
| `src/code-mode/artifacts/DiffBundleArtifact.tsx` | Per-task bundle: files, +/− totals, net hunks via review's hunk model, Open-in-Review link; binary files as named rows |
| `src/code-mode/artifacts/PlanArtifact.tsx` | Client-side plan review loop: feedback box → queued follow-up, approve-to-build, revision counter |
| `src/code-mode/artifacts/CheckArtifact.tsx` | Check-result evidence card from verification `EvidenceRefs` (command/exit/duration/bounded IO/proposal hash) |
| `src/code-mode/artifacts/TodoStrip.tsx` | Agent-owned todo snapshot strip above the composer: counts only, read-only |
| `src/code-mode/artifacts/WalkthroughArtifact.tsx` | Text-first completion summary linking evidence refs (changed / verified / remaining) |
| `src/code-mode/artifacts/artifacts.css` | Card, bundle, plan, check, strip styles |

## Complete traced task checklist

14 tasks: 12 to-implement, 1 deferred, 1 blocked.

| ID | Task | Status | Source |
|---|---|---|---|
| A-01 | Typed registry + ref shapes (taskId, kind, provenance); unknown kinds render a labelled generic card and never throw | to-implement | X05 §Transferable-1; RED §5-artifacts |
| A-02 | Card shell: collapsed row stays one textual line; expanded body shows evidence; same components at chat caps vs inspector caps, no drift | to-implement | U2 §Transferable-9; X05 §Rendering |
| A-03 | DiffBundleArtifact: net per-file hunks from journalled `before`/`after` via the review folder's single hunk derivation, totals, jump to Review; binary/untracked files listed by name+size, never fake-diffed | to-implement | M06 §Transferable-net-diff; X05 §Transferable-3 |
| A-04 | PlanArtifact client-side loop: plan markdown, comment box appends a queued follow-up (feedback), Approve-to-build dispatches with the plan revision named; states drafting → awaiting-review → approved(rev N) | to-implement | RED §3.2/§6-P2; IDX2:30 (u4 plan-review summary) |
| A-05 | CheckArtifact: failed checks textually distinct, bounded head/tail IO with omission count + spill path, link into the trace ledger | to-implement | RED §3.6; X05 §Large-output |
| A-06 | TodoStrip above the composer: agent-owned snapshot, "done/total" counts and never a percentage, read-only until a backend todo tool exists; empty snapshot renders nothing | to-implement | IDX2:30/49 (u4 summary) |
| A-07 | WalkthroughArtifact text-first: changed / verified / remaining sections linking evidence refs; no screenshot dependency | to-implement | RED §1-Antigravity-artifacts/§6-P2 |
| A-08 | MediaArtifact: typed media ref (kind, mime, path or upload id, dimensions, spill locator) — collapsed "Viewed ⟨name⟩" line, expanded thumbnail + Open; deliverable media placeable after the turn's prose; never faked from text, never base64 in a text field | to-implement | X05 §Transferable-1/2 |
| A-09 | Server-enforced Plan mode / server plan-artifact feedback — blocked on the backend rejecting client system prompts; client marker protocol is the meanwhile fallback | blocked | RED §7-backend-dependency |
| A-10 | Artifact screenshots/recordings: storage location, size limits, redaction rules undecided — text evidence ships first | deferred | RED §7-screenshots-decision |
| A-11 | Large-output locator rule everywhere: inline cap + omission count + re-readable address (spill path with Open); silent truncation is a defect | to-implement | X05 §Large-output/§Transferable-5; U2 §Transferable-1 |
| A-12 | Safety posture in rendering: executables/archives/macros are download/open-externally only; any Code-local HTML surface is `sandbox=""` download-to-run; delegated previews carry the not-evaluated notice | to-implement | X05 §Safety/§Transferable-6 |
| A-13 | Versioning label per card: states which regime applies (workspace file via journal/git here) so users never guess what "version 2" means | to-implement | X05 §Versions |
| A-14 | Preview-only vs project-bound lifecycle: an asset referenced by the project is copied into the workspace, references updated, final path reported in chat, non-destructive `-v2` naming by default; Review shows it untracked until accepted | to-implement | X05 §Transferable-4 |

## Boundaries

- **P0 frozen contracts only**: artifacts are projections over
  `code_changes` (diff bundle), checks/evidence refs (verification folder),
  and task records (session folder). No new command, no journal field, no
  IndexedDB key from this folder; plan feedback rides the existing queued
  follow-up mechanism.
- Review folder owns the single hunk derivation; verification owns evidence
  production; conversation owns where cards sit in the timeline; multimodal
  owns media intake refs. This folder owns card kinds and their rendering.
- Forbidden: a second PDF/Office previewer (shared Library/detail surfaces are
  website-first in `packages/chat-ui/**`, X05 boundary), executing previewed
  content, inventing a backend plan endpoint client-side, GPUI `desktop/` edits,
  completion percentages on todo cards.

## Acceptance criteria

Visual:
- V1. Collapsed cards are one line each ("Diff bundle · 3 files +41 −12", "Check failed · cargo test"); expanded diff bundle shows hunks identical to Review's; check card shows exit/duration and a failure treatment distinct from success.
- V2. TodoStrip shows counts without any percentage bar; an empty snapshot leaves no gap above the composer.

Behavioural:
- B1. Complete a task with edits + a failing check: diff bundle and check artifact both appear, link to their evidence, and survive restart (refs re-render from seam data).
- B2. In the plan artifact, add feedback: a queued follow-up appears in conversation labelled as plan feedback; Approve-to-build sends a follow-up naming the plan revision — no server round-trip is claimed.
- B3. A binary generated file in a bundle shows name/size/Open, never a diff; an executable artifact offers download/open-externally only.
- B4. Oversized tool output inside a card shows omission count + Open spill path; clicking it opens the real file.
- B5. Reference a generated image from the project: it is copied into the workspace under a non-destructive name, the final path is reported, and Review lists it as untracked.
- B6. `npm run build` passes; an unknown artifact kind fixture renders the generic card without throwing.
