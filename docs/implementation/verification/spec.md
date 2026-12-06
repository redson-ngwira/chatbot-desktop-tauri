# verification — implementation spec (folder 6: inspector panes)

Status: **spec complete, not implemented.** Date: 2026-12-06.
Folder order per `docs/implementation/README.md`: rust-platform (1) → bridge (2) →
state/session (3) → shell (4) → conversation (5) → files/review/search/tasks/
verification (6) → artifacts (7). This folder owns the evidence surfaces
(trace, user terminal, browser preview) and the replay-fixture harness that
proves them; the Rust check engine it displays is folder 1's seams.

## Greenfield rule (binding)

New files in this folder are designed from this spec's acceptance criteria and
the cited research maps. Current `src/code-next/features/verification/` files
and old `src/code/` files are **existing tree (to be replaced folder-by-folder,
NOT copied)** — evidence of current behaviour and of P0 frozen contracts only
(`code_*`/`preview::*` command names and payload shapes, portal/terminal
command names `terminal_start|write|resize|close`, journal `VERSION=1`).
Every checklist item traces to a named source map. In particular the folder is
*not* organised as "whatever the current panes happen to render": trace
filtering, evidence typing, and fixture replay are designed here from the maps.

## Purpose

Make verification **replayable evidence**, not prose: tool traces with live
bounded output and honest states; the user's own terminal (never the model's);
a T0 localhost browser preview with one bounded, user-invoked inspection; and
project checks run in disposable snapshots whose structured results become
artifacts (artifacts spec). A green build is never reported as verified
behaviour — this folder also owns the keyless replay harness (hand-authored
oracles, never auto-rewritten) that sits between builds and any authorized
live run.

## Source maps

Read in full for this spec:

- `docs/reference-agent-map/08-background-work-jobs/map.md` — job records,
  completion notices, kill=request/settle=truth (deferred items).
- `docs/reference-agent-map/09-terminal-exec/map.md` — user-vs-agent terminal
  separation, owner-bound ids, three output bounds, hidden-but-mounted design.
- `docs/reference-agent-map/16-verification-evals/map.md` — check catalog,
  snapshot+bwrap evidence, trace caps, replay/oracle separation, review-pass
  contract (borrowed contract, not the billable sub-agent).
- `docs/second-agent-map/u8-background-indicators/map.md` — running elapsed,
  reduced motion, stale phrasing, badge counts.
- `docs/second-agent-map/u9-states-onboarding/map.md` — pane triad, pane-named
  boot failures, approval surfaces (terminal/preview error duties).
- `docs/second-agent-map/d3-testing-infrastructure-deep/map.md` — smallest
  useful recorded-fixture harness (scenario layout, guards, normalization,
  assert-consumption, first three scenarios).
- `docs/engineering-deep-map/09-parallel-file-editing/map.md` — Phase-1
  parallel-reads gate, settle-in-order, never re-execute writes on replay.
- `docs/engineering-deep-map/11-terminals-deep/map.md` — pipe-vs-PTY, shell
  profiles, retained transcript ≠ consumed offset, dev-server readiness.
- `docs/engineering-deep-map/12b-browser-control-tiers/map.md` — T0/T1-lite
  stay, T1 growth order, seven T2 prerequisites, T3 free-tier rejection.
- `docs/multimodal-masscode-map/03-input-pdf-documents/map.md` — hybrid
  extraction default, page citations, routing-by-probe, generated-PDF
  re-open verification, PyMuPDF AGPL = no.
- `docs/multimodal-masscode-map/04-input-other-files/map.md` — per-type
  pipelines, archive hostility, never-execute macros/notebooks, extraction
  manifest honesty, hidden-text screening as open hardening.

Read at large (indexes): four set indexes, `docs/delegation-playbook.md`
(P4 = terminal/browser/checks as inspector evidence; fixture discipline),
`docs/code-rewrite-p0.md` (frozen commands incl. 4 `preview::*`).

