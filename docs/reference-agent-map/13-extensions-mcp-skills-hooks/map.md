# Skills, hooks, MCP and extensions — full map

## Scope and sources

This map covers **skills, lifecycle hooks, MCP servers and plugin extensibility** in three reference repositories. Source code is authoritative; `docs/reference-agent-map/00-web-research.md` was read first and used only for leads (flagged where unverified). The four mechanisms are distinct: a skill is model-consumed instructions, a hook is code run at a lifecycle boundary, an MCP server is an external tool provider, and a plugin is a package that may bundle any of the other three.

**OpenAI Codex** (Rust, `codex-rs/`):

- `hooks/src/lib.rs:29–44` — 14 hook events (`PreModelRequest` … `Interrupt`); `:51–61` — 9 with meaningful matchers. `hooks/src/types.rs:15–24` — `HookResult::{Success, FailedContinue, FailedAbort}`.
- `hooks/src/engine/discovery.rs:393–397,440` — `hooks.json`/config-TOML loading; `:881–964` plugin-hook trust; `:1018–1040` timeout normalisation. `hooks/src/engine/dispatcher.rs:356–359` — handler kinds `command|mcp_tool|prompt|agent`.
- `hooks/src/events/*.rs` — `permission_request.rs:4–14,140–160` (any deny wins), `post_tool_use.rs:46–47,127`, `compact.rs:48–56`, `common.rs:74–92` (opt-in failure-block policy).
- `skills/src/model.rs:8–20,62–95` — `SkillMetadata`, policy, tool dependencies; `parser.rs:22,43` — `SKILL.md` frontmatter; `loading.rs:39–49,99–115` — ordered roots, snapshot cache; `lib.rs:58–104` — embedded system skills under `CODEX_HOME/skills/.system` with fingerprint marker.
- `plugin/src/manifest.rs:19–24`; `core-plugins/src/manifest.rs:62–68,386–393` — plugins may declare `skills`, `mcp_servers`, `apps`, `hooks`.
- `rmcp-client/src/rmcp_client.rs:158–179,474,765` — transports (stdio, streamable HTTP, HTTP+OAuth, in-process), `RmcpClient`, `initialize`; `:384–419` elicitation. `core/src/tools/handlers/mcp.rs:100,238,547–580` — `McpHandler` and its hook payloads.

**DeepSeek harness** (TypeScript, Cordis):

- `docs/architecture.md:11–13` — every part incl. model adapter, tool registry, session log and loop is a plugin; registrations unwind on unload. `:27` — profile/bundle/patch layering. `:66,95,99` — typed events (`agent/pre-step` waterfall must call `next()`; `agent/turn-stopping` serial). `:107` — “model-visible means logged.”
- `vendor/cordis/src/context.ts:42–44`; `events.ts:28–32,246–258`; `service.ts:9,35–37` — `Context`, dispatch modes `emit|parallel|serial|bail|waterfall`, fiber-effect registrations.
- `packages/bundle/base/cordis.patch.yml:274–291` — base rows `agent-instructions` (65,536 B), `skill`, `skill-filesystem`, `skill-badge` (disabled), `tool-skill`; `:474–482` `tools`, `system-prompt`. No MCP row ships in base.
- `packages/core/tools/src/index.ts:1034–1059` — `register()` returns a disposer; `core/system-prompt/src/index.ts:354–375,425–509` — scoped prompt registrations; `core/scope/src/index.ts:130–143` — per-agent contexts.
- Secondary (README-level, not re-verified against implementation): `packages/skill/{skill,skill-filesystem,tool-skill}/README.md`, `packages/context/agent-instructions/README.md`, `packages/mcp/{README.md,mcp-client/README.md}`, `packages/hooks/README.md`.

**Archived OpenCode** (Go TUI):

