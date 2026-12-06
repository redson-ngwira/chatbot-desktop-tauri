# errors-observability — implementation spec (folder 8, cross-cutting)

Status: **spec complete, implementation not started.** Date: 2026-12-06.
Folder order per `docs/implementation/README.md` step 8: after
`rust-platform/`, `bridge/`, `state/`+`session/`, `shell/`,
`conversation/`, and the pane folders. This folder crosses finished
surfaces; it is built against their real APIs, not speculative ones.

## Greenfield mandate (binding)

Everything in this folder is implemented **fresh from the principles and
acceptance criteria below**. The current tree (`src/runtime/*`,
`src-tauri/src/api/*`, `src/code-next/**`) is audited in §Current code
verified only to establish what exists today and what must be replaced.
**No current file is copied, ported, or used as an implementation source.**
Current code may be read only for the frozen contracts in §Boundaries
(`docs/implementation/README.md` rule 3; coordinator order 2026-12-06).
Where a checklist item is marked `VERIFIED-PRESENT`, that means the
*behavior* is proven feasible in the old tree and the gap analysis is
done — it does **not** close the task. A task closes only when a fresh
file in the §File manifest implements it and §Acceptance passes.

## Purpose

One typed error contract from wire to screen, one explicit retry table,
one bounded/redacted local diagnostics history that is actually rendered,
and honest terminal states (`failed` / `interrupted` / `outcome-unknown`)
end to end. Evidence base: set-two `d2`, deepened by set-three `10`
(measurement honesty, retention budgets), set-four `01` (UX: errors name
cause + remedy at the earliest occasion; invisible conversion is the
sin), and `x3` measurement honesty (count retained truth; a claim without
denominator/population/judge/window/revert-count is marketing).

## Sources (read in full before writing this folder)

- `docs/second-agent-map/d2-errors-observability-deep/map.md` — primary:
  transferable patterns 1–6 (lines 93–98), activation table (25–39),
  state/data model (53–55), privacy summary (87), open questions (102–110).
- `docs/engineering-deep-map/10-efficiency-memory/map.md` — measurement
  fidelities + anti-patterns (106–112); retention table (64–75);
  budget sequencing (114–130); supplement on aggregator cache passthrough
  being route-dependent (171–179) — never assume backend behavior not
  visible from this client.
- `docs/engineering-deep-map/15-best-practices-large-agent/map.md` —
  catalog rows 27–28 (typed codes, split budgets, durable retry events;
  bounded lossy diagnostics); Now-list line 102; anti-patterns 5–6.
- `docs/multimodal-masscode-map/01-input-text-only/map.md` UX parts —
  cause+remedy at earliest occasion (81), visible vs invisible conversion
  (79–83), honest hard-error-at-attach precedent (73).
- `docs/multimodal-masscode-map/x3-mass-coding-big-companies/map.md`
  measurement honesty (94–105): the six-rung ladder; demand denominator,
  population, judge, window, revert count.
- `docs/delegation-playbook.md` — PR contract check (85–90); "a green
  build is never live-verified behavior" (153).
- Indexes: `docs/second-agent-map/README.md:43` (d2 headline),
  `docs/engineering-deep-map/README.md:15,28`, `docs/multimodal-masscode-map/README.md:14`.

## Current code verified — existing tree (to be replaced folder-by-folder, NOT copied)

Verified by direct read 2026-12-06. The maps' `src/code/**` citations
describe the deleted predecessor tree (`HostApp.tsx:15-16` records the
deletion); equivalents are the `src/code-next/**` files below.

**Rust wire (`src-tauri/src/api/`).** `events.rs:10-23`: `ApiEvent::
{Status, Chunk, End, Error{message}}` — error is free text only.
`proxy.rs:30-33`: send failure → `"The Redchats API could not be reached:
{error}"`. `proxy.rs:58-60`: mid-stream chunk error → bare
`error.to_string()`. No code, no phase, no status anywhere. VERIFIED.