## Existing tree (to be replaced folder-by-folder, NOT copied) — verified 2026-12-06

Frontend (`src/code-next/features/verification/`, 9 files, 1,903 lines):

| Path | Lines | Verified behaviour | Verified gap |
|---|---|---|---|
| `TracePaneNext.tsx` | 120 | Filters All tools / Commands / Failures; empty triad split (no calls vs no matches); integrator maps StepRow tools → `TraceAction`. | No Background filter slot; no live elapsed threading. |
| `TraceRowNext.tsx` | 133 | Status icons/labels, duration shown only for succeeded/complete, failed+interrupted open by default, stdout/stderr blocks, nested arguments, Open-file except `list_files`. | `running`/`queued` glyph is static `Circle` (both); duration never ticks while running. |
| `traceActions.ts` | 134 | Pure types/helpers: 9 statuses, command-name set, `actionDuration`, failure predicate. | No `startedAt`/live-elapsed field; no evidence file-type classification. |
| `TerminalPaneNext.tsx` | 186 | ≤4 tabs, roving tabindex + focus restore, all sessions stay mounted, `hidden` visibility contract documented. | Host mounts it with `key={scope}` (silent scope-change close — see wiring row). |
| `TerminalSessionNext.tsx` | 310 | Direct host invokes (not bridge): serialized input, 32 KiB pending cap, 2,500-line scrollback, clamp 2–500×2–300, refit on re-show, suspend-on-close. | Client-minted dual UUIDs; resize errors swallowed (`:149-151`); no retained transcript (xterm is sole history); 310 lines exceeds component budget. |
| `useProjectPreviewNext.ts` | 250 | Preview lifecycle over bridge + Tauri `Channel`: navigate-vs-open, viewport presets, `blocked` keeps original site, scope/unmount closes native window, one-call-at-a-time. | Scope change destroys preview (by current design; must stay *explicit*, see V-B4). |
| `BrowserPaneNext.tsx` | 248 | T0 chrome: address form, viewport select, back/forward/focus/reload/close, copy page details, honest empty states. | No element-picker → composer path (T1-lite growth). |
| `PageInspectionNext.tsx` | 136 | User-invoked fixed probe via `inspectPreview`: viewport/document/DPR/timings, overflow list, truncation note, copy-report text. | Report is pane-local text only; no artifact form (artifacts spec consumes it). |

Wiring: `CodeWorkspaceNext.tsx` mounts terminal/browser once visited and keeps
them mounted-hidden (`termVisited`/`browserVisited`, `hidden` wrappers) — the
survival half of the contract is honoured; `key={scope}` on both panes means a
scope change silently tears down shells/preview (cleanup closes ≤4 PTYs).

Rust evidence engine (`src-tauri/src/code/checks/`, 741 lines; folder 1 seams):

| Path | Lines | Verified behaviour |
|---|---|---|
| `catalog.rs` | 51 | Fixed 6-check catalog (GoTest/GoBuild/CargoTest/CargoCheck/PythonTests/NodeTest), bounded offline args, manifest requirements. |
| `mod.rs` | 256 | `code_execution_capabilities` probe (Linux only; empty elsewhere); snapshot run: proposal overlay validated `snapshot==before` else "stale" error, `./script` support, manifest gate, label `Offline snapshot of … (with N proposals…)`. Returns one formatted `String`. |
| `sandbox.rs` | 250 | bwrap: unshare-all/net, cap-drop ALL, clearenv, RO binds, 120 s timeout, 35 ms cancel poll, 48 KiB exceed→kill, 7,000 chars retained/stream + `[output truncated]`, live `Channel` emit. Checks RO, commands writable-snapshot. Non-Linux: hard error string. |
| `snapshot.rs` | 110 | Copy bounds: 48 MiB, 9,000 entries, depth 24, `O_NOFOLLOW`, excluded names skipped, cancel-checked. |
| `programs.rs` | 46 | Allowlisted program names (18), bounded args validation in `mod.rs` (≤32 args, ≤8 KiB total). |
| `output.rs` | 28 | `CommandOutput {stream, bytes}` channel DTO. |

