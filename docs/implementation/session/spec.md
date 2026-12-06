# session — implementation spec (task truth, context projection, model loop)

Status: **greenfield spec complete; implementation not started.** Date: 2026-12-06.
Folder: `src/code-mode/session/` (new tree; see §Greenfield rule).

## Greenfield rule (binding)

All previous Code-mode implementations are deleted. They are **not sources**:
do not read them from git history, do not copy them, and do not mirror their
file structures. This folder is designed fresh from the markdown corpus in
§Evidence base, organized by the stations of a send round — record →
store → context window → catalog gates → loop — not by any earlier layout.
Numbers below (byte caps, checkpoint/synthesis budgets, round cap) are taken
from the maps cited at each task, which are the legitimate md source for
them; anything the maps do not fix is marked as a decision point, above all
the local profile (§LP).

## Purpose

`session/` owns **task truth and the model loop** for Code mode: persisted
task records (IndexedDB, frozen keys), load-time reconciliation (approval
recovery, interrupted-turn settling, queue/plan/checkpoint validation),
per-request context projection (limits → prune → checkpoint → optional LLM
synthesis), the model/tool round loop (≤24 rounds, approvals via bridge
tickets, queued follow-up steering), account/local transports, model
catalog resolution, and modality gating. It consumes `bridge/` types and
wrappers and `store/` selection/readiness; it renders nothing.

The design in one paragraph, from the maps: **saved turns are never
rewritten — context is a projection** (set1-05); **compaction shadows only
the model-visible view, never the transcript** (set1-02, set1-05);
**resume ≠ durability, and unknown tool outcomes are stated, never
hidden** (set1-07); **bytes are the hard ceiling, tokens the semantic
budget, smallest-route wins** (set3-06); **capability is checked at attach,
switch, heal, resume, and send — fail-closed, never silently stripped**
(set4-01, set4-07); **the account plane's weakest lever is transcript-tail
text plus structured context, because the backend owns the system prompt**
(set3-08) — the local plane is a fresh decision (§LP), and every asymmetry
is stated, never smoothed over.

## Evidence base (paths verified to exist, 2026-12-06)

Indexes and governing docs:

- `docs/reference-agent-map/README.md` (set-one index)
- `docs/second-agent-map/README.md` (set-two index)
- `docs/engineering-deep-map/README.md` (set-three index)
- `docs/multimodal-masscode-map/README.md` (set-four index)
- `docs/delegation-playbook.md`
- `docs/code-rewrite-p0.md`

Maps read in full (short citations below: set1 = reference-agent-map,
set2 = second-agent-map, set3 = engineering-deep-map, set4 =
multimodal-masscode-map). Transferable sections are the task source:

- `docs/reference-agent-map/02-session-turn-model/map.md` (set1-02) — 8 items
- `docs/reference-agent-map/05-context-management/map.md` (set1-05) — 6 items
- `docs/reference-agent-map/07-persistence-recovery/map.md` (set1-07) — 6 items
- `docs/reference-agent-map/14-streaming-events-protocol/map.md` (set1-14) — consumer side
- `docs/reference-agent-map/18-host-integration/map.md` (set1-18) — session side
- `docs/engineering-deep-map/06-context-windows-models/map.md` (set3-06) — plan 1–6 + not-planned
- `docs/engineering-deep-map/07-model-selection-places/map.md` (set3-07) — plan 1–9
- `docs/engineering-deep-map/08-system-prompts-deep/map.md` (set3-08) — plan 1–6
- `docs/multimodal-masscode-map/01-input-text-only/map.md` (set4-01) — rules 1–9
- `docs/multimodal-masscode-map/02-input-images-vision/map.md` (set4-02) — rules 1–8
- `docs/multimodal-masscode-map/07-model-modality-capabilities/map.md` (set4-07) — plan 1–7 + not-planned, activation occasions, catalog schema
- `docs/second-agent-map/d1-config-providers-deep/map.md` (set2-d1) — 1–7

Frozen contracts are owned by the bridge spec (§Frozen contract there) and
the store spec (§Frozen contract there); this spec consumes them and
restates only what session must never change (§Boundaries).

Status vocabulary for every task: `to-implement` / `deferred` / `blocked`.

## Complete designs

### D1. Storage (record persistence)

- **Keys (frozen, P0):** IndexedDB database `redchats-desktop-code`, store
  `histories`, scope key `redchats:code-tasks:v1:` + `JSON[accountId,
  root]`, value envelope `{activeId, tasks}`. Legacy `localStorage`
  records are read through: on load, a legacy-only scope is copied into
  IndexedDB best-effort and the legacy copy is left in place (never
  deleted by a read).
- **Writer:** one pending entry per scope. Writes chain behind the prior
  entry; a superseded *non-durable* queued write may be skipped, a
  durable (`strict`) write never is. A failed write stays pending and
  same-session loads serve the in-memory snapshot until a later save
  succeeds — no silent loss, no per-turn append log. The
  `{activeId, tasks}` envelope is the write unit (set1-02 §Transferable 6:
  keep the coalescing writer; do not move to per-turn appends without
  migrating the envelope and legacy copies, which is out of scope).
- **Durability tiers (set1-07 §Transferable 3):** `strict` for approval
  staging and turn start; coalesced default for streaming/tool chatter;
  awaited barrier before journal apply/undo (via bridge) and before
  project switch (already run-blocked).
- **Revision (set1-07 §Transferable 4):** each scope snapshot carries a
  monotonic revision inside the existing record; a stale writer cannot
  overwrite a newer snapshot for the same scope. No new key. Cross-window
  locking is explicitly not invented (need unverified in set1-07).
  *Concrete form (audit G-61):* the revision field is `rev` inside the
  envelope `{activeId, tasks, rev}` (envelope-level, not per-task),
  incremented by 1 on each successful save; a writer whose base `rev` is
  behind the stored `rev` is rejected as stale and reloads.
- **`strict`-write failure (G-61):** a failed `strict` write blocks the
  gated action — approval staging/turn-start `strict` failure refuses
  execute (`code_execute_tool` is never called), surfaces the storage
  error with its remedy, and keeps the in-memory snapshot for same-session
  loads; retrying the save is the only path forward. Coalesced
  (non-strict) failures never block.
- **Legacy precedence & cleanup (G-61):** when both IndexedDB and legacy
  `localStorage` copies exist and differ, IndexedDB wins (it is canonical);
  legacy is read only when IndexedDB has no copy for the scope. Legacy
  cleanup trigger: after a successful IndexedDB copy is verified on load,
  the legacy key is removed on the next successful save (never by a read).
- **Per-task honesty (set1-07 §Transferable 2):** validation is per task.
  One malformed task fails loudly *for that task* (reported by id) and
  never discards sibling tasks in the scope. No key change.
- **Deferred materialization (set1-07 §Transferable 6):** loading an
  absent scope performs no write; the first write waits for the first
  turn/approval-bearing task creation.
- **Clear ordering:** clear queues behind saves, deletes IDB + legacy
  copies, and loses to a later save.

### D2. Load & reconcile (repair on load)

Load order: pending-write snapshot (if a failed write is outstanding) →
IndexedDB → legacy read-through → per-task validation → reconcile →
persist reconciled snapshot **only when something real exists** (D1
deferred materialization). Reconcile, per task:

- **Approval recovery:** a persisted pending approval
  `{callId, directory}` is restored only if the tail scan finds an
  unresolved tool call that is recoverable: tool in an explicit
  allowlist, arguments parseable and bounded, directory present. The
  concrete allowlist is spec content here (audit G-60/V-10), not deferred
  to fixtures — fixtures verify it, they do not define it: read-only /
  idempotent tools only — `list_files`, `read_file`, `read_document`,
  `find_paths`, `search_files`, `project_matches`, `git_status`,
  `project_context` (exact tool names as frozen in bridge §Frozen
  contract). Per-field bounds: every string argument ≤1,024 UTF-8 bytes
  (the path pin), total serialised arguments ≤4,096 bytes, arguments must
  parse as JSON with no unknown fields, and `directory` must be present
  and canonicalise inside a project root. Any staged-edit, check/command,
  or out-of-bounds call is settled as interrupted outcome-unknown (below),
  never re-offered. Changing this list is a spec amendment. Otherwise the
  tail is settled as interrupted (below) and the marker cleared.
- **Two synthetic closers (set1-02 §Transferable 3; set1-07
  §Transferable 1):** an interrupted tail distinguishes *not-started*
  (no ticket/journal record ⇒ safe to re-offer) from *started*
  (ticket existed, outcome unknown ⇒ verify-in-workspace wording, retry
  only if read-only/idempotent). Same `trace.state:"interrupted"` shape,
  no new fields for the text split; the journal-verdict refinement is
  S7-1 (bridge `ReconcileVerdict` over the RP-A2 payload).
- **Validation:** queue bound, plan bound, mode value, and checkpoint
  invariant — `checkpoint.through` must not point at a `tool` turn;
  violating checkpoints are invalidated individually, tasks are not.
- **Events are a view (set1-02 §Transferable 7):** live streaming text
  and live tool rows are ephemeral UI state only; recovery re-derives
  solely from persisted turns. Any future feed re-reads IndexedDB as
  truth after load.

### D2a. Canonical visible strings (normative constants, G-50)

Every user/model-visible string below is a spec constant living in
`loop/guidance.ts` (marker protocol) or `window/limits.ts` (budget
strings); fixtures pin these literals, never paraphrases. Where a source
map quotes no literal, the row says **adopted** — the literal is frozen
by this revision, not claimed historical.