**TS runtime (`src/runtime/`).** `events.ts:2-6` mirrors that shape.
`retry.ts:1-42`: retries only `/api/graphql` query bodies, 3 attempts,
linear 1500ms×(n+1), no jitter/`Retry-After`; retryable = 429/5xx +
Render cold-start HTML-200; any non-`AbortError` error is retryable.
`request.ts:119-122`: mid-stream `ApiEvent::Error` rejects the body with
no retry decision. `request.ts:120,135`: both the channel-error and
invoke-reject paths call `notifyTransportError` (double-notify hazard,
d2 pattern 3). `diagnostics.ts:1-12`: `console.error` + `CustomEvent`;
`subscribeTransportErrors` has **zero callers in `src/`** (grep-verified)
— no ring, no subscriber, nothing rendered. `api.ts:12,44-47`: `callAPI`
throws server string or bare status; `reportError` = console + `alert`.

**Session/trace (`src/code-next/`).** `transport.ts:65,136-137`: NDJSON
`error` frame and non-OK JSON both throw plain `Error(serverString)`.
`useCodeSessionNext.ts:198-203`: `busy` + `activity` state;
`executeSend.ts:199,240,294` / `runModelLoop.ts:118,145,188,199-203` set
8 imperative activity strings; **no component renders `session.activity`**
(grep-verified) — busy surfaces only as composer placeholder swap +
disabled controls (`CodeWorkspaceNext.tsx:313-317`). `stop()` at
`useCodeSessionNext.ts:210-219` fire-and-forgets `endRun` while
`executeSend.ts:287-297` finally awaits it before `setBusy(false)` — the
"claims killed before settlement" hazard of u8 applies to the stop path.
`steps.ts`/`stepsTypes.ts:48-59`: terminal vocabulary already distinguishes
`failed`/`interrupted`/`skipped`/`complete` and trace `durationMs`;
`modelTurns()` strips trace from model input (`transport.ts:100-102`).
`TracePaneNext.tsx:49-56,79-83` + `traceActions.ts:67-69`: filters
All/Commands/Failures(`failed|interrupted`) only — transport failures
would be conflated with tool failures if shown at all. `TraceRowNext.tsx:
76-78` / `StepRow.tsx:59-61`: duration shown only after success.

## Complete traced task checklist

Statuses describe the **current tree** (evidence for the gap), never
folder completion (see Greenfield mandate). `ABSENT` tasks are the work.