Worktree engine (`src-tauri/src/code/worktrees/`, 231 lines; artifacts spec
owns its presentation): managed trees under `
app-data/code-worktrees/<scope_digest(account∥common-dir)>`, branch
`redchats/<name>`, hooks neutralised; `code_switch_worktree` blocked while
`active_run.is_some()`; **no removal command, no setup script, no env copy**.

Tests today: 16 `#[test]` functions repo-wide (Rust only; incl. 1 in
`crates/code-search`), no frontend tests, no `src-tauri/tests/` directory.
Session-side live output is capped at 8,000 chars/stream (`executeSend.ts:67`)
and `executionStarted` exists but is not threaded into trace actions.

## Complete traced task checklist

Status key as in sibling specs. **done** = engine/contract already provides it
(greenfield surface must preserve + prove). This folder's frontend files are
all greenfield replacements; "done" below never means "the new file exists".

### Trace evidence and filtering

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| V-01 | Trace filters: All tools / Commands (kind or known command names) / Failures (`failed`+`interrupted`) | done | Behaviour verified (`traceActions.ts:67-122`); redesigned from set1 `16` "promote results into filterable artifact cards" — filters are the interim, artifacts spec is the promotion. |
| V-02 | Row states `preparing/approval/running/queued/succeeded/failed/skipped/interrupted` (+`complete` alias), icon **and** text label, failed/interrupted open by default, arguments in nested collapsible | done | Vocabulary from session steps; open-by-default + text labels preserved by design. |
| V-03 | Live elapsed while running: thread `executionStarted` → trace action → ticking label; freezes to recorded `durationMs` on settle (same field, no schema change) | to-implement | u8 transferable 3. Source exists session-side today; threading is greenfield work in trace model + session seam. |
| V-04 | Running motion: CSS spin/pulse for `running` only + `@media (prefers-reduced-motion: reduce)` static fallback; `queued` stays static | to-implement | u8 transferable 1 (Codex explicit-fallback rule). Styles in `verification.css`. |
| V-05 | Honest stale phrasing on long silent runs: "Running · no output for Ns", Stop emphasised; never "hung" | to-implement | u8 transferable 7. Threshold is a presentation constant defined + tested here. |
| V-06 | Output bounds kept separate: producer 48 KiB exceed-kill / 7 KiB retained per stream (host), live consumer cap 8,000 chars/stream, per-result `<pre>` rendering with truncation marker | done | `sandbox.rs:12-15,139-166`; `executeSend.ts:67`. Greenfield pane never re-expands beyond consumer cap. |
| V-07 | Background filter + per-job cards (kind/label/id/elapsed/output tail/Stop→Stopping…/unread marker) | deferred | u8 transferable 5. Trigger: job records in Rust `Run` (set1 `08` item 1, rust-platform). Pane reserves the filter slot in its filter list type only. |
| V-08 | Verification evidence stays out of model history except the tool-result content itself (live trace is UI state, stripped before send) | done | Set1 `16` context paragraph; session `liveTool` separation verified today. Acceptance checks model payloads exclude live fields. |
| V-09 | Inspector Trace badge counts (N running, N failed) via tasks-spec derivation | to-implement | u8 transferable 4; owned derivation in tasks spec T-29, rendering duty here/shell. |

