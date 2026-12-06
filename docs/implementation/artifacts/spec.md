# artifacts — implementation spec (folder 7: presentation of completed work)

Status: **spec complete, not implemented.** Date: 2026-12-06.
Folder order per `docs/implementation/README.md`: … conversation (5) →
files/review/search/tasks/verification (6) → **artifacts (7)**. Artifacts are
presentation cards over finished panes (review journal, session steps/plans,
verification check/inspection producers). This folder owns no execution, no
persistence, and no new commands.

## Greenfield rule (binding)

New files in this folder are designed from this spec's acceptance criteria and
the cited research maps. There is **no existing artifacts tree to copy**:
`src/code-next/features/artifacts/` does not exist (verified 2026-12-06), and
old `src/code/` has no artifact abstraction either. The scattered current
surfaces listed below are **existing tree (to be replaced folder-by-folder, NOT
copied)** — evidence of where work products currently leak out as raw text,
nothing more. The only old-code-derived constraints are the P0 frozen
contracts (`docs/code-rewrite-p0.md`): journal `VERSION=1` + `scope_digest`,
30 `code_*` + 4 `preview::*` command names/shapes, IndexedDB keys. Every
checklist item traces to a named source map.

## Purpose

One closed artifact model for the four kinds of completed work the Code
workspace produces — **diff bundles** (multi-file proposed changes), **plan
artifacts** (reviewable proposals to build), **check artifacts** (structured
verification evidence), and **handoff artifacts** (browser inspection reports
and PR/worktree handoffs) — rendered as cards in the timeline instead of tool
noise, each carrying provenance (task, revisions, base, command+exit, origin)
and each derived from persisted truth (journal/steps), never re-executed.
Bundle application stays serial and fail-closed per file; integration of
parallel work stays serial on purpose. "Artifacts over tool-call noise"
(set1 `16`, citing `code-agent-redesign.md:49`).

## Source maps

Read in full for this spec:

- `docs/engineering-deep-map/09-parallel-file-editing/map.md` — conflict
  taxonomy C1–C7, detection ladder, Phase 1 (parallel reads) → Phase 2
  (disjoint staging gated on CAS-grade checks; optional bundle apply with
  preflight-all, honest partial application, no all-or-nothing promise) →
  Phase 3 (worktree agents only, deferred); settle-in-order determinism.
- `docs/reference-agent-map/16-verification-evals/map.md` — check-result
  artifact schema, oracle-vs-self-report separation, review contract
  (structured findings borrowed; billable reviewer sub-agent not borrowed).
- `docs/second-agent-map/u4-todo-plan-ui/map.md` — plan artifact lifecycle
  (drafted → reviewed → edited → approved), Keep-planning, editable plan.
- `docs/second-agent-map/d3-testing-infrastructure-deep/map.md` — replay
  fixtures (journal `before`/`after`/phase is replayable truth; scenarios
  owned by verification spec, bundle scenarios traced here).
- `docs/multimodal-masscode-map/x4-parallel-agents-pr-factories/map.md` —
  pipeline stages 5–11 as evidence transport, checkpoint→publish records
  `{branch, commit series, evidence, compare URL}`, serial apply-worktree
  integration, **no client-side merge queue**, cleanup invariants, F1–F3.
- `docs/multimodal-masscode-map/03-input-pdf-documents/map.md` — generated
  PDF = source truth + render; re-open verification; semantic versioning.
- `docs/reference-agent-map/08-background-work-jobs/map.md` — records/notices
  (deferred job artifacts), kill=settle honesty.
- `docs/reference-agent-map/11-subagents-delegation/map.md` — result-only
  return shape (output + separated diagnostic + stop reason) as the template
  for check/run artifact honesty; subagents deferred.

Read at large (indexes): four set indexes, `docs/delegation-playbook.md`
(P2 = conversation + first artifact/diff bundle; PR template evidence
discipline; serial integration), `docs/code-rewrite-p0.md`.

## Existing tree (to be replaced folder-by-folder, NOT copied) — verified 2026-12-06

