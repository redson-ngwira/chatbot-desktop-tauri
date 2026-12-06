# Verification — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.

## Purpose

Evidence surfaces, kept in their tiers: user terminals with an explicit
lifecycle (never model-driveable), a link-in browser preview at the T0/T1-lite
tier (human drives, origin-locked, bounded pull-only reports), a trace ledger,
and check results presented as evidence. Nothing here gives the model a shell,
a click, or a DOM.

## Source maps

All paths verified to exist 2026-12-06.

| Code | Exact path |
|---|---|
| E11 | `docs/engineering-deep-map/11-terminals-deep/map.md` |
| E12a | `docs/engineering-deep-map/12a-browser-preview-link/map.md` |
| U2 | `docs/second-agent-map/u2-toolcall-rendering/map.md` |
| U6 | `docs/second-agent-map/u6-inspector-panels/map.md` |
| X05 | `docs/multimodal-masscode-map/05-agent-output-files-media/map.md` |
| RED | `docs/code-agent-redesign.md` |
| P0 | `docs/code-rewrite-p0.md` |
| IDX3 | `docs/engineering-deep-map/README.md` |

## Greenfield file manifest

Folder: `src/code-mode/verification/`. Budgets: `.tsx` ≤300, `.ts` ≤300, `.css` ≤400.
Terminal/preview backends are rust-platform-owned; this folder consumes the
frozen bridge seams (`terminal_*` host commands, `code_*_preview`).

| Path | Responsibility |
|---|---|
| `src/code-mode/verification/TerminalSurface.tsx` | User terminal pane: session tabs (≤4), xterm mount, add/close, hidden-mounted via shell host |
| `src/code-mode/verification/TerminalLifecycle.ts` | Client mirror of the lifecycle state machine + confirm-or-preserve scope-change flow (pure) |
| `src/code-mode/verification/BrowserPreview.tsx` | Preview pane: loopback address entry, nav controls, width presets, blocked-reason message, copy/send actions |
| `src/code-mode/verification/PreviewReport.tsx` | Bounded inspection report render: honest overflow totals, host/page size mismatch flag, timings/DPR |
| `src/code-mode/verification/TraceLedger.tsx` | Trace filters (All/Commands/Failures) + text search + Outputs section; expanded record bodies at larger caps |
| `src/code-mode/verification/EvidenceRefs.ts` | Pure evidence-reference model (command/exit/duration/bounded IO/proposal hash) shared with artifacts folder |
| `src/code-mode/verification/verification.css` | Terminal, browser, trace styles |

## Complete traced task checklist

17 tasks: 15 to-implement, 1 deferred, 1 blocked.

