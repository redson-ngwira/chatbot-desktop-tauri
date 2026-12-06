# Zed and ACP — product and component map

## Sources

Primary sources fetched 2026-12-06: Zed docs (`zed.dev/docs/ai/*`: Agent Panel, Tools, Tool Permissions, Agent Profiles, Sandboxing, External Agents, Parallel Agents, Terminal Threads) and ACP v1 docs (Overview, Initialization, Prompt Turn, Tool Calls, Agent Plan). Tavily searches as secondary leads only: registry/custom setup, a Bob Shell walkthrough claiming Zed renders ACP plans, Zed issue #51204 on an unviewable Cursor plan. No live Zed run or source checkout; secondary-only claims flagged below. Version skew: Zed permissions changed at v0.224.0; ACP site mixes v1 with v2/migration pages (see Evidence quality).

## What it is

Zed is a Rust editor whose agent surface — **Agent Panel** plus **Threads Sidebar** — hosts three different thread kinds side by side. Conflating them is the main misreading risk:

1. **Zed Agent threads (native):** Zed owns LLM provider config (Zed-hosted models, API keys, subscriptions, gateways, local models; the same model may appear via several providers, marked by logo), built-in tools, Agent Profiles, Skills, Instructions, MCP, tool permissions and sandboxing.
2. **External Agent threads (ACP):** another agent — Claude, Codex, OpenCode, Copilot, Cursor, Pi Coding Agent, Gemini CLI, Poolside, or any custom ACP agent — as its own subprocess speaking the **Agent Client Protocol**. Zed hosts the thread UI; the agent owns runtime, auth/subscription, model selection, tools and native config. Zed charges nothing for External Agents; billing/terms sit with the agent provider.
3. **Terminal Threads:** a real interactive terminal running a CLI/TUI (e.g. plain `claude`) unchanged. Zed owns only grouping/switching/titles/notifications; the CLI owns everything. No ACP, profiles, permissions or Zed Skills.

**ACP** (created by Zed, Apache-2.0, pitched as "LSP for agents") is JSON-RPC 2.0 over stdio between a **Client** (editor: UI, workspace roots, permission prompts) and an **Agent** (usually a client subprocess: model loop, tool execution). Flow: `initialize` → optional `authenticate` → `session/new` (or `session/load`) → repeated `session/prompt` turns streaming `session/update` notifications, with agent→client `session/request_permission` (v1 also `fs/*`, `terminal/*`); `session/cancel` notification interrupts; the turn resolves with a stop reason (`end_turn`, `max_tokens`, `max_turn_requests`, `refusal`, `cancelled`). The design centre is a **capability-gated, ownership-explicit boundary**: features depending on the peer (restore, token usage, steering, plans) degrade or vanish rather than being faked — Zed's docs say so verbatim for External Agents.

## Component-by-component map

### Shell: Agent Panel + Threads Sidebar

The Agent Panel is a normal editor panel (✨ icon / `agent: new thread`), not a modal. An "Agentic" layout puts Panel+Sidebar left and project/git panels right; "Classic" restores editor layout; panels stay rearrangable. The Threads Sidebar (`cmd-alt-j`/`ctrl-alt-j`) groups threads by project (linked-worktree threads nest under their project), each row showing title, status and running agent; Terminal Threads appear in the same list with a terminal icon. One sidebar across all three kinds is the integrating UX.

### Native loop, tools and profiles

