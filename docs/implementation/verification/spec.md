# Verification — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `blocked` / `rejected` (done = 0). No task is parked.
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.
Binding root (G-01): this folder creates `src/code-mode/verification/` only.
PLAN §3.11/§6 `*Next` names under `src/code-next/` (e.g. `TerminalPaneNext.tsx`)
are superseded pending the coordinator's PLAN reconciliation — do not create
both trees; this manifest is the path/count authority for this folder until
PLAN is regenerated from it.
Element-pick decision (G-03, USER OVERRIDE): the picker is **implemented**
(V-22) — the 12b field set (tag/selector-path/rect/first-N-chars text,
user-selected label distinct from agent-harvested untrusted data, sent only on
the user's next message, images out). V-11's report send is amended to sit
beside the pick as the separate untrusted-data channel (conversation C-53
tray classes updated to match). Tier wording everywhere in this folder now
reads: T0/T1-lite **plus user-driven T1 element pick**; agent actuation (T2)
stays behind V-12's seven-gate checklist, and no T2 claim is made until every
gate is verified there. PLAN F11-T2 alignment is a coordinator PLAN-side item.

## Purpose

Evidence surfaces, kept in their tiers: user terminals with an explicit
lifecycle (never model-driveable), a link-in browser preview at the T0/T1-lite
tier plus user-driven T1 element pick (human drives and picks, origin-locked,
bounded pull-only reports), a trace ledger, and check results presented as
evidence. Nothing here gives the model a shell or a click; the only DOM text
that reaches the composer is the user's own bounded V-22 pick or the V-11
report they press send on.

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
| `src/code-mode/verification/BrowserPreview.tsx` | Preview pane: loopback address entry, nav controls, width presets, blocked-reason message, copy/send actions, element-pick toggle (V-22) |
| `src/code-mode/verification/ElementPicker.ts` | V-22 picker model (pure): pick payload schema/bounds (tag/selector-path/rect/first-200-chars text), user-selected labelling, tray-chip hand-off shape |
| `src/code-mode/verification/BrowserGate.ts` | V-12 seven-gate checklist state (pure): per-gate evidence refs + pass state; agent tools stay disabled until all seven pass |
| `src/code-mode/verification/PreviewReport.tsx` | Bounded inspection report render: honest overflow totals, host/page size mismatch flag, timings/DPR |
| `src/code-mode/verification/TraceLedger.tsx` | Trace filters (All/Commands/Failures) + text search + Outputs section; expanded record bodies at larger caps |
| `src/code-mode/verification/EvidenceRefs.ts` | Pure evidence-reference model (command/exit/duration/bounded IO/proposal hash) shared with artifacts folder |
| `src/code-mode/verification/verification.css` | Terminal, browser, trace styles |
| `.gitleaks.toml` + fixture-manifest template under `src-tauri/tests/fixtures/code-tools/` (tooling, V-26/V-24; counted here, created by verification — practices manifest lists it for count completeness) | Fixture-secret scanner config (narrowest-first allowlist) + per-fixture provenance/ruleset header template; no product code |

## Complete traced task checklist

27 tasks: 27 to-implement, 0 blocked, 0 rejected. (done = 0, greenfield) — V-24…V-27 are the research-gaps §d fixture-sanitisation gate (named here so errors E21/practices references resolve; existing V-23 terminal-selection is a separate task and is not part of that range)

| ID | Task | Status | Source |
|---|---|---|---|
| V-01 | TerminalSurface: user PTY tabs (hard cap 4), mount-on-show with live re-fit, sessions keep running while the pane/tab is hidden; hiding never unmounts (no PTY kill by navigation) | to-implement | E11 §Transferable-1/6; U6 §Transferable-3 |
| V-02 | Lifecycle made explicit: reserved → spawning → ready ⇄ busy → closing → exited → removed; session IDs treated as Rust-minted/bound `(owner, project, generation)` — every op verified, unknown-ID failures surfaced (never silent success). Closing-state UI (G-58, V-21): input suspends on close, tab labelled closing until the single Exit event, repeat close is a no-op (idempotent), forced kill after the ~3 s grace (TERM→KILL) is labelled as such | to-implement | E11 §Lifecycle-identity/§Transferable-1/§Lifecycle-close; M09 §Transferable-7 (await quiescence, TERM→KILL grace default 3 s) |
| V-03 | Scope-change rule: confirm-or-preserve dialog before shells are closed by a project/profile switch; detach (hide) ≠ close (kill) ≠ scope-change are three labelled gestures | to-implement | E11 §Lifecycle/§Transferable-6 |
| V-04 | Shell-profile legibility: pane header shows the chosen profile label (path only, no env) supplied by the bridge seam; discovery itself is rust-platform-owned data | to-implement | E11 §Shell-discovery/§Transferable-2 |
| V-05 | Separation guard: no agent surface in this folder calls user-terminal write/resize/close; agent commands remain ticketed one-shots via the bridge — grep-verifiable | to-implement | E11 §Lifecycle-user-vs-agent (verified separation) |
| V-06 | Agent persistent PTY + dev-server jobs, to-implement sequenced in PLAN F20-T4 on rust RP-U12 (separate `AgentPty` store, fixed 120×40 with no model resize, owner `(account, project, run)` + minted id/generation, reserve-then-spawn rollback — cross-folder rust-platform request feeding tasks T-10 records in F18; readiness = parsed candidates confirmed by TCP/HTTP probe + liveness, confirmed URL handed to preview, restart = interrupt → await/escalate → port-free check; dev-server job scenario is the F20 acceptance walkthrough). Binding design (G-54/G-57): **authority frozen at spawn** (mode/permission change while an agent session is open is refused — "start a new terminal"); **interrupt-foreground ≠ close** (send-cancel `SIGINT`s the verified foreground group and **keeps the session**; closing destroys it); readiness reasons `timeout`/`inferred_idle` are **never rendered as exited/ready** (parsed candidates must be confirmed by TCP/HTTP probe + liveness); job-card anatomy per V-20 | to-implement | E11 §Lifecycle-approval/§Lifecycle-close/§Lifecycle-background/§Transferable-4/5; U8 §Transferable-5 |
| V-07 | BrowserPreview at link-in tier: loopback-only admission via bridge, human-driven nav/back/forward/reload/focus/close, origin lock with a message teaching the rule, presets named as window widths (optional custom 320–2560), DPR shown in every report | to-implement | E12a §What-preview-only-means/§Transferable-4/5 |
| V-08 | Blocked-reason categories (`OffOrigin`/`NonLocal`/`BadScheme`) rendered distinctly; the attempted URL/query is never echoed into the message | to-implement | E12a §Transferable-6 |
| V-09 | PreviewReport honesty: overflow as "shown of total" (counted to the scan cap), host-measured window size cross-checked against page-reported size with a named mismatch flag, no element text/ids/classes in the report | to-implement | E12a §Transferable-2/3/§Security-5 |
| V-10 | Console errors by pull only: bounded errors-only ring (last ~50, truncated, no argument objects, no `console.log`) fetched on explicit Inspect, origin-gated fixed script; forged entries are diagnostics, never decisions | to-implement | E12a §Transferable-1 |
| V-11 | "Send report to composer" (user-pressed, in the main pane): inserts the already-bounded text report as pending context — one-way human→context, **no screenshot or DOM return**; element picks travel the separate V-22 user-selected path (G-03 USER OVERRIDE, header). Provenance (G-59): the inserted context is labelled **untrusted-data** (page-derived, visually distinct from typed text, removable; conversation C-53 owns tray labelling) and is a separate untrusted channel, never merged into system/user instructions; any future origin/action/target change requires fresh approval | to-implement | E12a §Transferable-9; E12b §Security-injection |
| V-12 | Browser control tier (agent navigate/click/type/DOM/screenshot return), to-implement sequenced in PLAN F20-T2 on rust RP-U10 as experiment→implementation **behind the enumerated seven-gate checklist (G-51)**: build order is (a) experiment legs E1 (per-platform Wry probes: screenshot/console/a11y/CDP — a failed leg reports `unavailable-by-platform` as a recorded finding, never a claim) and E2 (sidecar prototype behind a flag measuring tokens/page), then (b) gated prototype of the separate browser process + closed action enum behind a default-off flag, (c) origin/action policy + tab-ownership + budgets, (d) the injection-fixture suite in CI, (e) sandbox/audit controls — agent tools stay disabled and no T2 claim is made until all seven hold as acceptance gates: (1) separate browser process behind a Rust-owned closed action enum, **no model-supplied JS string**, `evaluate`/`run_code` default-off and separately approved (RCE-equivalent, labelled); (2) Rust origin+action-class policy rechecked on **every** navigation/redirect/popup, hard escalation for submit/pay/upload/delete and credential fields, **login/CAPTCHA = pause-for-human**, never agent-entered passwords/OTPs; (3) tab ownership — agent tabs only, **never close user tabs**, visible agent cursor/badge + favicon swap (user clicks pass through), global stop, per-run action/time/token budgets with a **hard per-run stop independent of model output**; (4) isolated-by-default profile policy with wipe affordance, **never copy the user's Chrome profile**; (5) observation budget (truncation, console level-gating, secret/URL-param redaction as defence-in-depth, not a boundary claim) **plus injection fixtures in CI — hidden-text page, redirect-to-evil-origin page, fake login page — passing; no T2 claim without them**; (6) sandboxed process, downloads denied, upload allowlist, idle reaping, audit log (tool+origin+target, secrets excluded); (7) scope: Code workspace only. Hosted T3 rejected on free-tier cost; no CDP parity claimed for Tauri webviews. Verification owns the fixture suite + `BrowserGate` checklist; the process/enum/policy halves are cross-folder rust-platform requests | to-implement | E12b §Recommendation-prerequisites-1-7/§Activation/§Security; IDX3:36 (12b row); E12a §Boundary |
| V-13 | TraceLedger: All/Commands/Failures primary filters + text search; rows expand with larger caps than inline chat rows (same card components, no drift); running durations shown. Ledger discipline (G-56): command output **folded by default** per record with expand-per-record; a **record inspector inside TracePane** (click row → Input/Output/timing detail pane replacing inline expansion, same card components at larger caps); rendered rows bounded by a named window cap with an omitted-count line for long ledgers (bounded-window discipline). Empty states (G-08): no-calls-yet vs no-match split, errors `role=alert`, loading `role=status` | to-implement | U6 §Transferable-9; U2 §Transferable-9 |
| V-14 | Outputs section in the trace: media/file-producing actions of the current task listed, each opening the real file (files seam for workspace paths) | to-implement | X05 §Transferable-3 |
| V-15 | Retained terminal transcript replay on remount from the Rust-retained buffer (bridge seam); empty states honestly state that app restart destroys sessions (no daemon persistence claimed) | to-implement | E11 §Output-handling-bound-1/§Transferable-6 |
| V-16 | Single resize contract: resize errors surfaced once under one chosen semantics (not swallowed in one layer, silent-Ok in another); zero-size hidden panes guarded and re-fit on show | to-implement | E11 §Resize-reflow |
| V-17 | Check results as evidence rows via `EvidenceRefs`: command, exit, duration, bounded IO, proposal hash — **and, for any review-pass result (T-05, aligned with review R-13 and artifacts A-05), `findings[] {severity P0–P3, confidence, priority, path/line}`, `overallVerdict`, and `overallExplanation`, parsed JSON-first / plain-text-fallback (ref-16 §End-to-end-5); malformed reviewer JSON degrades to plain-text `overallExplanation`, never to silent absence of findings** — rendered here as the evidence list, carded in artifacts | to-implement | RED §3.6/§6-P4; ref-16 §Transferable (severity/confidence/verdict) |
| V-18 | Preview report invalidation + admission edges (G-52): resizing or changing preset **invalidates the shown report** (report remounted/keyed by dimensions; stale measurements cannot pose as current — re-inspect prompt shown); navigation during inspect yields the named error **"page changed — inspect again"**, never a report about the wrong URL (the designed outcome, origin/path pinned across the call); `0.0.0.0`/`[::]` dev-server binds **admitted as loopback-class** with the distinct-origin note — `0.0.0.0:3000` and `localhost:3000` are different origins and are never silently normalised; scheme-less `host:port` entry (bare `localhost:3000`) accepted by prefixing `http://` | to-implement | E12a §Activation-resize/§Activation-observe-ordering/§Transferable-5/§Security-1 |
| V-19 | Model/log-bound output sanitisation + secret redaction (G-55): every terminal/command rendering owned here that is model-bound or log-bound goes through boundary-aware stripping — **OSC payloads dropped** (OSC 52 clipboard = injection into user clipboard *and* model context), OSC 8 label kept with target validated/dropped; secrets redacted pre-model/pre-log before trace/evidence display; agent one-shots run under the dumb-env rule `TERM=dumb, NO_COLOR, PAGER=cat` (production rust-owned, frontend-owned display contract stated here). Timeout ≠ failure and ≠ exit wherever durations render (conversation C-04 bodies inherit this contract) | to-implement | E11 §Output-handling (sanitisation is a parser problem); M09 §Failure (Timeout ≠ failure, and ≠ exit) |
| V-20 | Background job-card anatomy, verification host (G-57): TracePane "Background" filter hosts the card — kind+label, id, elapsed ticking, output tail at the **8 KB live cap**, Stop label tracking settlement (`Stop` → `Stopping…` → gone), `reported`/unread (reported-once) marker; list + kill grammar owned with tasks T-10 (same anatomy, one definition). Sequenced with V-06 jobs (PLAN F20) and tasks T-10's session job records (PLAN F18; both to-implement there); this card half is checked at the PLAN F20 gate (with V-06), not at this folder end | to-implement | U8 §Transferable-5; P4 §Transferable-13 (owner + id + visibility toggle + list + kill) |
| V-21 | Terminal close-grace UI state (G-58): on close, input suspends immediately, the tab shows **closing** until the single Exit event, a repeat close (double-click) is a no-op (idempotent, tree-scoped), and a forced kill after the ~3 s TERM→KILL grace is labelled forced — never a silent second exit state (companion to V-02) | to-implement | M09 §Transferable-7; E11 §Lifecycle-close (~3 s grace before force-kill) |
| V-22 | Element pick to composer context (G-03 USER OVERRIDE — implements the 12b field set; supersedes the previous no-picker decision in V-11/header history): picker overlay in the preview host (host-injected fixed script, user gesture only, hover highlight, click picks one element, Esc exits; same origin lock as the report). Payload (bounded, Rust-validated like the report): `{tag, selectorPath (≤512 chars), rect {x,y,width,height} viewport-relative, text (first 200 chars), origin+path, pickedAt}` — **images out**: no screenshot/crop field exists in the schema. The pick enters the composer as a tray chip labelled **user-selected element** (distinct from V-11's untrusted page report and from any agent-harvested data), removable/editable before send, and is **sent only on the user's next message**. Producer: rust task **RP-U27** picker injection — rust-platform folder, pre-F11 sequence in PLAN F11, strictly earlier than V-22: host fixed-script picker injection + schema validation; tray chip rendering is conversation C-53; checked at the PLAN F11 gate | to-implement | E12b §Recommendation-1 (field set adopted by USER OVERRIDE); U6 §Transferable-8 (Send element) |
| V-23 | Terminal selection → composer + terminal mention (G-39, verification side): `Cmd/Ctrl+L` sends the terminal selection to the composer as context (Devin pattern; chord id owned by the one binding table, keyboard-focus), and the terminal is `@`-mentionable from the composer like files/chats (conversation C-16 picker provider seam); focus returns to the terminal surface after insertion per K2. Editor selection→composer is files F-22; this task is the terminal half only | to-implement | U6 §Transferable-7 (Devin `Cmd/Ctrl+L`); P3 §Terminal (selection-to-agent `Cmd/Ctrl+L`, `@`-mention terminal); P6 §Composer |
| V-24 | Fixture provenance manifest + record-time exclusion (research-gaps §d gate, errors E21 dependency): every replay/fault fixture declares provenance `synthetic \| hand-authored \| recorded-sanitized` in a fixture manifest (per-field where mixed); at capture the OWASP exclusion list is applied — passwords, access tokens, session ids (hashed-or-truncated when correlation is needed), encryption keys, connection strings, sensitive PII, payment/bank data never enter the raw recording; absolute home paths, hostnames and env values are replaced with placeholders; every stored string is CR/LF/delimiter-sanitized | to-implement | research-gaps §d findings 1–2,4; OWASP Logging/Secrets cheatsheets (cited there) |
| V-25 | Synthetic secrets only + ruleset stamping: committed fixtures carry recognizable synthetic placeholder secrets (`sk-REDACTED-0001`-shaped), never real secrets protected only by a path exemption; each fixture header stamps redaction ruleset version + date + owner, and a ruleset change re-reviews every `recorded-sanitized` fixture it touches (the stamped version is what practices P3 change-control governs) | to-implement | research-gaps §d finding 3 + "What done looks like" |
| V-26 | Scanner lane + planted-secret proof — **single first-creation home for the fixture-scanner lane (practices P5/16a records only the tool decision; this task in Folder 11 first creates the config + workflow step; planted-secret proof re-gated at 14b with errors E21)**: `.gitleaks.toml` (tool named by practices P5 with licence + free-tier evidence date; default rules extended via `[extend] useDefault = true`, never dropped) + workflow step over `fixtures/`; allowlists narrowest-first (specific secret/value > specific path > global) with dated reasons, auditable in git history; a deliberately planted synthetic-real-shaped secret in a scratch fixture must still trip detection after allowlisting (absence of findings is not evidence the lane fires) | to-implement | research-gaps §d finding 3; practices P5 lane |
| V-27 | Sanitisation gate + human sign-off: no `recorded-sanitized` fixture is committed until V-24…V-26 pass for it and a human signs off that fixture (deterministic field rules are the mechanism, human review is the gate — no LLM redactor); expectations stay hand-authored and are never rewritten by recorder or sanitizer (oracle protection, E18 rule). Until this gate lands, errors E21 ships no recorded fixture. **PLAN F11-T5 owner (folded here, no new task): this folder's F11 harness-extension pass under PLAN F11-T5 owns the post-F11 recheck of shell's V1/B1 acceptance** (width-matrix + hide/show identity against real panes; F5 is not declared complete against V1/B1 until this recheck passes) | to-implement | research-gaps §d finding 4 + oracle rule; errors E18/E21 |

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
  the preview, screenshot return, DOM/console streaming to the model. The sole
  exceptions are user-pressured bounded text: the V-11 report send and the
  V-22 user-selected pick (text fields only, images out). Non-loopback or
  off-origin preview navigation, `chat-ui`/GPUI edits also forbidden.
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
- V1. Terminal pane shows labelled shell tabs, running indicator while hidden, and the chosen profile label; browser pane shows address, width preset, and loaded title; trace shows filter pills with a Failures count badge. (**PLAN F11-T5 scope folded into V-27: this folder's post-F11 pass re-runs shell spec's V1/B1 against real panes and owns that recheck.**)

Behavioural:
- B1. Hide the terminal tab, let output flow, return: scrollback intact and re-fit to the pane size; switch project scope: a confirm-or-preserve dialog appears before any shell closes.
- B2. Close a shell mid-command: exactly one exit state, tab removed, no zombie tab; unknown-ID resize/write surfaces an error once, not silence.
- B3. Open a loopback dev-server page, click an off-origin link inside it: navigation blocked with the specific reason; **top-level navigation never leaves the origin** (subresources/subframes follow web rules — policy unverified per engine, claimed no further); a credentialed/non-loopback address is refused at entry; bare `localhost:3000` is accepted via `http://` prefixing and `0.0.0.0:3000` is admitted loopback-class without being normalised to `localhost:3000`.
- B4. Run Inspect on a page with >12 overflowing elements: report says "12 shown of N"; induce a zoom/size divergence: the mismatch flag names it; Copy report puts only origin+path+numbers on the clipboard.
- B5. Generate console errors in the page, click Inspect: errors appear (errors only, truncated); page `console.log` secrets never appear; nothing streams before the click.
- B6. Trace a failing command: it appears under Failures with duration, expands to bounded output whose omission is counted; Outputs lists produced files that open in Files.
- B7. Grep-verifiable: no `terminal_write` call site in agent-path code of this folder; no `eval(` with non-constant argument; `npm run build` passes.
- B8. Resize/preset change after Inspect: the shown report invalidates (remount/re-inspect prompt) and cannot pose as current; navigating mid-inspect produces "page changed — inspect again", never a wrong-URL report.
- B9. Trace ledger: command output starts folded per record; row click opens the in-pane record inspector (Input/Output/timing); a long ledger shows the omitted-count line at the rendered-row bound; empty trace distinguishes no-calls-yet from no-match. Element pick (V-22): entering pick mode highlights on hover, Esc exits with nothing inserted; clicking an element inserts exactly one user-selected tray chip (tag/selector-path/rect/text fields, no image), which sends only with the next user message and is removable before then.
- B10. Terminal output carrying an OSC 52 payload renders with the payload dropped (never reaches clipboard or trace text); a secret-shaped string in trace/evidence display is redacted.

- B11. Pick provenance stays distinct: the V-22 chip is labelled user-selected while a V-11 report chip in the same tray is labelled untrusted-data; mixing them up in either direction fails acceptance. Oversized selector paths/text are truncated by the bounded schema with the truncation named, never silently widened.
- B12. Review evidence (V-17/T-05): a review-pass result renders as evidence rows carrying `severity` (P0–P3), `confidence`, `path`/`line` per finding plus `overallVerdict`/`overallExplanation` — field-for-field the R-13/A-05 names; the malformed-JSON fixture renders its plain-text `overallExplanation` and zero invented findings, never silent absence.
- B13. Agent PTY (V-06/F20): with an agent session open, a mode/permission change is refused with "start a new terminal"; send-cancel SIGINTs the verified foreground group and the session stays open (distinct from close, which destroys it); readiness reasons `timeout`/`inferred_idle` never render as ready/exited — only probe-confirmed URL + liveness does; fixed pane size is 120×40 and no model resize call exists.
- B14. Browser T2 gates (V-12/F20): `BrowserGate.ts` shows each of the seven gates with its evidence ref and pass state; no agent tool is enabled and no T2 claim is made while any gate is unpassed; the three injection fixtures (hidden-text page, redirect-to-evil-origin page, fake login page) pass in CI; the E1 per-platform probe table and E2 tokens/page measurement are recorded, with failed legs reading `unavailable-by-platform`.
- B15. Fixture sanitisation (V-24…V-27): a recorded-sanitized fixture carries its manifest provenance + ruleset version/date/owner header and human sign-off; the planted-secret scratch fixture trips the V-26 scanner after allowlisting (lane first created by V-26/F11 per practices P5; proof re-gated at 14b with errors E21); a fixture containing a real-shaped secret outside the synthetic placeholder pattern fails the lane; no recorded fixture exists before this gate passes (errors E21 acceptance 9).

## Deferred-status closure (revision)

| ID | Was | Now |
|---|---|---|
| V-06 | deferred | to-implement (sequenced PLAN F20-T4/RP-U12 AgentPty seam) |
| V-12 | blocked | to-implement (experiment+implementation behind the seven-gate checklist; T2 claim still gated) |
| V-22 | deferred | to-implement (USER OVERRIDE: picker implemented on rust RP-U27 picker injection (rust-platform folder, pre-F11 sequence in PLAN F11, strictly earlier); checked at PLAN F11 gate; images out) |
| V-24…V-27 (fixture sanitisation) | absent (referenced by errors E21/practices/PLAN as V-23…V-27) | to-implement (new tasks V-24…V-27 from research-gaps §d; existing V-23 is terminal-selection, renumbering noted in header) |

## Desktop Agent local preview

In the desktop Browser pane, open a local development page and choose **Allow Agent inspection** from the toolbar. The active conversation can then ask the Agent to inspect the preview. The inference gateway advertises the tool only for desktop requests with a current grant.

The snapshot includes viewport and document dimensions and a bounded list of page headings and controls. It excludes form values, password and hidden inputs, browser storage, and console output. Page labels are untrusted. Browser inspection activity appears in the conversation and its result follows the normal saved tool transcript. Revoke access in the toolbar or close the pane. Access also expires after five minutes and is cleared on document navigation or when the native preview is hidden.

Code and Multitask can request a click on a numbered non-submit button, checkbox or radio control, or can replace test text in a supported text field. The approval bar names the page origin and control and shows the proposed text. Every action requires approval, consumes its snapshot, and checks the grant and target again before running. An unanswered request expires after one minute. A grant permits six action attempts. Ask, Plan and Debug expose inspection alone. The broader V-12 control tier tracks autonomous navigation, a separate browser process, and other browser actions.

Code can start a project server in an Agent-owned terminal. The tool uses the selected workspace and a user-approved executable, argument array, directory and loopback port. It waits for the configured port, opens the actual URL in the active conversation’s Browser pane, and adds a preview card to the transcript. Stop server terminates the managed session. A browser action can open a same-origin route or reload the current page. Inspection returns a console error count and a limited list of same-origin resource failures where the webview reports HTTP status. Visual model screenshots and full network diagnostics are separate work.

Native smoke checks are pending on Linux, macOS, and Windows. Start a known local app from Agent, check the address and preview visibility, and use the page inspection tool on a known heading. Approve a navigation, click, text replacement and reload, then deny an action and change the page during a pending approval. Verify startup failure, occupied ports, expiry, hiding, cancellation, and stopping the server. Deploy the matching Go inference definitions before validating against production.

## Delegation verification

Two adjacent `task` calls in one Code or Multitask inference response can run concurrently. Explore workers read the existing checkout. Multitask implementation workers get separate, app-managed Git worktrees from the project's committed HEAD. The host saves both transcripts and returns results in call order. Each writable worker row opens a diff review. Apply verifies the reviewed patch digest, original branch and Git applicability before writing to the parent checkout. Build and test commands for workers remain outside this batch.

Run a pair of independent edits in Multitask. Confirm both activity rows start and resolve to distinct conversations and checkouts. Inspect each diff, apply one, and confirm it reaches the parent and leaves the worker checkout available. Repeat with overlapping edits, a dirty parent file, a changed branch, a stale review, and cancellation during inference. Review edited worktree results after the parent turn settles.
