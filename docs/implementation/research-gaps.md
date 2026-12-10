# Research gaps — what "done" looks like beyond the local maps

Status: **research complete, docs only. One user decision pending (gap a).** Date: 2026-12-06.
Scope: the four areas the md corpus leaves thin. Each gap states the
question, findings with URLs/dates/evidence tiers, what "done" looks like,
and the **exact spec/folder each finding changes**. This file changes no
spec by itself — the coordinator applies the named edits (the three specs
in this batch's scope — errors-observability, keyboard-focus,
practices-docs — already fold in their parts; see the per-gap lists).

Method: Tavily via `execute` (`tools.tavily.tavily_search` /
`tavily_extract`, **keyed auth, no HTTP 432 this pass** — the rotated key
works, so search was primary and extracts confirmed snippets on official
pages). 8 advanced searches + 3 extract batches, all accessed 2026-12-06.
Tiers: **T1** official/primary (vendor docs, governing spec text, tool's
own docs), **T2** reputable secondary / vendor self-measurement, **T3**
community/issue-grade. Nothing was run live; no model call, server, or
build was exercised.

Paths verified by glob 2026-12-06 — every spec named below exists:
`docs/implementation/{rust-platform,bridge,state,session,shell,conversation,
files,search,artifacts,verification,tasks,review,errors-observability,
keyboard-focus,practices-docs}/spec.md`.

> **Decision needed from the user (gap a):** whether the greenfield Code
> mode ships a local-model profile at all, and if so, which transport.
> Recommendation and alternatives are in §(a) "Recommendation".

---

## (a) Local model transport design from scratch

**Question:** If Code mode gets a local profile, which local server do we
design against — Ollama's APIs, llama.cpp's `llama-server`, or LM Studio —
and what does the transport contract look like? Criteria: tool-calling
with streaming, model discovery/capabilities, privacy/loopback posture.

### Findings

**Ollama (native API + OpenAI-compat shim).**

1. **T1 — native streaming is the default on REST, and streamed fields
   must be accumulated.** Official streaming docs: streaming enabled by
   default through the REST API; chunks carry partial `content`, a
   separate `thinking` field, and streamed `tool_calls`; "It is necessary
   to accumulate the partial fields in order to maintain the history of
   the conversation" — explicitly for tool calling, where thinking +
   tool-call + tool-result must all go back into the next request.
   https://docs.ollama.com/capabilities/streaming.md (accessed 2026-12-06)
2. **T1 — discovery/capabilities are first-class native endpoints.**
   `GET /api/tags` (installed models), `POST /api/show` (model details
   incl. a `capabilities` array — `completion`, `thinking`, `vision`,
   `tools` in the official schema example), `GET /api/ps` (currently
   loaded models). Official API intro also states the API "isn't
   strictly versioned, but … expected to be stable and backwards
   compatible", deprecations announced in release notes.
   https://docs.ollama.com/api/introduction (accessed 2026-12-06; detected
   date 2026-01-07); endpoint census corroborated at
   https://docs.ollama.com/llms-full.txt (accessed 2026-12-06)
3. **T1 — the OpenAI-compat shim is partial.** `/v1/chat/completions`
   supports streaming, tools, vision (base64 only — image URLs not
   supported), `reasoning_effort`; it does **not** support `tool_choice`,
   logprobs, or logit bias. A client that needs forced tool choice or
   URL images cannot use the shim. Same llms-full source as (2).
4. **T1 — loopback by default, no auth.** "Ollama binds 127.0.0.1 port
   11434 by default. Change the bind address with the `OLLAMA_HOST`
   environment variable." There is no built-in authentication; exposure
   beyond loopback is the operator's explicit act.
   https://docs.ollama.com/faq (accessed 2026-12-06)

**llama.cpp `llama-server`.**

