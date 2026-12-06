# Lines per file — guidelines and audit

## Scope and sources

Question: how large may a file — and separately, a function or component — grow before size itself costs more than it saves? Scope: `src/code-next/**/*.{ts,tsx,css}` and `src-tauri/src/code/**/*.rs`, audited 6 December 2026 with `wc -l`. No code was changed for this map. File size and function size are different problems with different evidence; sources that conflate them are flagged.

- **Tier 1 — official docs/guides:** ESLint `max-lines` / `max-lines-per-function`; Clippy `too_many_lines` / `cognitive_complexity`; Google C++/Python/TypeScript style guides (inherited by Chromium); Linux kernel coding style. Accessed December 2026.
- **Tier 2 — peer-reviewed/archival research:** Koru & El Emam, relative defect proneness (*IEEE TSE*, 2008–09); Tornhill & Borg, “Code Red” (ICSE-SEIP 2022, arXiv:2203.04374); Apache Commons bad-designs study (18 releases, IEEE 2017); Henderson, *Software Engineering at Google* (2017), for change-size labelling only.
- **Tier 3 — vendor/community practice:** CodeScene Code Health; rtCamp React handbook; React Doctor `no-giant-component`; practitioner surveys.
- **Tier 4 — folklore:** round numbers 200/300/500/1,000. ESLint itself concedes “there is not an objective maximum… Recommendations usually range from 100 to 500 lines.”

## What the evidence actually says (thresholds vs folklore vs studies)

### Numeric thresholds that exist in tools and official guides

**ESLint (Tier 1):** `max-lines` defaults to **300 lines/file** (options `skipBlankLines`, `skipComments`); `max-lines-per-function` defaults to **50 lines/function**. Both opt-in; the file default is a starting point, not a finding — but its repetition is why “300” feels canonical.

**Clippy/Rust (Tier 1):** `clippy::too_many_lines` is pedantic/opt-in, threshold `too-many-lines-threshold` = **100 lines/function or method** (non-blank, non-comment). Clippy has **no stable per-file lint**; `too_many_lines_in_file` was proposed in rust-clippy #16674 (Mar 2026, suggested default 1,000) and remains a proposal whose own discussion warns thresholds “vary widely by project.” `cognitive_complexity` (restriction, default 25) measures branching/nesting, and Clippy warns it is not a true comprehension measure. **rust-analyzer has no numeric file/function-length diagnostic** — Rust enforcement comes from Clippy (absence checked against Clippy docs/config reference; see Open Questions).

**Google/Chromium (Tier 1):** “No hard limit… If a function exceeds **about 40 lines**, think about whether it can be broken up.” A cue to consider splitting, deliberately not a lint. No numeric file limit.

**Linux kernel (Tier 1):** deliberately non-numeric: maximum function length “inversely proportional to complexity and indentation”; long-but-simple case statements excused, complex functions held stricter, >~10 locals a smell. PEP 8 likewise limits *line* length (79 chars), not files/functions. **Meta:** no public numeric guideline found — Meta sources use file size as a measured variable, not a published budget (unverified claim, see Open Questions).

**Google on change size (Tier 2, different quantity):** review tooling labels *diffs* — 30–99 lines “medium,” 300+ “large,” 1,000+ disparaged. Often misquoted as a file rule; it is evidence about reviewable change size, not file budgets.

### Folklore: 200 / 300 / 500 / 1,000

200 ≈ React handbooks’ “break it down around ~200 lines” (Tier 3); 300 = ESLint’s default laundered into a standard, also React Doctor’s `no-giant-component` trigger (explicitly “a heuristic”); 500 = top of ESLint’s “100 to 500” range; 1,000 = social ceiling (“not in the thousands”). No Tier 1/2 source derives these numbers from measured outcomes for a given codebase. Their legitimate use is as tripwires prompting a responsibility review.

### What the studies find

**Koru & El Emam (Tier 2):** defects grow *slower* than module size (power law), so smaller modules are proportionally more defect-prone per line; replicated across ten OSS + two commercial systems. Splitting into confetti adds interfaces/navigation and does not proportionally cut defects. Size alone is a poor gate.

