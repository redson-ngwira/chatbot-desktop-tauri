# bridge — implementation spec (folder 2: typed frontend seam over frozen Rust APIs)

Status: **spec complete, greenfield implementation not started.** Date: 2026-12-06.
Governs: `src/code-next/bridge/` only. Order: folder 2 in
`docs/implementation/README.md` (after `rust-platform/`, before `state/`+`session/`).

> **Greenfield rule (binding, coordinator order 2026-12-06).** This folder is
> implemented **greenfield from the researched principles cited below** — new
> files and structures designed from this spec. It is **NOT a port** of the
> current `src/code-next/bridge/` files or of any old `src/code/` files. The
> existing tree may be cited only for **frozen contracts** (command
> names/shapes, channel shapes, and test-pinned strings in
> `docs/code-rewrite-p0.md`). Every task below is derived from a transferable
> item in a cited map, not from the current file structure. Status
> `done-in-current-tree` means only that the frozen contract / behavior is
> already evidenced in the existing tree; the greenfield files must still be
> written fresh from this spec and re-prove it under Acceptance criteria.
> Existing files are deleted folder-by-folder at cutover, never copied.

## Purpose

`bridge/` is the single frontend seam between the Code workspace UI/session
layer and the Rust host. It owns: (1) one typed wrapper per frozen Tauri
command (`docs/code-rewrite-p0.md`: 30 `code_*` + 4 `preview::*`), with command
names and argument/result shapes byte-compatible with the host; (2) the wire
types that mirror Rust structs (`src-tauri/src/code/**`, `src-tauri/src/preview/**`),
including the **model/session catalog types** whose modality fields the
session layer budgets and gates against; (3) the pure approval-prompt builder
that sits immediately before `prepareTool`/`executeTool`; and (4) the
*contract statement* for host-Rust streaming (`Channel<ApiEvent>`, request-id
reservation, cancellation, diagnostics) which the bridge consumes but does not
own. It owns no React state, no storage, no session loop, no rendering, and no
credentials: session cookies stay in Rust
(`docs/reference-agent-map/18-host-integration/map.md` §Transferable,
`docs/second-agent-map/d1-config-providers-deep/map.md` §Transferable ¶Boundaries).

Design drivers, in citation order: frozen command/persistence contract
(`docs/code-rewrite-p0.md`); typed-ops/events with reserve-before-await and
no-retry-past-first-chunk (`docs/reference-agent-map/14-streaming-events-protocol/map.md`
§Transferable); composition-root / label-gate / host-vs-session-plane ownership
(`docs/reference-agent-map/18-host-integration/map.md` §Transferable);
catalog-as-advisory with tri-state capabilities and a single resolver-fed
`CodingModel` (`docs/engineering-deep-map/07-model-selection-places/map.md`
§Transferable, `docs/second-agent-map/d1-config-providers-deep/map.md`
§Transferable); per-route modality catalog schema
(`docs/multimodal-masscode-map/07-model-modality-capabilities/map.md`
§Catalog schema recommendation + §Transferable; `docs/multimodal-masscode-map/01-input-text-only/map.md`
§Transferable rules 1–3, 8–9); smallest-route budgeting inputs
(`docs/engineering-deep-map/06-context-windows-models/map.md` §Transferable
plan item 1); text-only fail-closed posture
(`docs/multimodal-masscode-map/01-input-text-only/map.md`); image
representation/encoding split (`docs/multimodal-masscode-map/02-input-images-vision/map.md`
§Transferable rules 1, 7). Folder discipline, characterisation-first, and
one-writer-per-folder come from `docs/delegation-playbook.md` and
`docs/implementation/README.md`.

## Source maps (exact paths — read in full before writing this folder)

At-large indexes (all four sets + governing docs):

- `docs/reference-agent-map/README.md` — set-one index; cross-cutting lessons 1–6.
- `docs/second-agent-map/README.md` — set-two index (d1 row in §Deeper pass).
- `docs/engineering-deep-map/README.md` — set-three index (06/07/08 rows).
- `docs/multimodal-masscode-map/README.md` — set-four index (01/02/07 rows; cross-cutting multimodal rules).
- `docs/delegation-playbook.md` — coordinator/worker/verifier roles, freeze-first, ≤600-line slices.
- `docs/code-rewrite-p0.md` — frozen 34-command list, persistence keys, security invariants.
- `docs/implementation/README.md` — folder order (bridge = folder 2), spec-before-code rule.