5. **T1 — OpenAI-compatible surface with native extras.** Official README
   (repo `tools/server/README.md`, accessed 2026-12-06): `POST
   /v1/chat/completions` (+`/v1/completions`, `/v1/embeddings`,
   `/v1/rerank`, Anthropic-shaped `/v1/messages`, `/v1/responses`),
   native `GET /health` (200 ready / 503 loading), `GET /props` (build
   info, `total_slots`, the model's original Jinja2 `chat_template`,
   generation settings), `GET /slots`, opt-in `GET /metrics`; recent
   multi-model router mode (`GET /models`, `POST /models/load|unload`).
   https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md
6. **T1 — tool calling is template-mediated, not uniform.** The user's
   `tools` array is rendered through the model's chat template (Jinja);
   an autoparser extracts `tool_calls` deltas as they stream;
   `parallel_tool_calls` works "only supported on some models,
   verification is based on jinja template". Same README (chat-template /
   function-calling sections; `docs/function-calling.md` referenced
   there). Consequence: tool-call reliability is a per-model-template
   property the client cannot discover from a capability flag — there is
   no `vision`/`tools` boolean anywhere in `/props` or `/v1/models`.
7. **T1 — loopback default; key is yours to add.** `--host` defaults to
   loopback (`127.0.0.1`); `--api-key` / `--api-key-file` require a bearer
   token; binding non-loopback without a key exposes an unauthenticated
   inference endpoint (the README/flags documentation is explicit about
   the danger combination; `--allow-unauthenticated-tools` exists as an
   explicit trusted-network escape hatch). Same README as (5).

**LM Studio.**

8. **T1 — richest capability metadata, but a moving native API.** Native
   REST v1 `GET /api/v1/models` returns per-model `type`, `architecture`,
   quantization, `max_context_length`, loaded instances with their load
   config, and a `capabilities` object (`vision: boolean`,
   `trained_for_tool_use: boolean`, `reasoning` options) — the best
   discovery payload of the three. The v0 REST API is deprecated in
   favor of v1 (LM Studio 0.4.0); v1 adds API-token auth config, model
   download/load endpoints, MCP-via-API, and a **stateful** `/api/v1/chat`
   (server-held history, model auto-loaded if not already loaded).
   https://lmstudio.ai/docs/developer/rest/list (detected 2026-01-28,
   accessed 2026-12-06);
   https://lmstudio.ai/docs/developer/rest/quickstart (detected
   2026-01-28, accessed 2026-12-06);
   https://lmstudio.ai/docs/developer/rest/endpoints (v0 page, accessed
   2026-12-06)
9. **T1 — OpenAI-compat is the stable door; no auth by default.** The
   quickstart states the server "does not require authentication" by
   default and can be configured to require an API token; the
   OpenAI-compatible endpoints (`/v1/chat/completions` etc.) are the
   documented interoperability surface alongside the native REST API.
   Quickstart URL as (8). Practical consequence: LM Studio's state lives
   in a separate GUI application the user must install and keep running;
   model-loaded state, server toggle, and token config are app state,
   not client state.

**Comparison (the design-relevant rows).**

| Criterion | Ollama native | llama.cpp server | LM Studio |
|---|---|---|---|
| Discovery | `/api/tags` + `/api/show` | `/v1/models` + `/props` (router: `/models`) | `/api/v1/models` (richest) |
| Capability flags (`vision`/`tools`/thinking) | **Yes** — `/api/show` `capabilities[]` | **No** — infer from template; probe by use | **Yes** — `capabilities{vision, trained_for_tool_use, reasoning}` |
| Chat streaming | NDJSON, on by default; OpenAI-compat SSE via `/v1` | SSE (OpenAI shape) | SSE (OpenAI shape); native v1 chat is stateful |
| Tool calling | Native `tool_calls` in stream (accumulate!); shim lacks `tool_choice` | Template-rendered + autoparser; parallel calls template-dependent | OpenAI-compat tools; native integrations incl. ephemeral MCP |
| Model lifecycle client-visible | pull/create/delete/copy endpoints; `/api/ps` loaded state | single model per process historically; router load/unload newer | load/unload via REST v1; auto-load on chat |
| Bind/auth default | `127.0.0.1:11434`, no auth | loopback default, optional `--api-key` | `localhost:1234`, no auth by default, optional token |
| Headless/embeddable for end users | **Yes** — standalone server binary | Yes (developer-oriented flags/files) | No — GUI app state is load-bearing |

