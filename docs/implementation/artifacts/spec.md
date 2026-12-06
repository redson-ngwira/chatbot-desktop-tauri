# Artifacts — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.
Binding root (G-01): this folder creates `src/code-mode/artifacts/` only.
PLAN §3.12/§6 `*Next` names under `src/code-next/` are superseded pending the
coordinator's PLAN reconciliation — do not create both trees; this manifest is
the path/count authority for this folder until PLAN is regenerated from it.
The F12 closed union is adopted as tasked here (G-02): `diff-bundle / plan /
check / browser-inspection / pr-handoff` (+ todo/walkthrough/media) — the two
missing kinds are A-15/A-16 below, so no PLAN amendment deleting them is needed.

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
| `src/code-mode/artifacts/ArtifactRegistry.ts` | Typed registry: kind → renderer + ref shapes (`diff`/`plan`/`check`/`todo`/`walkthrough`/`media`/`browser-inspection`/`pr-handoff`), unknown-kind generic card with raw payload preserved |
| `src/code-mode/artifacts/ArtifactCard.tsx` | Card shell: collapsed one-line (kind + title + status), expanded evidence body, provenance/versioning label |
| `src/code-mode/artifacts/DiffBundleArtifact.tsx` | Per-task bundle: files, +/− totals, net hunks via review's hunk model, Open-in-Review link; binary files as named rows |
| `src/code-mode/artifacts/PlanArtifact.tsx` | Client-side plan review loop: feedback box → queued follow-up, approve-to-build, revision counter |
| `src/code-mode/artifacts/CheckArtifact.tsx` | Check-result evidence card from verification `EvidenceRefs` (command/exit/duration/bounded IO/proposal hash) |
| `src/code-mode/artifacts/TodoStrip.tsx` | Agent-owned todo snapshot strip above the composer: counts only, read-only |
| `src/code-mode/artifacts/WalkthroughArtifact.tsx` | Text-first completion summary linking evidence refs (changed / verified / remaining) |
| `src/code-mode/artifacts/BrowserInspectionArtifact.tsx` | Bounded PreviewReport ref card with send-report provenance (text-first) |
| `src/code-mode/artifacts/PrHandoffArtifact.tsx` | PR handoff card: pinned branch + commit SHA + remote, disabled reasons (from review `PullRequestPanel` context) |
| `src/code-mode/artifacts/artifacts.css` | Card, bundle, plan, check, strip styles |

## Complete traced task checklist

21 tasks: 19 to-implement, 1 deferred, 1 blocked. (done = 0, greenfield)