Fully read, governing this spec:

- `docs/reference-agent-map/14-streaming-events-protocol/map.md` — ApiEvent, reserve-before-await, seenChunk, cancel, diagnostics.
- `docs/reference-agent-map/18-host-integration/map.md` — composition root, initialized gate, label gate, plane ownership, no localhost server.
- `docs/engineering-deep-map/06-context-windows-models/map.md` — smallest-route semantics, byte-ceiling rule, budget-status (§Transferable plan 1–6).
- `docs/engineering-deep-map/07-model-selection-places/map.md` — catalog anatomy, tri-state tools, resolver, picker honesty (§Transferable plan 1–9).
- `docs/second-agent-map/d1-config-providers-deep/map.md` — advisory catalog, origin-stamped cache identity, snapshot-per-turn, stable error codes (§Transferable 1–7).
- `docs/multimodal-masscode-map/01-input-text-only/map.md` — fail-closed modality, never-silent-strip, derived-text provenance (§Transferable rules 1–9).
- `docs/multimodal-masscode-map/02-input-images-vision/map.md` — one image representation, encode-at-edge, tool-image gating (§Transferable rules 1–8).
- `docs/multimodal-masscode-map/07-model-modality-capabilities/map.md` — modality matrix, catalog schema fields, attach-time checks (§Catalog schema recommendation, §Transferable 1–7, Tavily supplement §1–6).
- Supporting (cited for budgets/planes only): `docs/file-size-guidelines/map.md` (budgets), `docs/reference-agent-map/02-session-turn-model/map.md` (Turn shape that bridge types must mirror additively).

Verified frozen-contract endpoints (exist on disk, read 2026-12-06):
`src-tauri/src/lib.rs` (78 lines; command registration + `label == "main"` gate),
`src-tauri/src/api/commands.rs` (111), `src-tauri/src/api/events.rs` (23),
`src-tauri/src/api/proxy.rs` (66), `src/runtime/request.ts` (170),
`src/runtime/events.ts` (16), `src/runtime/retry.ts` (42),
`packages/chat-ui/src/shared/types.ts` (170; `ModelInfo` at lines 19–38 is the
already-fetched catalog shape Code must stop discarding). These are contract
evidence only — none is copied.

## Current code — existing tree (to be replaced folder-by-folder, NOT copied)

Measured 2026-12-06 (`wc -l`). Cited solely to extract the frozen contract
(command names/shapes) and to size the replacement; no structure below is a
template for the greenfield manifest.

| Existing file (replaced, not copied) | Lines | Frozen-contract evidence extracted |
|---|---|---|
| `src/code-next/bridge/api.ts` | 18 | Barrel re-export pattern only. |
| `src/code-next/bridge/api-files.ts` | 82 | 10 wrappers: `code_open_folder, code_root, code_projects, code_reopen_project, code_list_files, code_read_file, code_read_document, code_find_paths, code_search_files, code_project_matches`. |
| `src/code-next/bridge/api-git.ts` | 74 | 6 wrappers: `code_git_status, code_git_action, code_pull_request_context, code_open_pull_request, code_worktrees, code_switch_worktree`. |
| `src/code-next/bridge/api-execution.ts` | 249 | 14 wrappers: `code_stage_document, code_changes, code_review, code_undo, code_forget_edit, code_project_context, code_begin_run, code_prepare_tool, code_execute_tool, code_end_run, code_local_models, code_local_turn, code_cancel_local_turn, code_execution_capabilities`; plus pure `buildApproval` (no command). |
| `src/code-next/bridge/api-preview.ts` | 37 | 4 wrappers: `code_open_preview, code_control_preview, code_inspect_preview, code_close_preview`. |
| `src/code-next/bridge/types.ts` | 75 | Barrel over the four type modules below. |
| `src/code-next/bridge/types-files.ts` | 80 | `ProjectContext/ProjectSource{truncated,notices}` shapes. |
| `src/code-next/bridge/types-git.ts` | 109 | Git/PR/worktree wire shapes. |
| `src/code-next/bridge/types-execution.ts` | 77 | `RunKey, Prepared{ticket,needsApproval}, ToolDecision, ExecutionCapabilities`. |
| `src/code-next/bridge/types-preview.ts` | 64 | Preview event/action/page-report shapes. |
| `src/code-next/bridge/types-session.ts` | 66 | `Turn{role,content:string,calls?,toolId?,failed?,trace?}`, `ToolCall`, approvals, and the **problem**: `LocalModel{id,inputTokens}` only and `CodingModel = LocalModel` — every modality/context/tool field present in `/session` is dropped here. |