### Terminal (user shell; agent separation is law)

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| V-10 | User PTY is user-only: model has no terminal tool; agent commands flow only through ticketed `code_prepare_tool→decide→code_execute_tool`; model never calls `terminal_write` | done | Set1 `09` + set3 `11` verified separation (`execution/mod.rs` ticket path). Guarded by acceptance grep + no bridge export. |
| V-11 | ≤4 shell tabs, roving tabindex, focus restored after close; sessions auto-start once per tab | done | Verified behaviour; redesigned fresh. |
| V-12 | Hidden-but-mounted **by design**: hide ≠ close ≠ scope-change; live-session count visible while hidden; re-fit + resize fired on re-show (verified live, not assumed) | to-implement | Set1 `09` transferable 4; set3 `11` lifecycle. Mounted-hidden wiring exists; count + verified-refit + scope semantics are the new work. |
| V-13 | Scope change is confirm-or-preserve, never silent `key={scope}` teardown of up to 4 shells | to-implement | Set3 `11` activation table (scope-switch row). Shell/host owns the confirm surface; pane duty: expose explicit close-all with count when scope changes. |
| V-14 | Owner-bound session ids: Rust-minted (or client UUID bound at start to `(accountId, projectRoot)`), verified on write/resize/close; generation-checked removal generalised | to-implement | Set1 `09` transferable 2; set3 `11` identity rule. Host seam (terminal commands are host-owned, outside bridge folder); frontend duty: single id per session (today dual tab/run ids). |
| V-15 | Retained transcript in Rust (head/tail + omission count) separate from per-consumer consumption; xterm scrollback is a view, not the record; reattach replays retained buffer on remount | to-implement | Set3 `11` output bound 1 + transferable 6; set1 `09` transferable 3. Host seam; frontend duty: replay-on-mount contract + honest "restart loses sessions" copy. |
| V-16 | Shell profiles as explicit data (`{id,label,path,args,kind}`): Unix `$SHELL` PATH-search/passwd/fallback chain; Windows `pwsh→powershell→Git Bash→cmd /D` floor; choice logged (path only); no forced login/`-NoProfile` on user shells | to-implement | Set3 `11` shell discovery. Host seam; pane duty: profile label in session header when >1 candidate exists. |
| V-17 | Resize error contract unified (pick one: surface or swallow — not both layers different); clamps 2–500×2–300 both layers kept | to-implement | Set3 `11` resize paragraph; today hook swallows, Rust silently Oks unknown ids. |
| V-18 | Close protocol frontend half kept: suspend input → await close settle → single Exit owns "closed" status; TERM→KILL grace is host duty | done | Set1 `09` transferable 7 (frontend half verified: `TerminalSessionNext` close suspends input). Host half tracked in rust-platform spec. |
| V-19 | Agent persistent PTY (separate store, frozen authority, fixed size, readiness reasons, paging) | deferred | Set3 `11` transferable 4: only if REPL/interactive need is proven. `timeout`/`inferred_idle` must never be claimed as exit if built. |
| V-20 | Dev-server jobs (handle, probe-confirmed readiness, confirmed URL → browser, restart protocol, stop on run end) | deferred | Set3 `11` transferable 5. Blocked on V-19 decision; until then the browser pane's "start your dev server in Terminal" copy stays manual (verified today). |