| # | Task (fresh implementation) | Source trace | Status today |
|---|---|---|---|
| E1 | Typed `ApiEvent::Error {code, message, phase, status?}`: `phase ∈ connect\|status\|stream`, small stable `code` union (`connect, timeout, http-status, stream-interrupted, cancelled, unknown`) classified in Rust from reqwest error kinds; message capped (2 KiB, d2); TS formats user text from `code`, never parses Rust strings. Phase enforces "no retry after first chunk" explicitly. | d2 pat.1 (93); d2 activation (27–35); map15 line 102 | ABSENT — message-only both sides (above) |
| E2 | Retry **table**, not path heuristics: `Never` (cancelled, 4xx≠429, auth), `ServerDirected` (429/overload: honor `Retry-After`, capped; give up past cap), `Backoff` (5xx/connect/pre-first-chunk stream: exponential + jitter + cap). Cold-start HTML-200 named as its own code. Never re-send non-idempotent unknown-outcome requests — surface `outcome-unknown`. Split stream vs request budgets; state compounding rule in code (d2 Q1). | d2 pat.2 (94), flow 2–3 (44–45); map15 lines 27, 87; set3-10 lines 108–112 | PARTIAL — path-prefix heuristic only (retry.ts) |
| E3 | Bounded redacted diagnostics ring replacing `diagnostics.ts`: structured `{ts, requestId, path, code, status, attempt, phase}`; fixed size (512 entries/byte cap); **never** bodies, prompts, headers, cookies; dedupe by `requestId` across both notify paths; throwing sink must never break the request path (containment). Actually subscribed at app root and rendered. | d2 pat.3 (95), background (67–68); map15 line 28; set3-10 retention (64–75) | ABSENT — dead export, zero subscribers |
| E4 | Separate transport/diagnostics strip (attempt count, next delay, code, phase) from tool-failure rendering in Trace; a recovered retry is visibly *recovered*, not silently absent. Reuse `durationMs`/caps; keep trace stripped from model input (existing invariant, reimplemented). | d2 pat.4 (96); u8 §Transferable.4 | ABSENT — no strip; conflation risk documented |
| E5 | Terminal-state honesty in the TS event union: `failed` (ran, errored) vs `interrupted` (cancelled mid-stream, partial output kept) vs `outcome-unknown` (sent, no response); post-first-chunk stream error presented as interrupted-with-partial, never clean failure or auto-retry. | d2 pat.5 (97); d2 failure § (73–77) | PARTIAL — tool states exist; transport outcome-unknown ABSENT |
| E6 | No telemetry endpoints, no network egress for diagnostics by default. Future "send diagnostics" requires explicit consent + exact disclosure + save-locally-first path. Any future metrics: lengths/counts/codes only (`trace_safe` discipline). | d2 pat.6 (98); map15 Never-list (120) | VERIFIED-PRESENT as absence (nothing egresses) — must be *kept* and asserted by test |
| E7 | Measurement honesty for counters: accumulate never assign; report attempt counts per code/phase; never fold cache reads into completions; surface hit/retry rate only from backend-returned splits (set3-10), else say unknown. Counters answer "did it recover", per x3 ladder — a retry that succeeds is rung-4 evidence, not rung-1. | set3-10 (102,108–112); x3 (96–105); map15 §anti-pattern 7 | ABSENT — no counters exist |
| E8 | Retention budgets as numbers in code: ring cap, message cap (E1), log retention if any file logging is ever added (10-day/64MiB Codex shape is the reference ceiling, d2 line 85); diagnostics explicitly lossy/drop-newest unlike transcripts. | d2 (67,85); map15 line 28; set3-10 (69–75) | ABSENT |
| E9 | User-facing error text: cause + remedy at earliest occasion (set4-01); retrying state names cause + attempt (`Reconnecting… n/m` shape, d2 flow 5) instead of silence; exhaustion ends turn with named error, completed text kept. | d2 flow 5–6 (47–48); set4-01 (81); u9 F5 | ABSENT — silent retry, then generic throw |
| E10 | **Derived** busy line (u8): activity text computed in one place from `(busy, liveTool.state, approvals)` — replacing the 8 imperative strings — rendered `role="status"` as `<text> (<elapsed> • <stop hint>)`, 1s tick only while busy; elapsed format `0s`/`1m 05s`/`1h 00m 00s`. This also fixes the dead-write bug: `activity` is currently set but rendered nowhere. | u8 pat.2 (79); anatomy 2–3 (14–15); Codex contract `status_indicator_widget` | ABSENT — dead writes (above) |
| E11 | `running` as motion with reduced-motion fallback: CSS pulse/spin on `data-state="running"` only + `@media (prefers-reduced-motion)` static fallback (no in-app toggle this slice). Precedence: action-required > running; interrupt hint > background summary — in layout and truncation. | u8 pat.1 (78), states (72); d2/U8 latency | ABSENT — static `Circle` icon, zero reduced-motion rules (grep-verified) |
| E12 | Live elapsed on running rows, not only after success: thread the existing `executionStarted` timestamp into `LiveTool` (`sessionTypes.ts:25-29` today has no start field) so StepRow/TraceRow tick while running; freezes to recorded `durationMs` on settle — same field, no persistence change. Stale = "no output for Ns" past threshold, never the word "hung". | u8 pat.3,7 (80,84); `steps.ts` duration plumbing | PARTIAL — post-success duration only (`TraceRowNext.tsx:76-78`, `StepRow.tsx:59-61`) |
| E13 | Badges with precedence `pending-decision > running > done-unseen` on task rows + inspector tabs: sidebar gets running indicator (current task while busy) + done-unseen dot cleared on open (local viewing state only); Trace tab gets `N running / N failed` counts. Text labels always, color never alone. No fake completion % anywhere (u4 rule, set2 index). | u8 pat.4 (81); DeepSeek precedence `Rows.tsx:230-268` via u8 (38) | PARTIAL — `TaskRow.tsx:32-39` labels exist but parent passes only `awaiting-approval` (`CodeWorkspaceNext.tsx:199`); InspectorTabs badges Review only (`:38`) |
| E14 | Stop settlement honesty: indicator must not claim killed/stopped before native settlement — `stop()` (`useCodeSessionNext.ts:210-219`) fire-and-forgets `endRun`; busy clears in executeSend's finally *after* `await endRun` (`executeSend.ts:287-297`). Reconcile: one settlement path, `Stopping…` state between request and record. Completion policy if notifications ever added: badge-first, OS opt-in + unfocused-only, approval signal distinct from finished signal. | u8 flows Cancel (52), pat.5–6 (82–83) | PARTIAL — finally-path correct, stop-path fire-and-forget |
| E15 | Counters exact-vs-heuristic (u8 pat.8): provider-exact numbers unadorned, heuristics labeled; no cost display until backend reports exact cost (set3-10 supplement: backend splits unverified). No progress bars for model work — elapsed is the only honest proxy (no product found uses %). | u8 (48,85); set3-10 (110) | ABSENT — no counters; rule recorded to prevent fabrication |
| E16 | Scoped banner stack replacing the single global string (`CodeWorkspaceNext.tsx:60,218-223` today: many hooks overwrite one `error`; a second failure erases the first): banners `{id, scope, message, retry?, dismissible}`; pane-local errors stay in panes (search/review/terminal already do — extend to files/documents/git hooks); global banner only for cross-cutting guards, and dismissing it must not imply the guard passed. Account screen keeps its shape, gains cause class (network/account/catalog) on Try again (`useCodeAccountNext.ts:110` is one generic string today). | u9 pat. (97), F7/F8 (59–61); catalog table (63–91) | ABSENT — single-string funnel verified |
| E17 | Composer postures with reasons (u9): *inert* (placeholder names prerequisite, satisfying control stays live) vs *blocked* (reason shown, model seat + refresh stay live) vs ready — replacing silent disables. Empty panes get why + one action per pane; loading/error/empty triad everywhere; `role`: errors `alert`, loading `status` (fix `GitChangesNext.tsx:124,132` status-for-errors). | u9 pat. (99,101); `ComposerNext` disabledReason partial (PARTIAL) | PARTIAL — reason text exists; inert/blocked split + triad alignment ABSENT |
| E18 | Approval timeout as a state (u9): expiry → "not approved — task paused" with Resume/Discard, never auto-proceed, never spin forever. Copy is ours to define and test — no source specifies it (honest gap, u9 Unverified.7). | u9 pat. (107), F6 (57) | ABSENT — no timeout exists |