| ID | Task | Status | Source |
|---|---|---|---|
| A-01 | Typed registry + ref shapes (taskId, kind, provenance); unknown kinds render a labelled generic card and never throw. Preservation (G-62, A-19): unknown kinds/statuses **persist their raw payload**, render generically, and are never coerced to a nearest known value | to-implement | X05 §Transferable-1; RED §5-artifacts; P6 §ACP-components/§Transferable-2 |
| A-02 | Card shell: collapsed row stays one textual line; expanded body shows evidence; same components at chat caps vs inspector caps, no drift | to-implement | U2 §Transferable-9; X05 §Rendering |
| A-03 | DiffBundleArtifact: net per-file hunks from journalled `before`/`after` via the review folder's single hunk derivation, totals, jump to Review; binary/untracked files listed by name+size, never fake-diffed. Exactness (G-41, A-21): when any constituent delta is `exact = false` the bundle is **labelled inexact (or its net diff clears)** — never presented as a trustworthy net diff — while per-file outcomes remain individually listed | to-implement | M06 §Transferable-net-diff/§Failure-partial; X05 §Transferable-3 |
| A-04 | PlanArtifact client-side loop: plan markdown, comment box appends a queued follow-up (feedback), Approve-to-build dispatches with the plan revision named; states drafting → awaiting-review → approved(rev N). Loop completion (G-49, A-17): **Keep-planning** button beside Approve-and-build (focuses composer, leaves plan unapproved, typed feedback becomes the next plan-mode turn superseding the stored plan); **editable plan text** — Edit → textarea seeded from stored text, save writes back **unapproved**, length-capped/re-validated like restore, so approval refers to the text shown; **Esc = return to conversation, never reject** (dismissal ≠ rejection, stays in plan mode); guard list verbatim — busy, recovered approval, and queued follow-up "must never count as approval" — kept disabled on both buttons; stored plan text quoted as **untrusted** when re-sent as the build prompt; approval block titled from the plan's **first heading** | to-implement | RED §3.2/§6-P2; IDX2:30 (u4 plan-review summary); U4 §Interaction-plan-review/§Transferable-plan |
| A-05 | CheckArtifact: failed checks textually distinct, bounded head/tail IO with omission count + spill path, link into the trace ledger | to-implement | RED §3.6; X05 §Large-output |
| A-06 | TodoStrip above the composer: agent-owned snapshot, "done/total" counts and never a percentage, read-only until a backend todo tool exists; empty snapshot renders nothing. Presentation rules (G-48, A-16): inline row format `{done}/{total} complete · {first active} +{extra}` with the parallel count in a **non-truncating span**; dock header counts as `{done} completed · {active} in progress · {pending} pending` with **zero segments omitted**; glyph **and** text status, never colour-only; **last-snapshot-wins** derivation walking turns; finished list kept visible at turn end and **retired at the next user turn** (lifecycle stated in code); whole-list-replacement caveat is why there is no %, no check-off, and no click-to-jump (items have no stable ids) | to-implement | IDX2:30/49 (u4 summary); U4 §Per-product-DeepSeek/§States/§Transferable-checklist |
| A-07 | WalkthroughArtifact text-first: changed / verified / remaining sections linking evidence refs; no screenshot dependency | to-implement | RED §1-Antigravity-artifacts/§6-P2 |
| A-08 | MediaArtifact: typed media ref (kind, mime, path or upload id, dimensions, spill locator) — collapsed "Viewed ⟨name⟩" line, expanded thumbnail + Open; deliverable media placeable after the turn's prose; never faked from text, never base64 in a text field. Placement/version rules (G-61, A-20): completed images are **held until turn end, then placed after the answer** (activity stays in-stream, the deliverable lands with the prose); video/audio output cards carry native controls or are named-deferred to the shared Library viewer (no video branch is faked here) | to-implement | X05 §Transferable-1/2/§Activation-2/§Rendering |
| A-09 | Server-enforced Plan mode / server plan-artifact feedback — blocked on the backend rejecting client system prompts; client marker protocol is the meanwhile fallback | blocked | RED §7-backend-dependency |
| A-10 | Artifact screenshots/recordings: storage location, size limits, redaction rules undecided — text evidence ships first | deferred | RED §7-screenshots-decision |
| A-11 | Large-output locator rule everywhere: inline cap + omission count + re-readable address (spill path with Open); silent truncation is a defect | to-implement | X05 §Large-output/§Transferable-5; U2 §Transferable-1 |
| A-12 | Safety posture in rendering: executables/archives/macros are download/open-externally only; any Code-local HTML surface is `sandbox=""` download-to-run; delegated previews carry the not-evaluated notice | to-implement | X05 §Safety/§Transferable-6 |
| A-13 | Versioning label per card, all three regimes named with per-regime UI wording (G-61): "**chat attachments version with the message, workspace files with git/the journal, published pages with the URL** — and the UI must say which". A card's label states its regime in words so users never guess what "version 2" means; the workspace-only parenthetical is not sufficient | to-implement | X05 §Persistence-versions |
| A-14 | Preview-only vs project-bound lifecycle: an asset referenced by the project is copied into the workspace, references updated, final path reported in chat, non-destructive `-v2` naming by default; Review shows it untracked until accepted | to-implement | X05 §Transferable-4 |
| A-15 | BrowserInspectionArtifact (G-02): card kind for verification `PreviewReport` — bounded report ref + "send report" provenance (user-pressed, one-way human→context per verification V-11), text-first; renders origin/path/numbers + overflow honesty lines verbatim from the report ref, holds no page text/ids, and the inserted context stays labelled untrusted-data (conversation C-53). No element-pick affordance exists on this card (G-03) | to-implement | PLAN §3.12 F12-T1/T3; X05 §Transferable-2/3 (Outputs surface) |
| A-16 | PrHandoffArtifact (G-02): card kind for review `PullRequestPanel` context — **pinned branch + commit SHA + remote** always displayed; actions disabled with stated reasons off-branch/without remote; **no invented PR polling** (state comes from the pinned refetch, review R-11/R-16) | to-implement | PLAN §3.12 F12-T1/T3; X05 §Transferable-2/3 |
| A-17 | Plan presentation completion (G-49): the render-side half of A-04's loop — awaiting-review state is visually distinct and blocks the turn without hiding the timeline; Keep-planning and Edit-plan affordances render exactly as A-04 specifies (seeded textarea, save-unapproved, capped); title from the plan's first heading; re-sent stored text labelled untrusted. Tasks T-15 owns rail/inbox precedence for the awaiting state | to-implement | U4 §Interaction-plan-review/§Transferable-plan |
| A-18 | TodoStrip presentation completion (G-48): render-side statement of A-06's rules as acceptance — inline `{done}/{total} complete · {first active} +{extra}` (non-truncating parallel span), dock header with zero segments omitted, glyph+text, last-snapshot-wins walking turns, finished-list-kept-until-next-user-turn lifecycle, whole-list-replacement caveat (no %, no check-off, no click-to-jump) | to-implement | U4 §Per-product-DeepSeek/§States/§Transferable-checklist |
| A-19 | Unknown preservation acceptance (G-62): fixture with an unknown-kind + unknown-status artifact renders a labelled generic card with its **raw payload preserved in stored history**; grep-proof no coercion branch maps unknown → nearest known (companion to A-01/conversation C-51) | to-implement | P6 §ACP-components (unknown variants preserved raw, never coerced) |
| A-20 | Generated-media placement + version wording (G-61): hold-until-turn-end placement for completed images (after the answer); video/audio kinds deferred-to-shared-viewer named on the card, never a missing branch; A-13's three regimes rendered per card ("versions with the message" / "with git/the journal" / "with the URL") | to-implement | X05 §Activation-2/§Persistence-versions/§Rendering |
| A-21 | Bundle exactness + image allowlist + multi-file/generated-document completion (G-41/G-59/G-60/G-37): (a) inexact bundle labelled/cleared per A-03 with per-file outcomes kept; (b) agent/markdown image gate quoted verbatim as the Code image rule — only `/api/uploads/<32-hex>(/thumbnail)?` or credential-free public HTTPS ≤4096 chars, no IP/localhost/internal hosts, else a text placeholder (shared-renderer sync must carry this rule, G-28); (c) multi-file deliverables: bundle-as-zip "Download all" for **>1 file** and the one-response preview-tab strip (Arrow/Home/End) are **deferred to website sync by name** (sync debt stated, not reimplemented — X05 §Transferable-7), line-suggest-a-change for ≤1500-line generated sources likewise deferred here (review hunks are R-12, a different surface), and in-flight placeholders are the two honest states "**Preparing a downloadable file…**" / "**File generation did not finish**" (placeholder ≠ artifact); (d) generated PDFs: source (Markdown/HTML/code) stored alongside the artifact with **render-verify status** shown and re-open through the read path offered (semantic diff itself deferred at files F-21) | to-implement | M06 §Failure-partial; X05 §Activation-4/§Rendering-website/§Rendering-Redchats (InlineImage gate verbatim)/§Transferable-7; X03 §Transferable-9 |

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
- Goal deferral (G-50, artifacts side): no goal card/strip exists; if adopted
  later it follows tasks T-16 (phase persists, activation never does, load
  disarmed, Resume re-arms, `Round n/max`, no %).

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
- B7. TodoStrip: a snapshot with 2 done / 1 active / 3 pending + a parallel active renders `{done}/{total} complete · {first active} +{extra}` inline without truncating the parallel count; the dock header omits zero segments; the finished list stays visible at turn end and retires on the next user turn; no "%" exists (grep).
- B8. Plan: Keep-planning leaves the plan unapproved and focuses the composer; editing then saving the plan text returns it unapproved (Approve names the shown revision); Esc returns to conversation without rejecting; queued follow-up present ⇒ Approve disabled with the guard reason.
- B9. Browser-inspection and PR-handoff cards render from their refs (pinned SHA always shown on PR card; report provenance on inspection card); an inexact bundle shows its inexact label with per-file outcomes; a markdown image outside the allowlist renders the text placeholder.
