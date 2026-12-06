# Verification — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.
Binding root (G-01): this folder creates `src/code-mode/verification/` only.
PLAN §3.11/§6 `*Next` names under `src/code-next/` (e.g. `TerminalPaneNext.tsx`)
are superseded pending the coordinator's PLAN reconciliation — do not create
both trees; this manifest is the path/count authority for this folder until
PLAN is regenerated from it.
Element-pick decision (G-03, binding): tier stays **T0/T1-lite — no element
pick**. V-11 is report-only (user-pressed send of the bounded text report);
12b's permitted-growth item 1 (user-selected element → pending context) is
**explicitly deferred**, and PLAN F11-T2's "element pick → pending composer
context labelled user-selected" must be amended to report-only by the PLAN
owner (coordinator PLAN-side list). Silence was the defect; this is the now
recorded decision, identical in both docs once PLAN is amended. No T2 claim
is made anywhere in this folder (V-12 gate).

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

23 tasks: 20 to-implement, 2 deferred, 1 blocked. (done = 0, greenfield)

| ID | Task | Status | Source |
|---|---|---|---|
| V-01 | TerminalSurface: user PTY tabs (hard cap 4), mount-on-show with live re-fit, sessions keep running while the pane/tab is hidden; hiding never unmounts (no PTY kill by navigation) | to-implement | E11 §Transferable-1/6; U6 §Transferable-3 |
| V-02 | Lifecycle made explicit: reserved → spawning → ready ⇄ busy → closing → exited → removed; session IDs treated as Rust-minted/bound `(owner, project, generation)` — every op verified, unknown-ID failures surfaced (never silent success). Closing-state UI (G-58, V-21): input suspends on close, tab labelled closing until the single Exit event, repeat close is a no-op (idempotent), forced kill after the ~3 s grace (TERM→KILL) is labelled as such | to-implement | E11 §Lifecycle-identity/§Transferable-1/§Lifecycle-close; M09 §Transferable-7 (await quiescence, TERM→KILL grace default 3 s) |
| V-03 | Scope-change rule: confirm-or-preserve dialog before shells are closed by a project/profile switch; detach (hide) ≠ close (kill) ≠ scope-change are three labelled gestures | to-implement | E11 §Lifecycle/§Transferable-6 |
| V-04 | Shell-profile legibility: pane header shows the chosen profile label (path only, no env) supplied by the bridge seam; discovery itself is rust-platform-owned data | to-implement | E11 §Shell-discovery/§Transferable-2 |
| V-05 | Separation guard: no agent surface in this folder calls user-terminal write/resize/close; agent commands remain ticketed one-shots via the bridge — grep-verifiable | to-implement | E11 §Lifecycle-user-vs-agent (verified separation) |
| V-06 | Agent persistent PTY + dev-server jobs (handle on start, readiness = parsed candidates confirmed by TCP/HTTP probe + liveness, confirmed URL handed to preview, restart = interrupt → await/escalate → port-free check) — only if a REPL/interactive need is proven. Deferred-design completion (G-54/G-57, recorded now): **authority frozen at spawn** (mode/permission change while an agent session is open is refused — "start a new terminal"); **interrupt-foreground ≠ close** (send-cancel `SIGINT`s the verified foreground group and **keeps the session**; closing destroys it); readiness reasons `timeout`/`inferred_idle` are **never rendered as exited/ready** (parsed candidates must be confirmed by TCP/HTTP probe + liveness); job-card anatomy per V-20 so the deferred surface needs no re-research | deferred | E11 §Lifecycle-approval/§Lifecycle-close/§Lifecycle-background/§Transferable-4/5; U8 §Transferable-5 |
| V-07 | BrowserPreview at link-in tier: loopback-only admission via bridge, human-driven nav/back/forward/reload/focus/close, origin lock with a message teaching the rule, presets named as window widths (optional custom 320–2560), DPR shown in every report | to-implement | E12a §What-preview-only-means/§Transferable-4/5 |
| V-08 | Blocked-reason categories (`OffOrigin`/`NonLocal`/`BadScheme`) rendered distinctly; the attempted URL/query is never echoed into the message | to-implement | E12a §Transferable-6 |
| V-09 | PreviewReport honesty: overflow as "shown of total" (counted to the scan cap), host-measured window size cross-checked against page-reported size with a named mismatch flag, no element text/ids/classes in the report | to-implement | E12a §Transferable-2/3/§Security-5 |
| V-10 | Console errors by pull only: bounded errors-only ring (last ~50, truncated, no argument objects, no `console.log`) fetched on explicit Inspect, origin-gated fixed script; forged entries are diagnostics, never decisions | to-implement | E12a §Transferable-1 |
| V-11 | "Send report to composer" (user-pressed, in the main pane): inserts the already-bounded text report as pending context — one-way human→context, **no element picker, screenshot, or DOM return** (G-03 decision, header). Provenance (G-59): the inserted context is labelled **untrusted-data** (page-derived, visually distinct from typed text, removable; conversation C-53 owns tray labelling) and is a separate untrusted channel, never merged into system/user instructions; any future origin/action/target change requires fresh approval | to-implement | E12a §Transferable-9; E12b §Security-injection |
| V-12 | Browser control tier (agent navigate/click/type/DOM/screenshot return): **blocked** behind the enumerated prerequisite gate (G-51) — all seven must hold, as acceptance gates, before any T2 claim: (1) separate browser process behind a Rust-owned closed action enum, **no model-supplied JS string**, `evaluate`/`run_code` default-off and separately approved (RCE-equivalent, labelled); (2) Rust origin+action-class policy rechecked on **every** navigation/redirect/popup, hard escalation for submit/pay/upload/delete and credential fields, **login/CAPTCHA = pause-for-human**, never agent-entered passwords/OTPs; (3) tab ownership — agent tabs only, **never close user tabs**, visible agent cursor/badge + favicon swap (user clicks pass through), global stop, per-run action/time/token budgets with a **hard per-run stop independent of model output**; (4) isolated-by-default profile policy with wipe affordance, **never copy the user's Chrome profile**; (5) observation budget (truncation, console level-gating, secret/URL-param redaction as defence-in-depth, not a boundary claim) **plus injection fixtures in CI — hidden-text page, redirect-to-evil-origin page, fake login page — passing; no T2 claim without them**; (6) sandboxed process, downloads denied, upload allowlist, idle reaping, audit log (tool+origin+target, secrets excluded); (7) scope: Code workspace only. Hosted T3 rejected on free-tier cost; no CDP parity claimed for Tauri webviews | blocked | E12b §Recommendation-prerequisites-1-7/§Activation/§Security; IDX3:36 (12b row); E12a §Boundary |
| V-13 | TraceLedger: All/Commands/Failures primary filters + text search; rows expand with larger caps than inline chat rows (same card components, no drift); running durations shown. Ledger discipline (G-56): command output **folded by default** per record with expand-per-record; a **record inspector inside TracePane** (click row → Input/Output/timing detail pane replacing inline expansion, same card components at larger caps); rendered rows bounded by a named window cap with an omitted-count line for long ledgers (bounded-window discipline). Empty states (G-08): no-calls-yet vs no-match split, errors `role=alert`, loading `role=status` | to-implement | U6 §Transferable-9; U2 §Transferable-9 |
| V-14 | Outputs section in the trace: media/file-producing actions of the current task listed, each opening the real file (files seam for workspace paths) | to-implement | X05 §Transferable-3 |
| V-15 | Retained terminal transcript replay on remount from the Rust-retained buffer (bridge seam); empty states honestly state that app restart destroys sessions (no daemon persistence claimed) | to-implement | E11 §Output-handling-bound-1/§Transferable-6 |
| V-16 | Single resize contract: resize errors surfaced once under one chosen semantics (not swallowed in one layer, silent-Ok in another); zero-size hidden panes guarded and re-fit on show | to-implement | E11 §Resize-reflow |
| V-17 | Check results as evidence rows (command, exit, duration, bounded IO, proposal hash via `EvidenceRefs`) — rendered here as the evidence list, carded in artifacts | to-implement | RED §3.6/§6-P4 |
| V-18 | Preview report invalidation + admission edges (G-52): resizing or changing preset **invalidates the shown report** (report remounted/keyed by dimensions; stale measurements cannot pose as current — re-inspect prompt shown); navigation during inspect yields the named error **"page changed — inspect again"**, never a report about the wrong URL (the designed outcome, origin/path pinned across the call); `0.0.0.0`/`[::]` dev-server binds **admitted as loopback-class** with the distinct-origin note — `0.0.0.0:3000` and `localhost:3000` are different origins and are never silently normalised; scheme-less `host:port` entry (bare `localhost:3000`) accepted by prefixing `http://` | to-implement | E12a §Activation-resize/§Activation-observe-ordering/§Transferable-5/§Security-1 |
| V-19 | Model/log-bound output sanitisation + secret redaction (G-55): every terminal/command rendering owned here that is model-bound or log-bound goes through boundary-aware stripping — **OSC payloads dropped** (OSC 52 clipboard = injection into user clipboard *and* model context), OSC 8 label kept with target validated/dropped; secrets redacted pre-model/pre-log before trace/evidence display; agent one-shots run under the dumb-env rule `TERM=dumb, NO_COLOR, PAGER=cat` (production rust-owned, frontend-owned display contract stated here). Timeout ≠ failure and ≠ exit wherever durations render (conversation C-04 bodies inherit this contract) | to-implement | E11 §Output-handling (sanitisation is a parser problem); M09 §Failure (Timeout ≠ failure, and ≠ exit) |
| V-20 | Background job-card anatomy, verification host (G-57): TracePane "Background" filter hosts the card — kind+label, id, elapsed ticking, output tail at the **8 KB live cap**, Stop label tracking settlement (`Stop` → `Stopping…` → gone), `reported`/unread (reported-once) marker; list + kill grammar owned with tasks T-10 (same anatomy, one definition). Recorded as implementable-later design; V-06/T-10 stay deferred/blocked | to-implement | U8 §Transferable-5; P4 §Transferable-13 (owner + id + visibility toggle + list + kill) |
| V-21 | Terminal close-grace UI state (G-58): on close, input suspends immediately, the tab shows **closing** until the single Exit event, a repeat close (double-click) is a no-op (idempotent, tree-scoped), and a forced kill after the ~3 s TERM→KILL grace is labelled forced — never a silent second exit state (companion to V-02) | to-implement | M09 §Transferable-7; E11 §Lifecycle-close (~3 s grace before force-kill) |
| V-22 | Element pick to composer context (G-03): **explicitly deferred** — no picker overlay, no selector/text/screenshot ref insertion in this tier (T0/T1-lite). Recorded re-entry condition: the 12b field set (tag/selector-path/rect/first-N-chars text, user-selected label distinct from agent-harvested untrusted data, sent only on the user's next message, images out) adopted by a recorded decision amending V-11 + PLAN F11-T2 together | deferred | E12b §Recommendation-1 (deferred here); U6 §Transferable-8 (Send element — not adopted) |
| V-23 | Terminal selection → composer + terminal mention (G-39, verification side): `Cmd/Ctrl+L` sends the terminal selection to the composer as context (Devin pattern; chord id owned by the one binding table, keyboard-focus), and the terminal is `@`-mentionable from the composer like files/chats (conversation C-16 picker provider seam); focus returns to the terminal surface after insertion per K2. Editor selection→composer is files F-22; this task is the terminal half only | to-implement | U6 §Transferable-7 (Devin `Cmd/Ctrl+L`); P3 §Terminal (selection-to-agent `Cmd/Ctrl+L`, `@`-mention terminal); P6 §Composer |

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
- Origin-lock qualification (G-53, binding wording): the origin lock governs
  **top-level navigation**, not the network — subresources/subframes follow
  normal web rules (CORS, mixed content); subframe `on_navigation` behaviour
  is **unverified per engine** and must not be claimed otherwise. Devtools:
  disabled via the builder flag (`devtools(false)`); that it holds in debug
  builds per platform is **unverified** (Wry notes devtools always available
  in debug builds) — per-platform proof is a verification task, not an
  assumption. Neither claim may be strengthened in acceptance text.

## Acceptance criteria

Visual:
- V1. Terminal pane shows labelled shell tabs, running indicator while hidden, and the chosen profile label; browser pane shows address, width preset, and loaded title; trace shows filter pills with a Failures count badge.

Behavioural:
- B1. Hide the terminal tab, let output flow, return: scrollback intact and re-fit to the pane size; switch project scope: a confirm-or-preserve dialog appears before any shell closes.
- B2. Close a shell mid-command: exactly one exit state, tab removed, no zombie tab; unknown-ID resize/write surfaces an error once, not silence.
- B3. Open a loopback dev-server page, click an off-origin link inside it: navigation blocked with the specific reason; **top-level navigation never leaves the origin** (subresources/subframes follow web rules — policy unverified per engine, claimed no further); a credentialed/non-loopback address is refused at entry; bare `localhost:3000` is accepted via `http://` prefixing and `0.0.0.0:3000` is admitted loopback-class without being normalised to `localhost:3000`.
- B4. Run Inspect on a page with >12 overflowing elements: report says "12 shown of N"; induce a zoom/size divergence: the mismatch flag names it; Copy report puts only origin+path+numbers on the clipboard.
- B5. Generate console errors in the page, click Inspect: errors appear (errors only, truncated); page `console.log` secrets never appear; nothing streams before the click.
- B6. Trace a failing command: it appears under Failures with duration, expands to bounded output whose omission is counted; Outputs lists produced files that open in Files.
- B7. Grep-verifiable: no `terminal_write` call site in agent-path code of this folder; no `eval(` with non-constant argument; `npm run build` passes.
- B8. Resize/preset change after Inspect: the shown report invalidates (remount/re-inspect prompt) and cannot pose as current; navigating mid-inspect produces "page changed — inspect again", never a wrong-URL report.
- B9. Trace ledger: command output starts folded per record; row click opens the in-pane record inspector (Input/Output/timing); a long ledger shows the omitted-count line at the rendered-row bound; empty trace distinguishes no-calls-yet from no-match. No element-picker control exists in this folder (grep: no picker) per the T0/T1-lite decision.
- B10. Terminal output carrying an OSC 52 payload renders with the payload dropped (never reaches clipboard or trace text); a secret-shaped string in trace/evidence display is redacted.
