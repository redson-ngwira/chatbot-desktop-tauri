# bridge — implementation spec (typed frontend seam over the future Code host surface)

Status: **greenfield spec complete; implementation not started.** Date: 2026-12-06.
Folder: `src/code-mode/bridge/` (new tree; see §Greenfield rule).

## Greenfield rule (binding)

All previous Code-mode implementations are deleted. They are **not sources**:
do not read them from git history, do not copy them, and do not mirror their
file structures. This folder is designed fresh from the markdown corpus in
§Evidence base. The documents, contracts, and host platform named below are
the only inputs. Paths in §File manifest are new design, organized by the
lifetime of each operation (projects, proposals, versioning, runs, local
runtime, preview), not by any earlier layout.

## Purpose

`bridge/` is the single frontend seam between the future Code workspace
(session/store/UI) and the future Rust host. It owns:

1. One typed wrapper per frozen Code command (§Frozen contract) — names and
   argument/result shapes implemented exactly as contracted, nothing renamed,
   nothing added silently.
2. The wire-record types that cross that seam, including the **model catalog
   types** (§Modality catalog schema) that session budgeting and modality
   gating consume.
3. The pure approval-prompt builder that runs immediately before a tool
   execute call. It issues no command.
4. The *statement* of the streaming/cancellation/diagnostics contract
   (§Streaming rules) that the existing host platform already implements for
   the account plane and that the future local runtime must implement for
   its plane. Bridge consumes these rules; it does not own the transport.

Bridge owns no React state, no storage, no session loop, no rendering, and no
credentials. Session cookies stay in Rust
(set1-18 §Transferable; d1 §Transferable Boundaries). Bridge code must never
contain a cookie, header secret, run registry, or ticket store.

Design drivers, in citation order: frozen contract
(`docs/code-rewrite-p0.md`); typed ops/events with reserve-before-await and
no-retry-past-first-chunk (set1-14 §Transferable); composition-root,
label-gate, and host/session plane ownership (set1-18 §Transferable);
catalog-as-advisory with tri-state capabilities (set3-07, d1); per-route
modality schema as new design (set4-07 §Catalog schema recommendation;
set4-01; set4-02); smallest-route budgeting inputs (set3-06); instruction
notices as a soft-degradation channel (set3-08, set4-01 rule 7).

## Evidence base (paths verified to exist, 2026-12-06)

Indexes and governing docs:

- `docs/reference-agent-map/README.md` (set-one index)
- `docs/second-agent-map/README.md` (set-two index)
- `docs/engineering-deep-map/README.md` (set-three index)
- `docs/multimodal-masscode-map/README.md` (set-four index)
- `docs/delegation-playbook.md`
- `docs/code-rewrite-p0.md`

Maps read in full and governing this spec (short citations used below:
set1 = reference-agent-map, set2 = second-agent-map, set3 =
engineering-deep-map, set4 = multimodal-masscode-map):

- `docs/reference-agent-map/02-session-turn-model/map.md` (set1-02)
- `docs/reference-agent-map/05-context-management/map.md` (set1-05)
- `docs/reference-agent-map/07-persistence-recovery/map.md` (set1-07)
- `docs/reference-agent-map/14-streaming-events-protocol/map.md` (set1-14)
- `docs/reference-agent-map/18-host-integration/map.md` (set1-18)
- `docs/engineering-deep-map/06-context-windows-models/map.md` (set3-06)
- `docs/engineering-deep-map/07-model-selection-places/map.md` (set3-07)
- `docs/engineering-deep-map/08-system-prompts-deep/map.md` (set3-08)
- `docs/multimodal-masscode-map/01-input-text-only/map.md` (set4-01)
- `docs/multimodal-masscode-map/02-input-images-vision/map.md` (set4-02)
- `docs/multimodal-masscode-map/07-model-modality-capabilities/map.md` (set4-07)
- `docs/second-agent-map/d1-config-providers-deep/map.md` (set2-d1)

Existing host platform (not Code mode; read for host contracts only):
`src/runtime/{api,request,events,retry,encoding,diagnostics,id}.ts`,
`src/host/HostApp.tsx`, `src-tauri/src/api/{commands,events,headers,proxy,state}.rs`,
`src-tauri/src/cookies/{mod,store}.rs`. These define the account-plane
transport bridge must consume unchanged (§Host platform contracts).

Status vocabulary for every task: `to-implement` / `blocked`, always
with the reason where it is not `to-implement`. Work sequenced in a later
folder (PLAN F17–F22) is `to-implement` with its folder named — no task
carries a parking status (2026-12-06 undefer revision, PLAN §9).

## Frozen contract — the future bridge surface (implement against this)

Source: `docs/code-rewrite-p0.md` §Frozen contract. These names are the
surface the future Rust host must expose and this folder must wrap. They are
contracts to implement, not code to copy.

### Code commands (31 firm; +1 conditional worktree-create pin)

Grouped here by operation lifetime, which is also the manifest grouping:

| Lifetime group | Commands |
|---|---|
| Projects & files (10) | `code_open_folder`, `code_root`, `code_projects`, `code_reopen_project`, `code_list_files`, `code_read_file`, `code_read_document`, `code_find_paths`, `code_search_files`, `code_project_matches` |
| Proposals & project context (6) | `code_stage_document`, `code_changes`, `code_review`, `code_undo`, `code_forget_edit`, `code_project_context` |
| Versioning: git, PRs, worktrees (6 +1†) | `code_git_status`, `code_git_action`, `code_pull_request_context`, `code_open_pull_request`, `code_worktrees`, `code_switch_worktree`, `code_worktree_create`† |
| Runs & tool execution (5) | `code_begin_run`, `code_prepare_tool`, `code_execute_tool`, `code_end_run`, `code_execution_capabilities` |
| Preview (4) | `code_open_preview`, `code_control_preview`, `code_inspect_preview`, `code_close_preview` |

Former Local runtime row (3 `code_local_*`) **removed — rejected/absent
under D-LOCAL=B (decided 2026-12-06)**, not a live group.

P0 records one caveat the implementer must resolve at freeze time:
`code_project_matches` joins the frozen list permanently only if that
capability is approved for the new surface; otherwise the surface is 33 and
the decision is recorded, never silent (P0 §Frozen contract, §Measured
inventory). This spec plans for 34 with that single recorded-approval gate.
*Decision-parameterised count (G-41/BL-08, D-LOCAL=B decided
2026-12-06):* expected firm `code_*` set = 27 (30 formerly listed − 3
local removed under B) if the project-matches gate is approved, else
26 — acceptance A-01 audits against the recorded outcome of the
project-matches/P14 gates only, never a fixed 29/30, and never plus
local commands (none exist under B). †`code_worktree_create` (next pin
when ratified) is created **only if practices P14 ratifies** worktree
creation in 16a, sequenced before F8 (rust RP-D7; wrapper B-U5 leg A);
if P14 refuses, the string is absent and the counts above stand.

Host commands outside Code scope, unchanged and **not** redefined by bridge:
`api_request`, `cancel_request`, `save_file`, `pick_folder`,
`open_app_connection` (P0 §Frozen contract).

**Terminal host commands (additive pins, M-13):** `terminal_start`,
`terminal_write`, `terminal_resize`, `terminal_close`, `terminal_list` —
platform-owned, created fresh in Folder 1 beside
`src-tauri/src/terminal/**` (shapes pinned in rust RP-F9a: owner-scoped
id `(owner, project, generation)`, ≤4 sessions, retained-buffer bound,
exit via `wait()`), consumed here via `ports/terminal.ts`. These sit
**beyond** the 31 firm Code pins; B-F1's command list is 31+5
(`code_worktree_create` is B-U5 leg A, not B-F1).