### Browser preview (T0 + T1-lite only)

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| V-21 | T0 preview: localhost-only URL entry, same-origin lock with `blocked` notice keeping original site, back/forward/reload/focus, viewport presets (390/768/1200), copy page details | done | Set3 `12b` tier table (desktop-tauri today column); hook behaviour verified. |
| V-22 | Incognito portrait kept: permissions/downloads/popups denied, no command bridge into page JS, `main`-webview-only invoke gate untouched | done | Set3 `12b` security analysis; P0 invariant (cookies/Tauri gate). |
| V-23 | T1-lite inspection: one fixed Rust probe, origin rechecked before **and** after, ≤16 KB / ≤750-element validated report, layout-overflow + timings only; **no** fake console/network/screenshot via `eval` | done | Set3 `12b` recommendation (probe evidenced in `PageInspectionNext` + host inspection). No CDP parity is ever claimed (map non-claim). |
| V-24 | User-selected element → composer as pending context (tag/selector-path/rect/bounded text), labelled user-authored; agent-harvested DOM would be a different, untrusted channel — not built | to-implement | Set3 `12b` permitted growth 1 (Design Mode pattern minus actuation). Composer seam = conversation folder; preview host picker owned here. |
| V-25 | Inspection report also available as a check artifact with origin/provenance (artifacts spec consumes `PageReport`) | to-implement | Artifacts spec A-items; this folder owns the producer shape (already returned by probe). |
| V-26 | T1 agent-observed mode (screenshot/DOM/console/network on model request, budgeted) | deferred | Set3 `12b` T1 row: requires observation-budget design first (truncation/redaction/on-request). Trigger: that design + injection fixtures (V-38). |
| V-27 | T2 agent acts (click/type/fill/…) locally | blocked | Set3 `12b` seven prerequisites (separate browser process, Rust origin+action policy, tab ownership/presence, profile policy, observation budget, sandboxing, Code-scope-only) — all must hold; none is waived by enthusiasm. Not on the Tauri webview. |
| V-28 | T3 hosted/cloud browser with credentials | blocked | Set3 `12b` free-tier analysis: per-browser-hour billing incompatible with free-tier default; only user-supplied endpoint/key shape is compatible, requiring explicit approval. |
| V-29 | Pane boot failures name themselves in-pane (title + named failure + retry), shell intact — never a blank inspector | to-implement | u9 transferable (pane boot failures); terminal/preview mount errors today surface as strings in-pane (partial). Greenfield: structured pane-error component reused by terminal + browser. |

### Project checks as evidence

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| V-30 | Fixed catalog of 6 checks, bounded offline args, manifest gates; capabilities probe advertises installed tools only | done | `catalog.rs`; `mod.rs:65-99`. Extensions follow the same enum pattern (V-33). |
| V-31 | Disposable snapshot execution: 48 MiB/9,000-entry/depth-24 copy bounds, excluded names never copied, stale-proposal rejection before overlay, `./script` executable gate | done | `snapshot.rs`; `mod.rs:211-252`. Consumer duty: surface snapshot label + proposal count verbatim (artifacts card). |
| V-32 | Sandbox bounds: bwrap unshare-all/net, cap-drop, clearenv, RO checks / writable-snapshot commands, 120 s timeout, ~35 ms cancel poll, kill on output exceed | done | `sandbox.rs`. Non-Linux hard error is honest current state (V-34). |
| V-33 | Lint/format/security check entries | deferred | Set4 `x4`: "no lint/security entries" today. Trigger: catalog addition through rust-platform with pinned offline args; never an unbounded shell string. |
| V-34 | macOS Seatbelt / Windows check isolation | deferred | Set3 index `03`: checks are Linux+bwrap only today (`mod.rs` empty elsewhere). Trigger: platform sandbox design in rust-platform; UI must keep showing "requires Linux + Bubblewrap" honestly until then. |
| V-35 | Structured check-result schema `{check/command, exitCode, durationMs, boundedStdout, boundedStderr, snapshotLabel, proposalCount, proposalHash?}` replacing the single formatted string as the machine surface (string view kept for model text) | to-implement | Set1 `16` transferable: "add a check-result artifact schema… mirroring separation of external oracle from agent self-report". Host seam (folder 1); artifacts card consumes it. Until it lands, card derivation parses nothing — it renders the string trace (honest interim, labelled). |
| V-36 | Dependency-cache access inside snapshots (offline tmp caches are wiped per run) | deferred | Set1 `16` open questions: documented unsupported, never live-verified. Trigger: cache strategy design; do not silently mount host caches into the sandbox. |
| V-37 | Parallel-reads Phase-1 gate for evidence: read/search tool calls may overlap only behind the execution barrier; checks/commands stay exclusive; results settle in submission order | to-implement | Set3 `09` Phase 1 + determinism paragraph. Owned here as the evidence-side acceptance (trace order == submission order under parallel reads); mechanics in session/rust folders. |

### File-type handling in verification surfaces