**Tornhill & Borg, Code Red (Tier 2/3):** 39 proprietary codebases, 40,000+ files, CodeScene Code Health (penalises large, many-responsibility files/units). “Alert” files: **15× defects, 124% longer issue resolution, 9× max cycle time** vs “Healthy.” Caveat: composite vendor metric, size is one input, correlation ≠ line-count causation. Strongest evidence that *responsibility accumulation* — for which size is a proxy — is where defects/slow changes concentrate.

**Apache Commons (Tier 2):** large-LOC, smelly, and highly-coupled files were each significantly more fault-prone, with small overlaps — partly independent risks. Change-proneness research agrees: size predicts weakly-to-moderately; useful for prioritising review, poor as pass/fail.

**Functions:** complexity (branching, nesting, state) predicts defects/change cost better than length (hence Clippy/SonarQube measuring complexity; SonarQube’s default cognitive threshold is 15/function). Length matters because long units usually accumulate branching, state, and reasons to change. A long flat function (table, guard sequence) is lower-risk than a shorter deeply-nested one — the kernel’s rule, invisible to a line counter.

**Synthesis:** soft per-function cue at 40–100 lines (three independent defaults — Google 40, ESLint 50, Clippy 100 — cluster there); per-file tripwires at 300–500 with 1,000 as ceiling; split by responsibility/testability, never by count alone; keep *changes* small.

## Audit of src/code-next

6 Dec 2026; 75 files, 19,439 lines; median 149, mean 259; 17 files >300, 5 >500, 2 >1,000. **Healthy** ≤300 or single-responsibility/testable despite size; **watch** 300–600 or responsibilities emerging; **split-candidate** >600, mega-function/component, or aggregator.

| # | File | Lines | Verdict | Reason |
|---|------|-------|---------|--------|
| 1 | `styles/features.css` | 3,470 | split-candidate | Aggregator: ~12 sections (composer, approval, timeline, files, review, terminal, browser, trace, tasks, PR, worktrees), ~445 rules, one cascade. Split along existing banners. |
| 2 | `features/session/useCodeSessionNext.ts` | 1,103 | split-candidate | Hook body ~lines 487–1103 (~610); `send` ~200, `runLoop` ~100 inside it. Transport, history, approvals, execution in one closure. Deep dive below. |
| 3 | `features/conversation/ComposerNext.tsx` | 886 | split-candidate | Main component lines 267–886 (~620): text/mode state + @-mention search + submit/queue. Pure `findMentionAtCaret` already extracted — copy that pattern. |
| 4 | `features/review/ReviewPaneNext.tsx` | 570 | watch | Three subcomponents (60–130 lines each) + ~210-line main. No mega-function; split subcomponents when next touched. |
| 5 | `features/verification/BrowserPaneNext.tsx` | 568 | watch | `PageInspection` (~86) + `BrowserPaneNext` (~356: address/viewport/preview/copy). Extract inspection component + lifecycle hook. |
| 6 | `features/verification/TerminalPaneNext.tsx` | 478 | watch | `TerminalSessionNext` (~270, xterm lifecycle) + healthy ~120-line tab shell. Move session to own file. |
| 7 | `features/conversation/steps.ts` | 475 | watch | Pure cohesive transforms, many small testable functions. Split types from grouping/describers past ~600. |
| 8 | `CodeWorkspaceNext.tsx` | 461 | watch | Composition root (`WorkspaceInner` ~338) legitimately wires panes; extract embedded `ProjectSearchNext` opportunistically. |
| 9 | `features/session/storage.ts` | 426 | watch | Types + validation/repair + IndexedDB adapter in one boundary. Separate validation for testability without fake IDB. |
| 10 | `state/store.tsx` | 425 | watch | Layout persistence + reducers + provider (~120) + selector hooks. Cohesive; split layout storage when touched. |
| 11 | `bridge/api.ts` | 420 | watch | Many thin Tauri wrappers; long by endpoint count, not complexity. Split by domain before ~600. |
| 12 | `features/files/FilesPaneNext.tsx` | 414 | watch | Single ~270-line component + props. Fine today; re-evaluate if editing lands here. |
| 13 | `bridge/types.ts` | 408 | healthy | Pure types, no logic; count overstates risk. Split by domain >600 for navigation only. |
| 14 | `styles/index.css` | 406 | watch | Documented base layer (shell/panes/buttons/inputs/badges). Cohesive; keep feature styles out. |
| 15 | `features/verification/TracePaneNext.tsx` | 358 | watch | Helpers + `TraceRow` + pane, each modest. Watch only. |
| 16 | `features/review/DiffView.tsx` | 357 | watch | Pure `diffLines` algorithm + two views. Move algorithm to `.ts` sibling for render-free testing. |
| 17 | `features/session/contextBudget.ts` | 352 | healthy | Small pure functions (bytes/clip/compact/checkpoint); breadth of one domain, highly testable. |
| 18 | `src-tauri/src/code/git.rs` | 298 | healthy | Largest Rust file, still <300; small helpers. Submodule habit (`git/`, `checks/`) is working. |
| 19 | `features/review/PullRequestPanelNext.tsx` | 280 | healthy | Single panel under budget. |
| 20 | `src-tauri/src/code/files.rs` | 279 | healthy | Handlers + `list_entries` (~80, longest function). Monitor only that function. |
| 21 | `features/tasks/ActivityRail.tsx` | 272 | healthy | Single-responsibility component. |
| 22 | `features/conversation/ApprovalCardNext.tsx` | 266 | healthy | Focused card; logic passed in, not buried. |
| 23 | `src-tauri/src/code/checks/mod.rs` | 256 | healthy | Orchestration; heavy parts already in `sandbox.rs` (250) etc. — copy this pattern in TS. |
| 24 | `features/files/CodeViewerNext.tsx` | 253 | healthy | Single viewer under budget. |
| 25 | `src-tauri/src/code/changes.rs` | 253 | healthy | Short single-purpose commands over journal. |