- `internal/llm/agent/mcp-tools.go` — the whole MCP surface: `mcpTool:18–23`, per-call client `:48–84`, permission gate `:86–104`, discovery cache `:140,169–201`.
- `internal/config/config.go:27–35,83–97` — `MCPServer`, `Config{MCPServers, ContextPaths}`; `:108–120,232` default instruction paths; `:128–149,450–472` merge + stdio default.
- `internal/llm/prompt/prompt.go:15–58,60–137` — instruction injection, loaded once (`sync.Once`).

## What it does and why

Three systems, three answers to *how does unshipped behaviour reach a running agent?*

- **Codex: discovered files, gated by trust.** Skills are `SKILL.md` bundles; hooks map event+matcher to a command/MCP-tool/prompt/agent handler; plugins declare all three in one manifest. Because a workspace can supply hooks, *enabled* ≠ *trusted*: plugin hooks whose content hash is untrusted are skipped (`discovery.rs:881–964`). MCP is a persistent, OAuth-capable client exposed as ordinary tools (`rmcp_client.rs:158–179`; `mcp.rs:100`).
- **DeepSeek: plugins are the architecture.** No privileged core to patch (`docs/architecture.md:13`); skills, instructions, tools and prompt sections are plugins on typed seams (`ctx.skills`, `ctx.tools`, `ctx.systemPrompt`), composed by profiles of ordered bundle/patch layers (`:27`). “Hooks” are typed event listeners — waterfalls delegating via `next()`, serial `agent/turn-stopping`, `tools/*` capability events (`:95`). External `hooks.json` bridges and an MCP bridge exist as non-base packages (README-level, *unverified* against source).
- **OpenCode (archived Go): config, not code loading.** No skills, hooks or plugins in this checkout. Extensibility = MCP servers in JSON config, flattened as `<server>_<tool>`, plus `contextPaths` instruction files concatenated into the coder/task prompt.

Shared rationale: advertise cheaply (name + short description), pay for the full payload only on use. The systems differ in who enforces that budget and what happens when an extension fails or is untrusted.

## Activation occasions

| Occasion | Module/path | State change | Visible effect |
| --- | --- | --- | --- |
| Boot / first session | Codex skill loading, system-skill install, hook discovery, MCP init; DeepSeek bundle+patch composition; OpenCode `config.Load:128–149` | Catalogs built; hooks registered if trusted; MCP connected (Codex) / listed (OpenCode) | Fixed skill/tool surface for the session |
| First model request | DeepSeek durable skill catalog + instruction baseline (package READMEs); OpenCode context in coder/task prompt (`prompt.go:30–36`); Codex skill/plugin injection into history (01 map, step 3) | Baseline becomes replayable history | Model sees workspace rules and skill names unprompted |
| User prompt | Codex `UserPromptSubmit`; DeepSeek `/name` gesture scan of claimed messages (`tool-skill/README.md:88`) | Hook may block/add context; explicit skill loads | Blocked prompt, or skill body injected after user text |
| Pre-tool call | Codex `PreToolUse` (incl. MCP payloads, `mcp.rs:547–558`); DeepSeek `tools/pre-execute` waterfall; OpenCode MCP permission request (`mcp-tools.go:92–104`) | Input rewritten or call blocked with reason | Denied/rewritten call; approval prompt |
| Permission decision | Codex `PermissionRequest` (`permission_request.rs:140–160`) | Any deny wins; silence defers to normal approval | Hook pre-approves/denies without UI |
| Post-tool / model-request / compaction | Codex `PostToolUse`, `Pre/PostModelRequest`, `Pre/PostCompact`; DeepSeek `tools/post-execute`, `agent/request`, `agent/pre-step` reject/enter | Extra context appended; request rewritten; turn closed with no step; compaction stopped (`compact.rs:48–56`) | Hook note in next step; altered/smaller context |
| Turn end | Codex `Stop`; DeepSeek serial `agent/turn-stopping` | `should_block` reopens sampling with continuation prompt | Run continues past attempted finish |
| Subagent/session start-end, interrupt | Codex `SubagentStart/Stop`, `SessionStart/End`, `Interrupt` (`lib.rs:37–43`) | Hook runs; `SessionEnd`/`Interrupt` timeouts clamped 1–3 s (`discovery.rs:1018–1040`) | Audit/notifications; bounded shutdown |
| MCP tool called | Codex `handle_call` (`mcp.rs:244`); DeepSeek bridged native tool; OpenCode fresh client per call (`mcp-tools.go:106–126`) | Remote call, normalised text/image result | Tool activity like a native tool |
| Files change on disk | DeepSeek provider watch + `write`/`edit` invalidation (`skill-filesystem/README.md:79,112`); Codex root reload (triggers *unverified*); OpenCode never (`prompt.go:42–58`) | Replacement catalog; nested instruction enters next request | Mid-session rule update (DeepSeek only) |
| MCP list change / drop | Codex `tool_list_revision:503`, expiry re-init `:1408`; DeepSeek generation swap + reconnect (README); OpenCode never (`mcp-tools.go:169–172`) | Atomic swap, or stale set kept | Tools appear/vanish; calls fail during outage |
| Unload / patch reload | DeepSeek fiber unload unwinds effects (`service.ts:35–37`); Codex next-session rediscovery (*unverified*) | Registrations removed | Capability vanishes cleanly |

