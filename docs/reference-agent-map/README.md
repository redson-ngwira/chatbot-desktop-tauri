# Reference agent map — index

Status: **complete set, agent-written from source code.** Date: 2026-12-05.
Scope: documentation only. No product code was changed by this research.

Three reference codebases were mapped component by component, because our Code workspace harness (`src/code/**`, `src-tauri/src/code/**`) is the surface under development and the references are the evidence base for planning it properly — not a simple agentic loop.

| Reference | Path | What it is |
|---|---|---|
| OpenAI Codex | `/home/vincent/clones/references/codex/` | Rust agent engine (~303K LOC, ~136 crates) + TUI + JSON-RPC app-server. Graphical Codex App UI is **not** in this repo. |
| DeepSeek Harness | `/home/vincent/clones/deepseek-harness/` | TypeScript plugin-monorepo agent platform (web/headless/SDK/ACP profiles), event-sourced sessions. |
| OpenCode (archived) | `/home/vincent/clones/references/opencode/` | Single-binary Go TUI agent, archived Sept 2025. **Several current-product web claims do not exist in this checkout** — each map flags them unverified. |

Shared web-research input (Tavily, `pro` depth) is in [`00-web-research.md`](00-web-research.md). Where web claims conflict with local source, **local source wins** — every map marks web-only claims unverified and lists discrepancies in its closing section.

## How to read a map

Every `NN-component/map.md` has the same 10 sections: Scope and sources → What it does and why → **Activation occasions** (table: occasion → module/path → state change → user-visible effect) → End-to-end flow → State/data model → Context management → Background/spawned work → Failure, cancellation, recovery → Transferable patterns for desktop-tauri → Open questions / unverified claims. Path:line citations throughout. Start with "Activation occasions" to see *which parts wake up on which events* (startup, prompt, tool call, approval, cancel, restart, background completion, compaction).

## The 18 components

| # | Component | One-line finding |
|---|---|---|
| 01 | [Agent loop](01-agent-loop/map.md) | Single-flight turn/step machine in all three; steering queues and compaction boundaries are explicit states, not afterthoughts. |
| 02 | [Session & message model](02-session-turn-model/map.md) | Codex: protocol + thread store. DeepSeek: append-only log, derived history (`deriveMessages`). OpenCode: mutable typed parts in SQLite rows. |
| 03 | [Tool execution](03-tool-execution/map.md) | Validation → guards/approval → execute → normalize → record. DeepSeek's waterfall + monotonic guards are the most explicit pipeline. |
| 04 | [Approvals & permissions](04-approvals-permissions/map.md) | Sandbox (what may be touched) is separate from approval policy (when to ask) in every mature design. |
| 05 | [Context management](05-context-management/map.md) | Compaction shadows history, never deletes it. Codex validates checkpoint producer model; DeepSeek replaces surface ranges with citations; spill store exists but is separate from compaction. |
| 06 | [Diff, review & undo](06-diff-review-undo/map.md) | Our journalled proposal flow is already stronger than all three references; only presentation patterns transfer. |
| 07 | [Persistence & recovery](07-persistence-recovery/map.md) | Resume ≠ durability. DeepSeek repairs crashed logs with synthetic `TOOL_NOT_STARTED` / `TOOL_OUTCOME_UNKNOWN`; Codex separates staged metadata from durable threads. |
| 08 | [Background work & jobs](08-background-work-jobs/map.md) | Only DeepSeek has a true job registry. Archived OpenCode has **no** background bash/tasks (contradicts web research). Codex: single-flight tasks + polled exec processes. |
| 09 | [Terminal & execution](09-terminal-exec/map.md) | Owner-scoped PTY ids + frozen-at-spawn sandbox (DeepSeek) vs our user-only terminal with designed-but-implicit hidden lifecycle. |
| 10 | [Search, navigation & LSP](10-search-navigation-lsp/map.md) | Codex has **no LSP and no typed search** (shell only). DeepSeek LSP ignores diagnostics. OpenCode diagnostics-only, with caller-less definition wrappers. |
| 11 | [Subagents & delegation](11-subagents-delegation/map.md) | Real in all three, but out of scope for us until P5+ (needs native run scheduler + backend task metadata). |
| 12 | [Planning, goals & todos](12-planning-goals-todos/map.md) | Plan mode, todo snapshots, and durable goals are three separate mechanisms. Backend blocker: `POST /api/agent/turn` rejects client-supplied system prompts. |
| 13 | [Skills, hooks, MCP & extensions](13-extensions-mcp-skills-hooks/map.md) | We have none yet (verified). Any future surface must be Rust-side, default-off, and never shell hooks in the workspace. |
| 14 | [Streaming & protocol](14-streaming-events-protocol/map.md) | Typed ops/events with projection to UI items; reserve ids before awaiting; no retry past first chunk. Maps cleanly onto our `ApiEvent` runtime. |
| 15 | [UI shell & interaction](15-ui-shell-interaction/map.md) | Task-first three-region shells converge across products; graphical Codex App UI is not in the reference repo, so TUI/web evidence only. |
| 16 | [Verification & evaluation](16-verification-evals/map.md) | DeepSeek's recorded-session replay is the strongest model; builds are not proof of behavior (repo standard, applies to us). |
| 17 | [Security & sandboxing](17-security-sandbox/map.md) | Fail-closed escalation, per-call policy, observation/CAS. Our path scoping + bwrap checks are a sound base; gaps are key-scoped approvals and enforcement reporting. |
| 18 | [Host integration](18-host-integration/map.md) | Composition roots boot profiles, gate capabilities at initialize, drain on shutdown. Our equivalent: `src-tauri/src/lib.rs` webview guard; cookies stay Rust-only. |

## Cross-cutting lessons for desktop-tauri Code

1. **Call logged before execution; unknown outcomes are stated, never hidden** (`02`, `03`, `07`). Our approval tickets already durably record requests — extend the same honesty to interrupted tool calls in the transcript.
2. **Compaction is projection, not deletion** (`02`, `05`). Our byte-budget checkpoint model is aligned; add producer-model stamps and surface what a checkpoint covers.
3. **Sandbox ≠ approval policy** (`04`, `17`). Keep them separate in UI and native policy; approvals should be key-scoped where the journal allows.
4. **Background work needs owner, id, and a drain rule** (`08`, `09`). Design the hidden-terminal lifecycle explicitly instead of accidental mount retention.
5. **Verification must be replayable evidence** (`16`), and UI claims require visual checks — builds alone prove nothing about behavior.
6. **Do not import architectures.** Event-sourcing storage, app-server protocols, plugin systems, PTC, and subagent meshes were evaluated and rejected for this client (see each map's transferable section). Borrow *behaviors and invariants*, keep Tauri command names, IndexedDB keys, and journal format stable.

## Boundaries held during this research

- Documentation only, inside `desktop-tauri/` (`docs/reference-agent-map/`). No product code, no `packages/chat-ui/**`, no website edits, no GPUI `desktop/` changes.
- Static source reading only: no live model calls, no billable requests, no live backend/OAuth/Work flows exercised.
- Web-only claims (Claude Code internals, current OpenCode product, Cursor/Windsurf internals, Codex Desktop App) are marked **unverified** in the maps. Tavily figures in `00-web-research.md` §3/§11 (e.g. OpenCode buffers, Claude 13k buffer) were not confirmed in the local snapshots.

## Next step

Pick one component slice from `docs/code-agent-redesign.md` (P1 shell → P5 task manager), write a behavior-level plan traced through current code (`src/code/**`, `src-tauri/src/code/**`) using the relevant map(s) above as evidence, and only then implement.