`grep -ri artifact src/code-next src-tauri/src/code` returns **zero** hits.
Work products today, scattered and formless:

| Surface | Path (lines) | Verified form today | Gap this folder closes |
|---|---|---|---|
| Proposed changes | `features/review/ProposedChangesNext.tsx` (207), `ReviewPaneNext.tsx` (130), `DiffView.tsx` (214) | Per-path journal rows (already net: staging chains), per-file Apply/Discard/Undo/Forget, conflict notices, revision shown. Executor is per-id `code_review`. | No bundle view over one task's proposals; no apply-all with preflight; bundle outcome (partial application) unreportable. |
| Worktree / PR | `features/review/WorktreePanelNext.tsx` (203), `useWorktreesNext.ts` (116), `PullRequestPanelNext.tsx` (280), `usePullRequestNext.ts` (121) | List/switch managed worktrees (Rust: create/list/verify, no remove); PR handoff pins branch+commit+remotes, opens compare URL, generation-guarded. | Handoff is panel-local text, not a task artifact; no run/evidence record; no removal/cleanup surface. |
| Checks | `src-tauri/src/code/checks/*` (741, verification spec) | One formatted result **string** (`Offline snapshot of …` + command + status + bounded output) inside tool results/trace. | No structured schema (exit/duration/proposal hash lost); no card; fix-loop evidence is prose. |
| Plan | `CodeWorkspaceNext.tsx` plan block (bare `<pre>` + Approve-and-build) | `CodePlan{text≤10k, approved}` on task; marker-terminated completion. | No card, no Keep-planning, no edit affordance, not an inbox-visible artifact. |
| Browser inspection | `features/verification/PageInspectionNext.tsx` (136) | Pane-local report + copy-text. | Not attached to the task/turn that needed verification. |
| Trace | `features/verification/TracePaneNext.tsx` (120) | Filterable raw tool rows. | Noise floor: completed work has no promoted form (this folder is the promotion). |
| Journal (truth) | `src-tauri/src/code/journal.rs` + `changes/proposal.rs` (via maps) | Phases Proposed/Applying/Applied/Undoing/Conflict; `before` pinned to first-observed disk; `reconcile()` on open; per-path single pending proposal. | — (frozen contract; artifacts derive from it, never alter it). |

## Complete traced task checklist

Status key as in sibling specs.

