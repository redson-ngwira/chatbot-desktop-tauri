# Agent backend enterprise structure — many crates, our names (2026-12-08)

Decision: the Rust agent backend is rebuilt as a many-crate workspace
whose *granularity* is measured from the local reference clones
(`~/clones/references/codex`, `~/clones/zed`) — many crates, each with
its own sub-folders per responsibility — but every crate, folder,
package and module carries **our** names (`agent-*`, `host-*`,
`model-*`, `mcp`, …). Reference crate names were guidance for
splitting responsibilities only; they are not copied into this tree,
and no upstream code is copied. Behaviour is written fresh per crate.

Earlier commits in this pass are history: a first structure with
reference-brand folder names was reverted hard at user direction;
this tree replaces it with our names, from the reverted commit's
tree, purely as a starting skeleton.

## Measured reference scale (context only, excl. `target/`)

| Reference | Crates | Dirs | Source files | Lines |
|---|---|---|---|---|
| codex-rs | 142 entries | 1,007 | 6,201 `.rs` | ~2.48M |
| Zed crates (sparse clone) | 255 entries | 813 | 1,987 `.rs` on disk | ~1.87M |
| Go TUI clone here | — | 48 | 140 `.go` | ~42K |

The lesson taken: split by responsibility until folders/files are
many (engine core alone has session/turn-context, context manager,
guardian approvals, hooks, sandboxing, tool handlers/runtimes,
unified exec, thread management, rollout budgets, state…), keep the
host surface thin over engine crates, and give each behaviour its
own tests beside it.

## Our structure (71 new crates under `crates/`, 325 dirs total)

Packages are `redchats-<our-name>`; directories match. Host layer in
`src-tauri/src/agent/` stays thin (the `code_*` Tauri pins the
frontend bridge calls), delegating into these crates:

- Protocol/host: `protocol`, `host-protocol`, `host-server`,
  `host-client`, `host-transport`, `acp-protocol`
- Engine: `agent-core` (session/turn-context, context manager,
  guardian, hooks, sandboxing, tools, unified exec, thread manager,
  rollout budget, state), `exec`, `execpolicy`, `execpolicy-rules`,
  `exec-server`, `state`, `thread-store`, `agent-graph-store`
- Sandbox/OS: `sandboxing`, `linux-sandbox`, `windows-sandbox-rs`,
  `mxc-sandbox`, `bwrap`, `process-hardening`, `network-proxy`
- Tools/workspace: `tools`, `apply-patch`, `shell-command`,
  `git-utils`, `file-search`, `file-system`, `file-watcher`,
  `context-fragments`, `history`, `message-history`, `rollout`,
  `memories`, `attachment-store`
- Providers/auth: `model-api`, `model-provider`, `model-provider-info`,
  `models-manager`, `backend-client`, `ollama`, `aws-auth`, `login`,
  `keyring-store`, `secrets`
- Extensibility: `mcp`, `rmcp-client`, `skills`, `plugin`,
  `plugin-host`, `core-plugins`, `hooks`, `config`, `config-schema`,
  `features`, `prompts`, `collaboration-mode-templates`,
  `agent-roles`, `agent-identity`, `message-board`, `user-input`,
  `guardian-context`
- Surfaces/ops: `agent-terminal`, `agent-browser`, `agent-canvas`,
  `analytics`, `diagnostics`, `otel`, `feedback`, `async-utils`,
  `utils`, `http-client`

Legacy `code-core/code-review/code-search/code-vcs` remain as tested
libraries until their replacements reach parity (`file-search`,
`git-utils`, checkpoints, `file-system`).

## Reuse vs fresh (2026-12-08, user-delegated decision)

The skeleton crates contain **no upstream code** — empty `mod.rs`
seams only. Decision: **selective adapted reuse of Apache-2.0
Codex code**, not wholesale copy. Verified licence facts: Codex is
Apache-2.0 (compatible with our `redchats-*` Apache-2.0 crates;
retained copyright/license + `NOTICE` attribution required);
the OpenCode clone here is MIT; Zed is GPLv3/Apache dual-licensed
(avoid copying Zed code; study behaviour only).