## End-to-end flow

1. **Declare.** Codex skills under ordered roots (`loading.rs:99–115`); hooks in `hooks.json`/TOML (`discovery.rs:393–397,440`); MCP in config or plugin manifest. DeepSeek: profile = bundles, profile patch, home patch, `--patch` overlays; rows targeted by `id`, whole-config replacement (`cordis.patch.yml:1–13`; `architecture.md:27`). OpenCode: global then local JSON merge (`config.go:143–149,450–461`).
2. **Discover and gate.** Codex parses frontmatter to `SkillMetadata{name, description, scope, path_to_skills_md, plugin_id,…}` (`model.rs:8–20`), caches root snapshots (`loading.rs:39–49`), and skips untrusted plugin hooks with a warning (`discovery.rs:881–909`). DeepSeek merges provider catalogs (nearest scope wins; then rank, then registration order, `skill/README.md:82`) and fails fast on malformed candidates (`:66`). OpenCode defaults empty MCP `type` to `stdio` (`config.go:463–472`).
3. **Advertise cheap summaries.** Codex: skill metadata (`allow_implicit_invocation` default true, `model.rs:23–28`) and MCP search text (`mcp.rs:201,654`). DeepSeek: a *durable* catalog message before the first request, descriptions capped (default 500), “do not infer instructions from the summary alone” (`tool-skill/README.md:52,126`). OpenCode: full MCP schemas inline every turn (`mcp-tools.go:35–46`) — the web research's “heavy MCP tool surface” concern (`00-web-research.md:20`; the 10K+ figure itself is *unverified*, the mechanism is not).
4. **Load on use.** Explicit mention, implicit policy match, or DeepSeek's `skill` tool — which re-reads the current body every load; definitions are never cached (`skill/README.md:97`). Codex `SkillToolDependency{type, command, url, oauth_callback_port,…}` (`model.rs:87–95`) *declares* tool needs; whether a later layer provisions them is *unverified*.
5. **Intercept.** Around prompt/tool/request/compaction/stop seams. Codex folds handler output conservatively (permission: any deny wins, else last allow, `permission_request.rs:140–160`; command hooks use JSON-in/out + exit codes). DeepSeek waterfalls compose via `next()`; rebuilding an `enter` decision must spread it or lose flags such as `startsRequestSeries` (`architecture.md:99`).
6. **Execute MCP.** Codex: persistent `RmcpClient`, initialize per generation (`rmcp_client.rs:765`), elicitation back to the user (`:384–419`); MCP tools pass through the same pre/post hooks as native tools (`mcp.rs:547–580`). DeepSeek (README): tools on `ctx.tools` as `mcp__<server>__<tool>`, full-generation-or-none swaps. OpenCode: new client per call — initialize, call, close (`mcp-tools.go:48–69,106–126`).
7. **Update and retire.** DeepSeek appends a complete replacement catalog on membership/description/visibility change, and an *empty* catalog retiring all names when the last skill goes (`tool-skill/README.md:55,84`); instruction disappearance likewise yields a removal notice. Codex reloads per snapshot invalidation (*unverified* triggers). OpenCode refreshes nothing within a process.