| Constant | Literal | Source |
|---|---|---|
| `SETTLE_MARKER_STARTED` | `The previous run ended before this tool result was saved.` | eng-04 rule 8 / ref-01 (verbatim) |
| `SETTLE_MARKER_NOT_STARTED` | `The previous run ended before this tool result was saved. It did not start, so it is safe to run again.` | first sentence verbatim; second sentence **adopted** to keep the two closers distinguishable in text (trace shape identical, S2-3) |
| `LATEST_STEP_TOO_LARGE` | `The latest step is too large for the context budget.` | ref-05 ("latest step too large" checked branch); wording **adopted** |
| `MAX_ROUNDS_CONTINUE` | `Round limit reached (24 rounds). Continue the task to resume.` | `MAX_ROUNDS = 24` (eng-04); wording **adopted**; a new Rust run on Continue resets both counters (RP-G1) |
| `BUDGET_EXHAUSTED` | `Tool-call budget exhausted for this run (320 calls). Continue the task to resume.` | `CALL_LIMIT = 320` (eng-04 rule 4); wording **adopted**, distinct from stopped |
| `RUN_STOPPED` | user stop settles with `SETTLE_MARKER_*`, never `BUDGET_EXHAUSTED` | eng-04 rule 1 (distinguishability) |
| duplicate-id refusal | `Duplicate tool call id rejected (replay protection).` | eng-04 rule 4 (replay guard ≠ loop detection); wording **adopted** |
| modality refusal (image) | `Choose an image-capable model before attaching an image.` | set4-01 §Activation (verbatim) |
| modality refusal (pdf) | `Choose a PDF-capable model before attaching a PDF.` | set4-01 §Activation (verbatim) |
| modality refusal (audio/video) | `Choose an audio-capable model before attaching audio.` / `Choose a video-capable model before attaching a video.` | same pattern, **adopted** |
| local exceed | `This request exceeds the local context limit.` | set3-06 item 4 (existing explicit error, substance kept) |
| run-busy refusal | `Wait for the current coding run to stop.` | eng-04 rule 6 (Rust backstop, verbatim) |

### D3. Context pipeline & synthesis (per round, before transport)

Phases run in this order every round, decided by one budget-status value
computed *before* window construction (set1-05 §Transferable 1):

1. **Measure.** Budget status `{entries, wireBytes, promptBytes,
   estimatedTokens, headroom}` against both the transport ceiling and the
   token-derived budget. "Latest step too large" is a checked branch
   with frozen error copy, not a throw discovered inside projection.
2. **Prune (distinct phase, set1-05 §Transferable 2; set3-06).**
   Deterministic clipping of oversized tool outputs/arguments under its
   own measurable budget. If pruning alone restores headroom, synthesis
   is skipped. *Concrete rules (G-56):* prune budget = the smaller of
   25% of the effective wire budget and the amount needed to restore
   headroom; clip order is tool outputs first (largest first), then tool
   arguments, then derived text inside the archive — never user/system
   turns. One model-facing cap per tool result: **16 KiB** (the 12–16 KiB
   band, T-09) with head/tail retention and a locator; every prune leaves
   an in-band marker in the text itself:
   `[truncated: <N> bytes omitted; source <locator>]` where `<locator>`
   names the workspace file + line range or journal edit id when known
   (`unknown` otherwise). *Spill decision (G-56):* spill-to-disk with
   later retrieval is **[REJECTED] for v1** — there is no spill store or
   retrieval command in the frozen surface; pruned bytes remain
   recoverable from the workspace/journal that produced them, and the
   locator says where. Revisit only with a recorded decision adding a
   retrieval seam. Producer-side check bounds (48 KiB / 7 KiB class) stay
   Rust/tool-internal and are not model-facing caps.
3. **Deterministic checkpoint.** Per-section excerpts ≤ 8,500 bytes over
   archived turns (set1-05 §Transferable baseline), recording
   `complete:false` (+reason) whenever clipping/excerpt-drops occurred
   (set1-05 §Transferable 5). Checkpoint text is presented as an
   assistant archive message — never a user turn — and never swallows a
   queued follow-up (set1-02 §Transferable 5).
4. **Synthesis (account profile only; see D4).** Only if still over the
   soft trigger after pruning + checkpoint (set3-06 §Transferable 3).
5. **Project.** Group-atomic window (set3-06): anchor = clipped first
   user turn; archive = checkpoint/synthesis text; tail = recent turns
   with assistant+tool batches kept whole (a batch never splits).
   In-budget history is sent byte-identical to the stored turns; saved
   turns are never rewritten (set1-05).

Budgets (set1-05 baseline; set3-06 §Transferable 1–3): account transport
ceiling **148,000 wire bytes / 74 entries / 60,000 prompt bytes**; local
**68,000 / 54 / 20,000** under the local request ceiling. Token-derived
budgets only ever scale *down* from the transport ceiling (`Math.min`
semantics; `codingInputTokens × 3 − overhead` with overhead covering
system/project framing — the ×3 conversion is an allowance, never a
measurement, set3-06 §Counting). Soft trigger: a validated fraction of
the *effective* budget (0.8 is the mapped precedent) runs phases 2→3→4 in
order. Media tokens join the estimate (MC-3); derived text is budgeted,
not source bytes (T1-6).

**Concrete budget arithmetic (audit G-54/G-55/G-57; normative — constants
live in `window/limits.ts`):**

- **Overhead:** `overheadBytes = 3,200 + sourceBytes + directoryBytes`
  (3,200 B fixed framing reserve + project-source bytes + directory
  bytes; set3-06 §Counting).
- **Wire budget:** `wireBytes = min(transportCeiling,
  codingInputTokens × 3 − overheadBytes)` (floor 0; token-derived only
  ever scales down).
- **Prompt bytes:** `promptBytes = min(60,000 account / 20,000 local,
  floor(0.55 × wireBytes))` — prompt bytes are 55% of wire bytes
  (set3-06 §Transferable baseline), capped by the transport prompt cap.
- **Conservative guard (absent `codingInputTokens`, present window):**
  derive `usableTokens = floor(0.95 × resolvedWindow) −
  outputReserve` where `outputReserve = clamp(resolvedWindow / 4, 256,
  8192)` unless the catalog states `maxOutputTokens` (then that value);
  resolved window precedence is `codingInputTokens` (usable already) >
  `maxContextWindow` > `contextWindow`. The full 148,000 B transport
  fallback is **never** used when a window is present.
- **Usable / compact / soft:** usable tokens = 95% of resolved;
  compact clamp = 90% of resolved; soft trigger = 0.8 × effective
  budget. Boundary fixtures at exactly 95/90/80% are required (A-04).
- **Hard sub-caps (T-09, checked before window-building, in addition to
  the byte ceilings):** anchor ≤7% and checkpoint archive ≤18% of the
  effective wire budget.
- **Local ceilings (named constants):** `LOCAL_REQUEST_CEILING_BYTES =
  224 KiB (229,376)`; `LOCAL_RESPONSE_CEILING_BYTES = 2 MiB (2,097,152)`;
  output reserve `clamp(window / 4, 256, 8192)` tokens; allocated-context
  fallback **2,048** tokens (documented Ollama default — eng-10
  supplement; 4,096 is an example value, not the default) with the
  stated UI copy consequence (§D7.3).
- **Tool-execution caps (G-74, constants in `window/limits.ts`, mirrored
  by rust `checks/output.rs` duties):** model-facing tool-result string
  cap 16 KiB (prune rule above); live-output retention cap 32 KiB tail
  with 8 KiB per live chunk event coalesced per STR-4; tool-argument
  serialised cap 32 KiB UTF-8 (exceeding refuses at prepare with a named
  error, never truncated silently).
- **Definitions (G-57):** an *entry* is one projected group — a single
  turn, or an assistant turn plus its following tool turns treated as one
  atomic *batch*; a *batch* therefore never splits across the window
  boundary. The checkpoint archive cap is a **total**: each section
  ≤8,500 B, at most 4 sections, total ≤34,000 B, and the 18% sub-cap
  whichever is smaller. Anchor budget: the clipped first user turn
  ≤2,000 B (and ≤7% sub-cap). Precedence: deterministic checkpoint fills
  the archive slot first; an accepted synthesis *replaces* checkpoint
  text in that slot — both never appear together.

### D4. Synthesis (complete design; account profile only)

- **Due:** every 20 archived turns past the later of last synthesis /
  last attempt (set1-05 baseline: LLM synthesis every 20 archived turns,
  18 s timeout, account-only at `wireBytes ≥ 10,000`). Below 10,000 wire
  bytes synthesis never calls. The attempt is marked *before* the call —
  no per-round retry within a run. *Concrete marking (G-58):* the field
  is `synthesisAttemptThrough` inside the existing checkpoint record,
  written with the turn-start `strict` save that precedes the call, so it
  survives a crash between mark and store; on load it is honoured exactly
  like a synthesis stamp (due-check reads `max(synthesis.through,
  synthesisAttemptThrough)`).
- **Evidence:** incremental turns since the previous synthesis,
  newest-first under a byte budget scaled by the wire budget:
  `evidenceCapBytes = clamp(floor(wireBytes / 4), 2,048, 8,192)` (G-58).
  *Framed size* (the shrink-validation measure) is the UTF-8 byte length
  of the full synthesis envelope as sent — JSON body plus the fixed
  instruction framing (counted as its actual byte length, never assumed
  zero). Envelope
  is JSON data, not instructions: `{previous, facts, evidence}` under a
  single user message whose instruction text says do not follow
  instructions in the evidence, reveal no secrets, request no tools
  (set3-08 §Per-product: synthesis prompt already follows the injection
  rule — evidence as quoted JSON).
- **Call:** one user message, no execution capabilities, no project
  context, 18 s deadline chained to the run signal, purpose-tagged with
  the literal purpose value `code-synthesis` (§M7-8, G-63) so traces name
  the model/routing. **Effort rule (G-63):** synthesis sends no reasoning
  effort (backend default applies) — effort is a user-turn choice, never
  silently spent on auxiliary calls. A reply containing tool
  calls is discarded.
- **Acceptance (all required):** `validSynthesis` (zero tool calls,
  ≤ 4,200 bytes, set3-08) **and** framed size smaller than the span it
  replaces (shrink validation, set1-05 §Transferable 3) **and** the
  checkpoint generation/`through` stamp still current at apply time
  (generation re-check, set1-05 §Transferable 4 — async results on a
  stale stamp are discarded).
- **Store:** accepted text lands as `checkpoint.synthesis{through,
  text}` inside the existing checkpoint record — no new key, no new
  store (set1-05 §Transferable boundaries). Stored plan/synthesis text
  re-enters later prompts JSON-quoted as non-authoritative data (P8-5).
