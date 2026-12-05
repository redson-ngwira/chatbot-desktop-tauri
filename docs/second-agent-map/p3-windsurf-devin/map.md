# Windsurf / Devin — product and component map

## Sources

Accessed 2026-12-06 unless dated. Official docs primary; secondary = leads to verify (per `docs/reference-agent-map/00-web-research.md`). Disagreements flagged in-line and under *Evidence quality*.

- **Official (docs.devin.ai, fetched 2026-12-06):** `docs.windsurf.com` now returns the Devin Desktop welcome page. Pages used: Introducing Devin Desktop; Devin Desktop FAQ (rebrand, paths, rules migration); [Cascade (legacy)](https://docs.devin.ai/desktop/cascade); [Devin Local](https://docs.devin.ai/desktop/devin-local/overview) overview, [Modes](https://docs.devin.ai/desktop/devin-local/modes), [Permissions](https://docs.devin.ai/desktop/devin-local/permissions), [Customizations](https://docs.devin.ai/desktop/devin-local/customizations), [Worktrees](https://docs.devin.ai/desktop/devin-local/worktrees); [Agent Command Center](https://docs.devin.ai/desktop/agent-command-center); [ACP](https://docs.devin.ai/desktop/acp); [Terminal](https://docs.devin.ai/desktop/terminal); [Browser](https://docs.devin.ai/desktop/browser); [Previews](https://docs.devin.ai/desktop/previews); [Context Awareness](https://docs.devin.ai/desktop/context-awareness/windsurf-overview); [Fast Context](https://docs.devin.ai/desktop/context-awareness/fast-context); [Chat overview](https://docs.devin.ai/desktop/chat/overview) (plugin Chat ≠ agent sessions); [Devin in Desktop](https://docs.devin.ai/desktop/devin); [Quick Review](https://docs.devin.ai/desktop/quick-review); [Admin controls](https://docs.devin.ai/desktop/controls); [Memories & Rules](https://docs.devin.ai/windsurf/plugins/cascade/memories).
- **Tavily (2026-12-06):** Cascade modes/checkpoints/Todo; Command Center/ACP; acquisition/rebrand; Fast Context/permissions/Turbo. Secondary hits (agentpatternscatalog.org, third-party guides/books, rebrand explainers) used only where official docs are silent, marked unverified.
- **Local brief:** `docs/reference-agent-map/00-web-research.md` (2026-12-05) — its Windsurf lines rechecked against official pages.

No live product run, no screenshots, no model calls. UI claims come from official doc text/video references only.

## What it is (incl. transition timeline)

Three layered things share the names; conflating them is the main hazard:

1. **Devin Desktop** — VS Code-derived IDE (ex-Windsurf) whose primary view is the **Agent Command Center**: a manager for many local/cloud, own/third-party agent sessions. Framed as an "Agent Development Environment".
2. **Devin Local** — current built-in local agent harness, shared with Devin CLI (`devin acp`): five modes, allow/ask/deny permissions, OS sandbox, subagents, worktrees, skills/rules/hooks/MCP/plugins.
3. **Cascade (legacy)** — former built-in local agent. Officially: "Devin Desktop no longer starts new Cascade conversations and no longer opens old ones"; selector no longer offers it. **Cloud Devin** is the separate autonomous cloud agent (own VM), delegable from Desktop into the same Command Center.

| When | Event | Evidence |
|---|---|---|
| 2021–22 | Exafunction → Codeium (autocomplete plugin) | Secondary only |
| Late 2024 | Relaunched as **Windsurf**, IDE built around Cascade | Secondary only |
| Spring–Jul 2025 | ⚠ Secondary: OpenAI ~$3B deal agreed spring 2025, collapsed 2025-07-11; Google hired founders + licensed tech; Cognition acquired product/IP/team. **Date/price disagree:** 2025-07-14 ~$250M (lumichats) vs Dec 2025 (gappsy, vibecoding.app). Official docs never mention the acquisition — all unverified. | Secondary, conflicting |
| Early 2026 | Windsurf 2.0: Agent Command Center, SWE-1.x models, Codemaps; Devin Local developed alongside Cascade | Secondary + "Desktop 2.0" in official doc |
| **2026-06-02** | **Windsurf → Devin Desktop** via OTA update; settings/plans/pricing/extensions/keybindings ported; `.devin/` preferred, `.windsurf/` read-only fallback, `~/.codeium/` unchanged; `surf`/`windsurf` CLI shims kept | **Official FAQ** |
| 2026-07-01 | ⚠ Secondary claim: Cascade retired, Devin Local replaces it. Official docs confirm the end state, give no date. One catalog (dancingteeth, Oct 2026) says Cascade "still selectable" — official wins. | Secondary vs official |
| 2026-12-06 | Devin Local primary; new tabs default to it, else first selectable ACP agent; JetBrains plugin in maintenance mode, users pushed to ACP | Official |

FAQ caveat: "nothing is getting removed" covers the editor shell — Cascade conversations can no longer be opened and Memories/Workflows have no Devin Local equivalent (migrate to rules/skills).

## Component-by-component map

### Modes and agent loop

**Cascade (official, 2026-12-06): two modes — Code and Chat.** Code edits/runs tools; Chat answers and may *propose* code for accept/insert. No Plan mode: a background planning agent "continuously refines the long-term plan while your selected model… taking short-term actions", plus a built-in `/plan` workflow. ⚠ Third-party 2026 guides describe Cascade as Ask/Plan/Code (`Cmd/Ctrl+.`, plans in `~/.windsurf/plans/`) — that taxonomy officially belongs to Devin Local; secondary sources back-ported it or describe a build since folded away. Do not attribute Ask/Plan to Cascade.

**Devin Local: five modes** (selector below input, or `/code /smart /ask /plan /bypass`); modes map to Devin CLI permission modes and only govern actions no rule covers (deny > ask > allow; org deny/ask beats Bypass):

- **Code** (default): create/edit/delete, terminal, search, install deps, multi-step work. Workspace edits auto-approved; shell/web/MCP prompt unless allowed (org can force edit prompts).
- **Smart**: Code + fast model auto-approves judged-safe actions; unclear prompts; installs, mutating git, `rm`, `sudo`, destructive cloud CLI, sensitive files always prompt. Gradual rollout per docs.
- **Ask**: read-only search/analyse, no changes.
- **Plan**: read-only exploration, clarifying questions, *multiple options via interactive interface*, then a detailed plan as external Markdown (outside repo, session-persistent, `~/.devin/plans/`, `@`-mentionable later). Exit via plan-file **Implement**, approving agent's leave-Plan request, or manual switch. Keywords `megaplan/ultraplan/masterplan` force deeper planning (≥1 clarifying question), prior mode restored on removal.
- **Bypass Permissions**: auto-approves all tool calls except org-enforced rules.

Sandbox on ⇒ **Autonomous** mode replaces modes: OS contains commands; user approves *capabilities* (e.g. network), not commands.

### Planning, Todo, tasks

Cascade: in-conversation **Todo list** for complex tasks; edited by asking; auto-revised when new info (e.g. a Memory) arrives — the transcript checklist is the task UI, no board. Devin Local: Plan mode's external `.md` is the durable artifact (thumb/edit/mention/discard-and-retry); Todo rendering undocumented on fetched pages. **Workflows (Cascade-only):** manual markdown step sequences (`/[name]`, ≤12,000 chars, can call other workflows), discovered in `.devin/workflows/` or legacy `.windsurf/workflows/` (subdirs, up to git root), `~/.codeium/windsurf/global_workflows/`, built-ins, enterprise system dirs (precedence system > workspace > global > built-in). Never auto-invoked; migrate to skills.

### Checkpoints, revert, review

Cascade: prompt-hover revert arrow (or table-of-contents revert) reverts all changes to that step; **named checkpoints** snapshot current state anytime. ⚠ "Reverts are currently irreversible!" Storage undocumented. No checkpoint UI is described for Devin Local — its story is gated edits, worktrees, sandbox, and **Quick Review**: a separate review subagent analysing the diff (correctness/style), feedback in-editor; models SWE-check (fast, free on paid/trials), GPT-5.5 Review, Opus 4.7 Review (token-priced).

### Queueing and steering

Cascade: type while working + `Enter` queues in order; `Enter` on empty box **sends immediately**; queued items deletable. Devin Local: queued messages **editable before sending**. Cloud Devin: `Cmd/Ctrl+Enter` queues server-side (survives reload, shows in web app — the only durable queue). Cascade "real-time awareness": agent observes your edits/terminal/Problems; "Continue" resumes in context. Problems panel: `Send all to agent` / per-file `Send to agent`; `Explain and Fix` on editor errors.

### Context, Fast Context, memories, rules

Default context: RAG over indexed local codebase (open files weighted, "M-Query" retrieval); Enterprise adds remote-repo indexing and fine-tuning. `.devinignore` (legacy `.codeiumignore`/`.windsurfignore`, global `~/.codeium/.codeiumignore`) excludes paths from view/edit/indexing. Chat adds pinned contexts, custom instructions, active document.

**Fast Context:** specialised retrieval subagent, auto-triggered for code search in Devin Local. SWE-grep / SWE-grep-mini models, restricted tools (grep/read/glob), ≤8 parallel calls/turn, ≤4 turns; stated aim is conserving main-agent context ("prevents context pollution"). Vendor claims (≤20× faster, >2,800 tok/s) unverified independently.

**Memories (Cascade only):** auto-generated (workspace-scoped, retrieved when relevant, credit-free) or user-created ("create a memory of …"); managed via Customizations icon. Devin Local's Customize tabs are Plugins/Skills/MCPs/Hooks/Rules/Subagents — no Memories; rules+skills are the replacement (FAQ).

**Rules:** Cascade — `global_rules.md` + `.windsurf/rules/*.md` (glob/description activation, ≤12k chars, up to git root, deduped multi-root); enterprise system rules merged, "System"-labelled, undeletable. Devin Local — `AGENTS.md`/`AGENTS.local.md`/`AGENT.md` (root and each dir down to working dir), `.devin/rules/*.md` with `trigger: always_on|glob|model_decision|manual`, `.devin/global_rules.md`; legacy `.windsurf/rules` + `.windsurfrules` imported. Always-on injection ⇒ official advice: short, bullet-form, no generic rules.

### Permissions, auto-execution, sandbox (two regimes)

**Cascade (legacy):** **Auto Execution** (terminal) and **Auto Web Requests** separately Disabled / Allowlist Only / Auto / Turbo; allow/deny lists, deny wins; enterprise "maximum autonomy" cap (No auto-approvals/Allowlist only/Smart/Bypass — current wording). Budget: **40 tool invocations/prompt** official (secondary "20" superseded), then Continue (new prompt credit); `devin.autoContinue` ≤0 = indefinite auto-continue. ⚠ One 2026-03 security write-up (v1.9566.11, single source, unverified): built-in file tools ran with no confirmation regardless of settings, no workspace boundary — gating only the terminal is the failure mode.

**Devin Local (current):** allow/ask/deny rules scoped to read/write globs, `Exec(...)`, HTTP, `BrowserTab(*)`, MCP tools; project/user/org levels, org highest. Approval card: run once / session / permanent (writes rule), **edit command first**, wand prose-rewrite previewed, keyboard-hinted approve/always-allow/reject; session grants cover subagents. MCP prompts by default; allow tool-vs-server × session-vs-permanent. **Sandbox:** OS-level; writable paths from permission scopes; `Read` denies hide paths; domain allow/deny; Enterprise can require it. Legacy Cascade controls survive only as fallbacks absent CLI permission config.

### Terminal

Dedicated agent terminal (macOS `zsh`, Linux `bash`, loads user rc/env) separate from the user's terminal, avoiding interference with live sessions. User terminal: Command mode `Cmd/Ctrl+I` (natural language → CLI syntax, also inline edits), selection-to-agent `Cmd/Ctrl+L`, `@`-mention terminal in chat. Cascade could detect/install missing packages ("ask how to run your project and press Accept").

### Subagents, worktrees, extensibility

Devin Local subagents: foreground/background subtasks, shared tools/context, own conversation chain, "Subagents (Preview)" toggle, custom markdown profiles (`agents/<name>.md` or `agents/<name>/AGENT.md`); Fast Context and Quick Review are shipped specialists. **Worktrees:** chosen at session start only (immovable), new or existing via location selector; **Merge** button (IDE changes toolbar) returns changes; at `~/.windsurf/worktrees/<repo>/`. ⚠ Cleanup differs by agent: Cascade ≤20/workspace LRU + deleting conversation deletes worktree; Devin Local no cap + deleting session keeps worktree. Both warn relative-path build breakage. Extensibility (Devin Local = Devin CLI format): **Skills** (`.devin/skills/<name>/SKILL.md`, progressive disclosure — name+description until invoked; auto by description or `/name`), **Plugins** (bundles of skills/rules/hooks/MCP/subagents; `/<plugin>:<skill>`), **MCP** (`.devin/mcp_config.json` / `.local` / `~/.config/devin/`; stdio+Streamable HTTP+SSE+OAuth; registry+allowlist; "Needs authentication" state), **Hooks** (`.devin/hooks.v1.json`, shell/LLM hooks, `PreToolUse` can block). All off in Restricted Mode. **Customize** page shows what a session loaded vs repo/org/account offers. Models: SWE-1.x/2.x + frontier; Adaptive router, Fusion (lead+sidekick); enterprise allowlists/defaults. Secondary "Rust rewrite, ~30% more token-efficient" unverified — official claims prompt-caching efficiency only.

### Command Center, cloud Devin, ACP/multi-agent

Command Center (Desktop 2.0): local editor agents + cloud Devin (own VM, works after laptop closes) in one view. Sidebar per workspace: filter/sort/group, right-click rename/folders/child sessions. Running sessions **greyed out, read-only**; signed-out tabs show sign-in prompt. Starting page: central input, suggested prompts, Recent sessions/projects, Open/Clone/SSH/dev-container. Cloud delegation: plan locally → one-click send to Devin; syncs with app.devin.ai (server queue, participant names, copy-link); drop ⇒ "Remote ACP is disconnected" banner + Reconnect. **ACP:** third-party agents (Codex, Claude Agent, OpenCode, Junie, Gemini CLI named) via open Agent Client Protocol; enabled in Devin User Settings → Agents; local registry `~/.windsurf/acp/registry.json` (Next `~/.windsurf-next/…`; Windows `%APPDATA%\Code\User\acp\…`) or admin team registry. ⚠ Desktop never downloads registry distributions — binaries must pre-exist. Enterprise: third-party off by default; provider owns billing/privacy. Devin Local itself registrable via `devin acp`.

### Previews and browser verification

Two paths. **Browser tab** (≥3.15; ≥3.16 Enterprise): persistent own cookies/history across restarts, nav/URL/history/device-size/port controls, Find/zoom/print, right-click Add to chat/Inspect (DevTools+Console). Picker on any page: element (with caption) or dragged area (elements+screenshot) → pending chat context; React names on localhost; Design Mode edits styles/text. Agent control (Devin Local; Cloud with Local Access): list/open/navigate, accessibility tree, screenshot, click/scroll/type/keys/JS/dialogs; cannot close user-opened tabs; governed by `BrowserTab(*)`. Enterprise default localhost+Previews only, allowlist on every load/redirect/popup. **Preview proxy:** SSH/WSL/ACP sessions — agent proxies dev server, preview pane beside agent, captured elements/console land in the message box as pending context; Chromium listeners for system-browser previews.

## UI/UX deep dive

**Composer.** Starting page is built around the input. Furniture *below* it: mode selector, model menu, agent selector (bottom-right; Devin Local selectable while connecting), worktree toggle. `/` = session-specific slash commands (workflows, skills, MCP prompts, `/code` etc.); `@` = files, symbols (local index, AST languages), dirs, remote repos, terminal, prior conversations, manual rules, plan files, `@diff` (plugin Chat). Voice transcribes to text (Cascade). Plugin Chat: Advanced tab (pinned contexts, custom instructions, active document), per-message "Stats for Nerds", `Cmd+Enter` forces codebase context, sparkle regenerates with context, copy/insert atop code blocks.

**Tool-call rendering.** Cards, not logs: command cards carry run-once/session/permanent; edit cards carry an **Auto-fix** lint toggle (one-click disable; Cascade lint-fix edits could be credit-free); permission cards are instruments — click-to-edit command, wand rewrite, keyboard hints on buttons; MCP card offers tool/server × session/permanent; budget stop shows Continue (or silent auto-continue).

**Text rendering.** Markdown with inline linked code citations, copy/insert code blocks, participant names (cloud multi-user). Running sessions render locked (greyed/read-only). Response footers: Duplicate session (branch), Share conversation (sanitised transcript — secrets redacted, system prompts/tool defs dropped).

**Todo/plan/task UI.** Three eras, three surfaces: Cascade in-conversation Todo (editable only via instruction, auto-revised); Devin Local Plan (in-flow clarifying questions + interactive options, then external plan file with **Implement**); Command Center sidebar as cross-session task list (group/filter/folder/child sessions). No kanban documented officially (secondary "Kanban + Spaces" unverified).

**Steering.** Queue-while-working is first-class (editable/deletable, send-now escape, durable cloud queue), plus ambient "Continue" via real-time awareness, Problems-panel sends, transcript/terminal selection → Add to chat (`Cmd/Ctrl+L`). Cancel/interrupt semantics undocumented on fetched pages.

**Inspector/preview panes.** Browser tab, Preview pane, plan editor, Quick Review feedback in-editor, "agent diff zones", and Customize as a loaded-what inspector (with auth states). Preview selection lands in the composer as pending `@`-context — the preview is an input device. Agent presence is legible: agent cursor mirrors actions, favicon becomes a cursor icon on touched tabs (incl. background), user pointer unchanged, clicks pass through.

**Background indicators.** One native OS notification per finished/needs-input session (`devin.agentNotifications`, **off by default**, one-per-session across Local+ACP); locked/greyed running tabs; cloud-disconnect banner + Reconnect; MCP "Needs authentication" persistent states.

**Keyboard.** `Cmd/Ctrl+.` mode cycle (secondary, Cascade era); `/code|smart|ask|plan|bypass`; `Cmd/Ctrl+L` Add-to-chat; `Cmd/Ctrl+I` Command/terminal-generate; `Cmd/Ctrl+Enter` cloud queue / Chat force-context; `Cmd/Ctrl+Shift+A` / `+L` plugin Chat; browser `F`, `+/-/0`, `P`; permission shortcuts hinted on buttons. Pattern: every mouse approval/selection has a keyboard path, hint travels with the button.

## Activation occasions

| Occasion | Component | State change | User-visible effect |
|---|---|---|---|
| Install/OTA update | Shell, path migration | Legacy paths read-only; `.devin`/Devin paths written; settings ported | Windsurf becomes Devin Desktop; migrate prompt |
| New session | Agent selector | Defaults Devin Local, else first ACP agent; Cascade absent | Picker bottom-right |
| Plan mode / `megaplan` | Devin Local Plan | Read-only; questions; plan `.md` in `~/.devin/plans/` | Interactive options; **Implement** button |
| Prompt (Code mode) | Tool loop + permissions | Workspace edits auto; rest vs rules then mode | Tool cards; permission card only if required |
| Shell/MCP/web action wanted | Permission engine | Deny blocks; ask prompts; allow runs; grants persist as rules | Card: edit/wand/keyboard actions |
| Sandbox enabled | OS sandbox | Writable paths scoped; domain filters | Capability prompts, not per-command |
| Code search needed | Fast Context | SWE-grep parallel grep/read/glob, bounded turns | Fast file hits; main context spared |
| Complex task (Cascade) | Planning agent + Todo | Background plan refined; Todo created/revised | In-transcript checklist |
| User types while working | Queue | Queued in order; editable (Local)/deletable, cloud server-side | Queue above composer; send-now escape |
| Budget exhausted (Cascade) | Auto-continue | Stop at 40 or auto-continue per setting | Continue button or silent spend |
| Lint errors after edit | Linter integration | Auto-fix edit, maybe credit-free | Edit card with Auto-fix toggle |
| Hover prompt/ToC | Checkpoints (Cascade) | Revert to step state; named snapshot | Revert arrow; irreversible ⚠ |
| Preview requested | Browser tab / proxy | Dev server opened/proxied, listeners attached | Live pane; elements sendable |
| Element/area picked | Picker → pending context | `@`-mention (+screenshot/React name) in composer | Selection in prompt box |
| Agent browses | Browser control | Agent cursor; favicon→cursor on touched tabs | Visible presence; clicks pass through |
| Session in worktree | Worktree manager | Bound at start, immovable; Merge returns changes | Isolated edits, Merge toolbar button |
| Agents running | Command Center | Tabs locked/greyed; one opt-in OS notification per session end/need | Sidebar groups; single notification |
| Delegate to cloud | Cloud Devin (ACP) | VM session; web↔desktop sync; disconnect banner | One-click handoff; Reconnect |
| MCP OAuth expires | MCP registry UI | "Needs authentication" state | Re-authenticate button in place |
| Restricted Mode | Agents + hooks | All agents/hooks disabled | Unavailable until trusted |
| Changes ready | Quick Review | Independent review subagent on diff | In-editor feedback pre-commit |

## Evidence quality and unverified claims

**Strong (official, 2026-12-06):** 2026-06-02 rebrand + migration; Devin Local five modes, Plan file/`Implement`, allow/ask/deny, sandbox/Autonomous; Command Center + locked sessions; ACP no-download caveat; terminal dedication; Browser-vs-Preview split, agent cursor/favicons; Fast Context limits (vendor-stated); Cascade legacy status, Code/Chat, Todo, queue, checkpoint UI, 40-call budget; rules/memories/workflows paths+precedence; worktree-at-start + Merge.

**Disagreements:**
1. *Cascade modes:* secondary Ask/Plan/Code vs official Code/Chat (+`/plan` workflow).
2. *Tool cap:* secondary 20 vs official 40 default.
3. *Devin Local Enterprise default:* overview "on by default" vs Controls "gated off by default on Enterprise" — both official, same day, unresolved.
4. *Worktree cleanup:* per-agent regimes differ (Cascade cap/LRU/delete vs Local unlimited/keep) — likely real difference.
5. *Acquisition/retirement dates:* secondary-only and conflicting (2025-07-14 vs Dec 2025, ~$250M; Cascade EOL 2026-07-01); official confirms end states only.
6. *"Kanban + Spaces", "Rust rewrite ~30% efficient", Cascade "still selectable":* single secondary catalog, absent/contradicted officially.

**Unverified:** checkpoint storage format and Devin Local checkpoint support; Devin Local Todo rendering; cancel/interrupt semantics; tool-card/diff/text rendering beyond doc-described citations/buttons (no live run); Fast Context 20×/2,800 tok/s; Cascade file-tool gating flaw (one security write-up); pricing (secondary); efficiency mechanism beyond "prompt caching".

## Transferable patterns for desktop-tauri Code workspace

Borrow behaviours, not architecture (per `docs/reference-agent-map/README.md`): no ACP mesh, no marketplace, no dual legacy paths; cookies stay in Rust, free-tier default.

1. **Modes as tool-gating.** Ask=read-only set; Plan=read-only + plan file + Implement; Code=edits auto, rest through rules. Keyword escalation (`megaplan` → deeper Plan, restore prior mode) is cheap. Keep sandbox (what may be touched) separate from approval (when to ask) — Devin Local's Autonomous mode is the model.
2. **Plan as external mentionable Markdown.** Outside repo, session-persisted, `@`-mentionable into fresh sessions, Implement button, discard-tweak-retry loop. Pairs with our checkpoint-as-projection model.
3. **Editable queued steering.** Queue-while-working with edit/delete/send-now, visible above composer, owned by the turn state machine; cloud's durable queue is the reload-survival reference.
4. **Permission cards as instruments.** Once/session/permanent, edit-before-approve, prose-rewrite preview, on-button keyboard hints, deny-wins, org rules unoverridable — onto our key-scoped approvals.
5. **Worktree at start only.** New/existing choice at creation, immovable, Merge in toolbar; warn on relative-path breakage; pick one explicit cleanup regime.
6. **Preview as input device.** Pane beside chat; element/area picks (+screenshot/component names) land as pending composer context; console errors attach; agent-cursor/favicon presence legible, user clicks pass through; localhost-first allowlisting even single-user.
7. **"What did this session load?" inspector.** Customize-page pattern: loaded rules/skills/MCP/hooks by scope, auth/error states in place. Anything we add: Rust-side, default-off.
8. **Bounded retrieval subagent.** Fast Context shape (restricted grep/read/glob, bounded parallel calls, file references out) protects main context without needing SWE-grep models.
9. **Background legibility.** Locked running sessions, one opt-in notification per session end/need (not per tool), explicit disconnect+Reconnect, sign-in prompts over errors; sidebar rename/duplicate/group are cheap wins.
10. **Avoid:** gating only terminal while file tools run free (reported Cascade flaw); irreversible revert without reconstruction (keep our journalled proposals); silent metered spend (auto-continue) — surface budgets/costs; `.windsurf`+`.devin` path accretion — one home, migrate decisively.
