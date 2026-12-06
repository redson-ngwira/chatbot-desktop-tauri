# Model selection — catalogs, places and fallbacks

## Scope and sources

This map answers one question: **where is a model actually chosen** — not the
label shown in a picker, but the chain that turns a catalogue of available
models into the one id passed on the wire for a given turn. That chain has six
places, and products differ mainly in which they implement: (1) catalogue
producer (`/session`, Ollama `/api/tags`, compile-time map, adapter advisory
list, router `/models`); (2) capability filter for *this kind of work* (agent
turns need tools); (3) default resolver when the user has not chosen;
(4) persistence lifetime (task, session, model, account); (5) picker place
(composer control, modal, settings, slash command, config); (6) wire place —
where the id is emitted and whether it is re-validated there (Ollama re-checks
tool support in Rust; our account turn does not).

**Local source (authoritative where read).** This repository:
`src/code/hooks/useCodeAccount.ts`, `src/code/accountModel.ts`,
`src/code/localModel.ts`, `src/code/hooks/useLocalCodeProfile.ts`,
`src/code/hooks/useCodeSession.ts`, `src/code/context/modelLimits.ts`,
`src/code/taskHistory.ts`, `src/code/CodeWorkspace.tsx`,
`src/code/components/{Composer,CodeSidebar}.tsx`, `README.md:99–101,152–155,178–181`;
the shared Chat snapshot in `packages/chat-ui/src/` (`shared/types.ts`,
`shared/lib/{models,modelPreferences}.ts`, `features/models/*`,
`features/auth/useSession.ts`, `shared/graphql/operations.graphql`).
Reference clones: Codex `references/codex/codex-rs/core/`; DeepSeek harness
at `/home/vincent/clones/deepseek-harness/packages/llm/` and
`packages/preset/`; archived OpenCode (Go)
`references/opencode/internal/llm/models/` and
`internal/tui/components/dialog/models.go`. Prior maps read first:
`docs/second-agent-map/u10-model-profile-switching/map.md` and
`docs/reference-agent-map/18-host-integration/map.md` (host composition,
capability gating at the router, cookies staying in Rust).

**Web.** Tavily was quota-exhausted (HTTP 432) and built-in web search
returned HTTP 402, so web evidence is from **official OpenRouter docs fetched
directly** on 2026-12-06: the `GET /api/v1/models` reference, the
provider-routing guide, and the model-fallbacks guide. No live model, login,
or Ollama call was made; tool-capability failure discussion is inference from
those documents plus local code, not a reproduced incident.

## Catalog anatomy

A catalog entry is not one schema; it is three layers that products
habitually merge, and the merges are where selection bugs live:

- **Advertised/discovered entry** — what an endpoint lists about itself.
  DeepSeek's pi-ai module: "Every field but the id is optional because most
  provider listings disclose an id and nothing else" (`discovery.ts`);
  OpenAI-style `GET /models` readings take `id`, `name|display_name`,
  `context_window|context_length`, `max_output_tokens|max_tokens`, skipping
  id-less entries rather than failing the listing.
- **Advisory catalog entry** — what an adapter shows a selector; membership
  is explicitly *not* validation: DeepSeek's direct adapter advertises
  V4 Flash/Pro/Vision by default, but "unlisted model ids still pass through
  as text-only routes" (`llm-deepseek/README.md:49`).
- **Exact-route resolved info** — provider-owned facts for one pair,
  resolved with the dispatch generation (`LlmResolvedModelInfo`: `context`,
  `defaultMaxTokens`, `reasoning{efforts, defaultEffort}`); Codex's
  equivalent is `ModelInfo` via `get_model_info(slug, config)`.

Field by field, across the systems read:

| Field | Our Chat (`ModelInfo`) | Our Code account | Our Code local (Ollama) | Codex `ModelInfo` (core call sites) | DeepSeek core | Archived OpenCode Go | OpenRouter `/models` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| id | `id` | `id` | `id` (tag name) | `slug`, preset `model` | `id` | `id`, `api_model` | `id`, `canonical_slug` |
| label/name | `label` | — dropped | — (id only) | preset/ordering fields | `name` | `name` | `name` |
| provider | `provider`, `providerLabel` | — dropped | loopback only | provider-info, not model | `provider` route | `provider` | per-endpoint providers |
| context input | `contextWindow` | `codingInputTokens` only | derived `inputTokens` | `context_window`, `max_context_window`, `effective_context_window_percent` | `context.contextWindow` | `context_window` | `context_length`, `top_provider.context_length` |
| output cap | `maxOutputTokens` | — | reserve subtracted from window | (via effective window %) | `defaultMaxTokens` | `default_max_tokens` | `top_provider.max_completion_tokens` |
| tools | `tools?: boolean` | `tools?` filter only | strict `capabilities` contains `"tools"` | tool visibility handled per-tool, plus `supports_search_tool` | **no tools field** | **no tools field** | `supported_parameters` (e.g. `tools`) |
| reasoning/effort | — | — | — | `supported_reasoning_levels`, `default_reasoning_level`, `supports_reasoning_effort_updates` | `reasoning.efforts[]`, `defaultEffort` | `can_reason` | parameters + routing variants (`:nitro`/`:floor`) |
| modalities | `vision`, `pdf`, `audio?`, `video?`, `webSearch`, `maxImages` | — dropped | — | `input_modalities` | `inputModalities[]` | `supports_attachments` | `architecture.input/output_modalities` |
| cost | — | — | — | — (service tier instead) | image pricing only | `cost_per_1m_in/out`, cached variants | `pricing.prompt/completion/image/request` per token |
| availability | `configured`, `discoveryState`, `discovered`, `unavailableReason` | `configured` filter only | presence in `/api/tags` + details probe | `show_in_picker`, `priority`, origin (`Synthetic`) | catalog membership is advisory | compiled-in `SupportedModels` | endpoints list; per-provider support |
| speed tier | — | — | — | `supports_service_tier(tier)` | — | — | `sort: price\|throughput\|latency`, percentiles |

Three schema lessons matter more than any single field:

**Tri-state capability.** Nearly every system here encodes capability as
*true / false / absent*, and they disagree on what absent means. Our Chat
`defaultModel` and Code account filter treat absent optimistically:
`configured !== false`, `tools === false` dropped, `undefined` kept
(`shared/lib/models.ts:9,15`; `useCodeAccount.ts:54`). The Chat model
browser's capability filter is strict the other way: `entry[capability]`
must be truthy (`useModelBrowser.ts:50`). Ollama is strictest and most
honest: a model is listed only if its `/api/show` details list `"tools"`
in `capabilities` *and* carry no `remote_host`/`remote_model` (cloud
offload), and names ending `-cloud`/`:cloud` are rejected outright
(`crates/local-model/src/ollama.rs:96–121`). DeepSeek documents the
distinction in types: absent `inputModalities` means *unknown*, while an
explicit empty omission is *negative capability* (`llm/src/types.ts:294`).

**Context is a derived budget, not a copied number.** Codex keeps three
quantities — `context_window`, `max_context_window`, effective (95% of max,
config-overridable; `feedback_config_tests.rs:11–25`). Ollama derives
`input_tokens`: running `context_length` (`/api/ps`) > `num_ctx` param >
4096, capped by the largest `*.context_length` in `model_info`, minus a
`window/4` reserve clamped to 256–8192 (`context_window.rs:38–66`). Code then
treats it as bytes: `wireBytes = min(transportCap, inputTokens*3 − overhead)`,
caps 148,000 (account) / 68,000 (local) (`modelLimits.ts:15–34`). A catalog
`contextWindow` dropped at `CodingModel{id, inputTokens?}` cannot inform
anything downstream.

**Cost/performance fields almost nobody consumes.** Archived OpenCode's
`Model` carries per-1M in/out/cached costs, `can_reason`,
`supports_attachments` (`models.go:10–23`), yet its dialog renders bare names
(`dialog/models.go:205–212`). OpenRouter is the exception: cost, context,
modalities, `supported_parameters`, tool-success rate are server-side
*filters* (`min/max_price`, `min_tool_success_rate`,
`sort=pricing|context|throughput|latency`). Our catalogs carry no cost or
latency field at all.