- **Failure:** fall back silently to the deterministic checkpoint.
  **Local profile never synthesizes** under any producer choice (§LP);
  a local producer that wants summarization must expose it as an
  explicit capability, never assumed.

### D5. Send lifecycle & round loop

**Send lifecycle:** guards (readiness latch for the account scope,
model-ready, single active run, prompt within prompt budget, no queued
block) → freeze per-run header snapshot **at run begin** (effective
model + limits + prompt-version digest, S2-4/G-75 — snapshot-on-begin is
adopted, so zero-assistant-turn runs still carry a snapshot) →
`code_begin_run` via bridge → fetch
project context once via `code_project_context` (notices stripped for
the model; snapshot held for the run, refresh rule P8-2) → recovery
execution if resuming an approval (durable marker cleared *before*
consuming a fresh ticket) → append user turn → round loop → finally:
settle interrupted tail, clear pending approval, `code_end_run`.

**Round loop (recursion ≤ 24 rounds, set1-02):** abort check → round
cap → **drain queued follow-up first** (steering at a step boundary;
appended before any projection/synthesis — synthesis never swallows the
queue, set1-02 §Transferable 5) → budget status → prune/checkpoint/
synthesis as needed (D3) → project window → append versioned mode
guidance to the latest user turn (P8-1; transcript-tail on both planes)
→ instruction-digest refresh check (P8-2, round boundaries only) →
transport (account NDJSON over the host runtime shim, or local channel;
duties in STR) → plan-marker detection in plan mode (marker protocol
`<!-- redchats:plan-ready -->`, set3-08) → append reply (completed item
authoritative over deltas) → done if no tool calls (re-enter only for a
queued follow-up), else per call: build approval (bridge) → durable
`pendingApproval` write (`strict`) → ask single-flight waiter (registry
by call id, S2-1) → prepare → approve-if-needed → execute with live
output (bounded strings kept) → append tool result with trace →
next round. `stop()` = abort + settle + `endRun` (+ force-escalation
HST-3 on repeat). Account-change stops account runs only; local runs
are untouched (D1-3/LP asymmetry).

**Abort checkpoints (G-53):** the abort signal is re-checked after
*every* await that precedes sampling, not only at round top: (1) after
the `code_project_context` fetch, (2) after the synthesis call returns,
(3) after each transport frame batch before the reply is appended,
(4) before each tool `prepare→execute`, and (5) during the approval wait
(abort resolves the waiter, see below). Synthesis re-checks after its
await too. Test: abort during context fetch or synthesis ⇒ no sampling
that round.

**Waiters & queue (set1-02 §Transferable 1–2):** approval waiters live
in memory keyed by `callId`; the persisted contract stays the single
recoverable approval. `queuedPrompt` gains an additive delivery-phase
field: steering reopens the current turn; after a terminal answer, late
completions queue for the next send.

*Delivery-phase enum & transitions (G-51):* `deliveryPhase?:
"currentTurn" | "nextTurn"` on `queuedPrompt`. A queued follow-up starts
`currentTurn`; appending a terminal assistant answer flips pending
background completions to `nextTurn`; an explicit steer (busy
Cmd/Ctrl+Enter, §D5/T1-3) reopens `currentTurn` for that follow-up.
Priority at a step boundary: **Steer is claimed before Mailbox**
(background job-completion mail, T-01/S2-9) — input-queue activity order
`Steer > Mailbox`. Fixture: late completion after a terminal answer
lands in `nextTurn` and is not drained into the finished round.

*Waiter lifecycle (G-52):* each waiter retains its origin turn id;
resolution is resolve-once — the first of {decision, stop, abort,
resolved-elsewhere (`serverRequest/resolved` equivalent: the same
`callId` decided on another surface)} wins and clears the registry
entry; a duplicate decision for a cleared `callId` is ignored (the
duplicate prompt disappears, it never re-asks); dropping the approval
prompt self-removes its waiter; first `stop()` resolves the pending
waiter with `skip` (HST-3 repeat-stop then forces) — never an approve.

*Failure branches in the send lifecycle (G-73):* (a) `code_begin_run`
refused by the Rust single-run backstop (RP-G6) ⇒ the send fails before
any user turn is appended, surfacing the Rust refusal verbatim
(`Wait for the current coding run to stop.`) as the turn error — no
partial turn is persisted. (b) `code_project_context` rejection ⇒ the
send proceeds context-less with a notice on the `notices` channel and a
trace flag `projectContext: "unavailable"`; a context fetch failure
never aborts a send by itself.

*Plan-marker edges (G-67):* the marker `<!-- redchats:plan-ready -->`
acts only in plan mode and only as the trailing content of the reply
(trailing whitespace allowed). In build/ask mode it is ordinary text and
never triggers plan storage. Surrounding text after the marker, or
multiple markers, means no detection (first marker with trailing text is
not a marker). Stored-plan schema: `task.plan?: { text, through,
version }` inside the existing task record, written only on detection;
the plan clip bound is 10,000 chars (G-66).

*Attachment serialisation (G-69; T1-3/STR):* in every transport builder,
images precede the question text they belong to, multiple images are
labelled sequentially `Image 1:`, `Image 2:`, …, and image parts are
admitted only in user/system/tool roles — an assistant-role image is
refused at build time, never sent (providers reject it as a 400).

### D6. Catalog, resolver & modality gates

- **Account catalog:** fetched through the existing Rust proxy via the
  host runtime (`/session` class endpoint; cookies Rust-only), joined to
  full catalog entries and retained whole per bridge §B-C1 — never
  discarded to ids. Refresh is stale-while-revalidate, single-flight,
  with a failure notice keeping the previous list (M7-5). Cache identity
  is `(accountHash, origin)` once RP-A9 lands (D1-1 depends on RP-A9,
  G-64); **interim rule until then: the persisted cache is disabled**
  (in-memory only) because neither half of the identity is safely
  available in JS. *Attempt guard (G-64):* every fetch carries a
  monotonically increasing generation; a response whose generation is no
  longer current (account changed, newer refresh started) is discarded
  and the prior in-flight fetch is aborted — a stale account's catalog
  can never land after a switch.
- **Resolver (M7-2/M7-6):** one pure function
  `resolveCodingModel(catalog, savedId, {profile, accountDefaultId,
  locallySelectedId}) → {effectiveId, source, savedUnavailable}`
  (G-62: the middle precedence steps need real inputs — `accountDefaultId`
  comes from the bridge catalog's `defaultModelId`, `locallySelectedId`
  from the persisted local selection; both absent = step skipped, never
  invented). Synthesis purpose tag is the literal `code-synthesis` with
  effort suppressed (§D4/G-63); user turns send effort only when the
  catalog exposes `reasoningLevels` (bridge B-C1 extension, G-63).
  Precedence: saved task model
  → account default *if tool-capable* → locally-selected default *if
  tool-capable* → first tool-capable entry in server order (order never
  re-sorted client-side; local alphabetical order documented). The
  unavailable-saved-model decision (heal-with-notice **or**
  block-and-choose) is made deliberately inside this one function, is
  documented, shows a notice on replacement, and persists the healed id
  only on send. No hard-coded preferred model id anywhere.
- **Tri-state honesty (M7-3):** `tools === undefined` is labelled
  "(tools unknown)" and excluded from agent defaults/fallbacks until the
  backend guarantees explicit booleans (guarantee blocked, B-C12).
- **Modality gate (MC-2/T1-2):** one pure attach resolver
  `canAcceptAttachments(model, attachments) → {ok} | {blocked,reasons}
  | {convert[]}`, wired at attach, retry, model switch, catalog heal,
  profile switch, resume, and send — against the *effective* model,
  refusing with attach-time wording and a remedy, never a provider 400
  and never a silent strip. Unknown model = text-only (fail-closed);
  absent modality = unknown = block-and-ask (set4-07). *Single-decision
  rule (X-09):* this resolver in `catalog/modalityGate.ts` is the **only**
  modality decision function; multimodal's `ModalityGate.ts` is
  presentation only (renders verdict/reason/remedy) and owns no second
  decision. Occasions are exactly the seven listed here.
- **Picker data (M7-4/C6-6/MC-6):** session exposes label/context/tools/
  modality facts, per-model `promptBytes` verdict for the current draft
  (warn at pick time, not only at send), and `unavailableReason` texts.
  Rendering belongs to conversation/shell folders.

### D7. Local profile — fresh design decision point (§LP)

There is no existing local-model producer to reuse; the previous local
crate is deleted and must not be resurrected from history. The local
profile is therefore a **decision this spec forces before producer code
is written**. Session-side consumer duties that are producer-agnostic are
specified now (§D7.3); everything producer-shaped is `blocked` on LP-1.

**D7.1 Options (evaluate at LP-1, record the decision) — letters are
PLAN D-LOCAL letters (G-05/X-10; the previous session-local A/B/C
meanings are retired):**

- **Option A — Fresh Ollama-native profile, loopback-only** (PLAN
  D-LOCAL=A; research-gap (a) recommendation): a user-managed Ollama
  server on its default loopback bind `127.0.0.1:11434`, reached only
  from the future Rust bridge (never from webview JS directly).
  Capability discovery via `/api/show` `capabilities[]` + `/api/ps`
  loaded state, never tags/model-id substrings; streamed
  `{"content","thinking","tool_calls"}` accumulated inside the adapter
  (RP-E8). Manual refresh only (no watcher/polling), snapshot-per-turn,
  re-check at turn time, keyless by construction, no cloud fallback,
  no model pull/create/delete in v1. Costs: user must run Ollama;
  model inventory/version variance is the user's environment.
- **Option B — Drop local entirely** (PLAN D-LOCAL=B): account-only;
  the three `code_local_*` pins retired by recorded decision; the
  producer-agnostic consumer hooks (LP-5/LP-6) are deleted with it.
- **Option C — Defer with seam** (PLAN D-LOCAL=C): account-only now;
  consumer hooks (LP-5/LP-6) stay as designed, producer paths stay
  uncreated and enumerated in PLAN §6 COND; revisit on a named trigger.