### What "done" looks like

One `LocalTransport` adapter behind the existing local command names
(P0-frozen: `code_local_models`, `code_local_turn`,
`code_cancel_local_turn` — `docs/code-rewrite-p0.md:30`), with exactly
this contract, transport-invisible above it:

- `discover()` → models with **capabilities** (`vision`, `tools`,
  thinking/reasoning), context length, and load state — sourced from the
  capability endpoint, never from model-id substrings or library tags
  (set4-01 supplement: tags advertised vision while the runner silently
  ignored images; `/api/show`-style metadata is the only safe source).
- `chat(model, messages, tools, stream, cancel)` → normalized chunk
  stream (`content` / `thinking` / `tool_calls` deltas) with the
  accumulation rule from finding (1) applied inside the adapter:
  partial fields are accumulated into one assistant item; thinking and
  tool-call parts are preserved for the next request, never dropped.
- Errors classified into the errors-observability E1 codes
  (`local-unreachable`, `local-model-missing`,
  `local-capability-unsupported`, plus the shared connect/timeout/
  stream codes) at the adapter boundary in Rust.
- **Loopback-only enforcement in v1:** non-loopback base URLs are refused
  by the client (or require the recorded decision + a key mechanism);
  account cookies are never forwarded to a local endpoint — separate
  transport, separate jar, no exceptions.
- No model downloading/pulling in v1: discovery lists what exists;
  installing models stays the user's job in their tool of choice.
- Capability gating at attach/send: an image attaches to a local turn
  only if discovery said `vision` (set4-01 rule 8); tools are offered
  only if discovery said `tools`. Absence of metadata = text-only,
  fail-closed.

### Recommendation (explicit, for user decision)

**Include ONE local profile — Ollama native API only, opt-in,
loopback-only — and drop llama.cpp-server and LM Studio as supported
profiles for v1.**

Why Ollama wins this specific comparison: it is the only candidate with
all of (a) first-class capability discovery (`/api/show`), (b) native
streamed tool-calling with a documented accumulation contract, (c) a
headless server end users can run without a GUI app holding state, and
(d) the largest existing local-user base for a desktop client. Why the
others are dropped for v1: llama.cpp tool-calling validity is
per-template and undiscoverable (finding 6) — supporting it means
supporting an unbounded matrix of GGUF + template + flag combinations;
LM Studio's best surface (native v1) is young, churned once already
(v0→v1, finding 8), and depends on GUI-app state we do not control.

Alternatives, stated honestly:

- **Drop local entirely for v1** (account backend only): smallest
  surface, no transport matrix at all; costs the offline/privacy story
  and requires retiring the three P0-frozen local command names by
  recorded decision. Legitimate if v1 scope must shrink.
- **Support all three behind the adapter**: rejected for v1 — triple the
  capability/tool-calling variance (findings 3, 6, 8) for a solo-scale
  client; revisit only on the map15 trigger (a real second consumer /
  sustained user demand with a named model).

### Spec changes forced

- `docs/implementation/session/spec.md` — local turn loop consumes the
  adapter contract above; discovery snapshot (model id + capabilities +
  context length) recorded per turn so replay never re-derives modality
  from history.
- `docs/implementation/bridge/spec.md` — local command names unchanged;
  adapter + loopback-URL validation live Rust-side; transport-error
  classification points at errors-observability E1 local codes.
- `docs/implementation/rust-platform/spec.md` — `LocalTransport` seam is
  a named task (trait-vs-enum decision per gap b); loopback-enforcement
  and no-cookie-forwarding are testable acceptance items there.
- `docs/implementation/state/spec.md` — model catalog gains
  capability fields (`vision`/`tools`/thinking/context length) for local
  models, populated from discovery, never inferred from ids.
- `docs/implementation/errors-observability/spec.md` — E1's conditional
  local codes become active **iff** the user approves inclusion; if
  dropped entirely, this spec's boundary clause retires them by decision
  note (already drafted that way).