Why not wholesale (measured 2026-12-08): even leaf candidates are
coupled closures, not standalone files — `protocol` 35K LOC / 14
internal deps, `sandboxing` 13K / 14, `tools` 8.4K / 11,
`git-utils` 6.2K / 8, `apply-patch` 5.6K / 7, `login` 28K / 15 —
each dragging `utils-absolute-path/path-uri/process/...` crates and
Codex's ChatGPT-auth/app-server/Bazel assumptions that don't fit a
Tauri host calling our `code_*` pins. Copied files also breach the
≤450-line/file ratchet (e.g. `file-search/src/lib.rs` 678 lines),
so ported code must be split as it lands.

Reuse order for the waves: (1) leaf, low-coupling crates first —
`execpolicy` + `execpolicy-rules`, `file-system`, `file-search`
(wrapping our tested `code-search`), `git-utils` (wrapping
`code-vcs`) — copied under our names as `redchats-*` with upstream
license/NOTICE kept in-crate, internal `codex-*` deps repointed to
`redchats-*` path deps, files split to budget, upstream tests
ported beside the code; (2) mid-tier `protocol`/`tools`/
`sandboxing` types adapted the same way once their leaf deps exist;
(3) engine behaviour (`agent-core` turn loop, approvals, providers)
written fresh against those types + Cursor docs, since that layer
is where Codex's auth/transport assumptions would fight the Tauri
host. Zed/OpenCode: behaviour study only, no code copy. Each ported
crate lands with its licence file and a `NOTICE` noting source,
date and our modifications; nothing ships with upstream branding.

## Wave plan — ~20 agents, Tavily per behaviour

Each agent studies the behaviour (official Cursor docs first) and
the counterpart responsibility area in the local clones, then writes
fresh code with in-module tests, ≤450 lines/file. Coordinator owns
`lib.rs` registration, cross-crate contracts in `protocol`, the full
gate per wave, live verification and commits. Unwired surfaces return
honest errors — no fake behaviour.

- **W1 foundations:** protocol · state/thread-store · telemetry
  (analytics/diagnostics/otel ring) · config/features/secrets ·
  host session commands
- **W2 runtime core:** agent-core session/turn-context · context
  manager + rollout budget · turn loop/streaming/queue · approvals/
  guardian · subagents
- **W3 tools+workspace:** tools fs/shell/apply-patch · file-search ·
  git-utils/worktree · file-watcher + context-fragments
- **W4 sandbox/providers:** sandboxing + OS backends ·
  backend-client gateway · model providers · execpolicy
- **W5 extensibility+surfaces:** mcp · skills/plugins/hooks ·
  agent-terminal · agent-browser · agent-canvas

## Completion status (2026-12-08, coordinator-verified)

All waves landed locally on `rewrite/code-mode` (commits
`d5e0e3c`…`47ee0d3`, **not pushed**): 75 crates under `crates/`
(71 new + 4 legacy), 332 directories, no empty stub crates left
(smallest is `core-plugins` descriptors at 71 lines). Adapted
Apache-2.0 ports carry in-crate `LICENSE-APACHE`/`NOTICE.md`;
Zed/OpenCode were behaviour references only.

Evidence (this machine, Linux only):

- `cargo test --workspace`: **931 passed**, 169 suites, 0 failed.
- `cargo clippy --workspace --all-targets`: 0 warnings.
- `npx tsc --noEmit`: clean. `node --test src/**/*.test.ts`:
  **681/681 pass** (+ `tests/runtime` 34/34). Pre-existing:
  copied `packages/chat-ui` website tests fail standalone
  (untouched by this work; website harness owns them).