**Spill host command (additive pin, PLAN F22):** `code_read_spill` —
wrapping the Rust private spill store (rust RP-U18). It appears only
in `ports/spill.ts` (B-U4); A-01 audits it separately.

**External-editor host command (additive pin, PLAN F21):**
`code_open_external_editor` — appears only in `ports/hostSeams.ts`
(B-U5 leg B, rust RP-U23); A-01 audits it from F21. All other
flow-fix host seams (RP-U22 speech, RP-U24 `FolderResult`, RP-U25 LSP
host, RP-U26 second-window, RP-U27 picker injection, RP-U28 drag-drop
fallback) are **IPC-only — no new command string** (justification per
task in rust §14A) and ride existing commands with additive fields.
No extension, delegation, parallel, or actuation command strings are
added beyond the pins named here — those ride existing commands with
additive fields (B-U1…B-U3, B-S14).

**Local port REJECTED under D-LOCAL=B (G-06/BL-08 as superseded,
decided 2026-12-06):** `ports/localRuntime.ts` (the former 3
`code_local_*` wrappers) is **REJECTED/absent — no conditional create**,
no manifest row; session's former consumer (`catalog/localCatalog.ts`,
LP-5) is likewise rejected/absent (PLAN §6 F4). The former local pins
are retired by the recorded B decision (backend provides inference,
account transport only).

### Persistence and journal (contracts bridge types must respect)

- IndexedDB: database `redchats-desktop-code`, store `histories`, scope
  prefix `redchats:code-tasks:v1:` (P0 §Persistence). Bridge defines no
  storage; session owns it (session spec). Bridge types must round-trip
  records stored under these keys without inventing new keys.
- Layout prefs key `redchats:code-layout:v1:<profile>` (P0 §Persistence) is
  owned by the store spec; bridge never reads it.
- Rust review journal: `VERSION = 1`, file named by
  `scope_digest("<account>\0<root>")`, lock file
  `<scope_digest(root)>.lock`; version mismatch rejected (P0 §Persistence).
  Bridge consumes journal *verdicts* through typed results only; it never
  writes journal bytes or formats.
- Boundary record shapes (P0 §Persistence): `Turn{role, content, calls?,
  toolId?, failed?, trace?}`, `ToolCall{id, name, arguments}`, `ChangeView`,
  `GitSummary`, `ProjectContext`. New internal types may differ behind the
  bridge; at the boundary these shapes are mirrored additively (§B-F2).
- Security invariants (P0 §Security invariants): session cookies only in
  Rust; only the `main` webview may invoke commands; Rust-side path scoping
  (relative-only, no symlinks/traversal/hidden/credential paths, depth ≤ 32,
  64 KiB editor limit); approval tickets prepare → decide → execute,
  single-use; snapshot re-validation before apply/undo. Bridge passes
  relative paths and tickets by value and must not weaken any of these.

Any change to the frozen surface requires a recorded decision (delegation
playbook, Coordinator row); a rename is never a silent refactor.

## Host platform contracts (existing platform; consume unchanged)

These are the surviving platform pieces bridge builds on. They are stated
here once, normatively, so no task below re-litigates them:

- **Transport shim.** `src/runtime/request.ts` adapts Tauri
  `Channel<ApiEvent>` to fetch-shaped `Response`s (`status` promise gates
  the response; `end` closes the body stream), minting a fresh request id
  per attempt via `src/runtime/id.ts`, stripping hop-by-hop headers, and
  firing `cancel_request` from stream cancel, abort, and enqueue failure.
  `src/runtime/api.ts` layers `callAPI` and the `redchats:account-changed`
  event on top. Bridge account-plane calls go through this shim; bridge
  issues no `fetch` of its own.
- **Wire event (X-02 single-owner decision).** `ApiEvent` keeps exactly
  four variants — `status|chunk|end|error` — in both
  `src/runtime/events.ts` and `src-tauri/src/api/events.rs`; **no variant
  is added or renamed**. The `error` variant gains additive fields
  `{code, phase, status?, retryAfterMs?}` classified Rust-side;
  `message` is retained (capped 2 KiB) for logs, user text is formatted
  TS-side from `code`. The coded-error contract is **owned by
  errors-observability (F14a, E1)** and recorded in the Phase-0 decision
  note (§16a); bridge mirrors it in `faults.ts` and defines no second
  shape. `willRetry` is **not** a wire field — it is computed TS-side by
  the E2 retry table on the surfaced `TransportError` (X-04). Chunk
  `data` is base64, preserving SSE/binary boundaries.
- **Rust proxy.** `api_request(request_id, path, method, headers, body,
  channel)` reserves the id **before any await**, applies cookies Rust-side
  before sending `Status`, streams base64 chunks, and sends `End` as the
  authoritative close (`src-tauri/src/api/commands.rs`,
  `src-tauri/src/api/proxy.rs`). `cancel_request(request_id)` removes the
  registry entry first, then aborts (`commands.rs`), so cleanup cannot
  resurrect a cancelled request.
- **Cookies.** The jar lives in Rust (`src-tauri/src/cookies/`), persisted
  owner-only, injected only in Rust header construction, stripped from
  forwarded response headers (`set-cookie` never crosses to JS), and never
  present in events, logs, or return values (set1-18 §Transferable,
  Boundaries).
- **Origin.** Backend origin comes from the single validated environment
  variable `REDCHATS_API_ORIGIN` in `src-tauri/src/api/state.rs`. The
  origin string itself is not secret; the cookie is. Catalog cache identity
  is scoped by origin + account (d1 §Transferable 1, 5; §B-C13).
- **Composition.** One frozen-before-mount client configuration and no
  second entry point (set1-18 §Transferable bullet 1). The host currently
  mounts Chat/Work surfaces only (`src/host/HostApp.tsx`); the future Code
  surface mounts lazily behind the readiness latch owned by the store spec.
  Bridge assumes that root; it creates none.

## Streaming rules (normative for bridge and its consumers)

Derived from set1-14 §Transferable and set1-18 §Transferable. Each rule is
one task in §Task list.

1. **Reserve-id.** Every request-scoped id is minted/reserved before any
   await and never reused across retries, so a late cancel cannot hit a
   newer attempt. Bridge wrappers that take an id document "caller mints
   fresh per attempt"; the local-runtime turn wrapper mints internally per
   call.
2. **Status-gates-body.** A `status` event resolves the status/Response
   before any body byte is exposed; `end` is authoritative close, not
   silence; post-terminal non-error events are ignored by a terminal
   guard. Completed items win over deltas (set1-14 §Transferable bullet 2).
3. **No-retry-past-first-chunk.** Once status has resolved **and** at least
   one chunk has been enqueued (`seenChunk`), a channel `error` surfaces
   as a body error. It never silently restarts behind the same `Response`.
   Pre-status retry policy (GraphQL-only whole-attempt replay in
   `src/runtime/retry.ts`) is unchanged.
4. **Binary-safe chunks.** Base64 on the wire stays. Any coalescing is
   consumer-side with a byte cap, never by enlarging bridge messages.
   Adopted consumer numbers (G-39, owned by session STR-4/limits):
   deltas >256 KiB dropped (counted), same-item coalescing to 4 KiB,
   oldest-first eviction.
5. **Cancel is idempotent and local-first.** Remove-then-abort in Rust;
   TS fires cancel from stream-cancel/abort/enqueue-failure, swallows
   cancel errors, and preserves `abortError(signal)` identity for callers.