- `docs/implementation/practices-docs/spec.md` — seed decision
  `2026-12-06-local-profile.md` records the outcome (already in its
  manifest, P3 triggers).

---

## (b) Rust agent-core API design 2026 — Codex app-server v2 surface, ACP status

**Question:** What shapes should our agent-core seams (executor, policy,
transport, error projection) take in 2026, and what protocols — if any —
should we align with?

### Findings

**Codex app-server (official docs, extracted 2026-12-06).**

1. **T1 — lifecycle is `thread → turn → item`, handshake is strict.**
   Exactly one `initialize` (with `clientInfo` + `capabilities`) then an
   `initialized` notification; pre-initialize requests are rejected
   (`Not initialized`), repeats rejected (`Already initialized`).
   https://developers.openai.com/codex/app-server (accessed 2026-12-06)
2. **T1 — experimental surface is capability-gated, rejection is
   explicit.** Omit `capabilities` (or `experimentalApi: false`) to stay
   on the stable surface; sending an experimental method/field unopted-in
   is rejected with ``<descriptor> requires experimentalApi capability``.
   Same URL as (1).
3. **T1 — errors carry a retry verdict.** The `error` notification nests
   `{message, additionalDetails?, codexErrorInfo | null}` plus
   `willRetry: boolean` — the turn stays active when `willRetry` is true.
   Common `codexErrorInfo` values: `contextWindowExceeded`,
   `usageLimitExceeded`, `badRequest`, `unauthorized`, `sandboxError`,
   `{httpConnectionFailed: {httpStatusCode}}`. Same URL as (1).
4. **T1 — backpressure/shutdown are protocol errors, not silence.**
   Ingress-full rejects with JSON-RPC `-32001` "Server overloaded; retry
   later" (clients retry with exponential backoff + jitter); graceful
   shutdown rejects new work with `-32600` and
   `data.reason: serverShuttingDown`. WebSocket mode also rejects
   requests carrying an `Origin` header with 403 (anti-CSRF) and
   authenticates (bearer) **before** `initialize`. Same URL as (1).
5. **T1 — schemas are generated per version.** `codex app-server
   generate-ts` / `generate-json-schema` output is specific to the
   installed version; stable-only is the default generation target.
   Same URL as (1).

**ACP (official spec, agentclientprotocol.com).**

6. **T1 — v1 is the stable wire contract.** `protocolVersion` is a single
   integer major version, incremented only on breaking change;
   capabilities are the non-breaking growth mechanism, and "MUST treat
   all capabilities omitted in the `initialize` request as UNSUPPORTED";
   a client that cannot speak the agent's chosen version SHOULD close
   and inform the user rather than half-operate.
   https://agentclientprotocol.com/protocol/v1/initialization (detected
   2025-08-27, accessed 2026-12-06)
7. **T1 — v2 exists as a migration path, with structured refusal.** A v2
   agent selects the highest supported version at or below the client's
   request, or rejects `initialize` with `-32022` (Unsupported protocol
   version) carrying structured `requested`/`supported` data; a v1-only
   agent may answer `1` to a v2 request and the client continues only if
   it supports v1; v2 also restructures capabilities (nested under
   `session`, boolean markers → `{}` objects) and adds append-style
   streamed tool-call content chunks (`tool_call_content_chunk`) where
   v1 resends the whole content array.
   https://agentclientprotocol.com/protocol/v2/migration (detected
   2026-07-08, accessed 2026-12-06)
8. **T2 — ecosystem status.** Secondary reporting (2026-09-02) describes
   v1 as the stable version with a joint Zed/JetBrains registry live
   since January 2026, and v2 as a draft implementers are told not to
   ship by default. Tiered T2: the official migration page (7) is the
   primary source; adoption claims are not relied on for any decision
   here. https://ustechautomations.com/resources/blog/agent-client-protocol-explained-what-it-changes
   (2026-09-02, accessed 2026-12-06)

**Rust seam discipline.**