- `npm run build`: OK. `check:sizes`: PASS.
- **Live Tauri run** (`xvfb-run npm run tauri dev`, screenshots
  inspected): Chat surface loads signed-in; Agent tab shows the
  real Rust session list ("Workspace / No sessions yet", not mock
  fixtures); New Chat creates a real session via
  `agent_create_session` ("New chat — now" + tab); composer
  typing works. No model message was sent during verification.

Implemented-but-unverified / remaining limitations (honest):

- **Live model turn**: VERIFIED live 2026-12-08 (signed-in
  gateway via Xvfb-run Tauri app + screenshots + persisted
  store): `POST /api/chat/ephemeral` 200, reply rendered and
  persisted. Live debugging found and fixed three real bugs:
  blocking-reqwest construction inside the async command
  deadlocked sends (moved into `spawn_blocking`); gateway
  rejects consecutive same-role history and missing `model`
  (coalescing + `/api/session` default-model resolution);
  model errors now persist as visible assistant rows. Deltas
  are socket-live under a pre-minted message id (see the
  BrowserPane + socket-live entry below). Direct-provider
  (env-key) streaming VERIFIED live 2026-12-08 against a
  loopback mock SSE provider (`scripts/mock-openai-sse.py`):
  fragmented tool-call assembly, dispatch + execution, and
  the streamed final reply all exercised through the real
  Tauri app; a real-cloud provider round-trip remains
  unverified (no credentials in this environment).
- **Browser/PTY/catalogue/grants** (closed after first
  completion pass): `agent-terminal` interactive sessions are
  real PTYs (portable-pty, `isatty`/`/dev/pts` tests);
  `agent-browser` ships a live Chromium CDP driver
  (hand-rolled WebSocket; screenshot/pick tested vs Chromium
  150); ticket catalogue covers all 15 TS `CodeToolName` tools;
  always-grants persist to `grants.json` across restarts.
- **Sub-agent spawning** (closed 2026-12-08): the `task` tool
  runs a depth-capped (max 2) child session in the same store
  via a host-supplied model-client factory; verified live
  against the mock provider (parent → `task` → child
  `read_file` → child final quoted back into the parent turn,
  child session persisted as "marker reader"). Ticket-path
  execution refuses `task` honestly (chat loop only).
- **BrowserPane + socket-live deltas** (closed 2026-12-08):
  `agent_browser_devices/navigate/screenshot/pick` registered
  host commands over the shared ChromiumDriver; BrowserPane
  Capture Screenshot enabled end-to-end (live-verified:
  1440×900 PNG rendered in pane). Assistant deltas are now
  emitted during the turn under a pre-minted message id
  (`reserve_assistant_id`, consumed once by
  `complete_assistant`); env-provider streams truly live,
  gateway turns emit their single post-reply delta during the
  turn call rather than as post-turn replay. BrowserPane's
  live area is wired through the registered
  `code_open_preview/control/inspect/close` commands
  (live-verified 2026-12-08: real preview window renders a
  local page, pane shows live state + Inspect/Close. Inspect
  initially timed out under headless Xvfb — occluded-webview
  eval deferral — fixed with focus/raise retries plus a
  navigation-triggered loopback-beacon probe fallback;
  verified live: pane renders real metrics
  "1200×800 · loaded 10ms · console errors 0").
- **macOS/Windows**: Windows Job Object runner implemented
  (`cfg(windows)`: suspended spawn → assign → resume,
  kill-on-close, fail-closed; compile-checked against
  `x86_64-pc-windows-gnu` and exercised under Wine — 11/11
  tests incl. confined echo output capture, which caught a
  real inheritable-handle bug). Wine is not evidence of
  real-Windows confinement: **real-Windows verification
  outstanding**. macOS mxc spawn path never compiled on
  macOS. Releases unsigned.
- `code_worktree_create` deliberately unregistered (P14 gate).
- Browser pane driver is host-side future work (trait + types
  in `agent-browser`); canvas SDK is names/types in-crate
  (frontend renders artifacts). Pipe terminal, not a PTY.