The Zed Agent is a tool-calling loop; tool support is per-model/provider and unsupported models show "No tools" rather than failing silently. Built-in tools (vary by profile/provider/version): **read/search** — `read_file`, `grep`, `find_path` (glob), `list_directory`, `diagnostics` (per-file or project counts, typically post-edit), `fetch` (URL→Markdown; permission/trust-gated, *outside* the terminal OS sandbox); **edit** — `edit_file` (targeted replacement), `write_file`, `create_directory`, `copy_path`, `move_path`, `delete_path`; **execute** — `terminal` (fresh shell per call, combined output returned; permissions + trust + optional sandbox); **other** — `search_web` (Zed Pro/provider only, else via MCP), `skill`, `spawn_agent` (subagent, own context, parent's tools, separately configurable model/effort).

**Profiles decide availability:** built-in `Write` (read+edit+run), `Ask` (read-only), `Minimal` (no project tools), plus custom/forked profiles under `agent.profiles` with optional default model and per-tool/MCP toggles. `Shift-Tab` cycles profile for the current thread only.

### Permissions and sandboxing: three separate layers

Zed separates **availability** (profile), **whether to ask** (tool permissions) and **what the OS allows** (sandbox) — the most transferable structural idea here.

Tool permissions (`agent.tool_permissions`): global default (`allow`/`confirm`/`deny`) → per-tool default → regex lists matched on tool input (command string for `terminal`; path for edit/write/delete/move/copy; URL for `fetch`; query for `search_web`; `SKILL.md` path for `skill`; `mcp:<server>:<tool>` for MCP). Precedence: built-in security > `always_deny` > `always_confirm` > `always_allow` > tool default > global default. Unoverridable built-ins block recursive deletion of `/`, `~`/`$HOME`, `.`, `..`, checking each sub-command of chains (`ls && rm -rf /`) across shells. Rust-regex, case-insensitive by default.

Critically, **in-project `edit_file`/`write_file` do not prompt** under a `confirm` default — edits apply and are reviewed afterwards. Prompts still fire for Zed settings dirs (`.zed/`, global config), skill files, and symlink escapes; `always_confirm` path patterns (e.g. `.github/workflows/`) restore prompting. The prompt shows the path, not the diff.

Sandboxing (native agent only — not External Agents, Terminal Threads, language servers, normal terminals) confines `terminal`/`fetch` at OS level: Seatbelt (macOS), non-setuid `bwrap` (Linux; setuid explicitly rejected), AppContainer (Windows 11 24H2+). Defaults: read most of FS, write only in open projects (`.git` metadata ungrantable), per-thread temp dir, network blocked, no Unix sockets. Escalation is a distinct prompt (host/path/unrestricted/unsandboxed) with a mandatory agent-supplied `reason`, grantable once/for-thread/always (`agent.sandbox_permissions`); padlock hover shows state. Missing bwrap on Linux may warn-and-run-unsandboxed.

### Diff review

All thread kinds converge here. Post-edit, an accordion above the composer shows file count and ±lines; **Review Changes** (`shift-ctrl-r`/`ctrl-shift-r`) opens a multi-buffer tab with per-hunk keep/reject and whole-set accept/reject. Optionally (`agent.single_file_review`) identical controls appear inline per file, temporarily overriding git diff. Because routine writes aren't pre-approved, this post-hoc review *is* the edit-approval mechanism, with path exceptions above.

### External Agents in Zed

Install via the **ACP Registry** (`zed: acp registry` or Settings → External Agents → Add Agent → Install from Registry); extension-provided agents are deprecated/auto-migrated to registry equivalents. Custom agents: `agent_servers.<name> = {type:"custom", command, args, env}` in settings (e.g. `node … --acp`); registry agents accept per-agent settings under the same key. Threads start from the new-thread menu/sidebar, or bound directly via `agent: new external agent thread` in `keymap.json`.

Documented ownership contract: model/provider config, auth/keys/subscriptions usually the agent's; Zed profiles and Zed Skills don't apply; native skills/instructions agent-dependent; Zed MCP servers *may* be forwarded over ACP while the agent may read its own MCP config; permission layers likewise split. Examples: Claude Agent authenticates via its own in-thread `/login` (a Zed Anthropic key doesn't carry over); Codex keeps ChatGPT/API-key login in its own flow; Gemini CLI uses `GEMINI_API_KEY`/`GOOGLE_AI_API_KEY`, else Zed passes its Google key through. Agent-offered model/mode/effort/fast controls appear in the composer (rest under Agent Options). Debug via `dev: open acp logs`.

### ACP protocol components

- **`initialize`:** client sends latest `protocolVersion`, `clientCapabilities`, `clientInfo`; agent replies chosen version, `agentCapabilities`, `agentInfo`, `authMethods`. All optional; omitted = unsupported. Client caps (v1): `fs.{read,write}TextFile`, `terminal`, `auth.terminal`, `elicitation`, `plan`, `session.{configOptions.boolean,compaction,notices}`, `subagents`. Agent caps: `loadSession`; `promptCapabilities` (`image`/`audio`/`embeddedContext`; baseline MUST: `text`+`resource_link`); `mcpCapabilities` (`http`/`sse`); `auth.logout`; session extras (`delete`, `additionalDirectories`, `systemPrompt`).
- **`session/new`:** `{cwd (absolute), mcpServers[], additionalDirectories?, systemPrompt{mode,content}?}`; agent connects MCP, returns `sessionId`; `-32000 auth_required` until authenticated. `session/load` resumes, replaying history as `session/update`s (needs `loadSession`).
- **`session/prompt`:** `{sessionId, prompt: ContentBlock[]}` restricted to negotiated prompt capabilities (absolute paths, 1-based lines); response carries the stop reason; the request spans the whole turn.
- **`session/update`** (notification — the streaming channel): `user/agent_message_chunk`, `agent_thought_chunk` (grouped by opaque `messageId`); `tool_call`/`tool_call_update`; `plan`, `plan_update`/`plan_removed`; `available_commands_update`; `current_mode_update`; `config_option_update`; `session_info_update`; `usage_update` (`used`/`size` + optional cost); `subagent_update`/`session_message(_chunk)`; `notice` (live-only; only with `session.notices`, else fallback agent message); `compaction_update`/`compaction_summary_chunk` (ID-addressed, patchable entity; only with `session.compaction`).
- **Tool calls:** `tool_call` creates `{toolCallId, title (human), name (stable, programmatic), kind (read/edit/delete/move/search/execute/think/fetch/switch_mode/other), status (pending/in_progress/completed/failed), content[], locations[], rawInput/rawOutput}`; updates patch any subset. Content: text blocks, `diff{path,oldText,newText}`, `terminal{terminalId}` (embedded live output, persists after release), `session{sessionId}` (subagent ref, display-only). `locations` drive follow-the-agent.
- **`session/request_permission`:** agent→client request `{sessionId, toolCall, options[]:{optionId,name,kind}}`, kind ∈ `allow_once/allow_always/reject_once/reject_always`; client replies `selected+optionId` or `cancelled` (mandatory on cancel). The **agent** owns remembered decisions/scope; `kind` is a UI hint, `name` states scope. Rules: show full command/path, describe from kind/locations/content, never auto-approve from title alone, unknown outcome ≠ approval, re-ask if target changes.
- **Plans:** `plan` = whole checklist `{entries[]:{content,priority(high/medium/low),status(pending/in_progress/completed)}}`, replaced wholesale each update. With client `plan` cap: `plan_update` replaces one identified plan (`type: items|markdown{content,path?}`), `plan_removed` deletes it; finished plans needn't be removed.
- **Cancellation:** client sends `session/cancel`, SHOULD pre-mark tool calls cancelled, MUST answer pending permissions `cancelled`; agent aborts ASAP, may send final updates, then MUST resolve `session/prompt` as `cancelled` (not error); client keeps accepting updates until then. Extensibility: `_meta`, `_`-prefixed methods, custom caps; unknown update variants SHOULD be preserved raw in stored history and shown generically; unknown enum values must not be coerced to nearest known.

### Terminal integration: three different things

(a) Native **`terminal` tool**: one-shot, permission/sandbox-gated, output to model. (b) **Terminal Threads**: interactive shells; `agent.terminal_init_command` (e.g. `claude`) auto-runs in new/recreated threads and the shell stays interactive after; sidebar title tracks the running process (rename via click/pencil or `shift-r`); bell character → Zed notification focusing the thread, with per-CLI recipes (Claude Code `preferredNotifChannel:"terminal_bell"`, Codex `/title`, Amp `AMP_FORCE_BEL=1`, OpenCode/Pi bell plugins). (c) **ACP terminals**: v1 client `terminal/create|output|release|wait_for_exit|kill` plus embedded terminal tool content; v2 removes client fs/terminal caps (agent-owned display). Docs keep (a)–(c) on separate pages deliberately.

### Threads, history, persistence, parallelism

Threads run concurrently, each own agent/context/history, across projects (multi-root folders supported) and kinds. Titles auto-generated, click-to-edit, regenerable (`…` menu), disable via `agent.auto_generate_thread_titles` (falls back to first-message first line). **Thread History** (`cmd-g`/clock icon) spans projects, fuzzy-searches titles. Archive (hover icon/`shift-backspace`; running threads blocked until finished) is reversible — restore recreates a removed git worktree; trash permanently deletes history + worktree data. **Import** (Thread History → Import Threads): Zed connects via ACP to configured agents, adds sessions not already present (idempotent), skips cwd-less sessions, lands them archived. Terminal Threads are *closed*, not archived, and never enter History. Storage format/location is undocumented in fetched pages (unverified); external restore depends on `session/load`.

**Worktree isolation:** run a thread in a linked worktree (title-bar picker; detached HEAD; `create_worktree` hook with `ZED_WORKTREE_ROOT`/`ZED_MAIN_GIT_WORKTREE`); archiving the last thread on a worktree saves git state and removes it from disk.

### Multi-model, context, compaction

Native: model selector (`cmd-alt-/`) switches provider+model and normally saves `agent.default_model` (+thinking/effort/fast) for new threads; `cmd-enter`/`alt-enter` or cmd-click makes it **thread-only** (dot on selectors; Reset-to-Defaults / Save-as-Default to exit — `agent: reset/save thread as defaults`). Favorites (star or `agent.favorite_models`) cycle with `alt-tab`/`alt-l`. Token usage shows near the profile selector. Long threads auto-compact (`agent.auto_compact`): summary replaces earlier messages in model context, leaving an expandable **Context Compacted** entry in-thread; `/compact` manual; under 80k context, a banner offers Start New Thread / **New From Summary** (summary-seeded fresh thread; past threads `@`-mentionable). Subagent models configured separately. External agents own model choice (surfaced in composer); their usage/compaction display needs `usage_update`/compaction updates from the agent.

### Extensions around the agent

MCP servers extend native tools (per-profile; warning icon if unsupported) and may be forwarded externally. Skills load via the `skill` tool (matched on `SKILL.md` path) or slash-invocation (no re-prompt); `disable-model-invocation:true` hides from model. Instructions files (`AGENTS.md` etc.) give always-on context. Inline Assistant/Edit Prediction (Zeta2) are separate surfaces.

## UI/UX deep dive

### Composer

Multi-line editor (expand `shift-alt-escape`), Enter submits. **Context by `@`:** files, directories, symbols, previous threads, skills, diagnostics, branch diffs, URLs — explicit context "improves response quality and reduces latency" vs agent search. Selection-as-context: `cmd->`/`ctrl->`, `agent: add selection to thread`, or `+`→Selection. Pasting multi-line code from a buffer auto-formats into an `@`-mention with file context; `cmd-shift-v` pastes raw. **Images:** drag-and-drop, clipboard paste, or `@`-mention a project image; gated by provider vision support (docs list GPT-4o+, Claude 3+, Gemini 1.5/2.0, Bedrock vision) — the UI mirror of ACP `promptCapabilities.image`. Slash commands (`/compact`, external `/login`, skills) share the editor, fed for external agents by `available_commands_update`. Model/profile/thinking selectors live in editor chrome; external agents get composer model/mode controls + Agent Options.

### Thread view: messages, tool calls, queueing

Responses stream with tool indicators; text, reasoning (`agent_thought_chunk`), tool calls/results interleave in one transcript. User messages are editable cards (click, tweak prompt/context, resubmit). Right-click: Copy / Copy-as-Markdown, Copy This Agent Response, Scroll Top/Bottom, **Open Thread as Markdown** (recommended bug attachment). Responses carry thumbs up/down (warning: rating sends the thread to Zed). Behind external threads this maps to ACP: chunks→bubbles by `messageId`, tool cards by `toolCallId` (icon from `kind`, status pending→in_progress→completed/failed, content as text/diff/live-terminal), `locations`→follow mode. Compaction entries and usage sit in the same timeline, not an admin view.

While generating, submitted messages **queue** (default; editable/removable per-message or all). **Steer** per message delivers at the next step boundary (usually tool-call→response) — native-only, because Zed can't detect external turn boundaries; there, double-Enter Send Now or stop are the escalation. Generation holds OS idle-sleep (`agent.prevent_idle_sleep`; paused while awaiting confirmation) and can notify (pop-up/sound) on finish/waiting.

### Diff review and following

Accordion (files, ±lines) above the composer → multi-buffer Review Changes (`shift-ctrl-r`) with per-hunk and whole-set keep/reject; optional inline single-file review overrides git diff while active. **Follow-the-agent** (crosshair, or cmd/ctrl held on submit) jumps the editor to each touched file — editor-side counterpart of ACP `locations`. The bet is consistent: don't interrupt routine writes; make every write reviewable in place, hunk by hunk.

### Todo/plan display

ACP-level: first-class plan channel (above), whole-list replacement, identified items/markdown plans, `plan_removed`. Zed's fetched docs describe **no native-agent todo panel**, so a native equivalent is unverified. For external agents, a third-party walkthrough reports Zed rendering ACP plan updates in a plan panel, while GitHub issue #51204 shows a Cursor plan-mode plan that couldn't be opened — plan display exists but is uneven/agent-dependent. Don't claim universal todo rendering.

### Terminal UX and keyboard-first interaction

Terminal Threads feel like threads: sidebar entry, live process title, bell→notification→focus, ×/`shift-backspace` close (not archive), init-command recreation on project reopen. Keyboard covers nearly everything, palette-discoverable: new thread `cmd-n`, new-thread menu `cmd-alt-shift-n`, switch threads `ctrl-tab` (+shift/arrows), sidebar `cmd-alt-j`, focus `cmd-alt-;`, thread search `cmd-f` (sidebar)/`cmd-g` (history), archive `shift-backspace`, review `shift-ctrl-r`, model `cmd-alt-/`, thread-only `cmd-enter`, favorites `alt-tab`, profile `shift-tab`, add-selection `cmd->`, expand editor `shift-alt-escape`. Thread nav: pane arrows/PgUp/Down/Home/End/shift-PgUpDown between messages; from editor `ctrl-pgup/pgdn`, `ctrl-home/end`, `ctrl-alt-up/down`, `ctrl-alt-pgup/pgdn` between prompts; scroll-arrow buttons jump to latest prompt/top. Per-agent threads bindable via `keymap.json`.

## Activation occasions

| Occasion | Trigger/component | State change | User-visible effect |
|---|---|---|---|
| Panel opened | `agent: new thread`, ✨ icon, agentic layout | Panel+Sidebar shown; default agent selected | First-run prompts provider config or external install |
| New thread | `cmd-n`, `+` menu, sidebar `+`, external-thread action | Fresh context/history; worktree scope set | Blank thread with agent/model/profile selectors |
| Install external agent | Registry UI or `agent_servers` custom entry | Agent registered in new-thread menu | Claude/Codex/etc. pickable; extension agents migrated |
| Prompt submitted | Enter; cmd/ctrl = follow | Generation starts; sleep held | Streaming, tool cards; editor follows if enabled |
| `@`/image/paste context | `@` mention, selection action, drag/paste | Context blocks attached; code paste → mention | Chips/attachments in composer; raw paste via `cmd-shift-v` |
| Send while generating | Enter during turn | Message queued; Steer if native | Editable queue; steer at next boundary, double-Enter now |
| Permission needed | Tool-permission `confirm` match | Tool waits; precedence deny>confirm>allow | Card: Allow/Deny once, Always-for-tool/pattern |
| Sandbox escalation | Blocked host/path in `terminal`/`fetch` | Request with agent `reason` | Once/thread/always grant; padlock shows state |
| Project edit (native) | `edit_file`/`write_file`, `confirm` default | Applied without prompt (exceptions: settings, skills, symlink-out) | Accordion files/±lines; Review Changes |
| Diff review | `shift-ctrl-r`, accordion; `single_file_review` | Multibuffer/inline review mode | Hunk keep/reject, whole-set accept/reject |
| ACP `initialize` | Client launches agent subprocess | Version+caps negotiated; omitted=unsupported | Unsupported peer features absent, not broken |
| ACP `session/new`/`load` | After init/auth | Session created/resumed; MCP hooked; load replays updates | New/restored thread; `-32000` until agent login |
| ACP prompt turn | `session/prompt` | Turn open till stop-reason response | Streaming via `session/update` (text/thought/tool/plan/usage) |
| ACP tool call | `tool_call`/`tool_call_update` | Card pending→in_progress→completed/failed | Kind icon, diff/live terminal, follow via locations |
| ACP permission | `session/request_permission` | Turn paused for `selected`/`cancelled` | Once/always options, scope in name; agent remembers |
| ACP plan | `plan`/`plan_update`/`plan_removed` | Checklist/identified plan replaced/removed | Plan panel updates (agent-dependent in Zed) |
| Cancel | Stop/Send-Now → `session/cancel` | Tool calls pre-cancelled; permissions answered cancelled | Turn ends `cancelled`, late updates still shown |
| Context limit | Usage near max; `/compact`; New From Summary | Auto-compact summary entry, or <80k banner | Usage readout; expandable summary; seeded new thread |
| Model/profile switch | Selector, `alt-tab` favorites, `shift-tab`; `cmd-enter`=thread-only | Default saved vs thread-only (dot) | Provider logo shown; "No tools" if unsupported |
| Parallel/worktree | Sidebar `+`, worktree picker, `create_worktree` hook | Independent thread, detached-HEAD worktree | Grouped sidebar, concurrent runs, isolated edits |
| Archive/restore/delete | `shift-backspace`, History `cmd-g`, trash | Worktree saved/removed↔recreated; delete purges | Thread leaves/returns; running threads unarchivable |
| Import external threads | History → Import Threads | ACP-connect, dedupe, skip cwd-less | Archived restorable threads appear |
| Terminal Thread | Menu→Terminal; init command; bell; × | Shell+init run; title tracks process; closed not archived | CLI as thread; bell→focus notification |
| Finish/wait while away | Generation ends/waits unfocused | Notification/sound if enabled | Pop-up returns focus to thread |

## Evidence quality and unverified claims

**Strong (primary docs fetched):** three thread kinds and ownership boundaries; native tool list; profile≠permission≠sandbox with precedence and built-in denies; no-prompt in-project edits + post-hoc review; `@` context, code-paste-as-mention, image attach; queue vs native-only steer; sidebar/history/worktree/import/close semantics; default-vs-thread-only model switching, favorites; compaction UX and 80k banner; ACP v1 contract for `initialize`, `session/new`, `session/prompt`, `session/update`, `session/request_permission`, tool content, plans, stop reasons, cancellation.

**Version skew:** ACP site mixes v1 with v2/migration (v2 drops client `fs`/`terminal`, restructures caps under `session`, rebaselines session methods) while Zed docs describe v1-shaped behaviour (`loadSession`, terminal methods). Pin a version before implementing anything ACP-like. Zed settings (`single_file_review`, sandbox, `tool_permissions`) are recent; this map describes late-2026 docs, not every install.

**Unverified:** native-agent todo/plan panel in Zed (undocumented in fetched pages; external plan rendering rests on one walkthrough + one issue); Zed's exact rendering of every update variant (thought collapse, `notice` placement, subagent links); on-disk thread format, crash recovery of in-flight turns; external restore/import survival across agent versions (docs themselves caveat some agents unsupported, possibly stale); which permission layer wins when Zed and agent both prompt; real-world sandbox fallback frequency. This is a docs-based product/protocol map, not a source-code map of Zed's internals.

## Transferable patterns for desktop-tauri Code workspace

1. **Thread kind in the model.** Native/external-ACP/terminal-pty differ in auth, tools, history, permissions. Carry `kind`, gate features by it (steer, profiles, archive-vs-close are the pattern), and unify them in one sidebar/list rather than separate paradigms.
2. **Negotiate capabilities at init; omitted = unsupported.** Version + caps + info both ways; design graceful absence (fallback to plain message; generic rendering of unknown updates with raw payload preserved in history). Template for any future host↔engine boundary — without adopting ACP-the-protocol unless third-party agents are a real goal.
3. **Separate availability, approval, sandbox.** Profile ≠ permissions (deny>confirm>allow, regex on inputs, unoverridable built-ins, chained-command splitting) ≠ OS sandbox (Seatbelt/bwrap/AppContainer, reason-carrying escalation, once/thread/always, narrowest-first, some things ungrantable like `.git` metadata).
4. **Decide edit approval deliberately.** Zed's no-prompt-in-project + excellent post-hoc hunk review (accordion summary → multibuffer/inline keep/reject) is coherent *as a pair*, including exceptions (settings dirs, skills, symlink escapes, `always_confirm` paths). Adopt both halves or neither; if we keep pre-approval, still borrow the review surface.
5. **Adopt the tool-card schema:** id + human title + stable name + presentation kind + status lifecycle + typed content (text/diff/embedded terminal/subagent ref) + locations for follow. Renderer-agnostic; no ACP required.
6. **Permissions as typed, scoped options:** once/always × allow/reject, scope in the label, one owner for remembered decisions, `cancelled` first-class, full command/path shown, never auto-approve from title text, re-ask on target change; in-card "always for tool/pattern" learned from one decision.
7. **Plans as replaceable entities:** wholesale replacement per update, `{content,priority,status}` entries, optional identified markdown plans with backing path, explicit removal — clean semantics for any todo display, with unknown types rendered generically.
8. **Composer mentions:** `@` file/dir/symbol/thread/skill/diagnostics/diff/URL; selection-to-thread; code-paste→mention with raw-paste escape; image paste/drag gated by negotiated capability.
9. **Honest queueing:** queue-by-default, editable, steer only where turn boundaries are known, universal Send-Now/stop. Plus: hold idle-sleep while generating, notify on finish/wait, keep a raw protocol-logs viewer (`dev: open acp logs` analogue).
10. **Thread lifecycle:** project-grouped sidebar (status+agent per row), recent-switcher independent of sidebar, archive≠delete≠close, worktree-aware restore, deduped import skipping cwd-less sessions, editable auto-titles, fuzzy history search.
11. **Compaction/usage in-band:** token readout in composer chrome, expandable summary entity in the timeline, manual `/compact`, summary-seeded new thread for small-context models — no silent truncation.
12. **Keyboard-first:** every action bindable and palette-discoverable; thread-only overrides visibly marked (dot). Nearly free in Tauri; Zed's clearest UX differentiator.
13. **Don't import wholesale:** ACP wire protocol, registry/settings formats, Zed's sandbox platform matrix. Borrow invariants; keep our Tauri commands/storage/journal. And heed Zed's own warning: sandbox is one layer — documented escapes (proc macros, Makefiles, submodule git config) apply to any terminal-capable agent, ours included.