**Session hook deep dive.** First ~480 lines of `useCodeSessionNext.ts` are well factored — pure helpers for NDJSON framing, turn parsing, plan markers, approval recovery, history reconciliation — and are unit-testable today; move them verbatim to a transport/helpers module. The problem is the exported hook (~610 lines) owning history loading, task editing, model selection, approval state, streaming, `runLoop`, and `send` (~200 lines): ≥3 responsibilities in one closure, testable only by mounting React with a mocked bridge, with every feature (queued follow-ups, checkpoints, modes) landing in the same body. Seams, in order: (1) extract pure helpers; (2) extract run/send execution with explicit dependencies; (3) leave hook as wiring + task CRUD.

The brief’s “513-line old hook predecessor” could not be verified: sibling `../redchats-desktop/src/desktop/code/useCodeSession.ts` is 252 lines, and this repo’s sampled history shows the Next hook at 1,041–1,066 lines with no 513-line version found (see Open Questions). Direction is unambiguous regardless: growth came from adding capabilities to one closure faster than extracting responsibilities.

**Browser/Terminal panes.** Both follow a healthy shell+session pattern with one flaw: separate-lifecycle subcomponents (`PageInspection`; `TerminalSessionNext` — xterm mount/resize/input) share files with their shells, so each must be held whole and neither tests against props alone. Fix is mechanical: one component per file, no behaviour change. Likewise `features.css` banners already mark split lines (Composer ~330, Files ~640, Review ~515, Timeline ~280, six smaller sections); per-feature sheets imported in current order preserve the cascade and end the merge-conflict magnet.

## Recommended budgets for this repo

Tripwires on this repo’s distribution (median 149), not laws: only five files exceed 500 today, so adoption needs no mass refactor. A breach triggers a responsibility review — never splitting a cohesive module or apologising for a types file.