- `always` approval grants are per-ticket trace only (no grant
  store). Legacy `code-core/code-review/code-search/code-vcs`
  remain as tested libraries under the new crates that wrap
  them; deletion waits on parity proof per crate.
- `target/` deleted after verification (41G free at close).

## Addendum 2026-12-09 — Cursor-parity wiring landed (Linux, local gates)

Research + gap record: `docs/implementation/audits/2026-12-09-cursor-parity-checklist.md`
(Tavily advanced search + official Cursor docs + the user's
`docs/ui-references/cursor-user/` screenshots). Landed after the
mid-refactor working tree could not build from committed files:

- **Turn cancellation (additive command)**: `agent_cancel_turn`
  flips a per-session `Arc<AtomicBool>` registry flag in
  `AgentState`; `agent-core` checks it at deterministic seams
  (`TurnOutcome::Cancelled`, no assistant completion appended).
  Cooperative only — an in-flight model call/syscall is not
  preempted. Frontend `cancel()` calls it and surfaces failures
  through the E1 fault taxonomy (`bridge/faults.ts`).
- **Checkpoints (additive commands)**: `agent_checkpoint_snapshot/list/restore/delete`
  over the fenced store in `agent/checkpoints.rs` (manifest writes
  serialised by a static lock); the turn loop's pre-edit hook
  snapshots an existing file before the first write/edit of it.
  Changes-pane section lists/restores/deletes. Restore reverts
  files only.
- **Approved-shell binding**: `agent_execute_approved_shell`
  refuses unless a pending approval record exists whose extracted
  command exactly matches, resolves cwd via the session-root rule
  (`turns::cwd::resolve_send_cwd`), and clears the record only
  after execution.
- **Frontend honesty pass**: composer mode/@chips/uploads serialise
  into the prompt via pure `augmentSendText`; PlanCard builds send
  for real; artifact cards carry url/file targets; feedback votes
  persist in localStorage; terminal chrome, PR pane, canvas and
  settings no longer fabricate data (host-note/placeholder where
  the host cannot supply more).
- Evidence (this machine, Linux): `cargo test --workspace`
  1033 passed / 0 failed; clippy 0 warnings; `node --test`
  code-mode suites 852/852; `tsc --noEmit` clean; `check:sizes`
  PASS; `npm run build` OK. **Implemented-unverified live**:
  cancel/checkpoint commands unit-tested below the Tauri seam;
  no live model/Tauri run in this pass.
- **B-PLAN unchanged**: the signed-in gateway path still sends no
  tools/system prompt (backend rejects them); only the env-provider
  path performs function calling. Not faked host-side.
- Note: the older "pipe terminal, not a PTY" line above is stale —
  interactive PTY sessions landed in `agent-terminal` (see the
  Browser/PTY bullet above).

## Addendum 2026-12-09 — B-PLAN: gateway tool-calling evidence (backend read)

Question: can the Rust signed-in gateway client
(`src-tauri/src/agent/turns/client/gateway.rs`) send tool specs +
system prompt and receive `tool_calls`? Answer: **no endpoint
accepts client-supplied specs/prompts** — not wired, not faked.
Evidence (read 2026-12-09; website has no DTO layer of its own:
`website/src/app/api/[...path]/route.ts:7-13` forwards verbatim via
`website/src/server/forwardAPI.ts:48,63-67` to the Go backend at
`CHAT_API_TARGET`, default `http://127.0.0.1:8088`
(`forwardAPI.ts:23-24`); all paths below are `../backend/`):