9. **T1 — decide object-safety at design time (C-OBJECT).** "When
   designing a trait, decide early on whether the trait will be used as
   an object or as a bound on generics." Trait objects: no generic
   methods, no `Self` except receiver, vtable cost, no
   monomorphization. https://rust-lang.github.io/api-guidelines/flexibility.html
   (accessed 2026-12-06)
10. **T1 — generics default; dyn is for heterogeneity.** RFC 2113:
    trait objects typically allocate and dispatch virtually and inhibit
    optimization; they earn their place with heterogeneous collections /
    external implementors / compile-time-unknown types.
    https://rust-lang.github.io/rfcs/2113-dyn-trait-syntax.html
    (accessed 2026-12-06)

### What "done" looks like for us

**Adopt shapes, not protocols.** map15's standing rejection holds: no
wholesale app-server/ACP adoption for an internal Tauri bridge (map15
Never, 118). What transfers, concretely:

- Internal lifecycle vocabulary `thread/turn/item`-shaped (session →
  run → step/item) used **internally only** — no external protocol claim,
  no second client promised.
- Error projection discipline exactly as E1 now specifies: stable machine
  codes separate from display text, a `willRetry` verdict computed by the
  retry table, a dedicated `sandbox` code, and overload mapped to the
  `ServerDirected` row (-32001 shape) instead of a generic failure.
- Capability-gated experimental fields in **our own** bridge contract:
  new fields ship opted-in and are rejected (loudly, named) when used
  unopted-in — the app-server rule, applied at our scale, without
  JSON-RPC ceremony.
- Versioning regimes declared per surface (map15:42–46): external-facing
  shapes negotiate and deprecate; internal diagnostics reject old
  formats loudly. Generated-schema + drift-gate remains a trigger-gated
  Later item (second consumer), not a v1 task.
- Rust seams: C-OBJECT decided per trait and recorded; `dyn` only with
  ≥2 heterogeneity factors (external implementors, heterogeneous
  runtime collections, compile-time-unknown types), trait kept
  object-safe; handleable error enums inside crates, reporting-style
  types only at the host boundary; error types `Send + Sync`, never `()`.

### Spec changes forced

- `docs/implementation/rust-platform/spec.md` — the C-OBJECT decision
  recorded per seam trait (first candidate: the executor/transport
  seam from gap a); error-enum boundary rule added to its boundaries.
- `docs/implementation/bridge/spec.md` — projection discipline: codes vs
  display text, `willRetry` carried through, experimental fields
  capability-gated; schema generation recorded as trigger-gated Later.
- `docs/implementation/session/spec.md` — lifecycle vocabulary aligned
  internally (session/run/step); explicitly no app-server/ACP wire
  compatibility claim.
- `docs/implementation/errors-observability/spec.md` — E1/E2 already
  folded (`willRetry`, `sandbox`, overload→`ServerDirected`).
- `docs/implementation/practices-docs/spec.md` — P9 Never-list already
  records no wholesale adoption; adopting either protocol later requires
  a superseding decision note (add to P3 trigger list at merge time).

---

## (c) Tauri 2 capability presets / security best practice

**Question:** What does a correct, least-privilege Tauri 2 capability
setup look like in 2026, and what must our specs therefore require?
(Note: capability-file contents were outside this pass's readable set —
only `src/runtime/*`, `src/host/*`, `src-tauri/src/api/*` were read — so
no claim about our current files is made here; auditing them is itself
one of the tasks below.)

### Findings

1. **T1 — one file per capability, referenced by identifier.** "It is
   good practice to use individual files and only reference them by
   identifier in the `tauri.conf.json`" (inline-in-conf is the fallback).
   https://v2.tauri.app/security/capabilities (detected 2026-11-05,
   accessed 2026-12-06)
2. **T1 — directory contents auto-enable unless you list explicitly.**
   All capabilities inside the `capabilities` directory are enabled by
   default; once capabilities are explicitly listed in
   `tauri.conf.json`, only those are used. Adding a second capability
   file without an explicit list silently widens the grant. Same URL
   as (1).