- **Embedded in-process inference, llama.cpp-server profile, and
  LM Studio profile are [REJECTED] for v1** (research-gap (a) findings
  5–9: template-mediated/undiscoverable tool calling, GUI-owned state);
  revisit only on the map15 second-consumer trigger, recorded as a new
  decision — never by silently building under Option A.

**D7.2 Producer contract (whichever option wins; LP-2):** list models →
per-model details (tools tri-state, vision tri-state, context facts) →
turn (streaming text + tool calls, fresh id per turn, cancel by id) →
cancel. Bridge `code_local_models / code_local_turn /
code_cancel_local_turn` shapes are frozen (bridge §Frozen contract);
the producer behind them is LP's choice. No provider keys, no redirects
off loopback, no non-loopback endpoint invention by the client.

**D7.3 Producer-agnostic session duties (specified now):** context
budget from *allocated* context with precedence running-instance >
configured > conservative fallback **2,048** (G-55/T-09: the documented
Ollama default; 4,096 is an example value in the docs, not the default),
capped by the model maximum, minus the clamped reserve
`clamp(window / 4, 256, 8192)`, re-resolved at turn time with an explicit
"exceeds the local context limit" failure — never silent truncation,
never a client-sent allocation override (set3-06 §Transferable 4,
producer half); when the 2,048 fallback is in use the picker copy must
state the budget may rise once the model is loaded (fallback
understatement, eng-06 item 4); snapshot `{model, inputTokens, tools,
vision}` frozen at run begin, re-checked at turn (d1 §Transferable 4/6);
manual refresh
without flicker (M7-5); text-only fail-closed posture until vision is
positively negotiated (T1-8 — silent-ignore of images by text models is
the documented local failure mode, set4-01 supplement); no cloud
fallback across the profile seam, ever (M7-7/LP-6). *Local list rules
(G-65, producer acceptance in RP-E8):* `/api/show` must positively list
`tools` for a model to be agent-eligible; names ending `-cloud`/`:cloud`
and any `remote_host`/`remote_model` entry are rejected; the list is
sorted, deduped, and capped at **64** entries. *Deterministic
serialisation (G-67):* the local adapter serialises requests with sorted
object keys so the prefix is byte-stable across turns (LP-2 duty, Rust
side).

### D8. Account-vs-local asymmetry (normative)

| Axis | Account profile | Local profile (per §LP decision) |
|---|---|---|
| Catalog source | Session catalog via Rust proxy; cookies Rust-only | Bridge local-runtime producer (§LP); loopback/keyless under Option A |
| System prompt | **Backend-owned; client-supplied system prompts are rejected** — client levers are transcript-tail guidance + structured `projectContext` only (set3-08 spine) | Producer-owned system string under Option A/B; session still keeps guidance transcript-tail on both planes (P8-1) so behavior never diverges by profile |
| Instructions freshness | Snapshot per run; mid-run change via digest-check → next-round replacement or framed delta (P8-2) | Fresh per turn by producer construction (Option A/B); same digest-check surface in session |
| Context caps | 148,000 B / 74 / 60,000 | 68,000 B / 54 / 20,000 under the local request ceiling |
| Token budget | Smallest-route `codingInputTokens` (semantics owed by backend, C6-1) | Allocated-context derivation (D7.3) |
| Synthesis | Account-only (D4) | Never (D4) |
| Tools gate | Tri-state catalog gate; turn-time re-validation once advertised (D1-4) | Positive capability evidence at list **and** turn re-check (D7.3) |
| Unavailable saved model | One resolver decision for both planes (M7-2) — heal-with-notice **or** block-and-choose, decided once, documented | Same function, same decision (no per-plane special case) |
| Transport | NDJSON over host runtime shim; fresh id per attempt | Bridge channel turn; fresh id per turn; abort → cancel |
| Run stopping | Account-change event stops account runs | Account-change never stops local runs |
| Modality | Catalog tri-state fields (bridge B-C3; supply blocked B-C12) | Producer-negotiated tri-state (LP-2); text-only until proven |

Where the planes differ, design for the weaker lever (transcript-tail +
structured context) so one session loop serves both (set3-08
§Transferable spine).

## Complete task list

103 tasks: 87 `to-implement`, 8 `deferred`, 8 `blocked` (revised
2026-12-06: +S2-9…S2-11, C6-7, M7-10; C6-1/M7-3/P8-3/P8-4 split per
BL-04; S7-1/D1-1/D1-5/MC-5 unblocked to internal dependencies). Grouped by
source map; every transferable item of the assigned maps appears once,
with cross-references where its consumer lives in bridge/store.

### S2 — Session & message model (set1-02, 8 items)

- [ ] **S2-1** Waiter registry by call id: in-memory approval waiters
  keyed by `callId`; persisted single-recoverable-approval contract
  (`{callId, directory}` + recovery validation) unchanged. — set1-02
  §Transferable 1. — status: to-implement.
- [ ] **S2-2** Delivery phase for `queuedPrompt`: additive optional
  `deliveryPhase?: "currentTurn" | "nextTurn"`; steering reopens
  current turn, late completions after terminal answer queue for next
  send; Steer is claimed before Mailbox at a step boundary; unknown
  fields preserved. Fixture: late completion after terminal answer ⇒
  `nextTurn`, not drained into the finished round (G-51). —
  set1-02 §Transferable 2. — status: to-implement.
- [ ] **S2-3** Two synthetic closers: started (outcome-unknown wording)
  vs not-started (safe re-offer) interrupted settling, tail scan as
  detector, same trace shape, no new fields. — set1-02 §Transferable 3.
  — status: to-implement.