- `POST /api/conversations/{id}/messages` (`internal/httpapi/app.go:201`
  → `generate.go:28-47`) decodes into `chat.Input`
  (`internal/chat/context.go:13-30`): `content/model/mode/attachments/
  retry/voice/webSearch/disableMemory/searchHistory/skillIds/pluginIds/
  disablePlugins/explicitPluginsOnly/imageSearch/renderUI/disableSkills`
  — **no `tools`, `tool_choice`, `system`, or `messages` field**.
  System prompt is server-built (`context.go:94`). `decode` sets
  `DisallowUnknownFields()` (`app.go:264-277`), so any extra field
  is HTTP 400 "Invalid request or request too large." — matching the
  recorded live drives (`mapping.rs`). Reply is named SSE frames
  `start/delta/activity/images/error/done` (`generate.go:508,515,656-680,903`);
  `done` carries the assistant message text only — server-side tools
  (plugins/skills/search) execute in-backend and are never returned
  as host-executable `tool_calls`.
- `POST /api/chat/ephemeral` (`internal/httpapi/ephemeral.go:30-36,109,120`):
  DTO is `{mode, model, messages}` only; system message hardcoded
  "This chat has no tools…"; provider called with tools disabled;
  reply `{content}` only.
- `POST /api/agent/turn` (`internal/httpapi/app.go:168`,
  `desktop_agent.go:15-170`) **does** tool-call, but server-owned:
  request DTO `{model, messages, projectContext, createDirectory}`
  (`desktop_agent.go:20-25`, same strict `decode`) plus local-check/
  command profile headers — **no client `tools`/`system`**. Tool
  definitions are fixed server-side: 6 tools (`list_files, read_file,
  search_files, write_file, edit_file{oldText,newText}, run_command`)
  in `internal/inference/desktop.go:26-38`, + conditional
  `create_directory/run_project_check/run_project_command`; system
  prompt is `desktopCodingInstructions`
  (`desktop_coding_instructions.go:3-11`) prepended in
  `DesktopContext` (`desktop.go:62`), and client `system` transcript
  roles are rejected (`desktop.go:92-93`; test
  `desktop_agent_test.go:63-66`). Transcript is strictly validated
  (`desktop.go:48-101`): first=user; assistant `calls[].{id,name,
  arguments}` must use allowed names, unique ids, valid JSON args,
  and be completed by matching `tool` results (`toolId`), ≤80
  entries/200 KB. Reply: `{message:{role,content,calls:[{id,name,
  arguments}]}}` (`desktop_agent.go:166-169`) or NDJSON
  `ready/delta/complete/error` (`desktop_turn_stream.go:13-23`).
  Requires a tool-capable model (`desktop_agent.go:67-70`).

Why the Rust gateway client was not repointed at `/api/agent/turn`
in this pass (prerequisites, all outside the gateway files):

1. **History shape cannot rebuild the transcript.** Our
   `Message::Tool` (`crates/protocol/src/items/mod.rs:99-111`) stores
   verb/target/detail only — no tool name, no arguments — and
   `ToolCallReq` (`crates/agent-core/src/client/mod.rs:21-26`) drops
   call ids. Valid `/api/agent/turn` transcripts need exact
   id+name+arguments echoes (`desktop.go:78-86`); same-instance
   stashing breaks on approval-resume/new-client turns.
2. **Catalogue mismatch.** Host `builtin_specs()` (16 tools,
   `crates/tools/src/lib.rs:142-230`) vs server 6–9: server-only
   `run_command/create_directory/run_project_check` have no host
   handler; `edit_file` schemas clash (`oldText/newText` server vs
   `find/replace` host, both `additionalProperties:false`);
   `search_files.path` and `read_file.startLine/lineCount` fail host
   validation; host-only tools (`shell, task, grep, glob, git_status,
   stage_document, …`) would be unreachable.
3. The TS `/api/agent/turn` path (`src/code-mode/session/loop/run/
   accountTurn.ts`, `ACCOUNT_TURN_PATH`) already preserves
   calls/toolIds in its own `SessionTurn` store — the Rust turn-loop
   history does not.

