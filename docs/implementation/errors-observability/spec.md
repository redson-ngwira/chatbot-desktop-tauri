# errors-observability — implementation spec (cross-cutting, greenfield)

Status: **spec rewritten greenfield, implementation not started.** Date: 2026-12-06.
Coordinator order: all prior Code-mode code is deleted; this folder is planned
**from scratch** against the folder specs that precede it (`rust-platform/`,
`bridge/`, `state/`+`session/`, `shell/`, `conversation/`, pane folders) plus
the still-standing platform homes (`src/runtime/*`, `src/host/*`,
`src-tauri/src/api/*`) under their frozen host contracts only. Nothing deleted
is a template, to be copied, or to be ported.

## Sequencing / dependency (binding for the PLAN owner)

This folder is **consumed early** and must not be sequenced last among the
cross-cutting folders. **Folder 14a — errors platform seam, before Folder 2
(bridge):** the `src-tauri/src/api/**` + `src/runtime/**` halves of E1/E2/E3/
E5/E8/E15-type (the `Banner` type created here in 14a in `src/runtime/events.ts` — E15 renderer stays 14b; wire shape + classifier, retry table as data, diagnostics ring + subscriber wiring + containment, terminal-state union, `Banner` type). Bridge (F2-T3 coded
error twins), session (F4-T4/F4-T5 transport + run loop), shell, conversation
(run activity), tasks (badges = E13) and verification (TransportStrip = E4)
all consume 14a; none may be built against the message-only baseline.
**Folder 14b — errors presentation, after Folder 11:** E4 TransportStrip
(including the E19 local-only export action), E10 RunActivityLine rendering,
E15 BannerStack rendering, E16 composer postures, E17 approval timeout, and
the E18 synthetic fault replay. E21 (recorded-sanitized fixtures) is
sequenced in the Folder 11 harness-extension phase named in E21, after
verification V-24…V-27 fixture-sanitisation tasks (existing V-23 is the terminal-selection task, not part of this range), and is re-gated at the 14b integration gate. E20 is
the §2 B-CAT blocked half for backend usage/cost fields; its in-plan
proposal task is practices P13 (filed in Folder 16a, outcome addendum in
Folder 16b). The E1 decision note is filed in **Phase 0** via the practices
**Folder 16a** seam (S-07), before implementation starts — not at Folder
16b. Status recount and the undefer closure table are in §Undefer closure
below (21 top-level tasks: 19 to-implement, 1 rejected, 1 blocked).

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
| E1 | Typed error contract on the wire: `ApiEvent::Error {code, message, phase, status?, retryAfterMs?}` with `phase ∈ connect\|status\|stream`; small stable `code` union (`connect, timeout, http-status, stream-interrupted, cancelled, auth-denied, sandbox, capability-denied, cold-start-html, unknown`) classified in Rust from reqwest error kinds (never by parsing strings downstream); `message` capped at 2 KiB; TS formats user text **from `code`**, never from Rust prose. This is the **single normative error taxonomy** — no second code set may be defined in bridge/session (the d1 uppercase names are retired as wire values; any TS-side display-key mapping in bridge `faults.ts` maps each old name to exactly one code below, fixture-checked). `willRetry` is a **TS-side field only**, computed by the E2 retry table in `request.ts` and carried on `TransportError` — never a Rust wire field (the Rust proxy emits before the TS table decides; duplicating the table in Rust would drift — X-04). The wire carries `{code, phase, status?, retryAfterMs?}`; the research-gap-(b) discipline (stable codes separate from display text, a `willRetry` verdict, a dedicated `sandbox` code, overload mapped to `ServerDirected`) is adopted in this single-source form, not as a second wire field; `sandbox` code feeds enforcement reporting (gap b/d); `capability-denied` covers invoke rejects from Tauri ACL denials (gap c). The distinct local codes (`local-unreachable, local-model-missing, local-capability-unsupported`) are **REJECTED/absent under D-LOCAL=B (decided 2026-12-06 — backend provides inference, account-only, PLAN §2)**; they are not in this union and must never be added ad hoc. | d2 pat.1 (93), activation (27–39), flow 1 (43); map15 catalog (27), Now (102); gap (b) Codex errors; gap (c) capability rejects | ABSENT — message-only both sides (baseline above) |
| E2 | Retry **table**, not path heuristics: `Never` (cancelled, 4xx≠429, auth), `ServerDirected` (429/overload: honour `Retry-After` up to a **30,000 ms cap**; if the provider delay exceeds the cap, give up and surface the named error — never wait out a provider-set delay; coordinator confirms the value in the E1 decision note, the defect before was its absence), `Backoff` (5xx/connect/pre-first-chunk stream: exponential + jitter + cap). Cold-start HTML-200 is its own named code (`cold-start-html`). **Budgets do not compound** (resolves d2 open Q1 by construction): one attempt counter per logical request across connect/status/stream phases; a received chunk sets `streamStarted` and disables all retry — no retry past first chunk, ever. The `streamStarted`/`seenChunk` gate is **owned here** (`src/runtime/request.ts`, Folder 14a); bridge/session consume it, never re-implement it. Never re-send a non-idempotent request with unknown outcome; surface `outcome-unknown` instead. The session overflow-recovery retry is not an exception within this counter: it is a **new logical request** (new `logicalId`/`attemptId`, fresh E2 counter, generation advanced and recorded in the trace, at most once per user turn — X-11); if generation has not advanced, no retry. **Durable retry events are [REJECTED]** permanently (T-07): DeepSeek's durable `llm/retry` events survive restart (d2:54,75), but this folder's ring is deliberately bounded, lossy and in-memory (E3; map15 bounded-lossy diagnostics budget) — persisting attempt counters would need a durable store with its own retention/privacy rules, and a restart mid-retry genuinely has unknown outcome, so pretending counter continuity would be a false claim. Safe alternative to-implement in this task: a restart starts a fresh counter and the UI says `outcome-unknown` (E5) with a fixture that simulates a new ring instance and asserts that wording — never silent continuation. The Codex `FallBackToHttp` transport-switch row is likewise **[REJECTED]** permanently: this client has one transport (the Rust proxy, the only cookie/origin-safe path), so a second transport would bypass those invariants for no owned endpoint; `Never`, `ServerDirected`, `Backoff` is the complete table, and that completeness is the safe alternative shipped here. | d2 pat.2 (94), flow 2–3 (44–45), failure § (73); map15 anti-pattern 6 (87); set3-10 (110) | PARTIAL — path-prefix heuristic only (`retry.ts`) |
| E3 | Bounded redacted diagnostics ring replacing the dead export: structured records `{logicalId, attemptId, ts, path, code, status, attempt, phase, willRetry, outcome?: recovered|terminal}` where `logicalId` is minted once per logical request (survives retries) and `attemptId` is fresh per attempt (bridge B-S2 rule); fixed size (**512 entries and 256 KiB total**, evict-oldest — coordinator confirms both constants in the E1 decision note); **never** bodies, prompts, headers, or cookies; every stored string sanitized (CR/LF/delimiter stripping, research gap d); `logicalId`/`attemptId` stored in-memory only and hashed-or-truncated in any persisted/exported form (gap d); dedupe by `logicalId`+`attemptId` across both notify paths (single-notify per attempt — the baseline double-notify hazard is a failed test); throwing sink withholds its record and must never break or delay the request path (containment). **Subscriber wiring is a runtime-contract task, not prose:** `request.ts` notifies the ring on every classified failure/recovery, and an app-root subscription (mounted with the host app, unsubscribed on unmount) feeds the E4 strip — a dead export (zero callers outside `diagnostics.ts`, grep-proven at folder end) is a failed task. | d2 pat.3 (95), background (67–68); map15 catalog (28); gap (d) OWASP rules | ABSENT — zero subscribers (baseline above) |
| E4 | Separate transport/diagnostics strip (code, phase, attempt count, next delay, recovered marker) fed by the E3 ring, rendered apart from tool-failure rows so a failed API call is never conflated with a failed tool; a retry that eventually succeeds renders as **recovered**, not silently absent — the join is on `logicalId` (E3), so attempt 1 and its successful retry render as one recovered entry, never two rows. Trace text from model input stays stripped (diagnostics are never model-visible context). | d2 pat.4 (96), context § (61–63); u8 anatomy 4 (16) | CREATE — no Code tree, no strip |
| E5 | Terminal-state honesty in the TS event union: `failed` (ran, errored) vs `interrupted` (cancelled or broken mid-stream, partial output kept and shown as partial) vs `outcome-unknown` (sent, no response seen). A post-first-chunk stream error is interrupted-with-partial — never a clean failure, never an automatic retry. | d2 pat.5 (97), failure § (73–77) | PARTIAL — platform has no such union; CREATE in new tree |
| E6 | **[REJECTED] — no telemetry endpoints, no diagnostics network egress, no metrics egress.** Permanent rejection, not a default awaiting an opt-in: map15 Never-list bans telemetry endpoints at this scale (120), the free-tier rule bans paid/egress services, cookies stay Rust-only, and no backend diagnostics endpoint, disclosure surface or retention backend exists in this plan to send anything to (d2 pat.6's consent-gated send is therefore rejected as a network feature, with its save-locally-first half adopted as E19). Safe alternatives to-implement: E19 (user-clicked local-only export, Folder 14b) and E7 (local counters: lengths/counts/codes only, never content, never leaving the device). Acceptance: grep proof of no fetch/XHR/beacon/WebSocket in `diagnostics.ts` or the E19 export code, asserted in Folder 14a for the ring and Folder 14b for the export. | d2 pat.6 (98); map15 Never (120); gap (d) containment | REJECTED (network feature); absence asserted by test — see E19 for the shipped local alternative |
| E7 | Measurement honesty for every counter this folder shows: accumulate, never assign (set3-10's OpenCode flaw); never fold cache reads into completions; report cache/retry splits only from fields the backend actually returns — absence is rendered as *unknown* (tri-state, implemented in this task in Folders 14a/14b; fixtures with absent fields must show `unknown`, never 0 or an estimate), because aggregator passthrough is route-dependent and below-floor prefixes fail silently at full price (set3-10 supplement). No invented cost figure is ever rendered. The backend half — supplying exact usage/cache/cost fields — is the split task **E20, BLOCKED on PLAN §2 B-CAT**, whose in-plan proposal task is practices P13 (proposal filed in Folder 16a, outcome addendum in Folder 16b); this task must not wait for E20 to render `unknown` honestly. A successful retry is rung-4 evidence (merged past a gate), not rung-1 generation; every count this folder surfaces names its denominator/population (x3). | set3-10 (102, 108–112, 171–179); x3 ladder (96–105); u8 pat.8 (85) | ABSENT (rule recorded before any counter exists) |
| E8 | Retention budgets as numbers in code: ring cap (E3), 2 KiB message cap (E1); diagnostics explicitly lossy/evict-oldest **unlike transcripts**, which are kept for resume/audit. Journal eviction of oldest terminal records and per-task soft caps are **[REJECTED]** permanently (T-09, recorded in rust RP-C2): the journal format is a frozen pin and eviction would silently destroy audit/undo records; `MAX_RECORDS=120` hard-fail is the pinned behaviour. Safe alternative to-implement in this task: the hard-fail surfaces as a named E9/E15 error with cause + remedy at the earliest occasion (never silent eviction, never silent truncation), fixture-asserted in acceptance 9 — the lossy surface is the diagnostics ring (E3), which unlike the journal is explicitly evict-oldest. **File logging (a diagnostics log persisted to disk by the app) is likewise [REJECTED]** permanently: it would put paths/codes on disk under a retention regime this plan deliberately does not operate (Codex's per-partition ~10 MiB / 10-day/64 MiB sweeps, d2:85, are a ceiling for a product that chose file logging; this plan chooses the in-memory ring instead). Safe alternative to-implement: E19 user-clicked local export, bounded by the same 512-entry/256 KiB ring caps, written only where and when the user clicks. | d2 (67, 85); map15 anti-pattern 5 (86); set3-10 retention (64–75) | ABSENT |
| E9 | User-facing error text contract: cause + remedy at the **earliest** occasion; retrying state names cause + attempt (`Reconnecting… n/m` shape) instead of silence; exhaustion ends the turn with a named error and completed text kept. File-pipeline states use the same contract: encrypted document, no-text-layer/scan, and routing downgrades ("sent as extracted text; charts not included") are named plainly with the remedy attached (set4-03, set4-04); spreadsheet formula-vs-saved-value is always stated as a pair, never silently one side (set4-04). Invisible conversion is a defect wherever it occurs (set4-01). | d2 flow 5–6 (47–48); u9 anatomy 3 (17); set4-01 (81–83, 93); set4-03 (313–317); set4-04 (54, 192–197) | ABSENT — silent retry, then generic throw (baseline) |
| E10 | Derived busy line **rendering task, owned here** (CREATE `RunActivityLine.tsx`, Folder 14b; conversation/shell mount and pass inputs, they do not re-derive text): activity text computed in **one place** from `(busy, liveTool.state, approvals)` — never hand-set strings that can go stale — rendered `role="status"` as `<text> (<elapsed> • <stop hint>)`, 1 s tick only while busy (no tick while idle — fixture-asserted); elapsed format `0s` / `1m 05s` / `1h 00m 00s`. The stop hint is pinned before any background summary so it can never be truncated away. | u8 pat.2 (79), anatomy 2–3 (14–15), truncation priority (22) | CREATE |
| E11 | `running` as motion with reduced-motion fallback (CREATE): CSS animation on `data-state="running"` rows only, plus `@media (prefers-reduced-motion: reduce)` static fallback; OS setting wins. An in-app motion toggle is **[REJECTED]** permanently: u8 records the OS setting as the winning authority, and an app toggle that overrides it would need its own persisted preference (state folder) to fight the platform accessibility setting — the safe alternative shipped here is the media-query fallback itself, fixture-asserted under emulated reduced-motion in Folder 14b. Precedence in layout and truncation: action-required > running; interrupt hint > background summary. | u8 pat.1 (78), states (72); Codex MotionMode via u8 (26) | CREATE |
| E12 | Live elapsed on running rows, freezing to the recorded duration on settle (same field, no persistence change); stale work is phrased honestly as "no output for Ns" past a threshold — the word "hung" is never used (no product found asserts it reliably). | u8 pat.3 (80), pat.7 (84), unverified 6 (94) | CREATE |
| E13 | Badges with precedence `pending-decision > running > done-unseen` on task rows and inspector tabs: running indicator for the busy task, done-unseen marker cleared on open (local viewing state only), Trace counts (`N running / N failed`). Text labels always, color never alone. No fake completion percentage anywhere (elapsed is the only honest progress proxy). | u8 pat.4 (81), states (64–67, 72); set2 index lesson 2 (`README.md:49`) | CREATE |
| E14 | Stop-settlement honesty (CREATE): the UI shows `Stopping…` between stop request and native settlement and must not claim killed/stopped before the run records it. OS notifications are **[REJECTED]** permanently in this plan: they would add a Tauri notification capability/permission and a plugin dependency (inspect-before-adding + practices change-control, P3/P5) for an interruptive surface, and u8's own ordering (pat.5–6) makes badge-first the shipped signal. Safe alternative to-implement in Folder 14b: badge-first in-app signalling only — E13 badges and E15 banners, with the approval-needed signal a different scope/signal from the finished signal (distinct fixtures), and no Notification API call or notification permission anywhere (acceptance 5). | u8 flows Cancel (52), pat.5–6 (82–83), Get notified (50) | CREATE |
| E15 | Scoped banner stack replacing any single global error string (type CREATE in Folder 14a `src/runtime/events.ts`; renderer CREATE in Folder 14b): banners `{id, scope, message, retryAction?: {label, actionId}, dismissible}` — **data only, no callbacks in store state** (X-13: this spec is the single owner of the `Banner` type — created in **Folder 14a in `src/runtime/events.ts`** so F3a state slices can import it strictly earlier, renderer `BannerStack.tsx` in 14b; the state store holds slices of it and readiness error is a banner with `scope:'readiness'`, not a second shape; shell maps `actionId` to its handler registry; `BannerStack.tsx` here is the single renderer); pane-local errors stay in their panes; the global banner is only for cross-cutting guards, and dismissing it must not imply the guard passed. Account-screen failures gain a cause class (network/account/catalog) on Try again so retry is meaningful. | u9 pat. (97), F7/F8 (59–61); catalog (63–91) | CREATE |
| E16 | Composer postures with reasons (CREATE): *inert* (placeholder names the prerequisite; the satisfying control stays live) vs *blocked* (reason shown; model seat + refresh stay live) vs ready — no silent disables. Empty panes get why + one action; loading/error/empty triad per pane; `role`: errors `alert`, loading `status`. | u9 pat. (99, 101), anatomy 2 (15) | CREATE |
| E17 | Approval timeout as a state (CREATE): expiry renders "not approved — task paused" with Resume/Discard; never auto-proceeds, never spins forever. Copy is defined and tested here — no source specifies it (honest gap, u9 unverified 7). | u9 F6 (57), pat. (107), unverified 7 (121) | CREATE |
| E18 | Fault-replay evidence with a protected oracle: scripted wire faults (reset, stall, 429, EOF-mid-stream, pre-status refusal) driven over the real proxy path; expectations hand-authored and **never auto-rewritten** by the recorder; per-PR green is not evidence — the combined tree is re-gated before integration (x4). Fixtures derived from real sessions pass the research-gap-(d) sanitization gate before commit (see `research-gaps.md` §d): OWASP exclusion list at record time, synthetic placeholder secrets only, ruleset version stamped per fixture. Sequencing is two tasks, both to-implement: **E18 (this task, Folder 14b)** ships the hand-authored synthetic fault fixtures over the real proxy path with no recorded session data; **E21** (below) adds the recorded-sanitized fixtures in the Folder 11 harness-extension phase, after verification V-24…V-27 (T-16/BL-09) land, re-gated at the 14b integration gate. No recorded-sanitized fixture is committed in E18. | x4 stages 5–9 (26–30), factory (92–100); x3 protect-the-oracle (62, 131); d2 background (67–68); gap (d) | CREATE |
| E19 | **Local-only diagnostics export (TO-IMPLEMENT, Folder 14b; depends E3 + E4).** The shipped safe alternative to the rejected network send (E6) and rejected file logging (E8): a user-clicked `Export diagnostics` action in the E4 TransportStrip serializes the current E3 ring to a single JSON document through a pure serializer in `diagnostics.ts` (`serializeRingForExport(records)`), then downloads it as a local file via a Blob URL (revoked after use) — no network call, no new Tauri command, no app-written log file. Export form is the ring's own caps: at most 512 records and 256 KiB serialized; `logicalId`/`attemptId` are hashed-or-truncated exactly as E3 requires for any exported form; records keep the E3 redaction (no bodies/prompts/headers/cookies) and CR/LF sanitization; a throwing serializer withholds the export and shows an E15 banner, never a partial file presented as complete. Acceptance: export fixture contains no cookie/header/body/prompt string; ids are not the in-memory raw values; serialized size ≤256 KiB at the cap; grep proves no fetch/XHR/beacon in the export path (acceptance 4/9). | d2 pat.6 save-locally-first half (95, 98); gap (d) sanitization | CREATE (folder 14b) |
| E20 | **Backend usage/cache/cost fields (split half of E7) — BLOCKED on PLAN §2 B-CAT.** The backend supplying exact per-model usage splits, cache-read figures, exact cost, and any `Retry-After` guarantee is an external §2 dependency. In-plan contract/proposal task named: practices **P13** (backend contract proposal filed complete in Folder 16a; outcome addendum in Folder 16b lists fields supplied / refused / still absent). Client half is E7 (tri-state `unknown` rendering, to-implement now in Folders 14a/14b) — E20 blocks no client work and no folder-end claim in this folder may assert backend splits or cost. If P13's outcome supplies fields, consuming them is an additive optional-field change recorded by a superseding practices note in the consuming PR (change-control, P3) — not a new parked state. | set3-10 supplement route-dependence (171–179); PLAN §2 B-CAT | BLOCKED — B-CAT (proposal task P13) |
| E21 | **Recorded-sanitized fault fixtures (TO-IMPLEMENT, Folder 11 harness-extension phase, re-gated at the 14b integration gate; depends E18 + verification V-24…V-27 + the P5-named fixture scanner).** Adds fixtures derived from real sessions to the E18 synthetic set: each passes the research-gap-(d) sanitization gate before commit (OWASP exclusion list at record time, synthetic placeholder secrets only, ruleset version stamped per fixture, planted-secret proof from the scanner lane), expectations hand-authored and never auto-rewritten (E18 oracle rule unchanged). Phase ordering is the dependency, not a parking state: V-24…V-27 land in Folder 11 (verification-owned tasks in that spec, not a cross-folder request), E21 lands immediately after them in that same extension work, and the combined tree is re-gated before integration (x4). Acceptance: acceptance 9. | gap (d); x4 stages 5–9; T-16/BL-09 | CREATE (Folder 11 extension phase) |

## Undefer closure (2026-12-06 revision) and status recount

Every formerly parked item in this spec is closed below as to-implement in a
named phase or rejected with rationale and a shipped alternative. No item
remains in a parked status, and no item is left waiting on a vague occasion.

| Formerly parked item | Closure | Phase / task | Evidence |
|---|---|---|---|
| E2 durable retry events, rejected "for v1" | **[REJECTED]** permanently — lossy in-memory ring is the design; durable counters would need a retention/privacy regime and would falsely claim continuity after restart | Alternative shipped in E2/E3, Folder 14a | Restart fixture asserts `outcome-unknown`; acceptance 2 |
| E2 `FallBackToHttp` transport switch | **[REJECTED]** permanently — one Rust-proxy transport; a second transport bypasses cookie/origin invariants | Complete `Never`/`ServerDirected`/`Backoff` table in E2, Folder 14a | Table tests, acceptance 2 |
| E6 diagnostics send over a network, gated on consent | **[REJECTED]** permanently — map15 Never-list, free-tier, no backend endpoint exists in this plan | E19 local-only export, Folder 14b | No-egress grep + export fixture, acceptance 4 |
| E6 future metrics egress | **[REJECTED]** permanently — same rationale | E7 local counters only (lengths/counts/codes), Folders 14a/14b | Acceptance 4/8 |
| E7 cache/cost splits "when backend returns them" | **Split-half:** client tri-state `unknown` TO-IMPLEMENT (E7); backend fields BLOCKED E20 (B-CAT) with proposal task practices P13 (16a filed, 16b addendum) | E7 Folders 14a/14b; E20 blocked | Absent-field fixtures render `unknown`, acceptance 8 |
| E8 journal eviction / soft caps, rejected "for v1", revisit-by-note | **[REJECTED]** permanently — frozen journal pin; eviction silently destroys audit/undo records | Hard-fail surfacing in E8+E9/E15, Folder 14a/14b | Acceptance 9 |
| E8 file logging "if ever added" | **[REJECTED]** permanently — no app-operated on-disk retention regime in this plan | E19 user-clicked local export under ring caps, Folder 14b | Acceptance 4/9 |
| E11 in-app reduced-motion toggle absent "in this slice" | **[REJECTED]** permanently — OS setting is the sole authority (u8) | Media-query fallback in E11, Folder 14b | Emulated reduced-motion fixture, acceptance 5 |
| E14 OS notifications "if ever added" | **[REJECTED]** permanently — new capability/plugin surface; u8 badge-first is the shipped signal | E13 badges + E15 banners (distinct signals), Folder 14b | No-Notification-API proof, acceptance 5 |
| E18 recorded-sanitized fixtures gated on V-24…V-27, synthetic-only "until they land" | **TO-IMPLEMENT** E21 in the Folder 11 harness-extension phase after V-24…V-27, re-gated at the 14b integration gate; E18 synthetic set ships in Folder 14b | E18 Folder 14b; E21 Folder 11 extension | Sanitization + planted-secret proof, acceptance 9 |
| Size budgets hand-reviewed "until then" | **TO-IMPLEMENT** sequenced: P6 mechanism in practices Folder 16a (Phase 0), walk extension in the errors PRs that create each home (Folder 14a: `src/runtime/**` + `src-tauri/src/api/**`; Folder 14b: `src/code-mode/**` components) | Practices P6 | Ratchet passes on the walking homes, acceptance 6 |

**Status recount (top-level tasks E1–E21 = 21): 19 to-implement, 1 rejected
(E6, the network-egress feature itself), 1 blocked (E20, §2 B-CAT half with
proposal task P13).** Rejected sub-decisions inside to-implement tasks
(counted separately, not in the 21): durable retry events (E2),
`FallBackToHttp` (E2), journal eviction/soft caps (E8), file logging (E8),
in-app motion toggle (E11), OS notifications (E14), E1 local codes
(rejected under D-LOCAL=B, 2026-12-06) = 7. The E1 local codes are a
rejected sub-decision inside to-implement E1 (not a top-level rejected
task), so the 21-task recount above is unchanged: **19 to-implement,
1 rejected (E6), 1 blocked (E20)**.

## File manifest (fresh creates / fresh replacements in standing homes)

| File | Responsibility | Budget |
|---|---|---|
| `src-tauri/src/api/events.rs` (replace) | `ApiEvent` with typed `Error{code,message,phase,status?,retryAfterMs?}` (no `willRetry` on the wire — X-04); code union + 2 KiB cap constant | ≤300 lines |
| `src-tauri/src/api/error_classify.rs` (create) | Reqwest-kind → code classifier (E1) | ≤300 |
| `src-tauri/src/api/mod.rs` (edit) | Declare `error_classify` module only (one-line edit; counted MODIFY, M-02) | — |
| `src-tauri/src/api/proxy.rs` (replace) | Emits classified errors at connect/status/stream phases; cookie handling order preserved | ≤300 |
| `src/runtime/events.ts` (replace) | TS mirror of E1; `TransportError` carrying code/phase/status/attempt/willRetry; E15 `Banner` type (created here in 14a, renderer 14b); user-text formatter keyed on `code` | ≤300 |
| `src/runtime/retry.ts` (replace) | E2 decision table as data + pure function; exponential backoff + jitter; `Retry-After` cap; cold-start code; cancellable wait (cancellation wins) | ≤300 |
| `src/runtime/diagnostics.ts` (replace) | E3 bounded ring + subscription contract + containment wrapper; sanitization of stored strings; subscriber wiring (E3 runtime contract: `request.ts` notify + app-root subscribe/unsubscribe); E19 pure export serializer (`serializeRingForExport`) | ≤300 |
| `src/runtime/request.ts` (replace) | Attempt → classify → table → ring orchestration; mints `logicalId` once + `attemptId` per attempt; single-notify per attempt; owns the `streamStarted`/`seenChunk` gate (E2/X-11); no-retry-past-first-chunk enforcement | ≤300 |
| `src/code-mode/verification/TransportStrip.tsx` (create; pane-root path — see path-home note below) | E4 diagnostics strip consuming the ring (recovered joins on `logicalId`), including the E19 user-clicked local-export action; rendered inside the verification pane owned by its folder | ≤250 |
| `src/code-mode/conversation/RunActivityLine.tsx` (create; pane-root path — see path-home note below) | E10 derived activity line rendering (derived text + elapsed + stop hint); owns no session state of its own | ≤250 |
| `src/code-mode/shell/BannerStack.tsx` (create) | E15 scoped banner stack — the single `Banner` renderer (X-13; `Banner` type itself created in 14a in `src/runtime/events.ts`, this renderer lands in 14b); mounted by the shell folder, owned here | ≤250 |
| Presentation states (no file created by this folder) | E11 motion hooks (`data-state`), E12 live elapsed, E13 badge precedence are built in the owning folders' named files — conversation `ToolRow`/`Timeline` (data-state hooks), tasks `TaskRow`/`taskStatus` (badge precedence), verification `TraceLedger` (counts) — this spec owns the state definitions (E11–E13) and their acceptance fixtures only (M-09) | defined here, built there |
| Tests (create): Rust classifier unit tests; TS table/ring/export unit tests; scripted fault replay (E18 synthetic, Folder 14b; E21 recorded-sanitized, Folder 11 extension phase) | E1/E2/E3/E5/E18/E19/E21 evidence | hand-authored oracles, never auto-rewritten |

Path-home note (flow-audit F-10 choice — **move under pane roots**): `TransportStrip.tsx` lives at `src/code-mode/verification/TransportStrip.tsx` and `RunActivityLine.tsx` at `src/code-mode/conversation/RunActivityLine.tsx`, counted once here under F14; no other folder remanifests them (coordinator to amend PLAN §6/README roots to match).

Budgets are this spec's own limits for fresh files. Extending the size
ratchet's walk is a sequenced practices-docs task
(`docs/implementation/practices-docs/spec.md` P6): the extension mechanism
lands in Folder 16a (Phase 0), Folder 14a extends the walk to
`src/runtime/**` + `src-tauri/src/api/**` in the PR that creates those
homes, and Folder 14b extends it to the `src/code-mode/**` components in
its PR (errors/keyboard homes cited by name, X-16). Hand review of these
budgets applies only inside a PR until that PR's own walk extension lands
in the same PR — it is not a standing state. Component budgets are the
file-size map's (`.tsx` ≤250 target; >250 is a watch-zone allowance needing
a dated baseline in `scripts/check-file-sizes.mjs` before code lands in
that PR — M-11).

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
  is a recorded decision (complete decision note filed via practices
  Folder 16a, P3), recorded in
  **Phase 0 before implementation starts** — not a silent shape change.
  Variant *count* stays frozen (`status|chunk|end|error`); variant *fields*
  are the recorded additive change. This spec is the sole owner of the
  extension — bridge B-S1/A-08 must be amended to match (X-02, cross-folder
  request), and no other folder may add fields to any variant.
- **Single error taxonomy (X-03):** the E1 lowercase union is the only wire
  taxonomy. Bridge `faults.ts` defines no second set (the d1 uppercase names
  are retired as wire values) and session consumes E1 codes only. Any display
  mapping is fixture-checked against E1, one old name → exactly one E1 code.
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
- The local profile is **dropped by user decision D-LOCAL=B (decided
  2026-12-06, research gap a; backend provides inference,
  account-only)**: the local codes in E1 are rejected/absent with it and
  the P0 local command names are retired by recorded decision — never
  silently. The letters here are PLAN D-LOCAL letters (X-10).

## Acceptance criteria (checkable; folder end)

1. Rust: classifier tests cover connect/timeout/status/stream/cancelled/
   sandbox/capability-denied; 2 KiB cap enforced; `cargo test` + `cargo
   check` pass.
2. TS: retry-table tests cover every E2 row including `Never` on auth/4xx,
   `ServerDirected` capped at 30,000 ms (a 31 s `Retry-After` fixture
   surfaces without waiting), cold-start code, and no-retry after first chunk
   (scripted mid-stream fault); restart fixture (fresh ring instance after a
   pre-first-chunk failure) renders `outcome-unknown` with a fresh attempt
   counter, never a silently continued count (E2 rejection alternative);
   ring tests cover the 512-entry / 256 KiB cap
   (a 513th record evicts the oldest; total stored bytes ≤256 KiB), dedupe by
   `logicalId`+`attemptId`,
   redaction (cookie/header/body/prompt strings absent), CR/LF sanitization,
   and containment (a throwing sink never breaks the request path).
3. Fault replay (E18): pre-status failure retried per table; mid-stream
   failure after ≥1 chunk terminalizes as interrupted-with-partial (E5) with
   no second send; a recovered retry renders in the E4 strip as recovered —
   scripted proof: attempt 1 (id A1) fails Backoff, attempt 2 (id A2, same
   `logicalId`) succeeds, and the strip renders **one** recovered entry
   joining A1+A2 (X-04).
4. No-egress assertion (E6 rejection): extraction/grep proof that ring
   records contain no bodies, prompts, headers, or cookies and that no
   network call (fetch/XHR/beacon/WebSocket) originates from
   `diagnostics.ts` or the E19 export path. E19 export proof: a fixture
   export contains no cookie/header/body/prompt string, its ids are
   hashed-or-truncated (never the raw in-memory values), serialized size
   at the ring cap is ≤256 KiB, and export happens only on the explicit
   TransportStrip click. Subscriber-wiring proof (E3 runtime contract):
   grep shows ≥1 subscriber/notify caller outside `diagnostics.ts`
   (`request.ts` notify + app-root subscribe feeding E4), and no
   subscription remains after unmount — zero callers is a failed task.
5. Presentation checks: running row animates and is static under
   emulated reduced-motion (E11; no in-app toggle exists to override the OS
   setting); derived activity line ticks only while busy and
   names the stop affordance; task/trace badges follow precedence with text
   labels; two simultaneous failures produce two scoped banners (the second
   never erases the first); approval expiry renders the paused state (E17).
   Notification check (E14 rejection): approval-needed and finished signals
   are distinct badge/banner scopes in fixtures, and grep proves no
   Notification API use and no notification permission in the tree sections
   this folder owns.
6. `npm run build` passes; combined-tree gates per delegation playbook
   (per-PR green ≠ merged green). **A green build is not live-verified
   behavior** — live backend fault behavior is explicitly not claimed.
7. Decision note for the E1 additive shape change filed via practices
   Folder 16a in Phase 0, before implementation starts and before merge;
   PR template contract check satisfied.
8. Measurement/text honesty (V-02 — E7/E8/E9/E16 have folder-end checks, not
   just prose): every counter rendered by E4/E10/E13/E15 fixtures carries its
   denominator+population label or is absent (E7); absent backend
   usage/cache/cost fields render `unknown` — never 0, never an estimate
   (E7 client half; E20 B-CAT half tracked via practices P13); retention fixtures prove
   the 512-entry/256 KiB evict-oldest ring and the 2 KiB message cap (E8);
   spreadsheet formula-vs-saved-value and document downgrade fixtures render
   the stated pair/label with cause+remedy at the earliest occasion (E9);
   composer posture fixtures render inert (prerequisite named, satisfying
   control live), blocked (reason shown, model seat + refresh live), and
   ready (E16). A folder-end report omitting any E7/E8/E9/E16 fixture is
   incomplete.
9. Undefer-closure proofs: journal hard-fail fixture surfaces a named
   E9/E15 error with remedy and proves zero records were evicted or
   truncated (E8); no app-written diagnostics log file exists and the only
   file-producing path is the E19 user-clicked export (E6/E8); E21 is
   claimed only with its Folder 11 extension evidence — sanitization gate
   passed, ruleset version stamped per fixture, planted-secret proof from
   the P5-named scanner — or reported as not yet landed with the V-24…V-27
   dependency named (never as synthetic-only by default); E20 is reported
   only as BLOCKED B-CAT with the P13 proposal note ID cited.