6. **Diagnostics without payloads.** Transport/bridge errors carry a
   message string only — never headers, cookies, bodies, or tool
   arguments. The existing message-only diagnostics seam
   (`src/runtime/diagnostics.ts`) is the only channel.
7. **Transport death ≠ HTTP failure (UI-side only).** Channel `error`
   before `status` rejects the status promise; an HTTP 5xx still yields an
   inspectable `Response`. No new `ApiEvent` variant encodes this split.
8. **Bounded queues.** Optional progress is dropped and only the slow
   consumer is disconnected — never the process (set1-18 §Transferable
   bullet 3). Caps are firm adopted constants (rust RP-F5: 128 optional
   progress / 1,024 required); volume measurement that could raise them
   is sequenced in PLAN F21 (rust RP-U16), not a precondition (§B-S9).

## Modality catalog schema (new design — bridge owns these types)

This schema is designed here, from set4-07 §Catalog schema recommendation,
set3-07 §Catalog anatomy (tri-state capability), set4-01 rules 1–3, set4-02
token economics, and d1 §Transferable 1–2. It replaces any required-boolean
modality encoding as the *source of truth*; booleans remain only as derived
client-side conveniences for display.

Core principle (set4-07 §Activation occasions; set3-07 tri-state;
d1 absent = unknown): **absent = unknown; explicit = known.** For array
fields, a member present means supported and a member absent from an
explicit array means unsupported. For scalar booleans, `true`/`false`/
absent are three distinct states and no helper may collapse them.

```ts
type Modality = "text" | "image" | "pdf" | "audio" | "video";

interface CapabilityProvenance { source: string; verifiedAt: string }

// Per-field provenance (G-34): provenance attaches per field, not once
// per model. Which fields carry it is exactly this map's keys; a field
// absent from the map has no dated provenance claim.
type ProvenanceField =
  | "tools" | "inputModalities" | "outputModalities" | "limits"
  | "imageTokens" | "contextWindow" | "maxOutputTokens"
  | "codingInputTokens" | "pdfHandling" | "reasoningLevels";

interface ModalityLimits {          // every field optional; never invented
  maxImagesPerRequest?: number;
  maxImageBytes?: number;
  maxImageDimensionPx?: number;
  maxPdfPages?: number;
  maxPdfBytes?: number;
  maxAudioSeconds?: number;
  maxVideoSeconds?: number;
  maxVideosPerRequest?: number;
  maxRequestBytes?: number;         // transport ceiling, client-enforced
}

interface ImageTokenAccounting {    // set4-02 formulas; "unknown" is a value
  mode: "fixed" | "patch-formula" | "tile-formula" | "resize-cap"
      | "processor-configurable" | "unknown";
  patchPx?: number;                 // e.g. 28 (Anthropic/Qwen) or 32 (OpenAI)
  tokensPerTile?: number;           // e.g. 258 (Gemini 768px tiles)
  multiplier?: number;              // e.g. 1.2 (OpenAI patch models)
  baseFee?: number;                 // per-image base fee (tile models: 85/70/2833 examples)
  perTileTokens?: number;           // per-tile charge (170/140/5667 examples)
  patchBudgetByDetail?: Partial<Record<string, number>>;
  // per-detail patch budgets, e.g. high 2500, original 10000 (5.5),
  // low <=512x512; detail "auto" = "high" on 5.4 vs "original" on 5.5
  mediaResolution?: string;         // e.g. Gemini media_resolution class
  maxTokensPerImage?: number;       // e.g. 4784 / 1024 / 16384 by route
  resizeCapPx?: number;             // longest-edge cap before counting
  resizeCapTokens?: number;         // resize-to-cap mode ceiling (DeepSeek <=1024)
}

interface PromptCacheInfo {
  mode: "implicit" | "explicit" | "both" | "unknown";
  minTokens?: number;
  appliesToModalities?: boolean;
}

interface CodingModel {             // the ONE catalog entry type (account + local)
  id: string;
  label?: string;
  provider?: string;
  providerLabel?: string;
  description?: string;
  contextWindow?: number;           // vendor-stated; semantics may be shared-pool
  maxContextWindow?: number;        // override ceiling, when the backend distinguishes it
  maxOutputTokens?: number;
  codingInputTokens?: number;       // smallest-route usable input (set3-06 §1 definition owed by backend)
  tools?: boolean;                  // tri-state; absent = unknown, excluded from defaults
  configured?: boolean;             // tri-state
  unavailableReason?: string;
  inputModalities?: Modality[];     // tri-state source of truth
  outputModalities?: Modality[];    // split in/out; never merged into one flag
  toolsWithImageInput?: boolean;    // tri-state
  toolResultImages?: boolean;       // screenshots back from tools; tri-state
  limits?: ModalityLimits;
  imageTokens?: ImageTokenAccounting;
  detailLevels?: string[];          // e.g. low|high|original|auto where client chooses
  promptCache?: PromptCacheInfo;
  fallbackRespectsModalities?: boolean;
  provenance?: Partial<Record<ProvenanceField, CapabilityProvenance>>;
  pdfHandling?: "native" | "extract-only" | "unknown";
  // G-37 tri-state PDF mode: native = PDF reaches the model (Claude
  // text+page-image; OpenAI Responses same for PDF but text-only for
  // non-PDF docs); extract-only = text derived, charts unseen (UI must
  // state it); unknown = never assumed native.
  reasoningLevels?: string[];        // tri-state effort levels (G-63)
  defaultReasoningLevel?: string;    // tri-state default effort (G-63)
  // Derived client-side only (never wire truth):
  vision?: boolean; pdf?: boolean; audio?: boolean; video?: boolean;
  maxImages?: number;
}

// REJECTED under D-LOCAL=B (2026-12-06) — historical type below, do not build (B-C11 rejected):
interface LocalCatalogEntry {       // producer-agnostic; see session spec §LP (historical/rejected)
  id: string;
  inputTokens?: number;
  tools?: boolean;                  // tri-state until producer guarantees booleans
  vision?: boolean;                 // positive evidence only; absent = unknown
  inputModalities?: Modality[];
  // Research-gap (a) additions: capability fields populated from
  // discovery (/api/show), never inferred from ids:
  thinking?: boolean;               // tri-state reasoning capability
  contextLength?: number;           // allocated/resolved context (RP-E8 historical rules — RP-E8 rejected under B)
  pdfHandling?: "native" | "extract-only" | "unknown";
}

interface CodingCatalog {           // catalog payload + defaults (G-62)
  models: CodingModel[];
  defaultModelId?: string;          // account default; resolver input
}
```

Rules attached to this schema (each is a task below): missing limit renders
as "limit unknown" and falls back to client transport ceilings, never to an
assumed provider maximum (set4-07 bullet 3); image cost is estimated with
the *selected route's* formula — Anthropic 28px patches, OpenAI 32px
patches × multiplier with the `detail:"auto"` trap, Gemini 258/tile,
DeepSeek resize-to-≤1024 tokens, hosted Qwen `h̄·w̄/token_pixels + 2`
(set4-02 table + Tavily supplement) — and "unknown" where no formula is
published (DeepSeek exp-era figures, Llama numeric tile tokens, several PDF
caps stay honestly "unknown"; set4-07 Open questions); caching presence is
informational only and never a budgeting assumption (set3-06 §Transferable
5); a modality may never be inferred from an id substring (set4-01 rule 1).

## Media wire types (new design)