Verified gaps that the task list closes (evidence, not porting targets):
no `vision/pdf/inputModalities/contextWindow/maxOutputTokens/tools/with-media`
field anywhere under `bridge/` (grep, 2026-12-06); duplicate `CodingModel`
definition also exists in the session tree (one-definition task B-19);
`seenChunk` does not exist in `src/runtime/request.ts` (B-09); no logging
(`console.`) exists in `bridge/` today (B-13 evidence).

## Complete task list

Status vocabulary (exact): `done-in-current-tree` (frozen contract evidenced;
greenfield re-implementation + acceptance still required) / `to-implement` /
`deferred-with-reason` / `blocked-backend-or-user`. Every transferable item
governing `bridge/` from the cited maps is one task; items whose *consumer*
lives in session/state say so and cross-reference the owning spec.

### Frozen command surface (P0)

- [ ] **B-01** One typed wrapper per frozen command — all 34 (30 `code_*` + 4 `preview::*`), names/shapes unchanged, grouped by host domain (files/projects, git/PR/worktrees, changes/context, execution, local model, preview). — `docs/code-rewrite-p0.md` §Frozen contract; set-one `18` boundaries. — status: done-in-current-tree (34/34 wrappers evidenced above; greenfield files re-prove each).
- [ ] **B-02** Barrel module re-exports domain modules so existing import paths (`bridge/api`, `bridge/types`) keep working during strangler cutover; no wrapper logic in the barrel. — `docs/delegation-playbook.md` rule 3 (interface before implementation); `docs/code-rewrite-p0.md` (new tree mirrors shapes at bridge boundary). — status: done-in-current-tree.
- [ ] **B-03** Approval-prompt construction (prompt/detail/options per tool kind) is pure bridge logic issuing no command, living beside `prepareTool`/`executeTool`; approval remains a *request* that blocks work, never a notification. — set-one `14` §What it does (server-initiated requests), §Transferable. — status: done-in-current-tree (behavior evidenced; greenfield rewrite from acceptance A-09).
- [ ] **B-04** Channel-typed wrappers: `executeTool` output `Channel<CommandOutput>`, `localTurn` text `Channel<string>`, `openPreview` events `Channel<PreviewEvent>` — channels are parameters, never stored globally. — set-one `14` §Transferable (binary-safe chunks), `18` §Transferable (in-process channel). — status: done-in-current-tree.
- [ ] **B-05** `readExecutionCapabilities` failure fallback (`noExecution`) must become observable through the message-only diagnostics seam (B-13) without changing its return shape. — set-one `14` §Transferable (diagnostics without payloads); d1 §Transferable 7 (route on codes, not silent text). — status: to-implement.

### Streaming & host contract (consumed by bridge, owned with Rust/runtime)