Surfaces today treat every referenced path as text. The maps require type
honesty before any open/send/certify action:

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| V-38 | Evidence file-type classifier (pure, greenfield): path → `text/pdf/image/office-spreadsheet/office-deck/office-word/notebook/archive/audio/video/dataset/unknown` + honest action (`open-in-viewer`, `open-external`, `not-previewable`, `manifest-only`) | to-implement | Set4 `04` UI/UX (icons must encode pipeline; extension+signature, never trust client MIME) + `03` routing-by-probe. Classification only — no extraction in this folder. |
| V-39 | PDF references: never rendered as text garbage; route to files/library viewer; generated PDFs re-opened through the same read path with page-count/text-layer probe before being presented as verified | to-implement | Set4 `03` rules 9/11 (source is truth, PDF is render; verify live). Browser preview never opens local files (V-21 localhost law). |
| V-40 | Image references: capability checked before any send/attach (absent declaration = unknown, never silent strip/ignore); size/token-band shown where a send is proposed | blocked | Set4 `03`/`04` modality rules; backend modality catalog fields are the top unverified item (set4 index). Presentation duty (label + refuse honestly) lands with V-38; the send path waits on the catalog. |
| V-41 | Archives/office/notebooks/datasets in evidence: manifest-only honesty (entry counts, "not evaluated" for formulas/macros, never execute notebook cells, archive contents only through Code's contained text pipeline) | deferred | Set4 `04` transferable rules 5–8. Verification duty until then: classifier labels them `manifest-only`/`not-evaluated` (V-38) and never executes or unzips. |
| V-42 | PyMuPDF adoption for extraction | blocked | Set4 `03` supplement: AGPL = **no** for closed distributed desktop without commercial licence. Free paths are pdf.js (webview) or pdfplumber/pdfminer (MIT). No extraction library is adopted by this spec. |
| V-43 | Extracted/observed text labelled untrusted in evidence views (check output, page facts, document excerpts); consequential actions still gate at the tool boundary, not by label | to-implement | Set4 `04` security (enforcement at tool boundary; labels are formatting) + `03` rule 6. Hidden-text rendered-vs-extracted screening remains open hardening, **not claimed** (set4 `04` open q.7). |

### Replay fixtures (harness owned here)

Design: set2 `d3` smallest useful harness — scenario dir with `scenario.json`
(ordered tool calls), `snapshot.yml`, `workspace/` seed,
`workspace.expected/` hand-authored oracle, `journal.expected.json`,
`results.expected.json`; drive below Tauri through the store/journal seam;
read-only replay by default; `refresh` keyless mode rewrites results/journal
only; `workspace.expected/` **never** rewritten; normalize `{{root}}`/`{{idN}}`,
drop timestamps; guard fixtures before comparing; assert consumption.

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| V-44 | Harness skeleton at `src-tauri/tests/fixtures/code-tools/<scenario>/` + one integration test driver; replay (compare) is the default and only CI mode | to-implement | d3 harness mechanics 1–2. (`src-tauri/tests/` does not exist today — greenfield.) If the `State<CodeStore>` seam blocks driving below Tauri, minimal fix is a `pub(crate)` pure core in folder 1 — no mock Tauri runtime. |
| V-45 | Fixture guards: orphan dirs, missing seed/oracle, unnormalized absolute temp paths in committed JSON rejected before comparison | to-implement | d3 mechanic 4 (DeepSeek guard shape, miniature). |
| V-46 | Normalization + assert-consumption: every scripted call executes exactly once, in order; extra/skipped call fails naming the scenario | to-implement | d3 mechanics 3+5. |
| V-47 | Scenario `write-apply-undo`: stage → apply → undo; oracle = seed tree restored; journal `Proposed→Applied→` record removed | to-implement | d3 first-three scenarios; journal phases are P0-frozen. |
| V-48 | Scenario `stale-proposal-conflict`: stage, mutate on disk, reopen; oracle = phase `Conflict`, workspace byte-identical to mutation | to-implement | d3; `proposal.rs` stale-check + snapshot equality (set3 `09`). |
| V-49 | Scenario `escape-and-oversize-rejected`: `../secret`, `.ssh/…`, oversize writes; oracle = errors, no journal record, workspace unchanged | to-implement | d3; promotes path-fence unit tests to behaviour level. |
| V-50 | Scenario `check-with-proposals`: check over snapshot with 1+ proposals incl. one stale → stale error, no sandbox run; and manifest-missing directory → named error | to-implement | Set1 `16` flow step 2–3 (`mod.rs:211-252` behaviours pinned as fixtures). |
| V-51 | Browser hostile-page fixture: page that navigates/mutates mid-probe → inspection rejected by post-check, nothing rendered as fact | to-implement | Set3 `12b` open q.5 (open test task). Fixture is a local HTML page served by the test harness, not a live site. |
| V-52 | Search scenarios from search spec S-35 (proposed/cancel/omitted/fairness/exclusions/NUL) run in this harness or crate tests as specified there | to-implement | Cross-spec trace; single harness, no duplicate machinery. |
| V-53 | No live-model record mode exists or is added; green fixture run is reported as "replay verified", never live behaviour | done | d3 mechanic 2 + repo standard (set1 `16`, playbook). Design guard; acceptance includes the reporting sentence. |
| V-54 | Terminal hidden/refit + scope-change behaviours verified by manual visual checklist (launch app, switch panes/scopes, observe) recorded in PR | to-implement | Set1 `09` open q.7 / set3 `11` open q.6: static reading is not proof. No automation claimed. |

**Checklist count: 54 items — done 14 (V-01, V-02, V-06, V-08, V-10, V-11, V-18, V-21, V-22, V-23, V-30, V-31, V-32, V-53), to-implement 28, deferred 8 (V-07, V-19, V-20, V-26, V-33, V-34, V-36, V-41), blocked 4 (V-27, V-28, V-40, V-42).**

## File manifest and budgets

Budgets: component ≤250 target (watch 400 — breach needs split, not baseline,
in greenfield files), pure `.ts` ≤300, hook ≤300/body ≤200, CSS per-feature
≤400, Rust ≤300 target/450 must-review.

Owned (greenfield replacements under `src/code-next/features/verification/`):

| Path | Responsibility | Budget |
|---|---|---|
| `TracePaneNext.tsx` | Filter bar + list + empty triad. Props-only. | ≤250 |
| `TraceRowNext.tsx` | One evidence row: state icon+label, ticking elapsed slot, bounded output blocks, arguments collapsible, open-file. | ≤250 |
| `traceActions.ts` (pure) | Action model incl. `startedAt`, filter predicates, duration formatting, evidence open-action rules. | ≤300 |
| `evidenceFileTypes.ts` (pure, **new**) | V-38 classifier → pipeline/action labels. No I/O, no extraction. | ≤200 |
| `TerminalPaneNext.tsx` | Tab shell (≤4), roving tabindex, live-count while hidden (V-12), scope-change surface (V-13). | ≤250 |
| `TerminalSessionNext.tsx` | One xterm session: lifecycle, serialized/capped input, refit-on-show, replay-on-mount (V-15), suspend-on-close. | ≤300 |
| `terminalSessionModel.ts` (pure, **new**) | Decode/dimension/clamp helpers extracted from session component. | ≤150 |
| `useProjectPreviewNext.ts` | Preview lifecycle/state over bridge (V-21/V-22), explicit scope-change close. | ≤300 |
| `BrowserPaneNext.tsx` | T0 chrome + element-picker host (V-24), pane-named errors (V-29). | ≤250 |
| `PageInspectionNext.tsx` | User-invoked probe report UI + copy text (V-23), artifact hand-off shape (V-25). | ≤200 |

Styles: `styles/features/verification.css` (greenfield rewrite) ≤400 —
**split required**: trace+terminal sheet ≤400 and new
`styles/features/browser.css` ≤300 (today's single 499-line sheet already
breaches the per-feature budget; greenfield does not baseline it).

Replay harness (owned here; located with the Rust tests it drives):

| Path | Responsibility | Budget |
|---|---|---|
| `src-tauri/tests/code_tools_replay.rs` | Driver: stage seed → run scripted calls below Tauri → normalize → compare three ways → assert consumption. | ≤300 |
| `src-tauri/tests/fixtures/code-tools/<scenario>/scenario.json` | Ordered tool-call script per scenario (V-47–V-52). | data, reviewed line-by-line |
| `…/<scenario>/snapshot.yml` | Closed manifest (version, scenario, platform facts). | data |
| `…/<scenario>/workspace/` + `workspace.expected/` | Seed tree + hand-authored oracle (never auto-rewritten). | data |
| `…/<scenario>/journal.expected.json`, `results.expected.json` | Normalized expectations; only these two may be `refresh`-rewritten, by explicit mode, diff reviewed. | data |

Prerequisite seams (earlier folders): structured check schema (V-35, folder 1),
owner-bound terminal ids + retained transcript + shell profiles (V-14–V-16,
host/folder 1), executionStarted threading (V-03, folder 3), bridge preview
wrappers (folder 2, exist today as contract).

## Boundaries

- Frozen (P0): `preview::*` (4) and terminal command names/args and
  `TerminalEvent` shape; check catalog values; sandbox bounds (120 s, 48 KiB,
  7 KiB retained, snapshot 48 MiB/9,000); journal format. New host state goes
  in Rust records, never new frontend keys.
- Agent/user separation (V-10) and T0/T1-lite ceiling (V-21–V-28) are hard:
  no model-facing terminal, no browser actuation, no CDP-parity claims, no
  arbitrary-JS evaluate surface.
- Evidence honesty: timeout ≠ exit ≠ failure; cancel ≠ settled; a check
  string is not a schema (V-35 interim labelled); fixtures never rewrite
  oracles (V-44/V-53); builds ≠ behaviour.
- No billable/live-model exercise is part of this folder's evidence (playbook:
  live checks are scheduled human gates). No new paid dependency; PyMuPDF
  barred (V-42).