## State/data model

- **Codex.** Flat ownable records: `SkillMetadata` with optional interface/dependencies/policy and `SkillScope` (`model.rs:8–20`); policy as data (`allow_implicit_invocation: Option<bool>`, product list, `:62–67`). System skills materialise with a fingerprint marker to skip rewrites (`lib.rs:72–104`). Hook enable/trust state keys are synthesised `{source}:{event}:{group}:{handler}` (`hooks/src/lib.rs:125–136`), stable across TOML/JSON dialects (`discovery.rs:1045`). Execution state is transient: `HookPayload{session_id, cwd, triggered_at, hook_event}` → `HookResponse{hook_name, result}` (`types.rs:33–72`).
- **DeepSeek.** State = the Cordis tree: services on `ctx`, registrations owned by fibers, removed on unload (`service.ts:35–37`). `register()` returns an exact disposer and throws on same-scope duplicates, steering to scoped registration (`core/tools/src/index.ts:728–729,1034–1059`); prompt contributions are likewise owned (`system-prompt/src/index.ts:354–375`); `agent.ctx` scopes shadow without mutating globals (`core/scope/src/index.ts:130–143`). Anything model-visible must be a *logged* session event (`architecture.md:107`) — catalogs and baselines are messages, not variables.
- **OpenCode.** Process-global `cfg` (`config.go:122–123`), `map[string]MCPServer` (`:87`), package-level `mcpTools` slice filled once, never invalidated (`mcp-tools.go:140,169–172`), and a `sync.Once` context string (`prompt.go:41–44`). No per-session extension state whatsoever.

## Context management

Ascending discipline. **OpenCode** walks `contextPaths` (defaults incl. copilot/cursor/claude/opencode files, `config.go:108–120`) in parallel, dedupes case-insensitively, concatenates `# From:<path>` blocks with **no size cap**, once per process (`prompt.go:60–137`); only coder/task prompts receive it (`:30–36`). **Codex** records skill bodies and hook `additional_context` as history items with per-handler limits and an output-spill path (`events/common.rs:48–71`; `output_spill.rs`); MCP schema bloat is mitigated by lazy search metadata (`mcp.rs:201`) and cached definitions (`:374–391`) — turn-level accounting not inspected (*unverified*). **DeepSeek** budgets explicitly: `agent-instructions` drops whole *broader* files before truncating the most specific, emits an omission notice, dedupes identical content (65,536 B in base, `cordis.patch.yml:274–277`); the skill catalog is digest-diffed over entries so framing cannot force republication, one retained replacement per change (`tool-skill/README.md:73,84,133`). Lesson: summaries on demand is common; only DeepSeek makes the summary durable, replaceable and budgeted.

## Background/spawned work

- **Codex** runs command hooks via its command runner and owns MCP stdio processes (`rmcp_client.rs:629` process slot; `executor_process_transport.rs`). `prompt`/`agent` handlers presumably model-call instead (`dispatcher.rs:358–359` labels only, *unverified*). Async command hooks exist (`discovery.rs:665`); `SessionEnd`/`Interrupt` timeouts clamp to 3 s so shutdown cannot hang (`:1018–1040`).
- **DeepSeek** runs extensions in-process as fibers — mount/unmount *is* spawn/stop, unload unwinds all effects (`events.ts:246–258`). Isolation is by scope/disposal, not process; a bad plugin cannot be crash-isolated. (Base also mounts `jobs`, `cordis.patch.yml:81–82`; see map 08.)
- **OpenCode** spawns/connects per MCP call and closes in-call (`mcp-tools.go:48–49,106–126`); discovery likewise uses a throwaway client (`:165`). Maximally isolated, maximally wasteful: no warm connection, no incremental tool list.