### Diff bundle artifact

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| A-01 | One net diff per path in the bundle (staging chains onto existing `after`; `before` pinned to first-observed disk) | done | Set3 `09` "ours" mechanism (P0 journal contract). Presentation derives net view from `ChangeView[]`; no re-staging. |
| A-02 | Diff bundle card: task-scoped group of pending proposals — per-file net diff (reuse review folder's diff rendering seam), conflict badge, revision, created-file state, per-file Apply/Discard/Undo/Forget unchanged | to-implement | Set3 `09` Phase-2 UX: "per-task bundle card (net diff per file, conflict badge) with Apply-all/Discard-all *plus* per-file review". Card lives here; diff algorithm stays in review folder. |
| A-03 | Apply-all with **preflight-all-then-write**: every pending proposal must be non-conflict with current revision before the first write; then per-id `code_review` calls run **serially**; first failure stops the bundle and the card reports exact per-file outcomes (applied / not attempted / failed) — never "atomic", never all-or-nothing for crashes | to-implement | Set3 `09` Phase 2 (preflight promise for the stale case; per-file outcomes with Codex-style exactness; POSIX multi-file atomic rename does not exist). No new command: frozen per-id `code_review` sequenced client-side, each host-revalidated (`snapshot==before` twice). |
| A-04 | Reviewed diff stays byte-identical to what apply writes (card renders the same journal `before`/`after` the executor revalidates) | done | Journal contract; acceptance test pins card content = applied content on a fixture. |
| A-05 | Bundle cards derive only from persisted journal/steps; derivation never re-executes writes or re-stages | done | Set3 `09` determinism: persisted `before`/`after`/phase is replayable truth. Guarded by construction (pure derivation, no bridge mutation calls in derivation module). |
| A-06 | Parallel-reads **Phase-1 gate** (prerequisite, owned by execution/rust folders): overlapping reads/search only; writes/checks barrier; results settle in submission order; overlay-read journal-lock serialisation accepted | to-implement | Set3 `09` Phase 1. Traced here because bundle correctness (C6 read-your-writes) depends on it; acceptance in verification spec V-37. This folder adds no parallel write path. |
| A-07 | Parallel staging **Phase-2 gate**: concurrent staging computation only across disjoint, non-prefixing targets (existing `pending_id` + prefix + owner checks); same-target different-task proposals reject to Review | to-implement | Set3 `09` Phase 2 admission test, formalised from existing journal rules. Engine-side (folder 1); card duty: show rejection as a named conflict, not a failed card. |
| A-08 | Worktree-isolated parallel agents (Phase 3) | deferred | Set3 `09` Phase 3 + set1 `11` prerequisites (multi-run scheduler + backend child metadata). Best-of-N is selection, never auto-merge (x4). |

### Plan artifact

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| A-09 | Plan card in timeline: markdown plan text, provenance (task, drafted turn), states drafted → awaiting-review → approved / superseded | to-implement | u4 plan lifecycle; replaces bare `<pre>` in host wiring. Rendering seam: conversation markdown renderer (folder 5). |
| A-10 | Actions on the card: Approve-and-build and **Keep planning** (focuses composer, plan stays unapproved, typed feedback supersedes as next plan turn); busy/recovered/queued guards on both; a queued follow-up never counts as approval | to-implement | u4 transferable Plan (a). Conversation folder owns focus/send; card owns the affordance + state. |
| A-11 | Editable plan text: Edit toggle seeded from stored plan; save writes back unapproved, length-capped and restore-validated like load; approval always refers to the text shown | to-implement | u4 transferable Plan (b) phase 2. Widget here, validation rules owned by session folder (10,000-char cap). |
| A-12 | Plan title from the plan's first heading, not only `<details>` summary; stored text re-sent as build prompt is quoted as untrusted | to-implement | u4 transferable Plan (b) closing notes. |
| A-13 | Plan-as-workspace-file (watcher/editor/save-to-workspace) | deferred | u4: defer. Trigger: files-editor seams + product decision. |

### Check artifacts

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| A-14 | Check card renders the structured result (verification V-35 schema): check/command, exit code, duration, snapshot label + proposal count, bounded stdout/stderr with truncation marker | to-implement | Set1 `16` transferable schema. Until V-35 lands, interim card renders the formatted string verbatim and is labelled interim — never parses prose into fake fields. |
| A-15 | Evidence transport in the fix loop: a failed check card carries command + exit + bounded output excerpt that the next model turn / inbox record can quote without re-running | to-implement | Set4 `x4` stages 5/9 (evidence-carrying loop-backs; "CI failed alone" is the anti-pattern). Transport = card in timeline + derivation from persisted tool result. |
| A-16 | Review-pass contract borrowed without the billable reviewer: if findings are ever structured, shape is severity + confidence + overall verdict, findings discrete and newly-introduced only | deferred | Set1 `16` transferable (least transferable piece). Deterministic checks are today's producer; no model review turn without explicit authorization. |
| A-17 | Success honesty: card never upgrades exit≠0, timeout, cancel, or output-exceed into "passed"; timeout/cancelled/exceeded are distinct states | to-implement | Set1 `16` flow/failure; verification V-32 states preserved verbatim into the card. |
| A-18 | Kind filter over the artifact list (All / Diffs / Plans / Checks / Handoffs), counts per kind | to-implement | Presentation analog of verification trace filters (set1 `16` "artifacts over tool-call noise"). Pure derivation state here; timeline host renders. |

### Browser-inspection and handoff artifacts

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| A-19 | Browser inspection card: `PageReport` facts (origin, viewport, document size, timings, overflow list, scan truncation) attached to the task, with copy-report parity (same text as verification pane) | to-implement | Verification V-25. Producer stays user-invoked T1-lite (set3 `12b`); card adds provenance, not observation power. |
| A-20 | PR handoff card: branch, pinned commit, base/head remotes, base SHA, compare-URL notice — the miniature-factory record `{branch, commit, evidence, compare URL}` reviewable without opening the tree | to-implement | Set4 `x4` F2 exit criterion; current `usePullRequestNext` pinning verified (branch+commit revalidated host-side). Card replaces panel-local notice as the durable record; panel remains the action surface. |
| A-21 | Human-approved publish only: card shows draft/publish state honestly; no PR API, no token handling, no auto-open without the existing explicit action | done | Current handoff verified (`usePullRequestNext` + bridge); P0/frozen behaviour preserved. App job ends at well-formed branches (x4 F3). |
| A-22 | Worktree run record per run `{worktree_path, branch, base_sha, task_id}` once a run registry exists | deferred | Set4 `x4` F1 (run registry replacing single `active_run` pointer; `&Path` host seam, folder 1). Distinct roots already get distinct journals via `scope_digest(account+root)` — done-contract half. |
| A-23 | Checkpoint → commit → publish per run (snapshot-guarded commit action; a run cannot mark ready with a red required gate) | deferred | Set4 `x4` F2. Trigger: F1 registry. Gate evidence attaches from A-14 cards. |

### Serial integration (the factory's landing rules, presentation side)

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| A-24 | Serial apply-worktree integration: one run branch integrated into the primary checkout at a time, conflict refuses auto-resolution and surfaces in Review/journal UX | deferred | Set4 `x4` F3. Production parallel, integration serial (set3 `09` barrier rule). |
| A-25 | No client-side merge queue, no autonomous merge, no best-of-N auto-merge — ever in this folder | done | x4 F3 + Cursor compare-only lesson (`/apply-worktree` is a separate explicit step). Recorded decision; acceptance greps for merge/auto-apply surfaces (none). |
| A-26 | Cleanup surfaces: remove worktree refused while a run is bound or the tree is dirty/unpushed; stale-admin prune; per-repo managed-tree cap shown | deferred | Set4 `x4` cleanup invariants (Claude lock pattern; count-based deletion is the anti-pattern). Host currently has **no removal command** — adding one is a folder-1 decision, this folder only presents refusals. |
| A-27 | Opt-in setup (`setup-worktree`-style command + named gitignored-file copy) | deferred | Set4 `x4` F1(c): explicitly opt-in because copying `.env` into sandboxes is a credential decision; keys stay in Rust host config, never webview-visible. |
| A-28 | Soak/rollback presentation: landed batch shows its commit series so revert = revert that PR's commits; combined-tree check result attached before promotion | to-implement | Set4 `x4` F3 soak-lite + stage 10. Presentation duty: ordered commit list + combined-check evidence link (A-14/A-15). Remote merge queue, if the user enables GitHub's, is server-side — app does not build one. |

### File-type artifacts (PDF / image / other)

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| A-29 | Generated-PDF artifact = source (md/html/code) as truth + rendered PDF as derived file; card shows both, with page count and render-verification state from re-opening through the read path | to-implement | Set4 `03` rule 9. Re-open duty is verification/files seam (V-39); card duty is the two-link provenance shape. |
| A-30 | PDF/image/other-file artifacts carry an extraction manifest (kind, pages/slides/sheets count, truncated?, routing layer: text-layer vs page-image/OCR) — never a bare filename claim | to-implement | Set4 `04` rule 1–2 (manifest with the turn; preview payload = model payload) + `03` citation rules. Manifest producer is backend/files seam; card labels absent manifest honestly ("no extraction recorded"). |
| A-31 | Image artifacts labelled with capability provenance (which model/path saw the pixels, tile/token band where known); silent strip/ignore is forbidden — unknown capability renders "not sent — capability unknown" | blocked | Set4 `03`/`04` modality rules; backend catalog fields unverified (verification V-40 shares the block). |
| A-32 | Archive/office/notebook artifacts are manifest-only until extracted through contained pipelines; macros/notebook cells never execute from an artifact action | deferred | Set4 `04` rules 5–8. Card actions limited to open/download-by-type (verification V-38 classifier labels). |
| A-33 | Semantic versioning for document artifacts: per-page text hash / extracted-text diff summary, never bytewise diff claims | deferred | Set4 `03` rule 10. Trigger: file-scoped read path with per-page hashes exists. |

### Provenance, honesty, replay

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| A-34 | Every card carries provenance: kind, taskId, source (journal ids+revisions / plan turn / check invocation / preview origin+address / branch+commit), and state; diagnostic detail separated from the headline result | to-implement | Set1 `11` result-hygiene template (output + separated diagnostic + stop reason) applied to local artifacts; set1 `16` oracle separation. |
| A-35 | Unknown/interrupted states render as unknown/interrupted (incl. crash-settled journal records), never as success or pending-forever | done | Journal `reconcile()` contract (P0) + set1 `08` synthetic-settlement principle. Card derivation maps phases 1:1. |
| A-36 | Replay bundle scenarios in the verification harness: (a) bundle apply partial-failure (file 2 of 3 conflicts mid-apply → 1 applied, 1 failed, 1 not attempted, workspace matches exactly that); (b) crash-during-apply → `reconcile()` states; (c) stale-bundle preflight rejects before any write | to-implement | Set3 `09` Phase 2 + d3 harness (verification V-47–V-50 own the machinery; scenarios traced here are artifact folder's acceptance debt). |
| A-37 | Derivation is deterministic and order-stable: same persisted inputs → same cards in same order across reload; settled in submission order under parallel reads | to-implement | Set3 `09` determinism paragraph. Pure `artifactDerivation.ts` + fixture reload test. |
| A-38 | Background-job artifacts (settled job output as a card with reported/unread state) | deferred | Set1 `08` job records (rust-platform trigger, verification V-07). Card kind union reserves a `job` variant name only in docs — no speculative code. |
| A-39 | Subagent result artifacts (child output + diagnostic + stop reason, cost folded to parent) | deferred | Set1 `11` P5+ prerequisites. Same reservation rule as A-38. |
| A-40 | Server-side index / semantic candidate artifacts | blocked | Set3 `05` plan 7: barred without recorded decision. Candidates, if ever built, enter as *leads to verify*, labelled as such — never as diff/check truth. |
| A-41 | Reviewer-model findings artifact (Codex-style forked review) | deferred | Set1 `16`: borrow the contract (A-16), not the extra billable turn. Trigger: explicit authorization + backend decision. |
| A-42 | Artifact actions never exceed their producer's approvals: applying/undoing/publishing reuses existing per-action confirmations; no card-level "trust this task" escalation | done | P0 ticket/journal invariants; x4 human-at-the-seam rule. Guarded by derivation-module purity (no mutation calls) + acceptance grep. |

**Checklist count: 42 items — done 7 (A-01, A-04, A-05, A-21, A-25, A-35, A-42), to-implement 20 (A-02, A-03, A-06, A-07, A-09, A-10, A-11, A-12, A-14, A-15, A-17, A-18, A-19, A-20, A-28, A-29, A-30, A-34, A-36, A-37), deferred 13 (A-08, A-13, A-16, A-22, A-23, A-24, A-26, A-27, A-32, A-33, A-38, A-39, A-41), blocked 2 (A-31, A-40).**

## File manifest and budgets

Budgets: component ≤250 target (watch 400), pure `.ts` ≤300, hook ≤300,
per-feature CSS ≤400. One exported component per file. All paths greenfield
under `src/code-next/features/artifacts/` (folder does not exist today):

| Path | Responsibility | Budget |
|---|---|---|
| `artifactTypes.ts` | Closed discriminated union (`diff-bundle` / `plan` / `check` / `browser-inspection` / `pr-handoff`) + provenance fields (A-34). No `job`/`subagent` variants (A-38/A-39 reserved in prose only). | ≤250 |
| `artifactDerivation.ts` (pure) | Steps + journal ChangeViews + plan + check results + PageReports + PR context → ordered artifact list; bundle grouping; kind counts (A-01, A-05, A-18, A-37). No bridge calls. | ≤300 |
| `ArtifactCardNext.tsx` | Card shell: kind icon+label, provenance line, state chip (icon+text), expand/collapse, kind-filter registry. | ≤250 |
| `DiffBundleCardNext.tsx` | A-02/A-03: per-file net diffs (review-folder renderer seam), Apply-all preflight display + serial apply orchestration via existing per-id review callback, exact per-file outcomes. | ≤300 |
| `PlanArtifactCardNext.tsx` | A-09–A-12: markdown body, Approve/Keep-planning/Edit actions via callbacks. | ≤250 |
| `CheckArtifactCardNext.tsx` | A-14/A-15/A-17: structured fields when schema exists; labelled interim string rendering until then. | ≤250 |
| `BrowserInspectionCardNext.tsx` | A-19: PageReport facts + copy-report parity. | ≤200 |
| `PrHandoffCardNext.tsx` | A-20/A-21/A-28: branch/commit/base/compare record, commit series for soak/rollback. | ≤250 |
| `useArtifactsNext.ts` | Selection/expansion + kind-filter state over derivation output; keyed by taskId (stale-task guard). | ≤200 |

Styles: `src/code-next/styles/features/artifacts.css` — **new** sheet, ≤400,
`cn-artifact*` hooks only.

Consumed seams (earlier folders, not owned here): review folder diff renderer
+ per-id review/undo/forget callbacks; session steps/plan truth; verification
check schema (V-35) + `PageReport`; bridge PR/worktree wrappers. Host wiring in
the timeline (conversation host) mounts cards via `renderStep`-style slot —
this folder ships components + derivation, no host edits.

## Boundaries

- Frozen (P0): journal format/phases, per-id review semantics, command
  names/shapes, IndexedDB keys. **No new Tauri commands** in this folder's
  design (bundle apply = sequenced frozen calls, A-03); a future bundle
  command would need a recorded contract decision in folder 1.
- Derivation is pure and read-only (A-05/A-42); cards never execute tools,
  re-stage edits, run checks, or open PRs by derivation-side effects.
- Serial integration is a product rule, not a missing feature (A-24/A-25):
  no merge queue, no auto-merge, no best-of-N winner application inside the
  app; applying a worktree/run result is always an explicit human step.
- Parallelism gates (A-06–A-08) are inherited, not invented here: reads may
  parallelise, writes stay serialised or worktree-isolated.
- No artifact kind is built speculatively for jobs/subagents/semantic
  candidates (A-38–A-40) — prose reservations only.

## Acceptance criteria

1. Bundle: fixture task with 3 proposals (1 conflict) → card shows 2 pending +
   1 conflict; Apply-all preflight refuses while conflict exists (nothing
   written); after resolving, Apply-all applies serially and the card reports
   exact per-file outcomes; a mid-bundle failure leaves earlier files applied
   and says so (fixture A-36a). Replayed derivation after reload is identical
   (A-37) and re-executes nothing (A-05 completion counter = 0).
2. Plan: card renders heading title + body; Keep-planning leaves `approved`
   false and focuses composer (host-verified); edit-save flips state to
   edited-unapproved with cap validation errors named; Approve sends exactly
   the shown text.
3. Check: failed check card shows command, non-zero exit, duration, snapshot
   label, bounded output with truncation marker; cancelled shows cancelled —
   none shows "passed" (A-17). Interim string mode is labelled interim.
4. Handoff: PR card pins the same branch+commit the host revalidates; opening
   compare URL is the only network action; no auto-merge/auto-publish control
   exists (grep acceptance).
5. File types: generated-PDF card links source + render with page count;
   image artifact with unknown capability shows the A-31 blocked label, never
   a silent omission.
6. Evidence: `npm run build` + `cargo test` (incl. A-36 fixtures via
   verification harness) pass; visual check desktop + narrow recorded or
   explicitly not verified. Folder remains `implemented-unverified` until then.