- [ ] **B-06** Preserve `ApiEvent {status|chunk|end|error}` exactly; add **no** new variant for transport-death/local errors. — set-one `14` §Transferable (last bullet) + §Local bridge; set-one `18` boundaries. — status: done-in-current-tree (`src/runtime/events.ts:2–6`, `src-tauri/src/api/events.rs:10–23` verified).
- [ ] **B-07** Reserve-before-await correlation: every request-scoped id is minted/reserved before any await and never reused across retries, so a late cancel cannot hit a newer attempt. Bridge contract: wrappers taking a `requestId` document "caller mints fresh per attempt"; Rust `api_request` reserve + transport mint are the verified instances. — set-one `14` §Transferable bullet 1; set-one `18` bullet 3. — status: done-in-current-tree (contract evidenced in Rust + session transport).
- [ ] **B-08** Status gates body; `end` is authoritative; post-terminal non-error events are ignored (`terminal` guard); completed item wins over deltas. — set-one `14` §Transferable bullet 2. — status: done-in-current-tree (`src/runtime/request.ts` status-promise + terminal guard verified).
- [ ] **B-09** **No retry past first chunk:** add a `seenChunk` gate in the host runtime `attempt` — once `status` resolved *and* a chunk enqueued, a channel `error` surfaces as a body error, never a silent restart behind the same `Response`. Pre-status retry policy in `retry.ts` unchanged. Owner: host-runtime slice (`src/runtime/request.ts`, outside this folder); bridge/session consume it. — set-one `14` §Transferable bullet 3. — status: to-implement (verified absent: no `seenChunk` in tree).
- [ ] **B-10** Binary-safe chunks stay base64 on the wire (`chunk.data`); any coalescing is consumer-side with a byte cap, never by enlarging bridge messages. — set-one `14` §Transferable bullet 4. — status: done-in-current-tree (wire preserved; consumer cap is session task SE-STR-4).
- [ ] **B-11** Bounded queues: if Code streaming grows, drop optional progress and disconnect only the slow consumer (never the process). — set-one `18` bullet 3; set-one `14` §Failure (lag signalled, queues bounded). — status: deferred-with-reason (no bounded-queue disconnect in `proxy.rs` today; trigger = measured Code streaming volume, per delegation size discipline).
- [ ] **B-12** Cancel is idempotent and local-first: remove-then-abort Rust-side; TS fires cancel from stream-cancel/abort/enqueue-failure, swallows errors, preserves `abortError(signal)`. Bridge exposes `cancelLocalTurn(requestId)` with exactly this semantics. — set-one `14` §Transferable bullet 5; set-one `18` bullet 8. — status: done-in-current-tree.
- [ ] **B-13** Diagnostics without payloads: transport/bridge errors carry a message string only — never headers, cookies, bodies, or tool arguments; cookies applied/saved Rust-side only, before `Status`. — set-one `14` §Transferable bullet 6; set-one `18` §Transferable (cookies). — status: to-implement (no `console.` in bridge today is evidence, not a guarantee; add the lint/review rule + B-05 wiring).
- [ ] **B-14** Transport death ≠ HTTP failure, UI-side only: channel `error` before `status` rejects the status promise; HTTP 5xx still yields an inspectable `Response`. — set-one `14` §Transferable bullet 7. — status: done-in-current-tree.
- [ ] **B-15** Webview label is the connection gate: bridge invoke paths assume/rely on the Rust `label == "main"` rejection; preview data is served via Rust handlers, never by relaxing the label or injecting tokens/cookies into preview JS. — set-one `18` bullet 5 + boundaries. — status: done-in-current-tree (`src-tauri/src/lib.rs` gate verified).
- [ ] **B-16** In-process by default: no localhost Code server; Tauri `invoke`+`Channel` plus the `request()` `Response` shim is the sole adapter. — set-one `18` bullet 7. — status: done-in-current-tree.
- [ ] **B-17** Capability filtering at the router seam: JS-declared path/method/headers sanitized both sides (hop-header strip in TS, cookie/header discipline in Rust); secrets added only in Rust; cookie headers never cross the JS seam in either direction. — set-one `18` bullet 4. — status: done-in-current-tree.
- [ ] **B-18** Host-vs-session plane: shared registries (cookies, active requests, runs) stay in Rust `.manage()` stores keyed by task/run; bridge passes tickets/ids by value and stores no credential, ticket, or run state of its own. — set-one `18` bullet 6. — status: done-in-current-tree (audit rule for greenfield files).

### Model catalog types — stop discarding fetched fields (set3-07, set4-07, d1)