## Acceptance criteria

1. Trace: filters behave per V-01; a running row ticks elapsed (V-03), is
   motion-static under reduced-motion (V-04), switches to "no output for Ns"
   past threshold (V-05); failed rows open by default; model-bound payload
   contains no live-trace fields (V-08).
2. Terminal: hiding/showing a pane never recreates a shell and refits visibly
   (manual checklist V-54 recorded); scope change asks/confirms with count
   (V-13); unknown-id resize follows the one chosen contract (V-17); no
   bridge export reaches `terminal_write` for the model (V-10 grep).
3. Browser: off-origin navigation shows the blocked notice on the original
   site (V-21); inspection on a mutating page is rejected (V-51); copy-report
   text matches rendered facts; element pick (V-24) reaches the composer as
   labelled pending context and sends nothing by itself.
4. Checks: each catalog entry runs in snapshot with label + proposal count;
   stale proposal aborts before sandbox (V-50 fixture); cancelled check stops
   within the poll window with cancelled (not failed) labelling; non-Linux
   shows the Bubblewrap requirement instead of empty results (V-34).
5. File types: PDF/image/archive/notebook references render their V-38 honest
   action labels; none renders binary garbage into `<pre>`, executes, or is
   silently stripped (V-40/V-41/V-43).
6. Replay: `cargo test --manifest-path src-tauri/Cargo.toml` runs V-47–V-52
   green in compare mode; corrupting an oracle fails exactly that scenario;
   `workspace.expected/` byte-identical before/after any run (incl. refresh).
7. Evidence: build + cargo test + visual/manual items above recorded as
   actually performed, with an explicit "not verified" list. Folder remains
   `implemented-unverified` until then.
