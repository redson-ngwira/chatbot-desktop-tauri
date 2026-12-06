# errors-observability — implementation spec (cross-cutting, greenfield)

Status: **spec rewritten greenfield, implementation not started.** Date: 2026-12-06.
Coordinator order: all prior Code-mode code is deleted; this folder is planned
**from scratch** against the folder specs that precede it (`rust-platform/`,
`bridge/`, `state/`+`session/`, `shell/`, `conversation/`, pane folders) plus
the still-standing platform homes (`src/runtime/*`, `src/host/*`,
`src-tauri/src/api/*`) under their frozen host contracts only. Nothing deleted
is a template, to be copied, or to be ported.

## Greenfield mandate (binding)

- Every file in the §File manifest is a **fresh create** (or, for the three
  standing platform homes, a fresh replacement of contents in place). No
  deleted file is read as a source, quoted as an exemplar, or used as the
  shape of a new file.
- The only old-code-derived constraints are the frozen contracts in
  §Boundaries (Tauri command names and argument shapes, cookie handling,
  `docs/code-rewrite-p0.md` freeze list).
- A status column below describes the gap in today's **platform** code
  (verified by direct read, §Platform baseline) or records `CREATE` where the
  deliverable belongs to the not-yet-written Code tree.

## Purpose

One typed error contract from Rust wire to screen, one explicit retry table,
one bounded/redacted local diagnostics history that is actually rendered, and
honest terminal states (`failed` / `interrupted` / `outcome-unknown`) end to
end — plus the derived busy/status presentation (u8) and scoped state
presentation (u9) that carry those errors to the user without lying about
progress, settlement, or cause.

## Sources (read in full before writing code in this folder)

- `docs/second-agent-map/d2-errors-observability-deep/map.md` — primary:
  activation table (25–39), end-to-end flow (44–48), state/data model
  (53–55), failure/cancellation/recovery (73–87), transferable patterns 1–6
  (93–98), open questions (102–110).
- `docs/second-agent-map/u8-background-indicators/map.md` — derived activity
  text, elapsed, running motion, stale phrasing, badge precedence,
  stop-settlement honesty, notification policy (anatomy 13–21; states 58–72;
  transferable patterns 1–8 at 78–85).
- `docs/second-agent-map/u9-states-onboarding/map.md` — scoped banner stack,
  composer postures, empty-pane triad, approval timeout (anatomy 15–23;
  flows F5–F8 at 55–61; transferable patterns 95–109).
- `docs/engineering-deep-map/10-efficiency-memory/map.md` — measurement
  fidelities and anti-patterns (102, 108–112), retention separation of
  transcript vs diagnostics (64–75), and the supplement finding that backend
  cache/error splits are route-dependent and unverified for our backend
  (171–179).
- `docs/engineering-deep-map/15-best-practices-large-agent/map.md` — typed
  error codes with split retry budgets (catalog line 27), bounded lossy
  diagnostics budgets (line 28), anti-patterns 5–6 (86–87), Now-list (102).
- `docs/multimodal-masscode-map/01-input-text-only/map.md` (UX) — cause +
  remedy at the earliest occasion (81, 93); invisible conversion is the sin
  (75, 79–83); never silently strip content (89).
- `docs/multimodal-masscode-map/03-input-pdf-documents/map.md` — honest
  document states: encrypted, no text layer, routing downgrade labelled
  (313–317); scope made visible (304–309).
- `docs/multimodal-masscode-map/04-input-other-files/map.md` — formula vs
  saved value must be stated, never silently one or the other (54, 192–197);
  enforcement at the tool boundary, not by prompt separation (112–120);
  truncation flag travels with the data (161–163).
- `docs/multimodal-masscode-map/x3-mass-coding-big-companies/map.md` —
  measurement honesty: six-rung ladder and the five demands (denominator,
  population, judge, window, revert count) at 96–105; protect the oracle
  (62, 131).
- `docs/multimodal-masscode-map/x4-parallel-agents-pr-factories/map.md` —
  combined-tree gates and serial integration evidence (pipeline stages 5–9,
  26–30; minimum factory 92–100).
- `docs/delegation-playbook.md` — PR contract check (85–90); "a green build
  is never live-verified behavior" (153).