- [ ] **B-19** Exactly **one** `CodingModel` definition governs account + local, retaining at least `label, provider, providerLabel, description, contextWindow, maxOutputTokens, tools, configured, unavailableReason` beside `codingInputTokens`, all optional. Kills both the bridge alias (`CodingModel = LocalModel`) and any second session-side definition. — set3 `07` §Transferable 1; set4 `07` §Transferable 1; d1 §Transferable 1. — status: to-implement.
- [ ] **B-20** Retain modality booleans-in-transition: `vision, pdf, audio?, video?, maxImages?` on the catalog type (Chat `ModelInfo` already fetches them today), derived client-side from the tri-state fields in B-21; never infer from id substrings. — set4 `07` §Transferable 1; set4 `01` §Transferable rule 1. — status: to-implement.
- [ ] **B-21** Tri-state modalities, split in/out: `inputModalities?: ("text"|"image"|"pdf"|"audio"|"video")[]`, `outputModalities?: (...)[]` where **absent = unknown**, explicit array without a member = unsupported. Replaces required `vision`/`pdf` booleans as the source of truth (booleans become derived). — set4 `07` §Catalog schema recommendation bullet 1; set3 `07` §Catalog anatomy (tri-state). — status: to-implement (client type now; backend supply is B-30).
- [ ] **B-22** Tools-per-media flags: existing `tools?: boolean` plus `toolsWithImageInput?`, `toolResultImages?`, tri-state (absent = unknown, excluded from agent defaults). — set4 `07` §Catalog schema bullet 2; set3 `07` §Transferable 3. — status: to-implement.
- [ ] **B-23** Per-modality limits, nullable and never invented: `maxImagesPerRequest?, maxImageBytes?, maxImageDimensionPx?, maxPdfPages?, maxPdfBytes?, maxAudioSeconds?, maxVideoSeconds?, maxVideosPerRequest?, maxRequestBytes?`. Missing renders as "limit unknown" and falls back to client transport ceilings (148K account / 224 KiB local), never an assumed provider maximum. — set4 `07` §Catalog schema bullet 3. — status: to-implement.
- [ ] **B-24** Per-image token accounting descriptor: `imageTokens?: { mode: "fixed"|"patch-formula"|"tile-formula"|"processor-configurable"|"unknown", patchPx?, tokensPerTile?, multiplier?, maxTokensPerImage? }` plus `detailLevels?` where the client must choose detail. Formulas per set4 `02` table + supplement (Anthropic 28px, OpenAI 32px×multiplier/`detail:auto` trap, Gemini 258/tile, DeepSeek resize-to-≤1024, hosted Qwen `h̄·w̄/token_pixels+2`). — set4 `07` §Catalog schema bullet 4; set4 `02` §Image token economics. — status: to-implement.
- [ ] **B-25** Caching descriptor: `promptCache?: { mode: "implicit"|"explicit"|"both"|"unknown", minTokens?, appliesToModalities?: boolean }` — presence of discount only, never a budgeting assumption. — set4 `07` §Catalog schema bullet 5; set3 `06` §Transferable 5. — status: to-implement.
- [ ] **B-26** Route-truth fields: `servedModel` echo + `fallbackRespectsModalities?` + per-field provenance `{ source, verifiedAt }` so dated facts invalidate on catalog refresh instead of rotting in code. — set4 `07` §Catalog schema bullet 6. — status: to-implement (types now; backend echo is B-30).
- [ ] **B-27** Local derivation type: `LocalModel` gains `vision?: boolean` and `tools: boolean` from the same Ollama `/api/show` `capabilities` array Rust already parses; per-image local cost stays `processor-configurable|unknown` unless processor config is read. Producer is the Rust local-model crate (folder 1), not this folder. — set4 `07` §Catalog schema bullet 7 + §Transferable 5; set4 `01` §Transferable rule 8. — status: blocked-backend-or-user (blocked on the Rust producer in folder 1; bridge type widening is to-implement once B-27's shape is frozen here).
- [ ] **B-28** Effective-window input fields: carry `contextWindow` vs `maxContextWindow` semantics distinctly enough for session to derive resolved→usable (×95%) → compact-clamp (90%) inside `historyLimits`; ambiguous shared-pool vs separate-budget fields stay advisory for display until the backend contract is confirmed. — d1 §Transferable 2; set3 `06` §Transferable 1. — status: to-implement.
- [ ] **B-29** Unknown-capability honesty at the type level: `tools === undefined` is a distinct state from `true/false` in every derived picker/default helper the bridge exposes (labelled "(tools unknown)" downstream); type helpers must not collapse tri-state to boolean. — set3 `07` §Transferable 3; d1 §Transferable 1 (absent = unknown). — status: to-implement.
- [ ] **B-30** **Backend contract ask (website repo, tracked by name):** per-model tri-state `inputModalities/outputModalities`, per-modality limits, tools-with-media flags, `servedModel/fallbackFrom` in the turn response, and an explicit fallback rule — candidates must satisfy the request's modality+tools or the turn fails visibly. Until it exists, README/catalog claims read "advertised, not guaranteed". — set4 `07` §Transferable 4; set3 `07` §Transferable 7. — status: blocked-backend-or-user (server-closed website backend; unverifiable from this repo per set4 `07` Open question 9).
- [ ] **B-31** Origin-stamped catalog identity type: cache keys are scoped by `(account-hash, REDCHATS_API_ORIGIN)` and the bridge/catalog type can carry `{ origin, source: "env"|"default" }` (origin is not secret; the cookie is). — d1 §Transferable 1 + 5. — status: blocked-backend-or-user (host must expose origin/source; today `normalize_origin` silently falls back — refuse-with-diagnostic for explicitly-set invalid values is a Rust/host task, folder 1/host).
- [ ] **B-32** Turn route-truth fields (additive, optional): `servedModel?`, `fallbackFrom?` on `Turn`, mirroring Chat `MessageMeta{actualModel,fallbackFrom}`; absent on today's backend, never fabricated client-side. — set3 `07` §Transferable 7; set4 `07` §Catalog schema bullet 6. — status: to-implement (type half; population blocked under B-30).

### Session/image wire types (additive only — string `Turn.content` preserved)

- [ ] **B-33** Attachment/image parts are an **additive optional** field beside string content (e.g. `Turn.attachments?` / content-part union), so today's string transcript, storage, and `modelHistory` projection keep working unchanged; the degrade/refuse decision for text-only routes is recorded on the turn, never re-derived blind from history at replay. — set4 `01` §Transferable rules 2–4; set4 `02` §Transferable rule 5 (never `blob:`/raw base64 in the task record — upload ids only, enforced in session storage). — status: to-implement.
- [ ] **B-34** One internal image representation `{ mime, bytes? | uploadId?, width?, height?, detail? }`, encoded at the provider edge per route (OpenAI `data:`/file_id, Anthropic base64/file_id, Gemini blob/uri, Ollama raw base64 list); round-trip persistence test covers every variant including `detail` (the archived-OpenCode bugs: dropped `detail`, lost URL images). — set4 `02` §Transferable rule 1. — status: to-implement.
- [ ] **B-35** Tool-returned image normalisation type: MCP `{type:"image", data, mimeType}` is normalized at this bridge boundary (vision check + resize before provider happen in session/transport; bridge defines the typed alternative-text fallback shape). — set4 `02` §Transferable rule 7. — status: to-implement.
- [ ] **B-36** Stable error-code type: `MODEL_UNAVAILABLE | NO_TOOL_SUPPORT | CONTEXT_EXCEEDED | LOCAL_UNREACHABLE` (auth stays generic Rust-side); UI/session routes on code, today's plain messages become renderings. — d1 §Transferable 7. — status: to-implement.
- [ ] **B-37** `ProjectContext/ProjectSource` wire shape preserved exactly (`directory, instructions[], files[], notices[]`; `ProjectSource{path,text,truncated}`) — notices are the soft-degradation channel shared by UI and model-visible text. — set4 `01` §Transferable rule 7; set3 `08` §Transferable 3 (Rust budget-priority producer half is folder 1). — status: done-in-current-tree.
- [ ] **B-38** Never-silent-strip contract in types: no bridge serializer may convert a content array to a bare string by dropping parts; text-only destinations refuse or substitute a labelled derived-text part (shape carries filename/method/range/truncation provenance). — set4 `01` §Transferable rule 3 + rule 4 (type half; enforcement in session transport). — status: to-implement.

### Governance (delegation playbook)

- [ ] **B-39** Characterisation fixtures for every wrapper/type (hand-authored golden invoke args/results) exist **before** greenfield files land; oracles are never auto-regenerated. — `docs/delegation-playbook.md` rule 4. — status: to-implement.
- [ ] **B-40** One writer owns `bridge/`; PR ≤ ~600 changed lines excl. fixtures; no `packages/chat-ui/**` edit from this folder (shared UI is website-first). — `docs/delegation-playbook.md` rules 2, 5 + Boundaries. — status: to-implement (process gate on the implementing PR).

## File manifest with budgets (greenfield — new structures, NOT copies)

Budgets from `docs/file-size-guidelines/map.md`: bridge wrappers ≤400 target /
550 review; types-only ≤400 / 600; pure `.ts` ≤300 / 500; per-function cue
40–50, review 80–100. A breach triggers a responsibility review, never a
confetti split.

| New file | Responsibility (derived from maps above) | Budget |
|---|---|---|
| `src/code-next/bridge/index.ts` | Public barrel only (B-02); no logic. | ≤60 |
| `src/code-next/bridge/commands-files.ts` | Folder/projects/files/search wrappers (B-01 group 1). | ≤300 |
| `src/code-next/bridge/commands-git.ts` | Git status/actions, PR context/open, worktrees (B-01 group 2). | ≤300 |
| `src/code-next/bridge/commands-changes.ts` | Staged changes (`stage/changes/review/undo/forget`) + `code_project_context` (B-01 group 3; B-37). | ≤250 |
| `src/code-next/bridge/commands-execution.ts` | `begin/prepare/execute/end` run + `code_execution_capabilities` (B-01 group 4; B-04; B-05). | ≤300 |
| `src/code-next/bridge/commands-local.ts` | `code_local_models / code_local_turn / code_cancel_local_turn` (B-01 group 5; B-12). | ≤200 |
| `src/code-next/bridge/commands-preview.ts` | 4 preview wrappers with event channel (B-01 group 6; B-04). | ≤200 |
| `src/code-next/bridge/wire-session.ts` | `Turn, ToolCall`, approvals, `RunKey/Prepared/ToolDecision` + additive route-truth/attachment fields (B-32, B-33). | ≤300 |
| `src/code-next/bridge/wire-catalog.ts` | The single `CodingModel`/`LocalModel` + all modality/limit/estimator/cache/provenance descriptors (B-19…B-29, B-31). | ≤400 |
| `src/code-next/bridge/wire-files.ts` | File/project/context/search result types (B-37). | ≤300 |
| `src/code-next/bridge/wire-git.ts` | Git/PR/worktree result types. | ≤300 |
| `src/code-next/bridge/wire-execution.ts` | Permissions/mode/outcome/capabilities types. | ≤250 |
| `src/code-next/bridge/wire-preview.ts` | Preview event/action/report types. | ≤250 |
| `src/code-next/bridge/wire-image.ts` | Internal image representation + tool-image normalisation/alert shapes (B-34, B-35, B-38). | ≤250 |
| `src/code-next/bridge/approvalPrompt.ts` | Pure approval prompt/detail/options builder (B-03); testable without Tauri. | ≤250 |
| `src/code-next/bridge/errors.ts` | Stable error codes + message renderings (B-36, B-13). | ≤200 |
| `src/code-next/bridge/*.test.ts` (beside modules) | Characterisation + tri-state/resolver-shape fixtures (B-39); no live backend. | ≤300 each |

No other file may be created in this folder. In particular: no React, no
IndexedDB, no `localStorage`, no fetch/`request()` call (that seam is
`src/runtime`, consumed by session), no cookie/header construction.

## Boundaries (frozen contract)

1. **Command names/shapes frozen** (`docs/code-rewrite-p0.md`): the 34 listed
   in B-01, argument names (`requestId, path, method, headers, body, channel`
   for `api_request`; `key/request` for execution; `{request}` for local/pr)
   and camelCase serde fields unchanged. Any change needs a recorded decision
   (delegation playbook, Coordinator row) — never a silent rename.
2. **`ApiEvent` frozen**: `{status|chunk|end|error}` both sides together or
   not at all (set-one `18` boundaries); B-06/B-09 are the only sanctioned
   streaming changes and B-09 changes no variant.
3. **Cookies Rust-only**: never in a bridge type, argument, log, event, or
   return value; JS-declared headers are sanitized downstream (B-17).
4. **Label gate**: `"main"` only (B-15); bridge code must not attempt
   invocation from preview/other webviews.
5. **Additive-only type evolution**: new catalog/turn fields are optional;
   absent = unknown (B-21/B-29); unknown fields from Rust are preserved by
   session storage, never stripped by a wrapper.
6. **No silent capability fallback**: absent/unknown (`tools`, modalities,
   limits) is surfaced as unknown; the only sanctioned silent default is the
   byte transport ceiling (148K/68K) inside session budgeting (B-23).
7. **`packages/chat-ui` untouched** from here (website-first); Chat `ModelInfo`
   is read as evidence for B-19/B-20 field names only.

## Acceptance criteria (checkable)

- [ ] **A-01** `grep -o "'code_[a-z_]*'" src/code-next/bridge/*.ts | sort -u`
  returns exactly the 30 frozen `code_*` names; preview wrappers return the
  4 frozen `preview` command strings. No other command string exists.
- [ ] **A-02** Every wrapper is a one-line `invoke<...>` delegation (or pure
  builder for `approvalPrompt.ts`); `grep -rn "localStorage\|indexedDB\|fetch(\|console\." src/code-next/bridge` returns nothing (B-13, manifest ban).
- [ ] **A-03** `CodingModel` is defined exactly once (`grep -rn "interface CodingModel\|type CodingModel"` = 1 hit, in `wire-catalog.ts`) and carries every B-19/B-20/B-21…B-26 optional field; a fixture with `tools: undefined` type-checks and is distinguishable from `tools: false` (B-29).
- [ ] **A-04** `LocalModel` carries `id, inputTokens` plus optional `vision` and required-by-default `tools` per B-27 shape; existing Rust payloads `{id,inputTokens}` still assign (additive).
- [ ] **A-05** `Turn` string-content transcripts from the frozen store deserialize unchanged; `servedModel/fallbackFrom/attachments` round-trip when present and are absent (not `null`-invented) when not (B-32/B-33).
- [ ] **A-06** Image representation fixtures round-trip all variants (bytes, uploadId, URL) including `detail`, and a text-only serializer call refuses rather than stripping (B-34/B-38) — test names in PR.
- [ ] **A-07** Streaming contract fixtures: ids differ across simulated retries (B-07); post-`end` chunk ignored (B-08); error-after-first-chunk surfaces as body error, not retry (B-09, host-runtime PR evidence linked); cancel called twice is harmless (B-12).
- [ ] **A-08** No new `ApiEvent` variant: `grep -n "type:" src/runtime/events.ts` still yields exactly `status|chunk|end|error` (B-06/B-14).
- [ ] **A-09** `approvalPrompt` golden tests per tool kind (`write_file, edit_file, create_directory, run_project_check, run_project_command`, fallback) match the frozen strings/behavior demanded by session acceptance (B-03) — hand-authored oracle, not regenerated.
- [ ] **A-10** Error-code fixtures: each B-36 code renders its message; unknown Rust strings map to generic text without leaking arguments (B-13/B-36).
- [ ] **A-11** Size ratchet: every manifest file within budget, or a dated baseline reason recorded at the declaration (file-size guidelines); `npm run build` green.
- [ ] **A-12** Combined-tree gate on `rewrite/integration` green (delegation playbook step 7); claim recorded as implemented-unverified until live model/OAuth exercise is human-gated — a build is not live proof.

## Status

Spec complete 2026-12-06. Greenfield implementation not started. Blocked items:
B-27 (Rust producer, folder 1), B-30/B-31 (website/host backend). Everything
else is implementable in this folder alone, in dependency order
`wire-*` → `commands-*` → `approvalPrompt/errors` → tests, wired only after
folder 1's command shapes are frozen.