## Failure, cancellation, recovery

- **Codex hooks** fail in two registers: internal `HookResult` separates continue-anyway from abort (`types.rs:15–29`); external handlers block only if their opt-in failure policy says so, diagnostics preserved otherwise (`common.rs:74–92`). `PostToolUse` turns any `should_block` into model-visible feedback (`post_tool_use.rs:244–272`); `PermissionRequest` exit 2 becomes deny-with-stderr (`permission_request.rs:270–275`). Default timeout 600 s (`discovery.rs:1018–1040`).
- **Codex MCP** owns recovery: initialize retries, session-expiry re-init, OAuth refresh/persist (`rmcp_client.rs:765–815,1408,1482–1499`); token/transport detail is scrubbed before reaching the model (`:1150`).
- **DeepSeek** contracts failure per package: failed skill provider ⇒ logged, skipped, observation incomplete, last-good catalog kept (`skill/README.md:66`); malformed candidates fail fast. MCP (README): connect failure starts tool-less unless `failOnStartupError`; reconnect 500 ms→30 s, 10 attempts, then tools removed; conflicting list updates roll back whole generation. Skill loads race provider against the caller's abort signal (`skill/README.md:97`).
- **OpenCode** mostly returns model-visible text errors (`mcp-tools.go:59,66,71,103`), with sharp edges in source: discovery failure is log-only ⇒ silent no-tools (`:151–161`); multi-block results overwrite per block so only the *last* content block survives (`:74–81`); the tool cache never invalidates (`:169–172`).
- **Trust.** Only Codex has a “declared but untrusted” state (hash-gated plugin hooks, `discovery.rs:881–964`; untrusted disabled by default, test `:1871`). DeepSeek's equivalent is compositional: unlisted plugins simply aren't mounted. OpenCode has neither. Web-research hook claims (Claude Code 33 events, `Stop` exit-2, `00-web-research.md:20`) are **unverified** here; Codex `Stop` semantics were not read beyond exported types (`lib.rs:84–86`).

## Transferable patterns for desktop-tauri Code workspace

Verified current state: **no skills, lifecycle hooks or MCP exist** in the Code workspace (`src/code/hooks/` holds React hooks; no `mcp`/`SKILL.md` hits under `src/code` or `src-tauri/src/code`). The sole extension-like mechanism is instruction discovery: Rust `code_project_context` (`src-tauri/src/code/context.rs:93–140`) walks root→selected directory, prefers `AGENTS.override.md` over `AGENTS.md` per level (first non-empty wins, `:16,75–82`), caps at 8 files / 12,288 bytes (`:10–13,64–73`), truncates the current file to remaining budget, and reports issues as `notices` (`:84–86`). TypeScript fetches once per run, capability- and budget-gated (`src/code/hooks/useCodeSession.ts:293–304`), snapshots `{directory, instructions, files}` into loop state (`:348–361`); `useProjectInstructions.ts:5–38` refetches only on scope/directory/manual-revision change. Sound v1: root-first, override-aware, bounded, notice-on-overflow.

Port, in order:

1. **Refresh instructions on tool touch, no watcher (DeepSeek lesson).** After a successful read/write/edit result in a deeper directory, re-run `code_project_context` and diff; append replacement/notice only on change. Mirrors DeepSeek's “no watcher; edits surface on next fs touch or resume”, avoids a watcher dependency in Tauri, and reuses `useProjectInstructions`' revision trigger — keyed by `(scope, directory, digest)` so no-op refreshes are free.
2. **Omission-before-truncation budget (DeepSeek `maxBytes` contract).** Today the last-read file is silently cut (`context.rs:51–54`). Drop whole broader files first, truncate only the most specific, name omissions in `notices` — already supported by `ProjectContext.notices` (`src/code/types.ts:78–83`) with no command-signature change.
3. **If skills arrive, copy the split: registry ≠ provider ≠ consumer.** Rust-side discovery returning `{name, description, path}` summaries (project/user/bundled roots); one model-facing catalog rendering with capped descriptions; bodies re-read per load (no cache invalidation problem). Policy as explicit data — Codex's `allow_implicit_invocation` or DeepSeek's model/user invocable pair — never “listed ⇒ loadable”.
4. **Retire loudly.** Removed/non-invocable skills get an explicit retirement in the next snapshot, not silent staleness (DeepSeek empty catalog). Fold into the existing run snapshot (`useCodeSession.ts:348–352`), not a new store.
5. **MCP only if ever: Rust-side, default-off, opt-in per server.** Secrets/cookies already must stay in Rust under project rules — MCP env/headers/OAuth likewise, never webview JS. server-qualified stable names (`mcp__<server>__<tool>`, DeepSeek) so permission rules survive restarts; generation-or-none swaps; long-lived supervised client (Codex), not spawn-per-call (OpenCode); tools-only v1 with per-call timeout, stated plainly.
6. **Hooks last, and never workspace shell.** Codex's hash-trust exists because cloned repos must not auto-run code. Do not execute project `hooks.json` in any v1. If interception is needed, internal typed checkpoints in the existing ticketed path (`code_prepare_tool`/`code_execute_tool`) with `continue | block(reason) | addContext` (Codex `HookResult` shape minus external handlers).

Boundaries: **do not rename Tauri commands** (`code_project_context` included); **extend `ProjectContext`/`ProjectSource` (`types.ts:72–83`) only with optional fields**; filesystem authority stays in Rust. Honest limits: skills/MCP/hooks here are *proposals*, not product behaviour; watcher, marketplace, signing and MCP OAuth are deferred trust work; DeepSeek MCP/hook-bridge contracts are README-level; nothing live was exercised.

## Open questions / unverified claims

1. Web-only claims (Claude Code's 33 hook events, `Stop` exit-2 blocking, model- vs user-invoked skills, `00-web-research.md:20`) are **unverified** — Claude Code is not a local source. Codex's verified surface is 14 events/9 matchable (`hooks/src/lib.rs:29–61`).
2. “MCP tools occupy the surface every turn / 10K+ tokens” (`00-web-research.md:20`): mechanism confirmed (OpenCode inline schemas; DeepSeek README names the cost), figure and Codex's lazy-search benefit not quantified.
3. Codex skill selection beyond explicit mentions/implicit flag, prompt rendering caps, and whether `SkillToolDependency` provisions tools (`model.rs:87–95`) were not traced into `core`; §End-to-end step 4 is crate-level evidence.
4. Codex plugin install/lifecycle (`core-plugins/src/manager.rs`, ~4k lines) inventoried, not read. Whether untrusted plugin *skills/MCP* are gated like hooks is **unverified**.
5. DeepSeek MCP/hook-bridge numbers (500 ms→30 s reconnect, 10 attempts, 60 s call timeout) come from package READMEs, not re-read source (`packages/mcp/mcp-client/src/{connection,transport,tools}.ts`); re-verify before porting.
6. DeepSeek patch reload mid-session: documented at step boundaries for skills (`tool-skill/README.md:84`), unverified for MCP generation swaps mid-turn.
7. Archived Go OpenCode ≠ current TypeScript OpenCode; its skills/plugins/agents surface (`00-web-research.md:20`) is absent here and must not be inferred from `mcp-tools.go`.
8. No live model request, MCP server, hook or plugin install was exercised in any system; static reading only.