3. **T1 — granularity is per-permission; `deny` outranks `allow`;
   `remote` is the dangerous knob.** Permission entries may be scoped
   objects `{identifier, allow[], deny[]}`; capability fields include
   `windows`/`webviews` (glob labels), `platforms`, `local` (default
   true), and `remote.urls` — remote origins that may use the granted
   permissions, unset by default because the expected content is bundled
   local code. https://v2.tauri.app/reference/config (accessed
   2026-12-06); ACL entry shape per the capabilities guide as (1).
4. **T1 — default permission sets are broad.** `core:default` aggregates
   app/event/image/menu/path/resources/tray/webview/window defaults;
   most apps need a small itemized subset. The audit method is in the
   finding itself: grep actual `@tauri-apps/api` usage in
   `src/**` (+ the synced `packages/chat-ui/**` snapshot, read-only)
   and grant exactly that. Same capabilities guide as (1), core
   permissions section.

### What "done" looks like

- `tauri.conf.json` explicitly lists capability identifiers — the
  auto-enable trap (finding 2) is closed by construction.
- One capability file per window class (`main` today; a preview/remote
  webview, if it ever needs any permission, gets its own explicit file —
  never inherited `main` grants).
- Permissions itemized per actual frontend usage (finding 4's grep
  audit), scoped objects where a path/origin can be named, `deny`
  preferred for known-bad surfaces.
- `remote` absent/unset — recorded as a boundary, not an oversight.
- The runtime webview-label guard stays as defense-in-depth **behind**
  the ACL, not instead of it (two independent mechanisms, either of
  which failing closed is survivable).

### Spec changes forced

- `docs/implementation/rust-platform/spec.md` — host-adapter task with
  the four bullets above as acceptance items (explicit list; per-window
  files; itemized permissions after the usage grep; `remote` absent).
- `docs/implementation/errors-observability/spec.md` — capability-denied
  invoke failures surface as the distinct E1 `capability-denied` code,
  never `unknown` (already folded).
- `docs/implementation/practices-docs/spec.md` — any capability/permission
  change is a P3 decision-note trigger (already folded).

---

## (d) Recorded replay fixture redaction / sanitization rules

**Question:** The corpus's replay design (set-two `d3` via map15) says
hand-authored oracles, never auto-rewritten — but what sanitization
rules must govern any fixture derived from a real session before it may
be committed?

### Findings

1. **T1 — OWASP exclusion list is the floor.** Never record: passwords,
   access tokens, session identification values (hash if correlation is
   needed), encryption keys and other primary secrets, database
   connection strings, sensitive PII (health/government identifiers),
   payment/bank data, anything above the store's classification,
   commercially sensitive data, data the user opted out of. Sanitize all
   event data against log injection (CR/LF/delimiters), encode correctly
   for the output format, and keep containment: failures in the logging
   system must not prevent the application from running.
   https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html
   (accessed 2026-12-06)
2. **T1 — secrets are never logged in plaintext, full stop.** OWASP
   Secrets Management: secrets must "never be logged (must implement
   either an encryption or masking approach in place to avoid logging
   plaintext secrets)", be visible only to those who need them, and be
   revocable. https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html
   (accessed 2026-12-06)
3. **T1 (tool)** — **scanner discipline for committed fixtures.**
   Gitleaks (the reference implementation for this lane): default rules
   are extended via `[extend] useDefault = true` (dropping it silently
   drops the built-in ruleset); allowlists come in global and
   rule-specific forms with global taking precedence — so allowlists
   must be narrow (specific secret/value > specific path > global) and
   auditable (`git log -p .gitleaks.toml` shows who allowed what, when);
   fixtures carry **synthetic** recognizable placeholder secrets, never
   real ones protected only by a path exemption.
   https://github.com/gitleaks/gitleaks (accessed 2026-12-06)
4. **Design rule (ours, from findings 1–3 + map15): deterministic field
   rules are the mechanism; human review is the gate.** No retrieved
   source supports an LLM-based redactor as fixture infrastructure for
   this scale of problem; the exclusion list + field sanitization +
   scanner + per-fixture human sign-off is the whole mechanism.

### What "done" looks like