- `docs/code-rewrite-p0.md` — frozen contract (24–53).
- Indexes: `docs/second-agent-map/README.md:43,53`;
  `docs/engineering-deep-map/README.md:15,28`;
  `docs/multimodal-masscode-map/README.md:14,16,17,28,29`.

## Platform baseline verified (standing homes only — to be replaced in place)

Verified by direct read 2026-12-06; these are the only pre-existing files this
folder touches, and each is reimplemented fresh in place:

- **Rust wire** (`src-tauri/src/api/events.rs:10-23`): `ApiEvent::{Status,
  Chunk, End, Error{message}}` — error is free text only, no code/phase/status.
  `proxy.rs:30-33`: send failure → `"The Redchats API could not be reached:
  {error}"`; `proxy.rs:58-60`: mid-stream chunk error → bare
  `error.to_string()`. Command surface `api_request`/`cancel_request`/
  `save_file` in `commands.rs` is frozen (§Boundaries).
- **TS runtime** (`src/runtime/`): `events.ts:2-6` mirrors the message-only
  shape. `retry.ts:4-23` retries only `/api/graphql` string query bodies
  (3 attempts, linear 1500ms×(n+1), no jitter/`Retry-After`); retryable =
  429/5xx plus the Render cold-start HTML-200 special case (17–18); any
  non-`AbortError` error is retryable. `request.ts:119-122`: a mid-stream
  `ApiEvent::Error` rejects with no retry decision; `:120` and `:135` both
  call `notifyTransportError` (double-notify hazard, d2 pattern 3).
  `diagnostics.ts:1-12`: `console.error` + `CustomEvent`;
  `subscribeTransportErrors` has **zero callers under `src/`** (grep-verified
  2026-12-06) — no ring, no subscriber, nothing rendered. `api.ts:12,44-47`:
  throws server string or bare status; `reportError` = console + `alert`.
- **Code tree:** does not exist. Everything Code-side in §File manifest is a
  create; no baseline behavior is inherited beyond these specs and the frozen
  contracts.

## Complete traced task checklist