## File manifest (fresh files; governed homes, new contents)

| File | Responsibility | Budget |
|---|---|---|
| `src-tauri/src/api/events.rs` (rewrite) | `ApiEvent` with typed `Error{code,message,phase,status?}`; classifier from reqwest kinds; message cap constant | ≤450 lines (ratchet) |
| `src-tauri/src/api/proxy.rs` (rewrite) | Emit classified errors at connect/status/stream phases; preserve cookie handling order | ≤450 |
| `src/runtime/events.ts` (rewrite) | TS mirror + `TransportError` class carrying code/phase/status/attempt; user-text formatter from code | ≤300 |
| `src/runtime/retry.ts` (rewrite) | The E2 decision table as pure data+function; exponential+jitter; `Retry-After` cap; cold-start code | ≤300 |
| `src/runtime/diagnostics.ts` (rewrite) | E3 bounded ring + subscribe/render contract; containment wrapper | ≤300 |
| `src/runtime/request.ts` (rewrite) | Orchestrates attempt→classify→table→ring; single-notify by requestId; no-retry-past-first-chunk enforcement | ≤300 (split if needed) |
| `src/code-next/features/verification/TracePaneNext.tsx` + `traceActions.ts` (rewrite, transport strip only) | E4 diagnostics strip from ring subscription; filters unchanged | ≤300 each |
| `src/code-next/features/session/transport.ts` (edit) | Map NDJSON/HTTP errors into E1 codes instead of bare strings | ≤300 |
| `src/code-next/features/session/sessionTypes.ts` (edit) | `LiveTool.startedAt` for E12 live elapsed (in-memory only, never persisted) | ≤300 |
| `src/code-next/features/conversation/StepRow.tsx` + `features/verification/TraceRowNext.tsx` (rewrite) | E11 motion states + E12 ticking elapsed + `data-state` hooks | ≤300 each |
| `src/code-next/styles/features/verification.css` + `timeline.css` (edit) | E11 running animation + reduced-motion fallback | ≤400 (verification.css 499-line exception must not grow) |
| `src/code-next/features/tasks/TaskRow.tsx` + `ActivityRail.tsx` (edit) | E13 precedence badges/dots; done-unseen local state | ≤300 each |
| `src/code-next/shell/InspectorTabs.tsx` (edit) | E13 Trace counts badge (coordinate with keyboard-focus folder — same file, sequential folders, keyboard owns roving tabindex) | ≤300 |
| Activity line component in `src/code-next/features/conversation/` (new, e.g. `RunActivityLine.tsx`) | E10 derived text + elapsed + stop hint; consumes session state, owns no session state | ≤300 |
| Tests (new, per folder-3 harness rules): Rust classifier unit tests; TS table/ring unit tests; scripted fault replay (reset/stall/429/EOF-mid-stream over the real path, d2/map15 wire-fault pattern) | E1/E2/E3/E5 evidence | oracle hand-authored, never auto-rewritten |