- **One internal image representation** `{ mime, bytes? | uploadId?, url?,
  width?, height?, detail? }`, encoded at the provider/route edge only
  (OpenAI `data:` URL or file id, Anthropic base64 or file id, Gemini blob
  or Files uri, local raw base64 list). Every variant — including `detail`
  and URL references — must round-trip persistence (set4-02 rule 1; the
  archived-OpenCode failure modes were dropped `detail` and lost URL
  images, set4-02 §Pipelines).
- **Derived-text provenance** `{ filename, method:
  "native"|"extracted"|"ocr"|"transcribed"|"converted"|"vlm-summary",
  byteRange?, pageRange?, truncated, costClass?:
  "included"|"metered"|"unknown" }` carried in-band on any derived-text
  part (set4-01 rules 4–6; `vlm-summary` + cost surfacing per G-36/
  session T1-5 — a VLM-derived part is always labelable as such, never
  passed off as extraction). Original attachment and derived text
  persist as separate artifacts so replay can choose by route
  capability.
- **Tool-returned images** normalize at this boundary from
  `{type:"image", data, mimeType}` with a typed text-alternative shape for
  non-vision routes (set4-02 rule 7). Bridge defines shapes; session owns
  gating/resizing decisions.
- **Attachments are additive** beside string `Turn.content` (optional
  field). Today's string transcript, storage keys, and projection keep
  working unchanged; the degrade/refuse decision for a text-only route is
  recorded on the turn, never re-derived blind at replay (set4-01 rules
  2–4). Persist by upload id only — never `blob:` URLs or raw base64 in
  the task record (set4-02 rule 5, enforced with session storage).

## Complete task list

48 tasks: 46 `to-implement`, 1 `rejected` (B-C11, local-only type
rejected under D-LOCAL=B 2026-12-06), 1 `blocked` (B-C12/B-CAT) (revised
2026-12-06 flow-fix: +B-C15 `reasoning?` field, +B-U5 host-seam +
worktree-create wrappers; earlier undefer revision +B-S14, B-U1…B-U4
in PLAN F17–F22; B-S9 firm; earlier +B-F6, B-S13; B-S12/B-C13
internal dependencies per BL-01/BL-02 — B-C11 removed from that list,
rejected under B).

### Frozen surface (B-F)

- [ ] **B-F1** Implement one typed wrapper per frozen command — all 31 firm in
  §Frozen contract (projects/files 10, proposals/context 6, versioning 6,
  runs 5, preview 4; local runtime 3 **rejected/absent under D-LOCAL=B**,
  no wrappers) plus
  the 5 additive terminal pins via `ports/terminal.ts` — names/shapes
  unchanged, grouped by operation lifetime. Resolve the
  `code_project_matches` approval gate by recorded decision at freeze
  time (decision-parameterised count, §Frozen contract).
  `code_worktree_create` is **not** part of B-F1 — it is B-U5 leg A
  (P14-conditional, before F8). — P0
  §Frozen contract. — status: to-implement.
- [ ] **B-F2** Mirror boundary record types additively: `Turn`, `ToolCall`,
  `ChangeView`, `GitSummary`, `ProjectContext` at the seam; new fields
  optional only, unknown fields preserved. This task also owns the
  `ReconcileVerdict` shape (`not-started|applied|conflict|unknown` per
  (scope, edit id)) over the RP-A2 journal-verdict payload — the sole
  journal surface session S7-1 consumes (G-59). *Capability-gated
  experimental fields (G-10/research-gap b):* fields beyond the frozen
  shapes are either absent or capability-gated and rejected with a named
  error when used unopted-in — stated once here and in rust RP-A2, not
  reinvented per folder. — P0 §Persistence (boundary shapes); set1-02
  §Transferable (additive-field discipline). — status: to-implement.
- [ ] **B-F3** Pure approval-prompt builder (prompt/detail/options per tool
  kind) issuing no command, placed beside run wrappers; approval remains a
  blocking *request*, never a notification. *Option table (V-10, goldens
  pin these literals):* `Approve once` / `Approve for this path or
  program` / `Decline with reason` / `Skip`, mapped to session D5 waiter
  outcomes (approve-once, scoped-grant, decline-with-reason,
  skip-on-stop/resolved-elsewhere). — set1-14 §What it does
  (server-initiated requests), §Transferable. — status: to-implement.
- [ ] **B-F6** Named payload fields (G-32/G-33): `shapes/run.ts` carries
  the RP-I1 enforcement triple (`enforcement: full|partial|unavailable`,
  `backend`, reason) with fixtures per branch (linux-probed /
  linux-unprobed / non-linux; "available but no tools" ≠ "unavailable");
  `shapes/project.ts` search results carry `proposed`, `omittedCount`,
  and limit reason end-to-end (overlay-off ⇒ zero `proposed`). —
  status: to-implement.
- [ ] **B-F4** Channel-typed wrappers: run/tool output, local-turn text,
  and preview events as `Channel` parameters — never stored globally.
  — set1-14 §Transferable (binary-safe chunks); set1-18 §Transferable
  (in-process channel). — status: to-implement.
- [ ] **B-F5** `ProjectContext`/`ProjectSource{path,text,truncated}` and
  the `notices[]` channel preserved exactly; notices are the shared
  soft-degradation channel for UI and model-visible text. — P0 boundary
  shapes; set4-01 rule 7; set3-08 §Transferable 3 (consumer half). —
  status: to-implement.

### Streaming & host contract (B-S)

- [ ] **B-S1** Preserve the four `ApiEvent` variants exactly
  (`status|chunk|end|error`); add no variant for transport-death or local
  errors — in either mirror. The `error` variant's additive coded fields
  (`{code, phase, status?, retryAfterMs?}`, 2 KiB message cap) are owned
  by errors E1/F14a (§Host platform contracts, X-02); bridge mirrors
  them, defines none. — set1-14 §Transferable (last bullet, §Local
  bridge). — status: to-implement.
- [ ] **B-S2** Reserve-id discipline: every bridge/host request id minted
  before any await, fresh per attempt, never reused across retries; local
  turn wrapper mints per call. — set1-14 §Transferable bullet 1; set1-18
  §Transferable bullet 3. — status: to-implement.
- [ ] **B-S3** Status-gates-body: status resolves before body bytes;
  `end` authoritative; terminal guard ignores post-terminal non-errors;
  completed item wins over deltas. — set1-14 §Transferable bullet 2. —
  status: to-implement.