A sanitization gate in the verification folder with exactly these tasks:

- **Fixture manifest** declaring per-fixture (and where mixed, per-field)
  provenance: `synthetic | hand-authored | recorded-sanitized`.
- **Record-time exclusion**: the OWASP list (finding 1) applied at
  capture — tokens/passwords/keys/connection strings never enter the
  raw recording; session/request IDs hashed-or-truncated; absolute home
  paths, hostnames, and env values replaced with placeholders; every
  stored string CR/LF/delimiter-sanitized.
- **Synthetic secrets only** in committed fixtures (finding 3):
  recognizable fakes (`sk-REDACTED-0001`-shaped), so a leak is visible
  as a leak.
- **Scanner lane** over `fixtures/` (gitleaks or equivalent, free):
  default rules extended, narrowest-first allowlist with dated reasons,
  and a **planted fake-live secret proof** — a deliberately planted
  synthetic-real-shaped secret must still trip detection after
  allowlisting, proving the lane works (absence of findings is not
  evidence the lane fires).
- **Ruleset versioning**: redaction ruleset version + date + owner
  stamped in each fixture's header; a ruleset change re-reviews every
  `recorded-sanitized` fixture it touches.
- **Oracle protection unchanged** (map15/x3/x4): expectations are
  hand-authored; neither the recorder nor the sanitizer rewrites the
  oracle. Until these tasks land in the verification spec, no recorded
  fixture may be committed on the strength of `d3` alone.

### Spec changes forced

- `docs/implementation/verification/spec.md` — **primary target**: add
  the sanitization gate above as named tasks (manifest, record-time
  exclusion, synthetic secrets, scanner lane + planted-secret proof,
  ruleset stamping, human sign-off per fixture).
- `docs/implementation/errors-observability/spec.md` — E3 ring rules
  already folded (string sanitization; requestId in-memory only,
  hashed/truncated in persisted/exported forms; containment reaffirmed).
- `docs/implementation/practices-docs/spec.md` — P3 triggers already
  include fixture-secret policy + ruleset versioning; P5 scanner lane
  carries the joint free-tier justification (already folded).

---

## Cross-gap summary (for the coordinator's merge pass)

| Gap | Done looks like | Specs changed |
|---|---|---|
| (a) Local transport | One adapter (`discover`/`chat(stream,cancel)`/classify), Ollama-native reference, loopback-only, capabilities from discovery never ids/tags, no auto-pull | **session, bridge, rust-platform, state** (new edits); errors-observability E1 (folded, conditional), practices-docs seed note (folded) |
| (b) Agent-core API 2026 | Shapes adopted, protocols not: `willRetry`+`sandbox` codes, capability-gated experimental fields, C-OBJECT per trait, enums-in-crates/reporting-at-boundary | **rust-platform, bridge, session** (new edits); errors-observability E1/E2 (folded), practices-docs P3/P9 (folded) |
| (c) Tauri presets | Explicit capability list in conf; per-window files; itemized permissions after usage grep; `remote` absent; label guard as second layer | **rust-platform** (new edit); errors-observability E1 (folded), practices-docs P3 (folded) |
| (d) Replay redaction | OWASP exclusion at record time; synthetic secrets; narrow scanner allowlist + planted-secret proof; ruleset version per fixture; oracle never rewritten | **verification** (primary, new edit); errors-observability E3 (folded), practices-docs P3/P5 (folded) |

**Pending user decision (gap a):** include the Ollama-only local profile
(recommended), drop local entirely for v1, or support all three transports
(rejected in this research). The session/bridge/rust-platform/state edits
above are written to be applied **as decided** — if local is dropped, the
same folders instead record the retirement of the three P0 local command
names by decision note, and errors-observability's conditional local codes
are removed with it.

Nothing above was run live — no local server, Tauri target, or replay
fixture was exercised; every finding is documented behavior at the tier
cited, accessed 2026-12-06 via keyed Tavily (no 432 fallback was needed).
Where evidence conflicts (e.g. llama.cpp README date signals across
snippets), the conflict is left visible rather than resolved by assertion.