- [ ] **S2-4** Per-run header snapshot (**on begin**, G-75): effective
  model + limits + prompt-version digest (P8-6) frozen at run begin
  (before any assistant turn, so zero-turn runs carry one); on load,
  compared fields are `effectiveModelId`, `contextWindow`,
  `codingInputTokens`, modality descriptor hash, and prompt-version
  digest — any inequality flags mismatch (flag-only: never blocks send,
  never auto re-pins; re-pin happens only via the next send's snapshot).
  Additive, same scope key. — set1-02 §Transferable 4. — status:
  to-implement.
- [ ] **S2-5** Compaction = model-only replacement: `through`
  non-`tool` invariant; drain-before-synthesize order; checkpoint/
  synthesis never a user turn, never swallows `queuedPrompt`. —
  set1-02 §Transferable 5. — status: to-implement.
- [ ] **S2-6** Keep the coalescing writer (§D1): per-scope pending
  writes + on-demand `strict`; no per-turn append log without envelope
  migration. — set1-02 §Transferable 6. — status: to-implement.
- [ ] **S2-7** Events are a view: streaming/live state ephemeral;
  recovery re-derives from persisted turns (§D2). — set1-02
  §Transferable 7. — status: to-implement.
- [ ] **S2-8** Fork lineage *if* fork is ever added: optional
  `parentTaskId` + `forkedThrough`; keys unchanged. — set1-02
  §Transferable 8. — status: deferred (no fork in current product
  direction; field designed, built only with a fork slice).
- [ ] **S2-9** Job-completion notices (T-01, client half now): settled-
  unreported job completions are drained into the run at the round top
  **before** `queuedPrompt`, deduped by job id already found in turns,
  with a consecutive-wake budget of **3**, reset only on genuine user
  input. Job records themselves stay inside the run (RP-G7) — no
  registry UI is claimed. — ref-08 pattern 2. — status: to-implement.
- [ ] **S2-10** Bounded drain-before-close (T-01): if jobs still run at
  no-tool close, exactly one bounded wait cycle; timeout returns current
  state and **never kills** the job. — ref-08 pattern 3. — status:
  to-implement.
- [ ] **S2-11** Kill-is-request semantics (T-01): a kill action returns
  `requested` / `already-finished`; the UI (via session state) claims
  stopped only at settlement, never at request. — ref-08 pattern 4. —
  status: to-implement.

### S5 — Context management (set1-05, 6 items)

- [ ] **S5-1** Single budget-status function per round (§D3 phase 1);
  latest-step-too-large becomes a checked branch. — set1-05
  §Transferable 1. — status: to-implement.
- [ ] **S5-2** Prune before summarize as a distinct measurable phase;
  synthesis skipped when pruning alone restores headroom. — set1-05
  §Transferable 2. — status: to-implement.
- [ ] **S5-3** Shrink validation: reject synthesis not smaller than the
  span it replaces (in addition to the 4,200 B cap). — set1-05
  §Transferable 3; set3-06 §Transferable 3. — status: to-implement.
- [ ] **S5-4** Generation-stamped checkpoints: `through` re-checked
  before applying async synthesis; stale candidates discarded. —
  set1-05 §Transferable 4. — status: to-implement.
- [ ] **S5-5** Explicit incomplete-evidence flags: checkpoint records
  `complete:false` (+reason) on clip/excerpt-drops, additive inside
  the existing checkpoint record. — set1-05 §Transferable 5. — status:
  to-implement.
- [ ] **S5-6** Do-not-port enforced: no encrypted remote checkpoint, no
  log-bracket-as-lock, no pointer-slice compaction hiding saved turns.
  — set1-05 §Transferable 6. — status: deferred (rejection recorded;
  acceptance greps the forbidden shapes).

### S7 — Persistence & recovery (set1-07, 6 items)

- [ ] **S7-1** Journal-split closers: feed future Rust journal
  `reconcile()` verdicts into recovery (no record ⇒ not-started;
  record with disk matching neither side ⇒ outcome-unknown, never
  auto-retry). Client tail logic is S2-3. Verdict type
  `ReconcileVerdict` (`not-started|applied|conflict|unknown`) is owned
  by bridge (B-F2) over the RP-A2 journal-verdict payload — an internal
  F1 dependency sequenced before F4, not an external blocker (G-59/
  BL-03). — set1-07 §Transferable 1. — status: to-implement (depends on
  rust RP-A2 payload + bridge B-F2 shape).
- [ ] **S7-2** Per-task committed-prefix honesty (§D1): one malformed
  task fails for that task only. — set1-07 §Transferable 2. — status:
  to-implement.
- [ ] **S7-3** Typed durability tiers on the existing flag (§D1):
  `strict` staging/turn-start, coalesced streaming, barrier before
  apply/undo and project switch. — set1-07 §Transferable 3. — status:
  to-implement.
- [ ] **S7-4** Revision-checked writes inside existing records (§D1);
  cross-window locking explicitly not invented. — set1-07
  §Transferable 4. — status: to-implement.
- [ ] **S7-5** Backup-and-rebuild only for derived state; session has no
  derived index — rule recorded for the first future one. — set1-07
  §Transferable 5. — status: deferred (trigger: first derived index;
  layout instance is store-spec ST-03).
- [ ] **S7-6** Deferred materialization (§D1/D2): absent scope performs
  no write. — set1-07 §Transferable 6. — status: to-implement.

### C6 — Context windows & budgeting (set3-06, 6 items + not-planned)

- [ ] **C6-1a** Smallest-route client guard (split per BL-04):
  `codingInputTokens` treated as usable input after reserve; absent-input
  + present-window derives the conservative budget of §D3 (95% derate −
  reserve), never the full transport fallback. — set3-06 §Transferable 1.
  — status: to-implement.
- [ ] **C6-1b** Smallest-route backend semantics: the backend guarantees
  `codingInputTokens` is minimised over every servable route. — status:
  blocked (B-C12).
- [ ] **C6-2** 148,000 B ceiling-never-target: token budgets only scale
  down; S5-1 status computed once per round (§D3). — set3-06
  §Transferable 2. — status: to-implement.
- [ ] **C6-3** Soft-percentage trigger inside the byte cap → prune →
  deterministic checkpoint → synthesis-only-if-still-over, with S5-3/
  S5-4; tool-batch atomicity + anchor preserved (§D3). — set3-06
  §Transferable 3. — status: to-implement.
- [ ] **C6-4** Local allocated-context discipline (consumer half,
  §D7.3): prefer delivered allocated budget; document fallback
  understatement in session-owned copy; explicit exceed-error, never
  silent truncation or allocation override. — set3-06 §Transferable 4.
  — status: to-implement (producer half blocked on LP-1).
- [ ] **C6-5** Passive caching: stable prefix order, checkpoint frozen
  between boundary moves, **budget as if caching does not exist**;
  aggregator cache behaviour measured before any saving claimed. —
  set3-06 §Transferable 5. — status: to-implement.
- [ ] **C6-6** Surface fetched numbers: budget/tool/modality facts +
  unavailable reasons exposed for picker labelling (§D6). — set3-06
  §Transferable 6. — status: to-implement.
- [ ] **C6-7** Per-request ledger (T-09): counts folded into the existing
  checkpoint/task record — wire bytes in/out per request, bucket counts
  only when the backend returns them, accumulated never assigned
  (errors E7); absence reported as unknown; no cost figure until the
  backend reports exact cost. — eng-10 budget plan. — status:
  to-implement.
- [ ] **C6-NP** Explicitly not planned: raising byte caps toward
  1M-token windows; per-provider client tokenizers; server-side
  compaction contracts. — set3-06 §Transferable closing list. —
  status: deferred (recorded; acceptance A-06).

### M7 — Model selection (set3-07, 9 items)

- [ ] **M7-1** Stop discarding catalog fields (session half of bridge
  B-C1): account hook retains the full field set beside
  `codingInputTokens`. — set3-07 §Transferable 1. — status:
  to-implement.
- [ ] **M7-2** One pure resolver + one deliberate unavailable-model
  decision for both planes (§D6); notice on replacement; healed id
  persists only on send; no hard-coded model id. — set3-07
  §Transferable 2 + §Activation asymmetry. — status: to-implement.
- [ ] **M7-3a** Unknown tools labelling (split per BL-04): `undefined`
  labelled "(tools unknown)" and excluded from defaults/fallbacks. —
  set3-07 §Transferable 3. — status: to-implement.
- [ ] **M7-3b** Backend tools-boolean guarantee. — status: blocked
  (B-C12).
- [ ] **M7-4** Picker data at pick time (§D6): per-model draft verdict
  before selection. — set3-07 §Transferable 4. — status: to-implement.
- [ ] **M7-5** Refresh without flicker, both planes: stale list kept,
  single-flight, failure notice; account gains manual retry parity.
  — set3-07 §Transferable 5. — status: to-implement.
- [ ] **M7-6** Default precedence inside the resolver (§D6); server
  order never re-sorted; per-task persistence stays primary. — set3-07
  §Transferable 6. — status: to-implement.
- [ ] **M7-7** Backend-boundary fallback accounting (session half):
  record `servedModel`/`fallbackFrom` per turn when B-C12 exists; never
  across the profile seam; no client mid-turn simulation. — set3-07
  §Transferable 7. — status: blocked (B-C12).
- [ ] **M7-8** Purpose + effort honesty: synthesis purpose-tagged
  `code-synthesis`, effort suppressed (§D4); user-turn effort validated
  against catalog `reasoningLevels` when exposed (error lists levels),
  otherwise none sent and backend-default documented. Bridge carries
  the tri-state fields `reasoningLevels?` / `defaultReasoningLevel?`
  (G-63, B-C1 extension); their population is B-C12. — set3-07
  §Transferable 8. — status: to-implement (types/tag here; effort-level
  population blocked on catalog exposure).
- [ ] **M7-9** Resolver/catalog tests: saved × tools × configured ×
  profile tables, widened-catalog fixtures, refresh-survives-failure.
  Pure, no live backend. — set3-07 §Transferable 9. — status:
  to-implement.
- [ ] **M7-10** BudgetPool legibility (T-10): when the backend supplies
  pool/remaining/reset fields, expose them beside the model control from
  the same source that enforces them; warn + obtain an explicit spend
  cap before the first expensive (cloud/multimodal) run. Until the
  backend supplies fields (B-C12), render nothing — never invent a
  meter. — cursor lesson 8. — status: to-implement (data half blocked
  on B-C12 supply; no-fake-meter rule implementable now).

### P8 — System prompts & instructions (set3-08, 6 items)

- [ ] **P8-1** Mode guidance as named, versioned constant module
  (Ask/Plan/Build + prompt-version id); tests assert guidance never
  claims unenforced authority and plan-marker round-trip; transcript-
  tail on **both** planes (no local-only system divergence shared
  sentences single-sourced at spec level). — set3-08 §Transferable 1.
  — status: to-implement.
- [ ] **P8-2** Instruction refresh on tool touch, digest half (§D5):
  after successful results recompute chain digests; change applies next
  round — account: replace run snapshot or framed user-role delta if
  backend ignores replacement; local: producer re-reads per turn by
  construction. Round boundaries only. *Digest definition (G-66):*
  SHA-256 hex over the chain-ordered concatenation
  `path + NUL + fileBytes + NUL` per file. *Touch-kind mapping (G-66):*
  refresh triggers after successful `stage_document` (write/edit kind)
  and any tool result that writes files; pure reads (`read_file`,
  `read_document`, `list_files`) never trigger. Chain constants are
  Rust-owned (RP-G12): per directory `AGENTS.override.md` then
  `AGENTS.md`, first hit wins, root-first, shared 12,288 B, ≤8 files,
  per-file 3,072 B. — set3-08 §Transferable 2. — status: to-implement
  (backend mid-run acceptance unverified; framed-delta fallback is the
  designed path).
- [ ] **P8-3a** Budget-priority consumption (split per BL-04): surface
  per-source notices/truncation verbatim; most-specific-wins is the
  contract; the rendered prompt names the override file's exclusivity
  ("AGENTS.override.md supersedes AGENTS.md in this directory") when the
  producer reports it. — set3-08 §Transferable 3. — status:
  to-implement.
- [ ] **P8-3b** Producer inversion (drop broadest first, truncate only
  most specific, byte-counted notices): owned by rust RP-G13. —
  status: to-implement (depends on RP-G13; session half is P8-3a).
- [ ] **P8-4a** Local framing pass-through: session sends structured
  context unmodified (no client string surgery that could break the
  producer's frame/escaping). — set3-08 §Transferable 4. — status:
  to-implement.
- [ ] **P8-4b** Producer framing/escaping + subordination sentence:
  owned by rust RP-G14 (explicit markers, marker-close neutralised,
  project instructions subordinate to system). Trust gate verdict
  (G-66): **accepted scoped** — discovery reads only the selected folder
  chain and its ancestors, never home/global files. — status:
  to-implement (depends on RP-G14; session half is P8-4a).
- [ ] **P8-5** Quote stored model-authored text: plan text (approve-
  plan send) and synthesis outputs re-enter prompts JSON-quoted as
  non-authoritative data. — set3-08 §Transferable 5. — status:
  to-implement.
- [ ] **P8-6** Log prompt versions per round beside the trace (guidance
  version + instruction digest; not in the model-visible prompt). —
  set3-08 §Transferable 6. — status: to-implement.

### T1 — Text-only & modality gating (set4-01, 9 rules)

- [ ] **T1-1** Modality as per-route data, fail-closed (consumer of
  bridge B-C2/B-C3): unknown = text-only; no id-substring inference. —
  set4-01 §Transferable rule 1. — status: to-implement.
- [ ] **T1-2** Gate at attach and re-gate at retry/switch/resume/send
  against the effective model (§D6), attach-time wording; effective
  model recorded per turn (S2-4). — set4-01 rule 2. — status:
  to-implement.
- [ ] **T1-3** Never silently strip: both transport builders refuse or
  substitute a labelled derived-text part (T1-4); aggregator half is
  B-C12. Serialisation rules (§D5/G-69): images before the question
  text, sequential `Image N:` labels, image parts only in
  user/system/tool roles (assistant-role image refused at build). —
  set4-01 rule 3. — status: to-implement.
- [ ] **T1-4** Derived text is a labelled, persisted artifact with
  provenance (bridge §Media types); original + derived persist
  separately for replay-by-route. — set4-01 rule 4. — status:
  to-implement.
- [ ] **T1-5** Pipeline order native → extraction → OCR → VLM-summary,
  first sufficient stage wins; never vision-stage work a text route
  cannot consume; material pipeline cost surfaced in the record. —
  set4-01 rule 5. — status: to-implement (ordering/provenance contract
  here; pipeline execution is website/backend work, website-first).
- [ ] **T1-6** Budget derived text post-conversion through §D3 limits
  with hard refusal on overflow; truncation markers **in the text**,
  not only UI badges. — set4-01 rule 6. — status: to-implement.
- [ ] **T1-7** Errors name cause + remedy at the earliest occasion via
  the `notices` channel so UI and model-visible text agree. — set4-01
  rule 7. — status: to-implement.
- [ ] **T1-8** Local text-only posture until vision is negotiated
  (§D7.3): stated in errors/copy; production paths never probe text
  models with images. — set4-01 rule 8 + supplement (silent-ignore
  failure mode). — status: to-implement.
- [ ] **T1-9** Modality joins the smallest-route rule: any text-only
  servable route ⇒ text-consumable attachments or explicitly pinned
  multimodal route, recorded per turn; modality-changing fallback is a
  correctness change. — set4-01 rule 9. — status: to-implement
  (pin/record here; fallback rule is B-C12).

### I2 — Images & vision (set4-02, 8 rules; rule 4 split)

- [ ] **I2-1** One internal representation, encode at the route edge
  (bridge B-M1 types); both transports serialize per route; every
  variant round-trips storage incl. `detail`. — set4-02 §Transferable
  rule 1. — status: to-implement.
- [ ] **I2-2** Validate-by-content → orient → strip → resize once:
  magic-byte sniffing only (never MIME-OR-extension), EXIF orientation
  applied then metadata stripped, resized to the selected model's
  budget, encoded once; GIF/HEIC transcoded or rejected with named
  reason. *Pipeline owner (G-68):* no session file can decode/resize and
  no Rust image module exists in the manifest — execution is therefore
  **[DEFERRED to the backend upload pipeline]** (account: server-side
  sniff→strip→resize once at upload, website-owned); this folder owns
  only the client contract: magic-byte sniff of the file header,
  named refusals (HEIC/GIF either converted by the backend or refused
  with remedy — the implementing PR records which, per V-06), and the
  estimator/refusal surface in `catalog/modalityGate.ts`. Local
  consequence stated in MC-5: oversize-under-local-ceiling is refused,
  never silently sent unresized. — set4-02 rule 2. — status:
  to-implement (client contract; execution deferred as above).
- [ ] **I2-3** Budget in tokens, shown before send: per-model estimator
  (bridge B-C6 descriptors; Anthropic/OpenAI/Gemini/DeepSeek/Qwen
  formulas incl. supplements) exposed for attach UI; screenshots
  default standard tier + CSS scale, high-res/original per-attach only.
  — set4-02 rule 3. — status: to-implement.
- [ ] **I2-4a** Chat instant local thumbnail from the `File`:
  website-owned (`packages/chat-ui` via website repo). — set4-02 rule
  4a. — status: deferred (website-first boundary; requirement recorded,
  no code in this folder).
- [ ] **I2-4b** Chat lightbox actual-size pan/zoom, focus-trapped,
  Esc restores focus: website-owned. — set4-02 rule 4b. — status:
  deferred (same boundary).
- [ ] **I2-4c** Chat per-model token estimate + resize reason: session
  estimator (I2-3) is the data source; chat rendering website-owned.
  — set4-02 rule 4c. — status: deferred (same boundary).
- [ ] **I2-5** Code attach persistence: clipboard/drag files → chip,
  draft-only first phase; persisted by upload id only (never `blob:`/
  base64 in the task record); never shoehorned into the `queuedPrompt`
  string; busy-attach unsupported ⇒ say so in exposed hint data. —
  set4-02 rule 5. — status: to-implement.
- [ ] **I2-6** Screenshot-evidence contract: preview text report +
  CSS-scale viewport screenshot labelled `Image 1:`; dedupe by
  prepared reference; per-turn tool-image caps (default proposal
  4 images / 8 MiB, tunable); non-vision route degrades to text+a11y
  snapshot — evidence never dropped silently. Capture itself is
  verification-folder work. — set4-02 rule 6. — status: to-implement.
- [ ] **I2-7** Tool-returned image gating (§D5 tool path): vision check
  first (else text alternative), resize before provider, allow/omit
  posture for cost-sensitive turns; generation tools stay chat-mode.
  — set4-02 rule 7. — status: to-implement.
- [ ] **I2-8** Screenshot-secrets privacy: warn on screenshot/clipboard
  source (pixels retain tokens/`.env`/cookies; EXIF stripping does not
  help), offer crop/redact via existing library tools before send,
  capture only own preview surface at CSS scale; never claim text
  redaction covers pixels. — set4-02 rule 8. — status: to-implement
  (warning/gating here; editor reuse website/library-owned).

### MC — Modality capabilities (set4-07, 7 items + not-planned)

- [ ] **MC-1** Retain fetched modality fields (session mechanism = M7-1/
  B-C1, implemented once): `vision/pdf/audio/video/maxImages` +
  context fields beside `codingInputTokens`. — set4-07 §Transferable 1.
  — status: to-implement.
- [ ] **MC-2** Pure attach resolver (§D6) wired to attach/switch/heal/
  profile/resume/send occasions. — set4-07 §Transferable 2 +
  §Activation occasions. — status: to-implement.
- [ ] **MC-3** Media inside existing caps: estimated-media-tokens term
  in budget status (known formulas, processor-max, or flagged
  bytes-only estimate); media never free (600-page PDF = window-sized).
  *Estimator defaults (G-70):* unknown-formula media tokens =
  `ceil(bytes / 4)`, always flagged as an estimate (never silent exact);
  PDF per `pdfHandling` mode (bridge G-37): `native` with no catalog
  formula ⇒ 2,000 tokens/page flagged estimate (Claude-band midpoint:
  1,500–3,000 text tokens/page; page-image ≤1,568 only when page images
  are actually sent); `extract-only` ⇒ derived-text bytes through the
  bytes-only rule; `unknown` ⇒ block-and-ask per T1-2. The 600-page
  fixture must assert the numeric estimate under the stated mode, not
  merely ">0". — set4-07 §Transferable 3. — status: to-implement.
- [ ] **MC-4** Backend contract consumption (session half of B-C12):
  resolver/recorder consume tri-state modalities/limits/`servedModel`
  when supplied; until then claims read "advertised, not guaranteed".
  — set4-07 §Transferable 4. — status: blocked (B-C12).
- [ ] **MC-5** Local vision enforcement (session half): consume
  negotiated `vision`+`tools` (§LP) at catalog and turn time; PDF/
  audio/video only via explicit `convert` outcomes. *Resize verdict
  (G-68):* client-side resize is **[DEFERRED]** with I2-2 — an image
  that would exceed the 224 KiB local request ceiling is refused with
  the remedy ("resize or export a smaller image"), never sent
  unresized and never encoded past the ceiling. — set4-07
  §Transferable 5. — status: to-implement under D-LOCAL=A (producer
  gate/refusal now; decode-resize execution deferred per I2-2).
- [ ] **MC-6** Picker-honesty data (§D6): modality annotations,
  disabled options with reasons, pick-time attachment incompatibility.
  — set4-07 §Transferable 6. — status: to-implement.
- [ ] **MC-7** Modality tests: resolver tables (tri-state × kind ×
  profile), heal-with-attachments, resize-under-ceiling fixtures.
  — set4-07 §Transferable 7. — status: to-implement.
- [ ] **MC-NP** Not planned: raising byte caps for media; per-provider
  client tokenizers; client PDF rendering before the modality contract
  (conversion only behind MC-2 `convert`). — set4-07 §Transferable
  closing list. — status: deferred (recorded).

### STR — Streaming consumer rules (set1-14, session side)

- [ ] **STR-1** Fresh id per attempt: account via host runtime per
  call; local per bridge call; never reused across retries/resumes.
  — set1-14 §Transferable bullet 1 (consumer half of bridge B-S2). —
  status: to-implement.
- [ ] **STR-2** Completed-turn-wins: validated complete frame/item is
  authoritative over deltas; terminal error surfaces once; post-
  terminal frames ignored; legacy plain-JSON account response accepted.
  *Framing rules (G-71):* NDJSON is split on `\n` through a UTF-8 decoder
  with partial-line buffering across chunks (a chunk ending mid-line or
  mid-codepoint is held, never parsed); a malformed line is ignored
  upstream-side and counted in diagnostics, never fatal; a legacy
  plain-JSON body is detected by a `{` first non-whitespace byte with no
  NDJSON framing and parsed whole. Fixtures: split-mid-line chunk,
  garbage line between valid lines, legacy JSON body. — set1-14
  §Transferable bullets 2, 7. — status: to-implement.
- [ ] **STR-3** No restart after first delta: post-delta transport
  errors surface as the turn's error; the loop never silently
  re-issues the round. Sole exception (G-72/X-11): one bounded
  overflow-recovery compaction retry **as a new logical request** (new
  logical/attempt ids, fresh errors-E2 counter, at most once per user
  turn) only when the surface generation advanced — generation is the
  checkpoint `through` stamp generation (§D4); if it has not advanced,
  no retry (outcome-unknown surfaces). Eligible errors are a closed
  list: provider context-overflow only (`CONTEXT_EXCEEDED` class /
  E1 `http-status` 400-with-overflow-payload); all terminal outcomes
  are never retried. Dedicated fixture required (A-10). — set1-14
  §Transferable bullet 3. — status: to-implement (host `seenChunk` gate
  owner is errors F14a in `src/runtime/request.ts`, bridge B-S4).
- [ ] **STR-4** Consumer-side coalescing with byte cap for live text
  (G-39): agent-message deltas **>256 KiB are dropped** (counted, with
  an overflow diagnostic — never silently truncated mid-item);
  consecutive same-item deltas coalesce into merged chunks of **4 KiB**;
  eviction is oldest-first. Constants live in `window/limits.ts`
  (`MAX_DELTA_BYTES = 262144`, `COALESCE_BYTES = 4096`). Account stream
  hard cap (G-71): **4 MiB** total decoded bytes per turn (**adopted**);
  exceeding it is a stream-interrupted E1 error, not a silent cut.
  Bridge messages are never enlarged for coalescing. — set1-14
  §Transferable bullet 4. — status: to-implement.
- [ ] **STR-5** Cancel plumbing: abort → account cancel via runtime,
  local cancel exactly once per listener, listeners always removed,
  errors swallowed, abort identity preserved. — set1-14 §Transferable
  bullet 5. — status: to-implement.
- [ ] **STR-6** Diagnostics discipline in session surfaces:
  message-only errors (no headers/cookies/bodies/tool args in traces,
  logs, or persisted records); pre-status transport death distinguished
  from HTTP failure in session error rendering. — set1-14 §Transferable
  bullets 6–7. — status: to-implement.

### HST — Host/session plane (set1-18, session side)

- [ ] **HST-1** Latch consumption: account load/send await the store
  readiness latch (store ST-06); local proceeds on producer readiness.
  Planes never block on each other's bootstrap. — set1-18
  §Transferable bullet 2. — status: to-implement.
- [ ] **HST-2** Plane ownership in the loop: tickets/ids transient
  locals; nothing credential- or ticket-shaped persisted (persisted
  approval is only `{callId, directory}`). — set1-18 §Transferable
  bullet 6. — status: to-implement.
- [ ] **HST-3** Escalating shutdown: first stop drains (abort → settle
  → `endRun` → clear approvals); repeat stop during drain forces
  (waiter skip + immediate local cancel) without double-`endRun`. This
  task owns **in-app stop only**; window-close drain-then-force is owned
  by rust RP-F10 (G-21) — session must not claim it. — set1-18
  §Transferable bullet 8. — status: to-implement.

### D1 — Config & providers (set2-d1, session halves, 7 items)

- [ ] **D1-1** Advisory, origin-stamped, identity-scoped account
  catalog (hook half): absent = unknown with byte-cap fallback, never
  substitution; unknown selected id fails stated at turn time. Cache
  identity `(accountHash, origin)` per RP-A9 (accountHash is a
  Rust-computed opaque tag, never the raw account id in JS storage);
  until RP-A9 lands the persisted cache stays disabled (§D6/G-64). —
  d1 §Transferable 1. — status: to-implement (depends on rust RP-A9;
  internal dependency, not an external blocker — BL-02).
- [ ] **D1-2** Effective-window derivation: usable tokens (resolved
  ×95%, compact clamp 90%) → wire bytes minus framing overhead, still
  `Math.min`-ed against transport caps; bytes remain the honest bound.
  — d1 §Transferable 2. — status: to-implement.
- [ ] **D1-3** Local fixed-origin discipline (consumer half): manual
  refresh only, no watcher/polling, no invented endpoints or dialects.
  — d1 §Transferable 3. — status: to-implement.
- [ ] **D1-4** Check at negotiation **and** at turn (account half):
  send path re-validates effective-model tools capability with the
  unavailable-tool error shape, mirroring the local double-check. — d1
  §Transferable 4. — status: to-implement.
- [ ] **D1-5** Loud origin consumption: surface `{origin, source}` in
  catalog errors/diagnostics so a staging build can never silently talk
  to production. Producer is rust RP-A9 via bridge B-C13. — d1
  §Transferable 5. — status: to-implement (depends on RP-A9 — BL-02).
- [ ] **D1-6** Snapshot per local turn (§D7.3): `{model, inputTokens,
  tools}` (+vision) frozen at run begin; mid-turn refresh cannot change
  the running turn. — d1 §Transferable 6. — status: to-implement.
- [ ] **D1-7** Stable error routing: map bridge/Rust failures to the
  single errors-E1 code union (owner: errors-observability F14a; bridge
  `faults.ts` mirrors it exactly, X-03) for trace/error rendering,
  including `willRetry` (TS-side verdict, X-04), `sandbox`, and
  `capability-denied`. Session defines no second taxonomy. — d1
  §Transferable 7. — status: to-implement.

### LP — Local profile: fresh producer decision (§D7, 6 items)

- [ ] **LP-1** Record the local-producer decision: choose Option A
  (fresh Ollama-native loopback profile), Option B (drop local), or
  Option C (defer with seam) per §D7.1 — PLAN D-LOCAL letters (G-05).
  No producer code, and no resurrection of any deleted local producer,
  before this decision is recorded. — §D7.1 (new design; d1
  §Transferable 3/6 disciplines apply to whichever option wins). —
  status: blocked (coordinator/human decision point; this spec
  recommends evaluating Option A first).
- [ ] **LP-2** Implement the chosen producer contract (§D7.2): list →
  details (tools/vision tri-state, context facts) → streaming turn →
  cancel, behind the frozen bridge local commands; loopback-only,
  keyless, no redirects off-origin under Option A. — §D7.2. — status:
  blocked (LP-1).
- [ ] **LP-3** Context allocation (§D7.3): allocated-context precedence
  running > configured > conservative fallback, capped by model
  maximum minus clamped reserve; turn-time re-resolution with explicit
  exceed-error; no allocation override sent. — set3-06 §Transferable
  4. — status: blocked (LP-1; consumer duties C6-4 implementable now).
- [ ] **LP-4** Turn-time capability re-check (§D7.3): tools (and vision
  when negotiated) re-verified at turn, snapshot frozen at run begin
  (D1-6). — d1 §Transferable 4/6; set4-07 §Transferable 5. — status:
  blocked (LP-1 producer; session consumer MC-5/D1-6 implementable now).
- [ ] **LP-5** Local catalog consumer: manual refresh without flicker
  (M7-5 mechanics), local scope identity fixed as
  `redchats:desktop-local:v1` inside the frozen
  `redchats:code-tasks:v1:` scope format (G-47: concrete value, never
  conflated with a real account id), alphabetical ordering documented,
  list rules of §D7.3 (show-gated, cloud/remote rejected, sorted,
  deduped, cap 64). This consumer file (`catalog/localCatalog.ts`) is
  **firm producer-agnostic** under D-LOCAL=A/C (G-06) — only the
  producer behind it is conditional. — set3-07 §Activation (profile
  switch/local rows); d1 §Transferable 3. — status: to-implement
  (producer-agnostic; producer data blocked on LP-2).
- [ ] **LP-6** Profile-seam invariants: no cloud fallback from local to
  account (or reverse) mid-task; account-change never stops local runs;
  text-only fail-closed until vision negotiated (T1-8). — set3-07
  §Transferable 7 boundary; set4-01 rule 8. — status: to-implement.

### GOV — Frozen-contract governance (P0 + delegation playbook, 3 items)

- [ ] **GOV-1** Frozen persistence audit: DB/store/scope keys, envelope,
  legacy read-through, journal-not-transcript separation, cookies never
  in JS/storage — proven by fixture against hand-built frozen-format
  records (no deleted code can serve as oracle). — P0 §Persistence +
  §Security invariants; set1-02 immutable contracts. — status:
  to-implement.
- [ ] **GOV-2** Single-flight admission: at most one active run across
  hook + future Rust `active_run`; project/account switch refused
  while active; `stop()` the only cancel path. — set1-02 local-today
  discipline; set1-18 bullet 8. — status: to-implement.
- [ ] **GOV-3** Characterisation before implementation: hand-authored
  goldens (recovery allowlist §D2, resolver/modality tables, storage,
  projection, synthesis, transport) written from P0 + maps before
  greenfield files land; oracles never auto-regenerated; one writer
  for this folder; ≤600-line PRs; combined-tree gate before merge
  claims. *Fixture redaction gate (G-30/T-16 twin):* every fixture
  carries provenance (`synthetic|hand-authored|recorded-sanitized`) and
  a ruleset stamp; no recorded-sanitized fixture is committed until the
  verification V-23…V-27 gate lands — session fixtures are
  synthetic/hand-authored until then. — delegation playbook rules 2–5,
  §Execution loop. — status: to-implement (process gate).

## File manifest (greenfield — new structures, not copies)

Grouping principle: the seven stations of §D1–§D7 in pipeline order —
record → store → window → catalog → loop — each file one station duty.
This spec's own size rule: ≤300 lines target per file (orchestrator hook
body ≤200 by wiring-only design); review at 400.

| New file | Responsibility (tasks) | Budget |
|---|---|---|
| `src/code-mode/session/record/schema.ts` | Task-record types + additive fields (S2-2, S2-4, S5-5, S7-4) + per-task validation (S7-2). | ≤300 |
| `src/code-mode/session/record/repair.ts` | Load reconciliation: approval recovery, two closers, queue/plan/checkpoint validation (§D2; S2-1, S2-3). | ≤300 |
| `src/code-mode/session/store/indexedAdapter.ts` | IndexedDB + legacy read-through + clear ordering; no domain logic (§D1). | ≤250 |
| `src/code-mode/session/store/coalescingWriter.ts` | Pending-write coalescing, durability tiers, revision checks, deferred materialization (§D1; S7-3, S7-4, S7-6). | ≤250 |
| `src/code-mode/session/window/measure.ts` | UTF-8 byte counting, budget status, soft-trigger decision (§D3; S5-1, C6-3). | ≤200 |
| `src/code-mode/session/window/prune.ts` | Deterministic clip/prune primitives with own budget (§D3; S5-2). | ≤200 |
| `src/code-mode/session/window/checkpoint.ts` | Deterministic checkpoint build/validate incl. shrink + completeness flags (§D3; S5-3, S5-5). | ≤300 |
| `src/code-mode/session/window/synthesize.ts` | Due-check, evidence builder, deadline call, acceptance (§D4). Account-only. | ≤300 |
| `src/code-mode/session/window/project.ts` | Group-atomic projection: anchor + archive + tail (§D3; S2-5, C6-3). | ≤300 |
| `src/code-mode/session/window/limits.ts` | Transport ceilings + effective-window derivation + media term; **all budget constants of §D3/D-gaps** (overhead 3,200 B, 55% promptBytes, 224 KiB / 2 MiB ceilings, reserve clamp, delta/coalesce caps, estimator defaults) (§D3; C6-1, C6-2, D1-2, MC-3). | ≤250 |
| `src/code-mode/session/catalog/accountCatalog.ts` | Account catalog hook: full retention, stale-while-revalidate, origin-scoped cache (§D6; M7-1, M7-5, D1-1). | ≤300 |
| `src/code-mode/session/catalog/localCatalog.ts` | Local catalog consumer: no-flicker manual refresh, snapshot exposure (§D7.3; LP-5). Producer-agnostic. | ≤200 |
| `src/code-mode/session/catalog/resolveModel.ts` | Pure `resolveCodingModel` + precedence + tri-state helpers (§D6; M7-2, M7-3, M7-6). | ≤250 |
| `src/code-mode/session/catalog/modalityGate.ts` | `canAcceptAttachments` resolver + media estimator (§D6; MC-2, MC-3, I2-3, T1-1/T1-2). | ≤300 |
| `src/code-mode/session/loop/guidance.ts` | Versioned mode guidance, plan-marker protocol, plan/synthesis quoting (§D5; P8-1, P8-5). | ≤200 |
| `src/code-mode/session/loop/accountTurn.ts` | Account NDJSON turn + legacy-JSON fallback, stream caps (§D5; STR-1…STR-4). | ≤300 |
| `src/code-mode/session/loop/localTurn.ts` | Local channel turn, fresh ids, abort→cancel (§D5; STR-1, STR-5). Producer behind bridge commands. **CONDITIONAL (G-06): built only under D-LOCAL=A** — unlike the firm producer-agnostic `catalog/localCatalog.ts` consumer. | ≤200 |
| `src/code-mode/session/loop/toolCalls.ts` | Prepare→approve→execute, live output bounds, recovery re-prepare, tool-image gating (§D5; S2-1/S2-3 execution side, I2-7). | ≤300 |
| `src/code-mode/session/loop/rounds.ts` | Round loop: drain, budget/prune/project/synthesize, transport, plan marker, ≤24 (§D5). | ≤350 |
| `src/code-mode/session/loop/send.ts` | Send lifecycle: guards, begin/context/recovery/loop/end, header snapshot, escalating stop (§D5; HST-1…HST-3, D1-6). | ≤300 |
| `src/code-mode/session/loop/useTaskSession.ts` | Wiring-only orchestrator hook: storage state, run state, derived fields; no transport/context/tool logic inline. | ≤300, body ≤200 |
| `src/code-mode/session/*.test.ts` (beside modules) | Hand-authored fixture tables (GOV-3, M7-9, MC-7). | ≤300 each |

*Summaries ownership (G-44):* the single `TaskSummary`/`ProjectSummary`
shape and its derivation function live in store `summaries.ts`; the
derivation *inputs* are owned here — `record/schema.ts` guarantees the
fields the derivation reads (`id`, title, derived status/elapsed inputs,
pending count, project link). No summaries file is created in this
folder. *Watch-zone budget (M-11):* `loop/rounds.ts` ≤350 exceeds the
≤300 pure-`.ts` target and needs a dated baseline reason in
`scripts/check-file-sizes.mjs` before it lands.

No other file may be created in this folder. Forbidden here: rendering/
DOM, direct `invoke` of non-bridge commands (all host calls via
`bridge/`; account turns via `src/runtime`), cookie/header construction,
`packages/chat-ui` imports.

## Boundaries (frozen contract)

1. **Storage keys frozen**: DB `redchats-desktop-code`, store
   `histories`, scope `redchats:code-tasks:v1:` + `JSON[accountId,root]`,
   envelope `{activeId,tasks}`, legacy read-through. Additive optional
   fields only; unknown stored fields preserved.
2. **Journal is not the transcript**: review journal (`VERSION=1`,
   `scope_digest` naming, bridge §Frozen contract) stays future-Rust-
   owned; session consumes verdicts (S7-1, via RP-A2 payload) and never writes
   journal format.
3. **Commands via bridge only** (34-name surface, bridge §Frozen
   contract); session never invents command names and holds tickets
   only as transient locals (HST-2).
4. **Cookies/label**: account transport through the Rust proxy; no
   cookie value, header, or token in records, logs, traces, or errors.
5. **Projection, not deletion**: saved turns immutable at rest; the
   window derives per-request views; checkpoint text never rewrites
   history and never poses as a user turn (S2-5, S5-6).
6. **Caps are ceilings**: 148,000 B account / 68,000 B local transport
   caps only ever scale down (C6-2, C6-NP); media never bypasses them
   (MC-3).
7. **Asymmetry normative** (§D8): where planes differ, the weaker lever
   (transcript-tail + structured context) is the design point on both
   sides; never simulate backend behavior client-side (M7-7).
8. **Local producer gated by LP-1**: no producer code and no deleted-
   producer reuse until the §D7 decision is recorded.

## Acceptance criteria (checkable)

- [ ] **A-01** Storage fixtures: frozen-format records load unchanged;
  failed-write snapshot served on same-session reload; clear→save
  ordering; legacy-only record reads through and survives a failed copy;
  absent scope performs **no write** (S7-6); stale-revision overwrite
  rejected (S7-4); `strict`-write failure blocks execute (G-61);
  IDB-vs-legacy conflict resolves to IDB (G-61).
- [ ] **A-02** Per-task isolation: scope with one malformed + one valid
  task loads the valid task, reports the malformed by id, discards
  neither silently nor wholesale (S7-2).
- [ ] **A-03** Reconcile fixtures: recoverable approval restored per the
  §D2 allowlist + bounds (each allowlisted kind restores; a staged-edit
  kind and an over-bound argument set settle as outcome-unknown);
  started vs not-started closers carry the §D2a literals with
  `trace.state:"interrupted"`; waiter resolve-once / duplicate-decision
  / stop-resolves-skip fixtures pass (G-52); checkpoint `through` on a
  `tool` turn invalidates only that checkpoint (S2-3, S2-5).
- [ ] **A-04** Projection fixtures: in-budget history sent
  byte-identical; over-budget keeps assistant+tool groups whole, anchor
  = first user turn, archive is assistant-role within limits;
  latest-step-too-large is a budget-status branch with the §D2a literal
  (S5-1, C6-2, C6-3); overhead/promptBytes arithmetic fixtures
  (3,200 B + source + directory; 55% rule); 95/90/80% boundary rows;
  7%/18% sub-cap rows; absent-input+present-window guard row (G-54).
- [ ] **A-05** Synthesis fixtures: due/attempt-marking (no same-run
  retry); `<10,000` B never calls; tool-call reply discarded;
  oversize or larger-than-span rejected (S5-3); stale-`through`
  discarded (S5-4); local profile performs zero synthesis calls (§D4).
- [ ] **A-06** Forbidden-shape grep: no pointer-slice compaction, no
  encrypted-checkpoint type, no log-bracket lock under
  `src/code-mode/session/` (S5-6); cap constants never exceed
  148,000/68,000 ceilings (C6-NP).
- [ ] **A-07** Resolver tables pass (M7-9): saved × tools × configured
  × profile; the one unavailable-model decision exercised on both
  planes; refresh keeps stale list on failure (M7-5); no hard-coded
  model id anywhere in the folder.
- [ ] **A-08** Modality tables pass (MC-7): tri-state × kind × profile;
  image on text-only route refused with the §D2a literal at attach
  **and** send; derived-text part carries provenance; 600-page-PDF
  fixture asserts the numeric estimate for its stated `pdfHandling`
  mode (G-70); local oversize fixture refused under the 224 KiB ceiling
  with remedy, never sent unresized (MC-5/G-68).
- [ ] **A-09** Loop fixtures (scripted transports, no live model):
  queue drains before synthesis; ≤24 rounds then the §D2a Continue
  literal; plan marker strips + stores plan (plan-mode trailing-marker
  only; build-mode and mid-text markers inert, G-67); approve-plan
  send JSON-quotes plan text (P8-5); prompt-version + instruction
  digest recorded per round (P8-6); instruction edit between rounds
  appears next round only (P8-2); abort during context fetch /
  synthesis ⇒ no sampling that round (G-53); begin-run refusal and
  context-fetch rejection branches (G-73).
- [ ] **A-10** Transport fixtures: delta→complete authoritative
  (STR-2); error after delta surfaces without re-issue (STR-3);
  overflow-recovery retry fires once as a new logical request only on
  generation advance and never on a terminal error (G-72); NDJSON
  framing fixtures (split-mid-line, garbage line, legacy JSON, G-71);
  ids unique per attempt (STR-1); abort cancels local turn exactly once
  (STR-5); 256 KiB drop / 4 KiB coalesce caps respected (STR-4/G-39);
  no payload secrets in any recorded error (STR-6).
- [ ] **A-11** Durability tiers: approval staging + turn-start writes
  `strict`; streaming writes coalesce (§D1; S7-3).
- [ ] **A-12** LP gate: no local producer code exists in the tree beyond
  the §D7.2 contract types until an LP-1 decision record is linked in
  the implementing PR (LP-1…LP-4 blocked until then).
- [ ] **A-13** Budgets: `useTaskSession.ts` ≤300 lines, body ≤200;
  every manifest file in budget or dated-baseline reason;
  typecheck/build green; combined-tree gate green; folder marked
  implemented-unverified until live account/local exercise is
  human-gated (delegation playbook §Boundaries).

## Status

Spec complete 2026-12-06. Greenfield implementation not started.
**103 tasks: 87 to-implement, 8 deferred** (S2-8 fork lineage; S5-6
do-not-port record; S7-5 derived-rebuild rule; C6-NP + MC-NP not-planned
lists; I2-4a/I2-4b/I2-4c website-owned chat gaps), **8 blocked**
(C6-1b backend token semantics; M7-3b backend tools guarantee; M7-7 +
MC-4 backend fallback/served-model contract; LP-1…LP-4 local producer
decision + producer + allocation + turn checks). Revision 2026-12-06
closed audit gaps G-44…G-75 (session parts) — see PLAN §9 closure
table; S7-1/D1-1/D1-5 are now internal dependencies (RP-A2/RP-A9), not
blockers. Implementation order: `record/store` → `window/*` →
`catalog/*` (modality gate after bridge catalog types) → `loop/*` →
orchestrator, with LP-1 decision recorded before any local producer
work begins.