**Remaining blocker (B-PLAN):** a backend/product decision —
either (a) accept client tool specs + system prompt on a gateway
endpoint (conversations DTO + `decode` strictness), or (b) adopt
`/api/agent/turn` semantics host-side: carry call id/name/arguments
in protocol history + `ToolCallReq`, and reconcile the host tool
catalogue with the server-owned definitions (or extend the server
definitions). Until then the signed-in Rust gateway path sends no
tools/system prompt; only the env-provider path performs function
calling. Contradictory comments claiming otherwise in
`turns/client.rs`/`gateway.rs`/`gateway/mapping.rs` were corrected
in the same pass; loopback tests already assert the no-`tools`
11-field shape (`gateway/tests.rs`).

## Addendum 2026-12-09 — backend-only model provider for agent mode (G1)

User decision (UI-SPEC G1, `docs/ui-references/cursor-user/UI-SPEC.md`):
the signed-in Render backend (via the Rust-held session cookie) is
the **only** model provider for agent mode. The
`REDCHATS_AGENT_API_KEY` direct-provider path was a dev convenience
and is removed:

- `turns::client::build_client` always returns
  `gateway::GatewayConversationClient` (conversation +
  `/api/agent/turn` branching inside the gateway unchanged; the
  `agent_turn.rs` transcript builder behavior untouched).
  `ClientKind`/`client_kind_for_key` deleted.
- `EnvProviderClient` deleted with its env-only helpers
  (`openai_tools`, `drain_complete_lines`, `record_stream_events`
  in `client/parse.rs`); the gateway-used parse helpers
  (`assemble_stream`, `parse_openai_completion`) retained.
  Grep proof: no `EnvProvider`/`client_kind`/`REDCHATS_AGENT_*`
  (key/base/model env vars) references remain in `src-tauri/src`
  outside the new regression test and this note; the unrelated
  `REDCHATS_AGENT_MODELS` session-model fallback is untouched.
- `agent_send_message` always fetches the Rust session cookie +
  backend origin (no env-dependent fork); `resolve_ctx_model`
  simplified to caller override else empty (the gateway resolves
  its model from `/api/session`). Gateway/ephemeral error strings
  no longer suggest setting `REDCHATS_AGENT_API_KEY`; cookies stay
  Rust-side.
- Tests: chooser/env tests replaced by
  `build_client_is_always_gateway_regardless_of_env_key` (sets and
  unsets the stale key, restores prior env, asserts gateway
  session-cookie behavior both ways); gateway loopback tests pass
  unchanged in substance.

Evidence: **implemented-unverified** — local gates only
(`cargo test --workspace`, `cargo clippy --workspace --all-targets`
0 warnings; `npm run check:sizes`: every file in this change is
within budget — the tree gate's only hard breaches at report time
were parallel-slice untracked frontend files
(`canvasUi.tsx`/`codeHighlight.ts`/`canvasRuntime.ts`), not this
change; no live/billable drive in this pass). A live signed-in backend-only turn drive is still
outstanding before any verified claim. `scripts/mock-openai-sse.py`
and historical audit docs referencing the env path are left as
records; they no longer drive the app.

## Addendum 2026-12-09 (wave 2) — backend-only provider + canvas CSP

- **Backend-only agent provider** (user decision): the
  `REDCHATS_AGENT_API_KEY` direct-provider path was removed;
  `build_client` always returns the gateway client (cookie in Rust,
  conversation or `/api/agent/turn` by spec presence). The mock-SSE
  live drives in the audit doc predate this and are historical.
- **Canvas execution CSP**: main-window `script-src` gains
  `'unsafe-eval'` so `.canvas.tsx` artifacts (local workspace files,
  transpiled in-webview) can execute. Accepted tradeoff: canvas code
  shares the main webview origin (same trust domain as agent-written
  workspace code, which already runs approval-gated shell). Proper
  isolation (sandboxed iframe execution) is tracked follow-up work,
  noted in `panes/canvasRuntime.ts`. Everything else in the CSP is
  unchanged.