- [ ] **B-S4** No-retry-past-first-chunk: the `seenChunk` gate lives in
  the host runtime attempt path (owner: **errors F14a**,
  `src/runtime/request.ts` — G-07/X-11; bridge/session consume it, and
  bridge acceptance cites F14a evidence by link, never requires it at
  F2's own exit). Pre-status GraphQL retry policy unchanged. — set1-14
  §Transferable bullet 3. — status: to-implement (depends on F14a).
- [ ] **B-S5** Binary-safe base64 chunks on the wire; coalescing only
  consumer-side with a byte cap, never by enlarging bridge messages.
  Adopted numbers (G-39): >256 KiB delta dropped, 4 KiB same-item
  coalescing, oldest-first eviction — owned by session STR-4/limits.
  — set1-14 §Transferable bullet 4. — status: to-implement.
- [ ] **B-S6** Cancel idempotent and local-first: remove-then-abort
  Rust-side; TS fires cancel from stream-cancel/abort/enqueue-failure,
  swallows errors, preserves `abortError(signal)`; `cancelLocalTurn`
  exposes exactly this semantics. — set1-14 §Transferable bullet 5;
  set1-18 §Transferable bullet 8. — status: to-implement.
- [ ] **B-S7** Diagnostics without payloads: message string only through
  the existing diagnostics seam — never headers, cookies, bodies, or tool
  arguments; add the lint/review rule that enforces it in this folder.
  — set1-14 §Transferable bullet 6. — status: to-implement.
- [ ] **B-S8** Transport death ≠ HTTP failure, UI-side only: pre-status
  channel error rejects the status promise; HTTP 5xx still yields an
  inspectable `Response`. — set1-14 §Transferable bullet 7. —
  status: to-implement.
- [ ] **B-S9** Bounded-queue policy (firm, F2): drop optional progress,
  disconnect only the slow consumer, with the adopted caps (128
  optional-progress / 1,024 required, rust RP-F5/G-20) enforced in the
  channel wrappers and fixtures (slow consumer stalls progress while
  required responses deliver). Raising caps on measured volume is a
  sequenced F21 measurement task (RP-U16), not a precondition. —
  set1-18 §Transferable bullet 3; set1-14 §Failure (lag signalled, queues
  bounded). — status: to-implement (F2; measurement sequenced F21).
- [ ] **B-S10** In-process by default: Tauri `invoke`+`Channel` plus the
  `request()` Response shim is the sole adapter; no localhost Code server,
  no bridge-issued `fetch`. — set1-18 §Transferable bullet 7. —
  status: to-implement.
- [ ] **B-S11** Plane ownership: bridge is stateless — tickets, run keys,
  and ids pass by value; shared registries (cookies, active requests,
  runs) stay in future Rust `.manage()` stores keyed by task/run; nothing
  credential-shaped exists in bridge types or returns. — set1-18
  §Transferable bullet 6. — status: to-implement.
- [ ] **B-S12** Webview label gate: bridge invoke paths are usable only
  from the `main` surface; preview data is served via Rust handlers, never
  by relaxing the label or injecting tokens/cookies into preview JS.
  — set1-18 §Transferable bullet 5 + Boundaries; P0 §Security invariants.
  — status: to-implement (depends on rust RP-F2 — BL-01: the platform
  gate is verified present; only registration of the new commands behind
  it is future work, not a blocker).
- [ ] **B-S13** Preview channel lifecycle (G-40): the preview event
  channel tied to a preview session is torn down on `code_close_preview`
  (listener removed, no global retention); events arriving after close
  are ignored; backpressure follows the bounded-queue rule (B-S9).
  Fixture: scripted channel — close ⇒ listener gone, late event ignored.
  — status: to-implement.

### Catalog types (B-C)

- [ ] **B-C1** Exactly one `CodingModel` definition (§Modality catalog
  schema) retaining `label, provider, providerLabel, description,
  contextWindow, maxOutputTokens, tools, configured, unavailableReason`
  beside `codingInputTokens` — stop discarding fetched catalog fields.
  — set3-07 §Transferable 1; set4-07 §Transferable 1; d1 §Transferable 1.
  — status: to-implement.
- [ ] **B-C2** Derived modality booleans (`vision/pdf/audio/video`,
  `maxImages`) computed client-side from tri-state fields for display
  compatibility; never wire truth, never inferred from id substrings.
  — set4-07 §Catalog schema recommendation bullet 1; set4-01 rule 1. —
  status: to-implement.
- [ ] **B-C3** Tri-state split modalities: `inputModalities?` /
  `outputModalities?` over `text|image|pdf|audio|video`; absent =
  unknown, explicit array without a member = unsupported. — set4-07
  §Catalog schema bullet 1; set3-07 §Catalog anatomy. — status:
  to-implement (client types; backend supply is B-C12).
- [ ] **B-C4** Tools-per-media tri-state flags: `tools?`,
  `toolsWithImageInput?`, `toolResultImages?`; absent = unknown and
  excluded from agent defaults. — set4-07 §Catalog schema bullet 2;
  set3-07 §Transferable 3. — status: to-implement.
- [ ] **B-C5** Per-modality limits (`ModalityLimits`), nullable and never
  invented; missing renders "limit unknown" and falls back to client
  transport ceilings (148K account / 224 KiB local class bounds owned by
  session limits), never an assumed provider maximum. — set4-07 §Catalog
  schema bullet 3. — status: to-implement.
- [ ] **B-C6** Image-token accounting descriptor + `detailLevels?`, with
  per-route formulas from set4-02 (Anthropic 28px, OpenAI 32px×multiplier
  and `detail:auto` trap, Gemini 258/tile, DeepSeek ≤1024 resize bound,
  hosted-Qwen formula) and explicit `"unknown"` where unpublished.
  Descriptor completeness (G-35): `baseFee`/`perTileTokens`,
  `patchBudgetByDetail` (high 2500; `original` 10,000 on 5.5; `low`
  ≤512×512; `auto`=`high` on 5.4 vs `original` on 5.5), `mediaResolution`
  (Gemini token caps), and `resize-cap` mode with `resizeCapTokens` for
  DeepSeek-class routes (resize to ~1300×1300 ⇒ ≤1024 tokens/image,
  formula-less under the five older modes). Worked fixtures (A-06):
  `gpt-6-astra` high 1024×1024 → 1,229 tokens; GPT-4o high 1920×1080 →
  1,105 tokens; DeepSeek 2000×2000 and 5000×5000 both ≤1024 after
  resize. — set4-07 §Catalog schema bullet 4; set4-02 §Image token
  economics + Tavily supplement. — status: to-implement.
- [ ] **B-C7** Prompt-cache descriptor (`PromptCacheInfo`): mode and
  modality applicability only; presence of a discount is never a
  budgeting assumption. — set4-07 §Catalog schema bullet 5; set3-06
  §Transferable 5. — status: to-implement.
- [ ] **B-C8** Route-truth + provenance fields: `servedModel` echo type,
  `fallbackRespectsModalities?`, and **per-field** provenance
  (`Partial<Record<ProvenanceField, CapabilityProvenance>>` over exactly
  `tools|inputModalities|outputModalities|limits|imageTokens|
  contextWindow|maxOutputTokens|codingInputTokens|pdfHandling|
  reasoningLevels`) so dated facts invalidate on refresh instead of
  rotting in code (G-34; the single-object simplification is rejected —
  a model-level date proves nothing about the tools flag). — set4-07
  §Catalog schema bullet 6. — status: to-implement (types; population is
  B-C12).
- [ ] **B-C9** Effective-window input fields kept distinct
  (`contextWindow` vs `maxContextWindow` vs `codingInputTokens`) so
  session can derive resolved → usable (×95%) → compact-clamp (90%);
  ambiguous shared-pool vs separate-budget semantics stay advisory until
  the backend contract confirms them. — d1 §Transferable 2; set3-06
  §Transferable 1. — status: to-implement.
- [ ] **B-C10** Unknown-capability honesty at type level: helpers exposed
  by bridge must distinguish `undefined` from `true`/`false` for
  `tools`, `configured`, and every modality flag. — set3-07
  §Transferable 3; d1 §Transferable 1 (absent = unknown). — status:
  to-implement.
- [ ] **B-C11 [REJECTED under D-LOCAL=B]** `LocalCatalogEntry`
  producer-agnostic type (§Modality catalog schema) — **not built**:
  user decision 2026-12-06 (backend provides inference, account-only,
  PLAN §2 D-LOCAL=B). The historical type (`vision?`/`tools?` tri-state
  plus research-gap-(a) fields `thinking?`/`contextLength?`, producer
  RP-E8) is local-only and rejected with the local profile; account
  catalog tri-state fields remain B-C1…B-C10 on `CodingModel`. Do not
  resurrect any deleted local-model producer. — set4-07 §Catalog
  schema bullet 7 (principle, superseded for local entries); set4-01
  rule 8. — status: **rejected**.
- [ ] **B-C12** Backend contract ask, tracked by name (website backend):
  supply per-model tri-state `input/outputModalities`, per-modality
  limits, tools-with-media flags, `servedModel`/`fallbackFrom` in turn
  responses, and an explicit fallback rule — candidates must satisfy the
  request's modality+tools or the turn fails visibly. Until it exists,
  catalog claims read "advertised, not guaranteed". — set4-07
  §Transferable 4; set3-07 §Transferable 7; set4-07 Open question 9
  (aggregator behavior unverifiable from this repo). — status:
  **blocked on PLAN §2 B-CAT** (proposal: practices P13).
- [ ] **B-C13** Origin-stamped catalog identity: cache keys scoped by
  `(accountHash, origin)`; catalog type may carry
  `{origin, source:"env"|"default"}` (origin is not secret; accountHash
  is a Rust-computed opaque tag, never the raw account id in JS
  storage). — d1 §Transferable 1 + 5. — status: to-implement (depends on
  rust RP-A9, which owns the host exposure + refuse-loudly behaviour —
  BL-02: an internal dependency, not an external blocker).
- [ ] **B-C14** Additive route-truth on `Turn`: optional `servedModel?`,
  `fallbackFrom?`, mirroring Chat message metadata; absent on today's
  backend, never fabricated client-side. — set3-07 §Transferable 7;
  set4-07 §Catalog schema bullet 6. — status: to-implement (type half;
  population blocked under B-C12).
- [ ] **B-C15** `reasoning?` turn DTO field (C-30): additive optional
  `reasoning?: string` on `Turn` in `shapes/session.ts` (per-turn
  reasoning/effort echo, distinct from catalog `reasoningLevels`);
  absent = unknown, never fabricated client-side, unknown values
  preserved verbatim. Firm type here in F2; the consumer
  (conversation C-30) mounts in PLAN F21 on this field and backend
  population stays gated — B-C15 is the F21-T7 prerequisite seam
  (flow-fix F-02). — conversation C-30; set3-07 effort honesty. —
  status: to-implement (F2 type; population sequenced F21).

### Media wire types (B-M)

- [ ] **B-M1** One internal image representation, encoded at the route
  edge; persistence round-trip covers every variant including `detail`
  and URL references. — set4-02 §Transferable rule 1. — status:
  to-implement.
- [ ] **B-M2** Tool-returned image normalisation type
  (`{type:"image",data,mimeType}` → internal representation) plus a typed
  text-alternative fallback shape for non-vision routes. — set4-02
  §Transferable rule 7 (type/boundary half; gating in session). —
  status: to-implement.
- [ ] **B-M3** Never-silent-strip contract in types: no bridge serializer
  array→string-drops parts; text-only destinations refuse or substitute a
  labelled derived-text part carrying the §Media provenance shape.
  — set4-01 rules 3–4 (type half; enforcement in session transports). —
  status: to-implement.
- [ ] **B-M4** Attachments additive beside string `Turn.content`
  (optional field, upload-id references only — never `blob:` URLs or raw
  base64 in the persisted record shape bridge mirrors). — set4-02
  §Transferable rule 5; set4-01 rules 2–4. — status: to-implement.

### Errors & governance (B-E, B-G)

- [ ] **B-E1** Error taxonomy — **single source (G-38/X-03):** bridge
  defines **no second taxonomy**. The normative code union is owned by
  errors-observability E1 (F14a): `connect | timeout | http-status |
  stream-interrupted | cancelled | auth-denied | sandbox |
  capability-denied | cold-start-html | unknown` (local codes
  `local-unreachable | local-model-missing |
  local-capability-unsupported` **REJECTED/absent under D-LOCAL=B**,
  decided 2026-12-06 — never mirrored). `faults.ts`
  mirrors that union exactly (plus `willRetry` as a TS-side field on the
  surfaced error, X-04 — never a wire field) and the message renderings
  keyed on `code`; session/UI route on `code`, today's plain strings
  become renderings. The d1 uppercase names (`MODEL_UNAVAILABLE`,
  `NO_TOOL_SUPPORT`, `CONTEXT_EXCEEDED`, `LOCAL_UNREACHABLE`) are
  **retired as wire values**; they may survive only as TS display keys
  behind a fixture-checked mapping table in `faults.ts` where each maps
  to exactly one E1 code. Overload (429) routes through E1's
  `ServerDirected` retry row, never a generic failure. — d1
  §Transferable 7; research-gaps (b)/(c). — status: to-implement
  (depends on errors F14a E1 decision note).
- [ ] **B-E2** Capability-fetch failure must become observable through the
  message-only diagnostics seam (§B-S7) without changing wrapper return
  shapes — no silent empty-catalog fallback. — set1-14 §Transferable
  bullet 6; d1 §Transferable 7. — status: to-implement.
- [ ] **B-G1** Characterisation fixtures **before** greenfield files land:
  hand-authored golden invoke arguments/results per wrapper and per type,
  written from P0 + the maps (the oracle cannot be captured from deleted
  code and is never auto-regenerated). — delegation playbook rule 4
  (adapted: oracle = frozen contract + map-derived expectations). —
  status: to-implement.
- [ ] **B-G2** One writer owns `bridge/`; implementing PR ≤ ~600 changed
  lines excluding fixtures; no `packages/chat-ui/**` edit from this
  folder (shared UI is website-first). — delegation playbook rules 2, 5 +
  Boundaries. — status: to-implement (process gate on the implementing PR).


### Late phases sequenced by the undefer revision (B-U/B-S14 — PLAN F17–F22, before F16b)

Sequenced after the firm F2 surface below; dependencies are earlier
folders only (rust RP-U* host halves + session consumers land in the
same folder). No new command strings except `code_read_spill` (B-U4).

- [ ] **B-S14** Parallel-read admission types (PLAN F19): additive
  fields on `shapes/run.ts` for a bounded ticket-keyed batch — batch id,
  per-ticket order index, barrier kind (`read` only; edit/check are
  barriers) — mirroring rust RP-H7 admission (cap 4) so session's
  toolScheduler (S2-14) can submit a read batch and commit results in
  ticket order. No new command: rides `code_prepare_tool`/
  `code_execute_tool` per ticket. Fixture: batch envelope round-trips;
  a write-kind ticket in a read batch is a type-level impossibility.
  — eng-09 Phase 1. — status: to-implement (F19).
- [ ] **B-U1** Extensions types + port (PLAN F17): `shapes/extensions.ts`
  (skill summary `{name, description, path}`, policy flags
  `allowImplicitInvocation`/`modelInvocable`/`userInvocable` as data,
  MCP server descriptor `{id, name, generation, tools[]}` with
  server-qualified names `mcp__<server>__<tool>`, hook checkpoint
  result `continue|block(reason)|addContext`, ACP capability-negotiation
  records with omitted = unsupported) + `ports/extensions.ts` wrappers
  over existing commands only (skills catalogue rides
  `code_project_context` notices/shape extension; MCP/checkpoint are
  host-internal, surfaced via run results). Retire-loudly: a removed
  skill appears as an explicit retirement entry in the next snapshot
  type (`retiredSkills[]`), never silent absence. — ref-13 patterns
  3–6; p6 patterns 1/2/5. — status: to-implement (F17).
- [ ] **B-U2** Delegation types + port (PLAN F18): `shapes/delegation.ts`
  (child descriptor snapshot `{version, provider, model, effort,
  persona, toolFilter}`, reserve result, child result
  `{output, structured?, diagnostic ≤4096 B, stopReason}`, depth floor,
  job record `{id, kind, state: running|stopping|completed|failed,
  reported}`, worktree-per-run `{worktreePath, branch, baseSha,
  taskId}`) + `ports/delegation.ts` over existing commands only
  (`code_begin_run` additive descriptor field, `code_worktrees`/
  `code_switch_worktree` additive run fields — no new command strings,
  per ref-11 "existing shapes"). — ref-11 six patterns; ref-08
  patterns 1–6; x4 F1/F2. — status: to-implement (F18).
- [ ] **B-U3** Actuation types + port (PLAN F20): `shapes/actuation.ts`
  (closed browser action enum `navigate|click|type|fill|select|press|
  snapshot|screenshot|console|network|tabs` — no arbitrary-JS action,
  per-origin approval key `{environment, protocol, host, port}`,
  screenshot ref `{path, width, height, costClass}`, agent-PTY session
  ref + readiness reason `timeout|inferred_idle`) +
  `ports/actuation.ts` over the ticket path only (`code_prepare_tool`/
  `code_execute_tool` with new tool kinds; the model never calls
  `terminal_write`). — eng-12b prerequisites 1–7; eng-11 pattern 4.
  — status: to-implement (F20).
- [ ] **B-U4** Spill port (PLAN F22, additive pin): `ports/spill.ts`
  wrapping the one new command `code_read_spill(locator)` (+ shapes in
  `shapes/media.ts`: spill locator `{locator, bytes, retrievalHint}`,
  preview priced inside the 16 KiB model-facing cap). Locator reads are
  exempt from re-spilling (read→spill→read loop guard, ref-05 spill).
  — ref-05 spill model; eng-10 disk/spill rows. — status:
  to-implement (F22; command pin in PLAN §1).
- [ ] **B-U5** Worktree-create + host-seam wrappers (flow-fix
  F-02/F-03/F-04), two sequenced legs: **Leg A (before F8):**
  `code_worktree_create {root, name, branch, baseRef}` wrapper in the
  existing `ports/versioning.ts` — built only on practices P14
  ratification recorded in 16a (rust RP-D7 reopen-before-F8 slot;
  PLAN §1 35th pin; refused ⇒ wrapper absent and A-01 expects no such
  string). **Leg B (PLAN F21/F22):** new `ports/hostSeams.ts` —
  RP-U22 speech seam (IPC-only: capability rides the existing
  execution-capabilities additive field, transcripts enter via the
  existing turn path), RP-U23 external-editor (`code_open_external_editor`
  additive pin, sole occurrence here), RP-U24 typed `FolderResult`
  return on the existing folder commands (no new string, F22),
  RP-U25 LSP-host shapes on existing search/read responses (IPC-only,
  F22), RP-U26 second-window seam via the platform window API
  (IPC-only), RP-U27 V-22 picker injection via the existing preview
  inspect channel (IPC-only; lands F11, before its F21 consumers),
  RP-U28 native drag-drop fallback via platform drag-drop events
  (IPC-only, F22). No other new command strings. Fixtures: leg-A
  create-argument goldens (only when ratified); leg-B wrapper goldens
  per seam plus the A-01 grep proof. — conversation C-32, multimodal
  M-19, search SE-13, shell S-16, verification V-22, files F-12. —
  status: to-implement (leg A before F8 iff P14 ratifies; leg B
  F21/F22, RP-U27 leg F11).

## File manifest (greenfield — new structures, not copies)

Grouping principle: one port file per operation lifetime; one shapes file
per wire-record owner; pure helpers separate from invoke calls. This
spec's own size rule: one responsibility per file, ≤300 lines target per
file (review at 400) so no file becomes a second seam.

| New file | Responsibility (tasks) | Budget |
|---|---|---|
| `src/code-mode/bridge/index.ts` | Public barrel only; no logic (B-F1). | ≤80 |
| `src/code-mode/bridge/ports/projects.ts` | Projects/files/search wrappers, 10 commands (B-F1). | ≤300 |
| `src/code-mode/bridge/ports/proposals.ts` | Stage/changes/review/undo/forget + `code_project_context` (B-F1, B-F5). | ≤250 |
| `src/code-mode/bridge/ports/versioning.ts` | Git status/actions, PR context/open, worktrees/switch (B-F1); `code_worktree_create` wrapper, P14-conditional (B-U5 leg A, before F8). | ≤300 |
| `src/code-mode/bridge/ports/runs.ts` | Begin/prepare/execute/end + execution capabilities, channel-typed (B-F1, B-F4, B-E2). | ≤300 |
| `src/code-mode/bridge/ports/terminal.ts` | Terminal host commands (`terminal_start/write/resize/close/list`, M-13 additive pins; shapes RP-F9a) (B-F1). | ≤200 |
| `src/code-mode/bridge/ports/preview.ts` | 4 preview wrappers with event channel (B-F1, B-F4). | ≤200 |
| `src/code-mode/bridge/shapes/session.ts` | `Turn` (incl. additive `reasoning?`, B-C15), `ToolCall`, approvals, route-truth + attachment fields (B-F2, B-C14, B-M4). | ≤300 |
| `src/code-mode/bridge/shapes/catalog.ts` | `CodingModel`, all §Modality descriptors (B-C1…B-C10, B-C12, B-C13; `LocalCatalogEntry` **rejected under B-C11/D-LOCAL=B**, not defined here). | ≤400 |
| `src/code-mode/bridge/shapes/media.ts` | Image representation, derived-text provenance, tool-image shapes (B-M1…B-M3). | ≤250 |
| `src/code-mode/bridge/shapes/project.ts` | `ProjectContext`/`ProjectSource`, file/search result types (B-F5). | ≤300 |
| `src/code-mode/bridge/shapes/proposal.ts` | `ChangeView` and proposal/review result types (B-F2). | ≤250 |
| `src/code-mode/bridge/shapes/versioning.ts` | `GitSummary`, PR and worktree result types (B-F2). | ≤300 |
| `src/code-mode/bridge/shapes/run.ts` | Run key, prepared-ticket, tool-decision, execution-capability types (B-F2). | ≤250 |
| `src/code-mode/bridge/shapes/preview.ts` | Preview event/action/report types (B-F2). | ≤250 |
| `src/code-mode/bridge/approval.ts` | Pure approval prompt/detail/options builder (B-F3). | ≤250 |
| `src/code-mode/bridge/faults.ts` | Exact mirror of errors-E1 code union + message renderings + diagnostics mapping; defines no second taxonomy (B-E1, B-E2, B-S7). | ≤200 |
| `src/code-mode/bridge/ports/extensions.ts` | Skills/MCP/hooks/ACP wrappers over existing commands (B-U1, F17). | ≤250 |
| `src/code-mode/bridge/shapes/extensions.ts` | Skill/MCP/checkpoint/ACP-negotiation types (B-U1). | ≤300 |
| `src/code-mode/bridge/ports/delegation.ts` | Child-run/job/worktree-per-run wrappers over existing commands (B-U2, F18). | ≤250 |
| `src/code-mode/bridge/shapes/delegation.ts` | Descriptor snapshot, child result, job + worktree-run records (B-U2). | ≤300 |
| `src/code-mode/bridge/ports/actuation.ts` | Browser/agent-PTY tool wrappers via ticket path only (B-U3, F20). | ≤250 |
| `src/code-mode/bridge/shapes/actuation.ts` | Closed action enum, per-origin approval key, screenshot/PTY refs (B-U3). | ≤300 |
| `src/code-mode/bridge/ports/spill.ts` | `code_read_spill` wrapper only (B-U4, F22). | ≤150 |
| `src/code-mode/bridge/ports/hostSeams.ts` | Host-seam wrappers: `code_open_external_editor` (RP-U23 pin) + IPC-only seams RP-U22/U24/U25/U26/U27/U28 wrappers/shapes (B-U5 leg B, F21/F22; RP-U27 leg F11). New file counted in PLAN §6 F21. | ≤250 |
| `src/code-mode/bridge/*.test.ts` (beside modules) | Hand-authored golden fixtures (B-G1); no live backend. | ≤300 each |

No other file may be created in this folder. Forbidden here: React,
IndexedDB/`localStorage`, bridge-issued `fetch` (account transport is
`src/runtime`), cookie/header construction, any credential material.

## Boundaries (frozen contract)

1. **Command names/shapes frozen** (§Frozen contract). Argument names and
   camelCase serde fields change only by recorded decision, both sides
   together.
2. **`ApiEvent` frozen**: four variants (§B-S1); the error variant's
   additive coded fields are the recorded E1 exception (owner:
   errors-observability, Phase-0 note). B-S4 (`seenChunk`, F14a) changes
   no variant and no wire shape.
3. **Cookies Rust-only**: never in a bridge type, argument, log, event, or
   return value (§Host platform contracts).
4. **Label gate**: `main` webview only (B-S12); bridge never invokes from
   preview or other surfaces.
5. **Additive-only type evolution**: new catalog/turn fields optional;
   absent = unknown (B-C3/B-C10); unknown Rust fields preserved by
   session storage, never stripped by a wrapper.
6. **No silent capability fallback**: absent/unknown (`tools`,
   modalities, limits) surfaces as unknown; the only sanctioned silent
   default is the client transport ceiling inside session budgeting
   (B-C5).
7. **`packages/chat-ui` untouched** from here (website-first boundary,
   delegation playbook §Boundaries).

## Acceptance criteria (checkable)

- [ ] **A-01** Command-string audit (decision-parameterised, G-41):
  the `code_*` strings under `src/code-mode/bridge/` equal 28
  `code_*` (project-matches approved **and** P14 `code_worktree_create`
  ratified), 27 (exactly one of those gates), or 26 (neither) — **no
  local addition** (`code_local_*` rejected/absent under D-LOCAL=B is
  the expected audit result) — and the preview wrappers equal the 4-name list;
  the 5 `terminal_*` strings appear only in `ports/terminal.ts`;
  `code_worktree_create` appears only in `ports/versioning.ts` and
  only after P14 ratification (refused ⇒ its absence is the expected
  audit result); the F21 additive pin `code_open_external_editor`
  appears only in `ports/hostSeams.ts` (counted from F21 onward —
  before F21, its absence is expected); the F22 additive pin
  `code_read_spill` appears only in `ports/spill.ts` (counted from
  F22 onward — before F22 lands, its absence is the expected audit
  result). No other command string exists in the folder.
- [ ] **A-02** Every port wrapper is a one-line typed `invoke` delegation
  (or the pure builder in `approval.ts`); precise-pattern audit (G-42):
  grep for import/call sites — `from ".*(localStorage|indexedDB)"`,
  `localStorage\.`, `indexedDB\.`, `fetch\(`, `headers\s*[:=]` header
  construction, `cookie` as identifier/value (not substring) — returns
  nothing outside an allowlisted prose mention (diagnostics prose in
  `faults.ts` may name the word `cookie` in a comment; code may not)
  (B-S7, B-S10, manifest bans).
- [ ] **A-03** `CodingModel` is defined exactly once (in
  `shapes/catalog.ts`) and carries every B-C1…B-C9 optional field; a
  fixture with `tools: undefined` is type-distinguishable from
  `tools: false` and from `inputModalities` absent vs `[]` (B-C4, B-C10).
- [ ] **A-04 [REJECTED under D-LOCAL=B]** `LocalCatalogEntry` — absent:
  B-C11 rejected (2026-12-06), no such type is defined or accepted in
  `shapes/catalog.ts`; account `CodingModel` tri-state is A-03 above.
- [ ] **A-05** Frozen-boundary fixtures: string-content `Turn` records
  deserialize unchanged; `servedModel`/`fallbackFrom`/attachments
  round-trip when present and are absent (not invented) when not
  (B-F2, B-C14, B-M4).
- [ ] **A-06** Image fixtures round-trip all representation variants
  (bytes, uploadId, URL) including `detail`; numeric accounting fixtures
  pass (`gpt-6-astra` high 1024×1024 → 1,229; GPT-4o high 1920×1080 →
  1,105; DeepSeek 2000×2000 and 5000×5000 ≤1024 after resize, G-35);
  the text-only serializer refusal fixture proves refusal, not
  stripping (B-M1, B-M3).
- [ ] **A-07** Streaming fixtures (scripted channel, no live network):
  ids differ across simulated retries (B-S2); post-`end` chunk ignored
  (B-S3); error-after-first-chunk surfaces as body error with no second
  attempt (B-S4 — evidence is F14a's, linked, not required at F2 exit);
  double-cancel harmless (B-S6); pre-status error rejects status while
  HTTP 5xx still resolves a `Response` (B-S8); preview close ⇒ listener
  gone and late event ignored (B-S13/G-40).
- [ ] **A-08** No-new-variant audit: both `ApiEvent` mirrors still yield
  exactly `status|chunk|end|error`, and every error payload carries
  `code`+`phase` (fixture-checked, X-02) (B-S1).
- [ ] **A-09** Approval-builder goldens per tool kind match the B-F3
  option/detail table in this spec (`Approve once` / `Approve for this
  path or program` / `Decline with reason` / `Skip`); oracle
  hand-authored, not regenerated (B-F3, B-G1/V-10).
- [ ] **A-10** Error-code fixtures: each E1-mirrored code in `faults.ts`
  renders its message, incl. `sandbox`, `capability-denied`,
  `willRetry` carried TS-side; local codes are **absent/rejected under
  D-LOCAL=B** (no fixture, no rendering); unknown Rust strings map to generic text without leaking
  arguments (B-E1, B-S7).
- [ ] **A-11** Size ratchet: every manifest file within budget, or a dated
  baseline reason recorded in the implementing PR; typecheck/build green.
- [ ] **A-12** Combined-tree gate green on the integration branch before
  any "done" claim; recorded as implemented-unverified until a human-gated
  live exercise — a build is not live proof (delegation playbook
  §Execution loop, §Boundaries).

- [ ] **A-13** Late-phase types (F17–F22): extension/delegation/
  actuation shape fixtures round-trip (skill retirement entry, child
  result diagnostic cap 4096 B, closed action enum rejects arbitrary-JS
  members at compile time, spill locator preview priced ≤16 KiB);
  grep confirms no `code_*` string outside B-F1/A-01's audited set
  except `code_read_spill` in `ports/spill.ts` and
  `code_open_external_editor` in `ports/hostSeams.ts` (B-S14,
  B-U1…B-U5).

## Status

Spec complete 2026-12-06 (undefer revision same date). Greenfield implementation not started.
**48 tasks: 46 to-implement, 1 rejected, 1 blocked** — B-C12, **blocked on PLAN §2
B-CAT** (proposal: practices P13; website backend
modality/served-model contract); B-C11 **rejected under D-LOCAL=B**
(2026-12-06, local-only). B-S12 (RP-F2) and B-C13 (RP-A9) are
internal dependencies, not blockers (BL-01/BL-02). Implementation order inside the
folder: `shapes/*` → `approval.ts`/`faults.ts` → `ports/*` → barrel →
fixtures, wired only against the frozen §Frozen contract.