## Activation occasions (login, refresh, switch, unavailable, profile switch)

| Occasion | What runs locally | Catalog effect | Visible effect |
| --- | --- | --- | --- |
| Login / account change | `useCodeAccount` listens for `redchats:account-changed`, clears account, bumps attempt, aborts prior `/session` fetch (`useCodeAccount.ts:20–28,85`); `useCodeSession` stops any run when not local (:99–105) | Account catalog refetched wholesale; Chat `usePreferredModel` resets its once-per-user latch (`applied.current = undefined` when no user) | Account screen "Checking your account…"; run stopped rather than migrated |
| First visibility | `useCodeAccount(visible && !localCode)` (`CodeWorkspace.tsx:49`); Chat loads `/session` via `useSession` | Catalog fetched lazily when Code/Chat first shown, not at app launch | Workspace may render account screen before any model exists |
| Manual refresh | Local only: sidebar "Refresh models" → `useLocalCodeProfile.refresh` bumps attempt (`CodeSidebar.tsx:71–76`); Chat `ModelBrowser` refreshes on open and on button, single-flight via ref | Local: `setModels([])` *before* refetch (:20) — empty flicker. Chat: stale list kept, error notice "Your previous model list is still available" (`ModelBrowser.tsx:132–136`). **Code account has no manual refresh** | Local: "Finding models…" then possibly empty-picker state. Account: none |
| Picker switch | Composer `<select>` (`Composer.tsx:120–137`), `disabled={busy}` only; `onChange` → `setModel` → `editTask({model})` persisted immediately (`useCodeSession.ts:76`) | No refetch; choice validated later, at send, against current catalog | Next turn uses new model; running turn untouched (select disabled while busy); queued follow-up inherits the running loop's captured model |
| Task open / new task | `openTask(id)` restores `CodeTask.model` (`taskHistory.ts:13`); `startTask(model)` seeds a new task with the currently *resolved* model (`useCodeTaskHistory.ts:90–97`) | Resolver runs on render: saved if usable, else first catalog entry (`useCodeSession.ts:49–52`) | Opening a task can silently show a different model than it saved (account path) |
| Model unavailable | Resolver: account → `models[0]`; local → saved id retained even if absent from refreshed list, `modelReady=false` | See asymmetry below | Composer shows disabled `"<id> (unavailable)"` or "No tool-capable model" option; send disabled (`Composer.tsx:127–131,156`) |
| Profile switch (account ↔ local) | `switchProfile` guarded by `canSwitchFolder` + no dirty editor paths (`CodeWorkspace.tsx:95–96,159–164`); `localCode` boolean, React state only | Entire catalog source swapped: `/session` vs Rust `code_local_models`; task scope re-keyed by `[accountId, root]` with local id `redchats:desktop-local:v1` | Sidebar button label flips; terminals/preview close under old scope; choice itself resets on remount |
| Turn dispatch (re-validation) | Local: Rust `Ollama::turn` re-runs `details()` + `supports_tools` before `/api/chat`, errors "Choose an installed Ollama model with tool support." (`ollama.rs:176–178`). Account: `accountModelTurn` posts `{model, messages, projectContext}` with no capability fields (`accountModel.ts:80–94`) | Local wire place is a hard gate; account wire place trusts the picker-stage filter | Local failures name the fix; account failures surface as backend strings |