| # | Task (fresh implementation) | Source trace | Gap today |
|---|---|---|---|
| E1 | Typed error contract on the wire: `ApiEvent::Error {code, message, phase, status?, retryAfterMs?, willRetry}` with `phase ∈ connect\|status\|stream`; small stable `code` union (`connect, timeout, http-status, stream-interrupted, cancelled, auth-denied, sandbox, capability-denied, cold-start-html, unknown`) classified in Rust from reqwest error kinds (never by parsing strings downstream); `message` capped at 2 KiB; TS formats user text **from `code`**, never from Rust prose. `willRetry` is the retry table's verdict carried on the surfaced error (research gap b: Codex app-server `error` notification pairs nested message with `willRetry`); `sandbox` code feeds enforcement reporting (gap b/d); `capability-denied` covers invoke rejects from Tauri ACL denials (gap c). If the local profile is included (research gap a decision), add distinct local codes (`local-unreachable, local-model-missing, local-capability-unsupported`) at the same seam — decided by the recorded local-profile decision note, not ad hoc. | d2 pat.1 (93), activation (27–39), flow 1 (43); map15 catalog (27), Now (102); gap (b) Codex errors; gap (c) capability rejects | ABSENT — message-only both sides (baseline above) |
| E2 | Retry **table**, not path heuristics: `Never` (cancelled, 4xx≠429, auth), `ServerDirected` (429/overload: honor `Retry-After` capped; give up past cap instead of waiting out a provider-set delay), `Backoff` (5xx/connect/pre-first-chunk stream: exponential + jitter + cap). Cold-start HTML-200 is its own named code (`cold-start-html`). **Budgets do not compound** (resolves d2 open Q1 by construction): one attempt counter per logical request across connect/status/stream phases; a received chunk sets `streamStarted` and disables all retry — no retry past first chunk, ever. Never re-send a non-idempotent request with unknown outcome; surface `outcome-unknown` instead. | d2 pat.2 (94), flow 2–3 (44–45), failure § (73); map15 anti-pattern 6 (87); set3-10 (110) | PARTIAL — path-prefix heuristic only (`retry.ts`) |
| E3 | Bounded redacted diagnostics ring replacing the dead export: structured records `{ts, requestId, path, code, status, attempt, phase}`; fixed size (512 entries and a byte cap); **never** bodies, prompts, headers, or cookies; every stored string sanitized (CR/LF/delimiter stripping, research gap d); `requestId` stored in-memory only and hashed-or-truncated in any persisted/exported form (gap d); dedupe by `requestId` across both notify paths; throwing sink withholds its record and must never break or delay the request path (containment). Subscribed at app root and rendered (E4) — a dead export is a failed task. | d2 pat.3 (95), background (67–68); map15 catalog (28); gap (d) OWASP rules | ABSENT — zero subscribers (baseline above) |
| E4 | Separate transport/diagnostics strip (code, phase, attempt count, next delay, recovered marker) fed by the E3 ring, rendered apart from tool-failure rows so a failed API call is never conflated with a failed tool; a retry that eventually succeeds renders as **recovered**, not silently absent. Trace text from model input stays stripped (diagnostics are never model-visible context). | d2 pat.4 (96), context § (61–63); u8 anatomy 4 (16) | CREATE — no Code tree, no strip |
| E5 | Terminal-state honesty in the TS event union: `failed` (ran, errored) vs `interrupted` (cancelled or broken mid-stream, partial output kept and shown as partial) vs `outcome-unknown` (sent, no response seen). A post-first-chunk stream error is interrupted-with-partial — never a clean failure, never an automatic retry. | d2 pat.5 (97), failure § (73–77) | PARTIAL — platform has no such union; CREATE in new tree |
| E6 | No telemetry endpoints and no network egress for diagnostics by default. Any future "send diagnostics" requires explicit consent, an exact disclosure of what leaves, and a save-locally-first path. Any future metrics follow trace-safe discipline: lengths/counts/codes only, never content. | d2 pat.6 (98); map15 Never (120); gap (d) containment | VERIFIED-PRESENT as absence — must be kept and asserted by test |
| E7 | Measurement honesty for every counter this folder shows: accumulate, never assign (set3-10's OpenCode flaw); never fold cache reads into completions; report cache/retry splits only when the backend actually returns them — absence is reported as *unknown*, because aggregator passthrough is route-dependent and below-floor prefixes fail silently at full price (set3-10 supplement). No cost figure until the backend reports exact cost. A successful retry is rung-4 evidence (merged past a gate), not rung-1 generation; every count this folder surfaces names its denominator/population (x3). | set3-10 (102, 108–112, 171–179); x3 ladder (96–105); u8 pat.8 (85) | ABSENT (rule recorded before any counter exists) |
| E8 | Retention budgets as numbers in code: ring cap (E3), 2 KiB message cap (E1); diagnostics explicitly lossy/drop-newest **unlike transcripts**, which are kept for resume/audit. If file logging is ever added, the ceiling shape is Codex's (per-partition ~10 MiB, 10-day/64 MiB sweeps, d2:85) — recorded here as the reference ceiling, not as a current feature. | d2 (67, 85); map15 anti-pattern 5 (86); set3-10 retention (64–75) | ABSENT |
| E9 | User-facing error text contract: cause + remedy at the **earliest** occasion; retrying state names cause + attempt (`Reconnecting… n/m` shape) instead of silence; exhaustion ends the turn with a named error and completed text kept. File-pipeline states use the same contract: encrypted document, no-text-layer/scan, and routing downgrades ("sent as extracted text; charts not included") are named plainly with the remedy attached (set4-03, set4-04); spreadsheet formula-vs-saved-value is always stated as a pair, never silently one side (set4-04). Invisible conversion is a defect wherever it occurs (set4-01). | d2 flow 5–6 (47–48); u9 anatomy 3 (17); set4-01 (81–83, 93); set4-03 (313–317); set4-04 (54, 192–197) | ABSENT — silent retry, then generic throw (baseline) |
| E10 | Derived busy line (CREATE): activity text computed in **one place** from `(busy, liveTool.state, approvals)` — never hand-set strings that can go stale — rendered `role="status"` as `<text> (<elapsed> • <stop hint>)`, 1 s tick only while busy; elapsed format `0s` / `1m 05s` / `1h 00m 00s`. The stop hint is pinned before any background summary so it can never be truncated away. | u8 pat.2 (79), anatomy 2–3 (14–15), truncation priority (22) | CREATE |
| E11 | `running` as motion with reduced-motion fallback (CREATE): CSS animation on `data-state="running"` rows only, plus `@media (prefers-reduced-motion: reduce)` static fallback; OS setting wins, no in-app toggle in this slice. Precedence in layout and truncation: action-required > running; interrupt hint > background summary. | u8 pat.1 (78), states (72); Codex MotionMode via u8 (26) | CREATE |
| E12 | Live elapsed on running rows, freezing to the recorded duration on settle (same field, no persistence change); stale work is phrased honestly as "no output for Ns" past a threshold — the word "hung" is never used (no product found asserts it reliably). | u8 pat.3 (80), pat.7 (84), unverified 6 (94) | CREATE |
| E13 | Badges with precedence `pending-decision > running > done-unseen` on task rows and inspector tabs: running indicator for the busy task, done-unseen marker cleared on open (local viewing state only), Trace counts (`N running / N failed`). Text labels always, color never alone. No fake completion percentage anywhere (elapsed is the only honest progress proxy). | u8 pat.4 (81), states (64–67, 72); set2 index lesson 2 (`README.md:49`) | CREATE |
| E14 | Stop-settlement honesty (CREATE): the UI shows `Stopping…` between stop request and native settlement and must not claim killed/stopped before the run records it. If notifications are ever added: badge-first by default, OS notification opt-in and unfocused-only, and the approval-needed signal is a different signal from the finished signal. | u8 flows Cancel (52), pat.5–6 (82–83), Get notified (50) | CREATE |
| E15 | Scoped banner stack replacing any single global error string (CREATE): banners `{id, scope, message, retry?, dismissible}`; pane-local errors stay in their panes; the global banner is only for cross-cutting guards, and dismissing it must not imply the guard passed. Account-screen failures gain a cause class (network/account/catalog) on Try again so retry is meaningful. | u9 pat. (97), F7/F8 (59–61); catalog (63–91) | CREATE |
| E16 | Composer postures with reasons (CREATE): *inert* (placeholder names the prerequisite; the satisfying control stays live) vs *blocked* (reason shown; model seat + refresh stay live) vs ready — no silent disables. Empty panes get why + one action; loading/error/empty triad per pane; `role`: errors `alert`, loading `status`. | u9 pat. (99, 101), anatomy 2 (15) | CREATE |
| E17 | Approval timeout as a state (CREATE): expiry renders "not approved — task paused" with Resume/Discard; never auto-proceeds, never spins forever. Copy is defined and tested here — no source specifies it (honest gap, u9 unverified 7). | u9 F6 (57), pat. (107), unverified 7 (121) | CREATE |
| E18 | Fault-replay evidence with a protected oracle: scripted wire faults (reset, stall, 429, EOF-mid-stream, pre-status refusal) driven over the real proxy path; expectations hand-authored and **never auto-rewritten** by the recorder; per-PR green is not evidence — the combined tree is re-gated before integration (x4). Fixtures derived from real sessions pass the research-gap-(d) sanitization gate before commit (see `research-gaps.md` §d): OWASP exclusion list at record time, synthetic placeholder secrets only, ruleset version stamped per fixture. | x4 stages 5–9 (26–30), factory (92–100); x3 protect-the-oracle (62, 131); d2 background (67–68); gap (d) | CREATE |

## File manifest (fresh creates / fresh replacements in standing homes)

| File | Responsibility | Budget |
|---|---|---|
| `src-tauri/src/api/events.rs` (replace) | `ApiEvent` with typed `Error{code,message,phase,status?,retryAfterMs?,willRetry}`; code union + 2 KiB cap constant | ≤300 lines |
| `src-tauri/src/api/error_classify.rs` (create) | Reqwest-kind → code classifier (E1); `mod.rs` declares it (one-line edit) | ≤300 |
| `src-tauri/src/api/proxy.rs` (replace) | Emits classified errors at connect/status/stream phases; cookie handling order preserved | ≤300 |
| `src/runtime/events.ts` (replace) | TS mirror of E1; `TransportError` carrying code/phase/status/attempt/willRetry; user-text formatter keyed on `code` | ≤300 |
| `src/runtime/retry.ts` (replace) | E2 decision table as data + pure function; exponential backoff + jitter; `Retry-After` cap; cold-start code; cancellable wait (cancellation wins) | ≤300 |
| `src/runtime/diagnostics.ts` (replace) | E3 bounded ring + subscription contract + containment wrapper; sanitization of stored strings | ≤300 |
| `src/runtime/request.ts` (replace) | Attempt → classify → table → ring orchestration; single-notify by `requestId`; no-retry-past-first-chunk enforcement | ≤300 |
| `src/code-next/features/verification/TransportStrip.tsx` (create) | E4 diagnostics strip consuming the ring; rendered inside the verification pane owned by its folder | ≤300 |
| `src/code-next/features/conversation/RunActivityLine.tsx` (create) | E10 derived activity line (derived text + elapsed + stop hint); owns no session state of its own | ≤300 |
| `src/code-next/shell/BannerStack.tsx` (create) | E15 scoped banner stack; mounted by the shell folder, owned here | ≤300 |
| Row/task presentation states (create in owning conversation/tasks slices) | E11 motion hooks (`data-state`), E12 live elapsed, E13 badge precedence — this spec defines the states; owning folder specs create the components | defined here, built there |
| Tests (create): Rust classifier unit tests; TS table/ring unit tests; scripted fault replay (E18) | E1/E2/E3/E5/E18 evidence | hand-authored oracles, never auto-rewritten |

Budgets are this spec's own limits for fresh files. Extending the size
ratchet's walk to `src/runtime/**`, `src/host/**`, and `src-tauri/src/api/**`
is a practices-docs task (`docs/implementation/practices-docs/spec.md` P6);
until then the budgets above are reviewed by hand at PR time.

## Boundaries

- **Frozen (P0 / host contracts):** Tauri command names `api_request`,
  `cancel_request`, `save_file` and their argument shapes
  (`src-tauri/src/api/commands.rs:17,89,98`; `docs/code-rewrite-p0.md:22-35`).
  Session cookies stay in Rust — never in webview JS, the ring, logs, or any
  exported diagnostic (repo working agreement; d2 pat.3). Journal,
  IndexedDB, and path-scoping formats are untouched by this folder.
- **`ApiEvent::Error` extension is additive and single-PR:** both endpoints
  (Rust enum, TS mirror) live in this repo and ship together; the command
  name does not change. Non-`Error` variants keep their current shapes. This
  is a recorded decision (seed note in practices-docs), recorded **before**
  implementation starts — not a silent shape change.
- Rust error discipline at this seam (research gap b): handleable error
  enums inside crates; reporting-style error types only at the host adapter's
  outermost layer; error types `Send + Sync`, never `()`. The classifier's
  public codes are stable machine values; display text is composed in TS.
- No telemetry endpoints, paid services, or billable calls (map15 Never;
  free-tier rule). Fixture replay is keyless.
- `packages/chat-ui/**` untouched (website-first rule).
- Backend cache/error behavior is unverified from this client (set3-10
  supplement): code must not assume `Retry-After` headers or usage splits
  exist; absence is handled, presence is a bonus (E7).
- If the local profile is dropped by user decision (research gap a), the
  conditional local codes in E1 are dropped with it and the P0 local command
  names are retired by recorded decision — never silently.

## Acceptance criteria (checkable; folder end)

1. Rust: classifier tests cover connect/timeout/status/stream/cancelled/
   sandbox/capability-denied; 2 KiB cap enforced; `cargo test` + `cargo
   check` pass.
2. TS: retry-table tests cover every E2 row including `Never` on auth/4xx,
   capped `ServerDirected`, cold-start code, and no-retry after first chunk
   (scripted mid-stream fault); ring tests cover cap, dedupe by requestId,
   redaction (cookie/header/body/prompt strings absent), CR/LF sanitization,
   and containment (a throwing sink never breaks the request path).
3. Fault replay (E18): pre-status failure retried per table; mid-stream
   failure after ≥1 chunk terminalizes as interrupted-with-partial (E5) with
   no second send; a recovered retry renders in the E4 strip as recovered.
4. No-egress assertion: extraction/grep proof that ring records contain no
   bodies, prompts, headers, or cookies and that no network call originates
   from `diagnostics.ts`.
5. Presentation checks: running row animates and is static under
   emulated reduced-motion; derived activity line ticks only while busy and
   names the stop affordance; task/trace badges follow precedence with text
   labels; two simultaneous failures produce two scoped banners (the second
   never erases the first); approval expiry renders the paused state (E17).
6. `npm run build` passes; combined-tree gates per delegation playbook
   (per-PR green ≠ merged green). **A green build is not live-verified
   behavior** — live backend fault behavior is explicitly not claimed.
7. Decision note for the E1 additive shape change filed via practices-docs
   before merge; PR template contract check satisfied.