| ID | Task | Status | Source |
|---|---|---|---|
| V-01 | TerminalSurface: user PTY tabs (hard cap 4), mount-on-show with live re-fit, sessions keep running while the pane/tab is hidden; hiding never unmounts (no PTY kill by navigation) | to-implement | E11 §Transferable-1/6; U6 §Transferable-3 |
| V-02 | Lifecycle made explicit: reserved → spawning → ready ⇄ busy → closing → exited → removed; session IDs treated as Rust-minted/bound `(owner, project, generation)` — every op verified, unknown-ID failures surfaced (never silent success) | to-implement | E11 §Lifecycle-identity/§Transferable-1 |
| V-03 | Scope-change rule: confirm-or-preserve dialog before shells are closed by a project/profile switch; detach (hide) ≠ close (kill) ≠ scope-change are three labelled gestures | to-implement | E11 §Lifecycle/§Transferable-6 |
| V-04 | Shell-profile legibility: pane header shows the chosen profile label (path only, no env) supplied by the bridge seam; discovery itself is rust-platform-owned data | to-implement | E11 §Shell-discovery/§Transferable-2 |
| V-05 | Separation guard: no agent surface in this folder calls user-terminal write/resize/close; agent commands remain ticketed one-shots via the bridge — grep-verifiable | to-implement | E11 §Lifecycle-user-vs-agent (verified separation) |
| V-06 | Agent persistent PTY + dev-server jobs (handle on start, readiness = parsed candidates confirmed by TCP/HTTP probe + liveness, confirmed URL handed to preview, restart = interrupt → await/escalate → port-free check) — only if a REPL/interactive need is proven | deferred | E11 §Transferable-4/5 |
| V-07 | BrowserPreview at link-in tier: loopback-only admission via bridge, human-driven nav/back/forward/reload/focus/close, origin lock with a message teaching the rule, presets named as window widths (optional custom 320–2560), DPR shown in every report | to-implement | E12a §What-preview-only-means/§Transferable-4/5 |
| V-08 | Blocked-reason categories (`OffOrigin`/`NonLocal`/`BadScheme`) rendered distinctly; the attempted URL/query is never echoed into the message | to-implement | E12a §Transferable-6 |
| V-09 | PreviewReport honesty: overflow as "shown of total" (counted to the scan cap), host-measured window size cross-checked against page-reported size with a named mismatch flag, no element text/ids/classes in the report | to-implement | E12a §Transferable-2/3/§Security-5 |
| V-10 | Console errors by pull only: bounded errors-only ring (last ~50, truncated, no argument objects, no `console.log`) fetched on explicit Inspect, origin-gated fixed script; forged entries are diagnostics, never decisions | to-implement | E12a §Transferable-1 |
| V-11 | "Send report to composer" (user-pressed, in the main pane): inserts the already-bounded text report as pending context — one-way human→context, no element picker, screenshot, or DOM return | to-implement | E12a §Transferable-9 |
| V-12 | Browser control tier (agent navigate/click/type/DOM/screenshot return): blocked behind the recorded prerequisite gate; hosted tier rejected on free-tier cost; Tauri webviews have no CDP parity | blocked | IDX3:36 (12b row); E12a §Boundary |
| V-13 | TraceLedger: All/Commands/Failures primary filters + text search; rows expand with larger caps than inline chat rows (same card components, no drift); running durations shown | to-implement | U6 §Transferable-9; U2 §Transferable-9 |
| V-14 | Outputs section in the trace: media/file-producing actions of the current task listed, each opening the real file (files seam for workspace paths) | to-implement | X05 §Transferable-3 |
| V-15 | Retained terminal transcript replay on remount from the Rust-retained buffer (bridge seam); empty states honestly state that app restart destroys sessions (no daemon persistence claimed) | to-implement | E11 §Output-handling-bound-1/§Transferable-6 |
| V-16 | Single resize contract: resize errors surfaced once under one chosen semantics (not swallowed in one layer, silent-Ok in another); zero-size hidden panes guarded and re-fit on show | to-implement | E11 §Resize-reflow |
| V-17 | Check results as evidence rows (command, exit, duration, bounded IO, proposal hash via `EvidenceRefs`) — rendered here as the evidence list, carded in artifacts | to-implement | RED §3.6/§6-P4 |

## Boundaries

- **P0 frozen contracts only**: `code_open_preview`, `code_control_preview`,
  `code_inspect_preview`, `code_close_preview`; host terminal commands
  (`terminal_start/write/resize/close` shapes are platform-owned, consumed via
  bridge). No new command carries a script, selector, click, or keystroke.
- Three-rights preview boundary (E12a): human drives; host runs only fixed
  constant actions/scripts; returns are bounded, schema-validated measurements
  on explicit user request. Only the `main` webview may invoke commands
  (host label gate is a pin, P0 §Security).
- Terminal backends, PTY sizing, shell discovery, and preview window/admission
  are rust-platform-owned; this folder owns panes, lifecycle presentation, and
  report rendering.
- Forbidden: model-callable user terminal, `eval(user-supplied)`, devtools on
  the preview, screenshot/DOM/console streaming to the model, non-loopback or
  off-origin preview navigation, `chat-ui`/GPUI edits.

## Acceptance criteria

Visual:
- V1. Terminal pane shows labelled shell tabs, running indicator while hidden, and the chosen profile label; browser pane shows address, width preset, and loaded title; trace shows filter pills with a Failures count badge.

Behavioural:
- B1. Hide the terminal tab, let output flow, return: scrollback intact and re-fit to the pane size; switch project scope: a confirm-or-preserve dialog appears before any shell closes.
- B2. Close a shell mid-command: exactly one exit state, tab removed, no zombie tab; unknown-ID resize/write surfaces an error once, not silence.
- B3. Open a loopback dev-server page, click an off-origin link inside it: navigation blocked with the specific reason; the preview never leaves its origin; a credentialed/non-loopback address is refused at entry.
- B4. Run Inspect on a page with >12 overflowing elements: report says "12 shown of N"; induce a zoom/size divergence: the mismatch flag names it; Copy report puts only origin+path+numbers on the clipboard.
- B5. Generate console errors in the page, click Inspect: errors appear (errors only, truncated); page `console.log` secrets never appear; nothing streams before the click.
- B6. Trace a failing command: it appears under Failures with duration, expands to bounded output whose omission is counted; Outputs lists produced files that open in Files.
- B7. Grep-verifiable: no `terminal_write` call site in agent-path code of this folder; no `eval(` with non-constant argument; `npm run build` passes.