The unavailable-model asymmetry matters because `README.md:152–155` states
one behaviour ("If a model has become unavailable, Code uses an available
model with tool support") but the code implements two. **Account:**
`savedModel && (local || models.includes(savedModel)) ? savedModel :
models[0]` — silently replaced by the first refreshed entry
(`useCodeSession.ts:49–51`); the stale stored id is not rewritten until the
next send persists the resolved one (`:343`). **Local:** the same expression
keeps `savedModel` even if unlisted, so `modelReady=false` and the user must
intervene — arguably safer, but it contradicts the README sentence for
exactly the users (uninstalled local models) who will hit it. Chat already
models the middle path: `defaultModel()` (local selected → account
preference → first `configured !== false`, *tools unchecked*) applies only
with no conversation (`usePreferredModel.ts:34–40`); an existing
conversation gets a notice, not a swap (`ModelBrowser.tsx:127–131`).

## Per-product places (table)

| Product | Catalog source | Picker place(s) | Default when no choice | Persistence of choice | Fallback behaviour |
| --- | --- | --- | --- | --- | --- |
| **Redchats Chat** (this repo's snapshot) | `/session` GraphQL: `models[]` ids + `modelCatalog[]` full `ModelInfo` (`operations.graphql:106–145`) | Composer trigger → `ModelBrowser` modal: provider rail, search, capability filter, available-only, favourites/recent; settings General page list | Local-storage selected → account `preferences.defaultModel` → first configured (`models.ts:4–18`) | Explicit picks only: localStorage per user + account sync (`modelPreferences.ts`, `usePreferredModel.ts:49–88`); opening old conversations never overwrites preference | Existing conversation: notice, no auto-swap. Refresh keeps stale list |
| **Redchats Code — account** | Raw `/session`: `models[]` + catalog subset `{id, tools, configured, codingInputTokens}`; explicit-false entries dropped (`useCodeAccount.ts:42–56`) | Composer-adjacent native `<select>`, Zap icon, budget in `title` tooltip only (`Composer.tsx:118–138`) | Saved task model if in catalog, else `models[0]` (server order) | **Per task**: `CodeTask.model` in IndexedDB scoped `[accountId, root]`; seeded into new tasks from current resolution; no global default | Silent first-entry replacement (not persisted until send); no retry/fallback chain |
| **Redchats Code — local** | Rust: Ollama `/api/tags` → per-model `/api/show` (tools capability, no remote host/model) → `/api/ps` context; sorted, deduped, capped at 64 (`ollama.rs:123–165`) | Same composer select; sidebar "Refresh models" button + error line (`CodeSidebar.tsx:71–77`) | Saved task model (trusted even if unlisted), else alphabetical-first tool-capable | Per task, scoped under synthetic local profile id; profile *choice* itself is session React state | None by design: "Redchats has no cloud fallback in this profile" (`README.md:139`); turn re-validates and errors |
| **Codex** (core evidence in this clone) | `SharedModelsManager`: bundled + remote catalog, `list_models(RefreshStrategy, …)`, `get_model_info(slug, ModelsManagerConfig)` (`child_config.rs:256–271`); presets carry `priority`, `show_in_picker` | TUI `/model` popups per prior map `u10` (quick presets → all models → reasoning popup) — not re-read here, see Open questions | Preset marked default by picker visibility (`test_support.rs:71–73`); per-model `default_reasoning_level` | Config defaults + per-session overrides; config `model_context_window` override kept distinct from catalog values | Unknown model/effort errors list the available values (`child_config.rs:401–426`); service tier validated against `supports_service_tier`, silently dropped if merely inherited (:325–342) |
| **DeepSeek harness — direct adapter** | Advisory `DeepSeekCatalogModel[]` in adapter config (defaults: V4 Flash/Pro/Vision, 1M context); per-request re-resolution from settings (`adapter.ts:48–66,74–112`) | Host surfaces read via `ctx.llm.listModels('deepseek-official')`; no picker in the adapter package | Adapter defaults; reasoning `high` unless configured; unlisted ids pass through text-only | Settings document (wholesale replace per field); in-flight stream keeps its starting snapshot | Retry policy owned by adapter, executed by `llm-retry` at step boundaries; reasoning effort validated pre-network with `UNSUPPORTED_REASONING_EFFORT` |
| **DeepSeek harness — pi-ai twin** | Installed pi-ai catalog (no network) else live `GET {baseURL}/models` for OpenAI-compatible protocols only; bounded 4 MiB (`discovery.ts:38–50,138–162`) | Configuration surface "fetch available models" action on a *draft* | n/a — discovery stores nothing; `settings.yaml` decides what a route serves (:11–14) | Adopted candidate metadata becomes config only by user action | Non-listable protocols (Azure, OAuth Codex) report "enter models by hand" rather than guessing (:226–231) |
| **Archived OpenCode (Go)** | Compile-time `SupportedModels` merged per-provider in `init()` (`models.go:88–98`) | `Ctrl+O` dialog: enabled providers by popularity rank, reverse-alphabetical bare names (`dialog/models.go:290–369`) | `cfg.Agents[AgentCoder].Model`; unknown id yields zero-value `Model` (:283–288) | Config file (package-global `config.Get()`) | None observed in dialog code; no tools field exists to filter on |
| **OpenRouter** (router, not a picker UI) | `GET /api/v1/models`: pricing, context, modalities, `supported_parameters`, endpoints, creation date; filters + sorts server-side | Model slug in request (`model`, or `models[]` fallback array); `:nitro`/`:floor` variants encode routing in the slug | Default routing: weighted measured effective price, TTFT, throughput, 429 rate, reliability, tool-call quality; sticky follow-ups for prompt cache | Per-request `provider` object (`order`, `only`, `ignore`, `sort`, `require_parameters`, `max_price`, thresholds) | `models[]`: any error (downtime, 429, moderation, context-length) tries next model; billed as the model ultimately used; provider-level `allow_fallbacks=false` disables backup providers |

Vertically: picker *place* is the least interesting difference. What varies
is (a) catalog as allowlist (Codex presets, our Code) vs explicitly
fallible (DeepSeek, OpenRouter); (b) capability enforced at resolution vs a
user-liftable browser filter (Chat browser vs Code hook); (c) refresh as
stale-while-revalidate (Chat, OpenRouter measures) vs clear-then-refetch
(our local profile).

## Failure modes

1. **Absent ≠ false capability.** Code account drops only explicit
   `tools === false` (`useCodeAccount.ts:54`); Chat `defaultModel` checks
   only `configured`. If the backend omits `tools` for a non-tool model,
   it enters the picker as "available … with tool support" (README's
   wording) and fails one turn later — including in Ask/Plan, which still
   need read tools. Ollama avoids the class by requiring positive
   evidence at list *and* turn time.
2. **Picker discards the fetched catalog.** Code's select receives only
   `string[]` ids (`useCodeSession.ts:46` maps down early); label,
   provider, `contextWindow`, `maxOutputTokens`, modalities and
   `unavailableReason` are unshowable, and the one surviving fact
   (input budget) hides in a `title` tooltip (`Composer.tsx:125`).
   OpenCode's dialog loses the same way (names only). Same-named models
   from different providers become indistinguishable.
3. **First-entry defaults are arbitrary-order defaults.** Account:
   `models[0]` of opaque server order. Local: alphabetical-first after
   Rust `sort()` (`ollama.rs:136`). Either silently changes quality,
   cost and budget for every task whose saved model vanished — the
   replacement is derived, never announced.
4. **Healing is inconsistent and unpersisted.** Account replaces
   silently, writes back only at next send; local never replaces. One
   README sentence, two behaviours across profiles.
5. **Model shrink meets a fixed transcript.** `historyLimits` re-derives
   only at send; an over-budget prompt fails with "exceeds the selected
   model's estimated input budget" (`useCodeSession.ts:302–304`) though
   `inputTokens` was known at pick time. A model change also switches
   cache domain, invalidating prefix reuse (DeepSeek adapter docs).
6. **Refresh flicker, no account retry.** Local refresh clears models
   first (`useLocalCodeProfile.ts:20`) — "No tool-capable model" during
   a slow Ollama moment. Account refetch replaces wholesale; the
   sidebar refresh button renders only for `local`. Chat's browser
   (stale list + notice) is the better pattern already in-tree.
7. **Discovery ≠ availability, both directions.** DeepSeek: unlisted ids
   work (text-only), listed ids are advisory. OpenRouter: model-level
   `supported_parameters` doesn't guarantee the endpoint supports it;
   default routing merely *prefers* tool-capable providers when some
   exist, and if none do the parameter is ignored and the request still
   routed. `preferred_max_latency`/`preferred_min_throughput`
   deprioritise; only `max_price` hard-excludes.
8. **Unvalidated effort is invisible.** Our turn sends no reasoning
   parameter (`accountModel.ts:93`) — backend per-model defaults are
   unrecorded and unpickable. Codex errors with the supported-effort
   list; DeepSeek fails pre-network (`UNSUPPORTED_REASONING_EFFORT`).
   Both fail at selection time; we would discover a mismatch as a
   degraded answer.
9. **Auxiliary calls inherit the foreground model.** Synthesis runs on
   the task model, account-only (`useCodeSession.ts:159–170`), nowhere
   surfaced. DeepSeek instead forces thinking off for
   `purpose:'session-title'` calls.
10. **Fallback billing/identity (router-class).** OpenRouter bills and
    returns the model ultimately used — a `:free` primary with paid
    fallback is not free. Chat `MessageMeta` has `actualModel`,
    `fallbackFrom`, `routeAttempts` (`shared/types.ts:105,123`); Code's
    `Turn` records no served model, so a future backend fallback would
    be invisible in the trace.
11. **Profile choice itself is unpersisted.** Task scoping prevents
    cross-profile leakage, but `localCode` is plain React state
    (`CodeWorkspace.tsx:42`): restart silently reverts catalog, and the
    switch button's disabled reasons (dirty editor, busy) are silent.

## Transferable plan for desktop-tauri

Within existing contracts: no paid service, no new dependency, cookies
stay in Rust; shared-UI changes go website-first per repo rule (items
below are what Code should mirror from Chat, not forks).

1. **Stop discarding catalog fields.** `useCodeAccount` already joins
   `models[]` to `modelCatalog`; retain at least `label`, `provider`,
   `providerLabel`, `description`, `contextWindow`, `maxOutputTokens`,
   `tools`, `configured`, `unavailableReason` in an extended
   `CodingModel` (keep `codingInputTokens` for `historyLimits` until
   its semantics are confirmed — see Open questions).
2. **One resolver, explicit reasons.** Replace the ternary at
   `useCodeSession.ts:49–52` with pure
   `resolveCodingModel(catalog, savedId, {profile})` →
   `{effectiveId, source:'saved'|'first-configured'|'empty',
   savedUnavailable}`. Decide the local anomaly deliberately (heal
   with notice, or block-and-choose) but through one function; show a
   Composer notice on replacement (copy Chat's wording); persist the
   healed id only on send, as today.
3. **Unknown tools = unknown.** Until the backend guarantees explicit
   `tools` booleans, label `undefined` entries "(tools unknown)" and
   exclude them from agent defaults/fallbacks. Downgrade the README
   claim at :154–155 until the guarantee exists; track it by name.
4. **Enrich the picker in place.** Keep the native busy-disabled select.
   Option text → `label · context`; `configured===false` entries become
   disabled options carrying `unavailableReason` instead of vanishing;
   budget moves from `title` tooltip to visible/`aria-describedby`
   text. Warn at pick time when the new model's `promptBytes` would
   reject the current draft (check exists at send,
   `useCodeSession.ts:266,302`).
5. **Refresh without flicker, for account too.** Mirror `ModelBrowser`:
   keep previous catalog during refetch, single-flight, failure notice
   "Couldn't refresh — showing previous models". Drop
   `setModels([])` in `useLocalCodeProfile`; wire the sidebar button
   to `useCodeAccount.retry` for account as well as local.
6. **State the default precedence.** For seeding/healing:
   saved task → account `defaultModel` (reused from Chat) *if
   tool-capable* → Chat local selected *if tool-capable* → first
   tool-capable entry in server order. Don't re-sort server order
   client-side; document local alphabetical ordering in the picker.
   Per-task persistence stays primary; a global Code default in
   Settings is a later, optional addition.
7. **Fallbacks at the backend boundary, with served-model accounting.**
   Proven shape (OpenRouter): client sends ordered tool-capable
   candidates (`model` + `models[]`), server tries next on any error,
   response records the served model. Mirror into `Turn`
   (`servedModel`/`fallbackFrom`, paralleling Chat `MessageMeta`) and
   the Trace pane. Hard boundary: never across the profile seam —
   local has no cloud fallback (`README.md:139`). Until the backend
   contract exists, do not simulate fallback client-side mid-turn.
8. **Purpose for auxiliary calls; honest effort.** Tag synthesis with
   a purpose (cf. DeepSeek `session-title`) so traces name the model
   and routing can later differ. For effort: when the catalog exposes
   levels, validate like Codex/DeepSeek (supported list on error,
   expensive levels fenced); until then send none and document
   backend-default effort.
9. **Tests.** Resolver tables (saved × tools true/false/undefined ×
   configured × profile), widened-catalog fixtures, refresh-survives-
   failure. Pure functions; no live backend needed.

## Open questions / unverified claims

1. **"First session model" / Nemotron note — unverified locally.** Per
   instruction this was checked locally only: a search of this
   repository (including the `packages/chat-ui` snapshot) finds no
   occurrence of "Nemotron" and no statement that the first session
   model is a specific named model. What *is* verified: Chat's
   `defaultModel` falls back to the first `configured !== false` entry
   of the server-ordered `session.models`, and Code to `models[0]` of
   the filtered catalog. Who orders that list, and whether a Nemotron
   model is deliberately placed first by the backend, lives in the
   backend/website repositories and was not inspected here; website
   commit history was not consulted. Do not design ordering assumptions
   on the unverified claim.
2. **Codex `models-manager` / `model-provider-info` crates are absent
   from this clone.** `references/codex/codex-rs/` contains only
   `apply-patch`, `core`, and `exec`; the crates themselves were not
   read. `ModelInfo` fields cited above (`slug`, `context_window`,
   `max_context_window`, `effective_context_window_percent`,
   `supported_reasoning_levels`, `default_reasoning_level`,
   `supports_service_tier`, `supports_reasoning_effort_updates`,
   `support_verbosity`, `supports_search_tool`, `input_modalities`,
   `use_responses_lite`, `origin`) are witnessed at `core` call and
   test sites, and provider-info fields (`supports_websockets`,
   attestation) likewise. TUI popup behaviour (quick presets, "More
   reasoning…") is carried over from prior map `u10` as secondary
   evidence, not re-verified against source in this pass. Codex
   Desktop GUI was not inspected.
3. **Web evidence is narrower than requested.** Tavily (HTTP 432,
   quota) and built-in web search (HTTP 402) both failed; OpenRouter
   claims rest on three official documentation pages fetched directly
   on 2026-12-06 (models API reference, provider routing, model
   fallbacks). No independent reporting on tool-capability filtering
   failures in agent products was retrieved; failure mode 1 and 7
   extrapolate from documented soft-preference semantics plus local
   tri-state handling. They are design risks, not incident reports.
4. **Backend catalog generation is unverified.** Why `codingInputTokens`
   exists alongside Chat's `contextWindow`/`maxOutputTokens`, whether
   it is — per `README.md:178–179` — "the smallest known budget across
   configured tool-capable routes", whether `/session` always sends an
   explicit `tools` boolean, and whether `/api/agent/turn` performs
   any server-side model fallback or reasoning default: none of this
   is decidable from this repository, and no live call was made.
   Step 3 of the plan depends on the `tools` answer.
5. **Current OpenCode (TypeScript) was not inspected.** All OpenCode
   claims concern the archived Go TUI in `references/opencode/`. The
   modern product's model dialog, providers.dev-style catalogs, and
   config schema may differ materially.
6. **DeepSeek preset model pinning not exhaustively traced.** Preset
   directories (`standard`, `cordis`, `minimal`, `ptc`) compose tools/
   persona/skills per session and the `cordis` preset explicitly keeps
   "the model route" in the host plane; whether any shipped preset
   pins a default model/effort was not fully audited.
7. **Ollama `capabilities` semantics taken as advertised.** The Rust
   filter trusts `/api/show` capability strings and `model_info`
   values; whether every tool-capable-tagged Ollama model actually
   emits well-formed tool calls against our schemas was not exercised
   (no local Ollama instance was queried in this pass).
8. All desktop-tauri claims are static source readings. No login,
   model refresh against a live backend, profile switch, or
   unavailable-model path was executed; the account/local replacement
   asymmetry is derived from `useCodeSession.ts:49–52` exactly as
   written.