| File type | Target | Watch | Must review growth > |
|-----------|--------|-------|----------------------|
| Pure `.ts` logic | ≤300 | 300–500 | 500 — split types/transforms/IO |
| Component `.tsx` (one exported/file) | ≤250 incl. props | 250–400 | 400, or component body >250 |
| Hook `use*.ts` | ≤300, body ≤200 | 300–450 | 450, or any callback >100 |
| Bridge wrappers | ≤400 | 400–550 | 550 — split by domain |
| Types-only `.ts` | ≤400 | 400–600 | 600 — split by domain (navigation) |
| CSS per-feature | ≤400 | 400–600 | 600 — split by section |
| CSS base/tokens | ≤450 | — | No feature styles here at any size |
| Rust `.rs` | ≤300 | 300–450 | 450 — submodule folder (`git/`, `checks/` pattern) |

**Per function:** cue at 40–50 (author justifies staying whole), review at 80–100 (split or record reason), must-justify >150 plain / >200–250 component body. Exceptions only with a reason at the declaration (Rust `#[expect(clippy::too_many_lines, reason="…")]`; TS comment). Long-but-flat code (tables, guards, declarative JSX) is exempt in spirit — complexity, not count, governs disputes. Plus two repo rules: **one exported component per file** under `features/` (tiny private helpers excepted), and **no CSS aggregator** — `features.css` is grandfathered in the baseline and split by banner; new styles start in per-feature sheets.

## Enforcement options (local, no new paid deps)

Verified current state: **no ESLint config/dependency and no Clippy config** (`package.json` has no ESLint; no `clippy.toml`; no `[lints]` in `src-tauri/Cargo.toml`). Adopt in order:

1. **Zero-dep Node size script (first).** `scripts/` script (Node ≥24 already required) walks both trees, applies budgets by glob, reports violations, and carries a **dated baseline allowlist** (the five >500 files, with reasons): baselined files may not grow, new files get no baseline, CI fails only on *new* violations — a ratchet, not big-bang cleanup. Covers CSS/types files lints miss; cannot judge function length by brace-counting, so files only.
2. **Clippy for Rust (second).** Workspace `clippy.toml`: `too-many-lines-threshold = 100`; `src-tauri/Cargo.toml`: `[lints.clippy] too_many_lines = "warn"` (manifest Rust 1.92 ≫ 1.74 needed). No new dependency — Clippy ships with the toolchain. Exceptions via `#[expect(..., reason="…")]`. Pilot `cognitive_complexity = "warn"` later, heeding Clippy’s caveat. rust-analyzer surfaces Clippy diagnostics; no separate config.
3. **ESLint (only if ESLint arrives anyway).** Then: `max-lines` overrides mirroring the table (300 default, `skipBlankLines: true`), `max-lines-per-function: 80`. Adding ESLint solely to count lines duplicates option 1 with a new dependency — defer; when adopted, let ESLint own function-level counting.

Avoid: paid/hosted quality services, a second linter stack, `deny`-first rollout, and “lines removed” as the success metric. Success = no new violations, baseline shrinking as files are next touched.

## Open questions / unverified claims

- **“513-line predecessor” unverified:** sibling file is 252 lines; no 513-line Next-hook version found in sampled history (may exist on unmerged branches or in out-of-scope `../desktop/`). Quote no exact growth factor until located; qualitative conclusion unaffected.
- **Meta guideline unverified:** no public numeric limit found; treat circulated Meta numbers as folklore pending a primary source.
- **rust-analyzer:** absence of a length diagnostic checked via Clippy docs/config reference, not the full catalogue for the pinned version.
- **Audit function spans** are declaration-to-brace estimates (grep/inspection), not Clippy/ESLint counts (which skip blanks/comments); enabling Clippy replaces estimates with authoritative counts.
- **Code Red’s 15×/124%** rest on a vendor composite over proprietary codebases; they indict responsibility accumulation, not any line threshold, and this repo has no per-file defect data yet. Collecting change/defect history per file is the honest next study, and thresholds should be recalibrated after a quarter of ratchet data.
- **CSS evidence is thin:** per-feature budgets extrapolate logic-file research plus merge-conflict pragmatics; override risk is real but unquantified in sources found.