Existing exceptions in `scripts/check-file-sizes.mjs` do not transfer:
fresh files are written within budget or baselined with a dated reason in
that script at folder end (impl README rule 6). Note the ratchet currently
walks `src/code-next/**`, `src-tauri/src/code/**`, `crates/*/src/**` — it
does **not** walk `src/runtime/**` or `src-tauri/src/api/**`; extending the
walk is a practices-docs/folder-9 task, recorded here as a known gap.

## Boundaries

- **Frozen (P0, sole old-code-derived constraints):** Tauri command names
  `api_request`, `cancel_request`, `save_file` and their argument shapes
  (`docs/code-rewrite-p0.md` freeze; `lib.rs` registration). Session
  cookies stay in Rust, never in webview JS, logs, or the ring
  (AGENTS.md; d2 pat.3). Path-scoping/journal/IndexedDB formats untouched
  by this folder.
- **`ApiEvent::Error` extension is additive and same-PR:** both endpoints
  (Rust enum, TS mirror) live in this repo and ship together; the command
  name does not change. This is a recorded decision (practices-docs
  folder 9 note), not a silent shape change — the coordinator must record
  it before implementation starts. Non-`Error` variants (`Status/Chunk/End`)
  keep their current field shapes.
- No telemetry endpoints, paid services, or billable calls (map15
  Never-list; AGENTS.md free-tier rule). Fixture replay is keyless.
- `packages/chat-ui/**` untouched (website-first rule); shared renderer
  needs go to `../website` first.
- Backend cache/error behavior unverified from this client (set3-10
  supplement): code must not assume `Retry-After` or usage splits exist;
  absence is handled, presence is bonus (E7).

## Acceptance criteria (checkable; folder end)

1. Rust: classifier tests cover connect/timeout/status/stream/cancelled;
   message cap enforced; `cargo test` + `cargo check` pass.
2. TS: retry-table tests cover every row of E2 incl. `Never` on auth/4xx,
   capped `ServerDirected`, and no-retry after first chunk (scripted
   mid-stream fault fixture); ring tests cover cap, dedupe, redaction
   (cookie/header/body strings absent), containment (throwing sink).
3. Fault replay: pre-status failure retried per table; mid-stream failure
   after ≥1 chunk terminalizes as interrupted-with-partial (E5) with no
   second send; recovered retry renders in the E4 strip as recovered.
4. No-egress assertion: grep-/extraction proof that ring records contain
   no bodies/prompts/headers/cookies and no network call is made from
   `diagnostics.ts`.
5. `npm run build` + `npm run check:sizes` pass; combined-tree gates per
   delegation playbook. **A green build is not live-verified behavior** —
   live-model/backend fault behavior is explicitly *not* claimed.
6. Decision note for the E1 additive shape change filed via practices-docs
   (folder 9) before merge; PR template contract check satisfied.
7. u8/u9 checks: running row visibly animates and is static under
   reduced-motion (emulated); derived activity line ticks only while busy
   and names the stop affordance; task-row/trace badges follow precedence
   with text labels; two simultaneous failures produce two scoped banners
   (second does not erase first); approval expiry renders paused state.
