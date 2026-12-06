# Cursor — product and component map

## Sources

- Brief inputs read first: `docs/reference-agent-map/00-web-research.md` and `README.md` in this repo. Their Cursor leads (modes, run modes, worktrees, subagents, Merkle indexing, cloud agents) were treated as unverified until re-checked. [local-brief]
- Official Cursor docs/help (Tavily extract + `webfetch`): Agent, Ask, Plan, Debug, Design, Agents Window, Worktrees, Prompting, Review, Run Modes, Rules, Hooks, MCP, Skills, Subagents, Cloud Agents. Tagged **[official]**.
- Official blog/changelog: indexing/semantic-search, Plan/Debug launches, 2.0 (parallel agents, Composer, Background→Cloud rename). **[official]** Turbopuffer’s own pages **[third-party-vendor]**; forums/guides **[third-party]** only where official docs are silent.

Naming caveat: December 2026 live fetches rewrote docs as “Grok Build” (`/build/...`) while extracts preserved “Cursor” (`/docs/...`). Behaviour uses Cursor terms where both agree; rename/versioning is **[unverified]**. [conflicting]

## What it is

Cursor is a VS Code-derived, agent-first coding IDE whose centre of gravity moved from inline completion/chat sidebar toward managing many agents as first-class work. [official] An agent is officially three parts — instructions (system prompt + rules), tools, picked model — tuned per frontier model. [official] Entry is the side panel (`Cmd/Ctrl+I`); selected code is sendable via `Cmd/Ctrl+L/K` (`Cmd+K` formerly meant inline edit). [official]

Two shells coexist: classic editor (extensions, splits) and the **Agents Window** (`Cmd/Ctrl+Shift+P → Open Agents Window`), for agents across local/cloud/SSH with multi-workspace, diffs view, parallel agents, local↔cloud handoff, cloud subagents, and native worktrees. [official] Cursor’s model is **Composer** (2.0: “4x faster than similarly intelligent models”), alongside third-party models switchable mid-chat. [official] 2.0 pitched “up to eight agents in parallel on a single prompt.” [official]

## Component-by-component map

### Modes: Agent / Plan / Ask / Debug / Design (+ Custom Modes)

- **Agent:** searches, edits multiple files, runs terminal commands, fixes errors, writes tests, verifies its result from a plain-language task. [official]
- **Ask:** read-only exploration/Q&A, “without making any edits.” [official] Current staff/forum clarification: edits/deletes blocked at tool level and shell unavailable (read-only shell gating still requested by users). [third-party]
- **Plan:** clarifying questions → codebase research → comprehensive reviewable plan → explicit “build.” Plan is an editable Markdown file (home by default; “Save to workspace” promotes it) with file paths/code references and addable/removable to-dos. [official] Cursor auto-suggests Plan for complex-task keywords; plans can be built by another model, foreground/background, or planned in parallel. [official] Wrong build? Official advice: revert, fix the plan, rerun — don’t patch mid-flight. [official]
- **Debug:** evidence loop — multiple root-cause hypotheses → instrument with logging to a local debug-server extension → user reproduces per specific steps → analyse runtime logs → targeted fix → user re-verifies. For obscure bugs, races, perf/memory, regressions. [official]
- **Design:** annotate a running app in the Agents Window browser (element/area/text/CSS/dictation) and send notes with element details + cropped screenshot while the agent edits. See UI/UX. [official]
- **Custom Modes:** any frontmatter-valid skill pinned via `/` menu (`Alt+Enter` / “Use as Mode”) stays in context every turn until exited, unlike one-message skill attachment; optional `icon`/`color` badge fields. [official]
- Modes change tools/process, not just instructions — yet official help says each mode has its own context, switching starts a fresh context window, and rules apply in all modes. Switch with `Shift+Tab` or the mode picker. [official]

### Agents Window, parallel agents, worktrees

- Agents Window exclusives: multi-workspace, diffs view (review/commit/manage PRs in-app), parallel cloud agents followable from phone/web/Slack/GitHub/Linear, local↔cloud handoff, cloud subagents (`/in-cloud`, `/autopilot`), UI-native worktrees. [official]
- Same-prompt parallelism: `/worktree` (rest of chat in a separate checkout) and `/best-of-n <models> <task>` (one worktree per model; compare only, no auto-merge — commit/PR from the worktree or `/apply-worktree`, clean with `/delete-worktree`). [official] Blog flow lets users multi-select models and shows Cursor’s suggested winner — its heuristic, advisory only. [official] Current max parallel count beyond 2.0’s eight is **[unverified]**.
- Worktrees: start/move an agent → separate checkout, main untouched; then keep working in it, commit/PR from it, or bring it back. Setup via `.cursor/worktrees.json` (worktree first, then project root): `setup-worktree-unix`/`-windows`/generic keys take command arrays or a script path under `.cursor/`; `$ROOT_WORKTREE_PATH` copies e.g. `.env`. Don’t symlink dependencies. [official]
- Cleanup hazard: keeps newest N machine-wide (`cursor.worktreeMaxCount` default 25, check every 6h). Skips only <10-min-old, held-by-another-window, or agent-attached worktrees — **does not read git status**, so uncommitted/unpushed work outside the cap is deleted. Copy the warning, not the policy. [official]
- Subagent isolation differs: subagents share the parent checkout by default (can overwrite each other); on request each gets a worktree branch or cloud VM, merged by the parent. [official]

### Cloud agents (formerly Background Agents)

- Same fundamentals on **isolated VMs with full dev environments** (cloned repos, deps, secrets, startup commands, network); laptop need not stay online; multiplayer steering from Slack/Teams/Jira/Linear/GitHub, `cursor.com/agents`, iOS/PWA, API, or desktop “Cloud” dropdown. “Background Agents have been renamed to Cloud Agents” (2.0). [official]
- Environment setup is the product: agent-led setup, saved snapshot, or `.cursor/environment.json` Dockerfile; “Builds” pre-prepare environments; dashboard shows environment/Build per run. Admin connects GitHub/GitLab/Bitbucket/Azure DevOps; agent clones, branches, pushes; multi-repo supported. [official]
- Outputs: merge-ready PRs, artifacts (screenshots/video/logs), optional remote-desktop takeover, computer/browser use, completion notifications. [official]
- Cloud config: team MCP at `cursor.com/agents` (HTTP+stdio, OAuth), built-in Cursor Cloud MCP for diagnostics, repo `.cursor/hooks.json` (team/enterprise hooks on Enterprise); user-home hooks/skills/MCP do **not** follow into cloud. Self-hosted machines/pools are the hardware-you-own alternative. [official]
- Run Modes don’t apply in cloud — agents never ask approval on their own VM. [official]

### Tool execution, approvals, run modes

- Tools: file/folder search, grep, read files (incl. images), edit, shell in default terminal profile, web search/fetch, Browser, image generation (`assets/` by default, inline in chat), rule retrieval, ask-question, conversation search. “No limit” on tool calls per task. [official]
- **Run Modes** (Settings → Agents → Approvals & Execution) gate shell/MCP/Fetch:
  - **Auto-review** (recommended, default since 3.6): allowlisted runs immediately; other shell runs sandboxed when possible; non-sandboxable/failed-sandbox calls go to a backend LLM classifier, which may first do read-only local ReadFile/Grep/Glob/ListDir. Blocked → agent tries another path; if it persists, user approval prompt. “Auto-review is not a security boundary.” [official]
  - **Allowlist:** only listed actions unattended; sandbox optional; no classifier. Empty list = retired “Ask Every Time” (deprecated 3.5). [official]
  - **Run Everything:** everything auto-runs, no sandbox/classifier. [official]
- Split config: `permissions.json` (`~/.cursor/` + `<project>/.cursor/`, team dashboard overrides) steers the classifier with plain-English `autoRun.allow/block_instructions`. `sandbox.json` (same locations, project wins) controls sandbox reach: network domains, extra read/write paths, temp writes. Admin policy layers on top. [official]
- Sandbox: workspace read/write, protected paths (`.git/config`, `.git/hooks`, `.vscode`, sensitive config), network denied by default then opened per mode/`sandbox.json` (default includes package-manager domains). macOS Seatbelt; Linux Landlock+seccomp (kernel ≥6.2 + user namespaces, else falls back to asking); Linux UID remapped to 0 with `CURSOR_ORIG_UID/GID` injected. Read Access (3.23+): System (default) vs Workspace (ask before outside reads, Read Allowlist, team policy). [official]
- Always-ask protections can override permissive modes: Browser, file-deletion (incl. `rm`), external-file writes. [official] MCP follows the same run modes, asks by default, approval card expands to arguments. [official]
- Caveat: third-party/CLI analyses report allowlist matching the command’s **first token** (`git` ⇒ `git push --force` allowed) and chains requiring every segment listed. Fetched desktop docs don’t state this — **[third-party, unverified]** — but it’s the failure mode not to copy. [third-party]

### Diffs and review

- Edits apply live and show in the diff view; reject unwanted changes there, or Stop (`Cmd/Ctrl+Shift+Backspace`) and redirect mid-run. [official]
- **Agent Review:** post-task “Review → Find Issues” (line-by-line) or Source Control → Agent Review vs main for all local changes. [official]
- Agents Window **Diffs view**: review/commit/manage PRs without leaving; 2.0 improved multi-file review without file-jumping. [official]
- **Bugbot:** PR review on push (logic/race/security beyond linters) with optional Autofix from the PR comment. [official]
- Self-review patterns: `@Branch` full-diff prompt; rework into small semantic commits (reset to main, split, validate diff unchanged) as a skill recipe. [official]

### Context/indexing — TurboPuffer verdict

- **Merkle sync [official]:** hash per file, folder hashes from children. Edits change leaf+ancestors only; client/server trees compared, differing branches synced (50k files ≈3.2 MB of names+SHA-256, so branch-walking matters); sync never modifies client files. [official]
- **Chunk/embed [official]:** changed files split into *syntactic chunks*, embedded server-side async in background, cached by chunk content. Naive builds made semantic search unavailable until ~80% done; reuse collapses time-to-first-query (median 7.87s→525ms, p99 4.03h→21s). Cursor claims semantic search adds ~12.5% average answer accuracy in its eval. [official]
- **Reuse/proof [official]:** client derives a *simhash* from its tree, server searches same-team/user simhashes as vectors, seeds from a match above threshold. Server holds the client tree as content proofs and drops results the client can’t prove it holds; proofs deleted once roots match. [official]
- **Hybrid [official]:** semantic retrieval plus grep/regex for exact symbols. Newer Search material describes on-machine Instant Grep (no uploaded paths/code, no stored embeddings for that search) — tension with the server pipeline noted under Evidence. [official, conflicting]
- **TurboPuffer: verified as vector store, not by Cursor’s blog.** Turbopuffer states Cursor migrated all vector search to it in Nov 2023. [third-party-vendor] Per-codebase namespace, `copy_from_namespace`, fusion method, scale/cost multiples, “tree-sitter,” and embedding-model vendor are **[third-party]** — Cursor’s blog says only “syntactic chunks”; recent accounts claim Cursor’s own model, older ones OpenAI. Current routing given Instant Grep: **[unverified]**.

### Subagents

- Built-ins: **Explore** (search/analysis on a faster model, many parallel searches, noise stays in subagent) and **Browser** (browser via MCP, DOM/screenshot noise filtered). Auto-invoked or requested in prose. [official]
- Foreground = blocks/returns result; background = returns control immediately. Multiple Task calls in one message run parallel. Subagents start clean-context (parent must supply context in the prompt) and return a final summary. [official]
- Custom: frontmatter Markdown (`name`, `description` drives delegation, `model: inherit|<id>[params]`, `readonly`, `is_background`) in `.cursor/agents/` (also `.claude/`, `.grok/` compat) or `~/.cursor/agents/` (editor/self-hosted only); project wins; repo copy is the only form cloud agents read. Invoke via `/name`, prose, or automatically. [official]
- Limits/resume [official]: since 2.5, main + its direct subagents may spawn, but a subagent-spawned subagent cannot (depth 2), subject to Task access/hooks. Executions return resumable agent IDs; background output under `~/.cursor/subagents/`. Cost scales ~linearly (own context each). [official]
- Cloud subagents: `/in-cloud` = next task on own VM+branch; `/autopilot` = PR to merge-ready; team MCP config, not local session’s. [official]

### Checkpoints

Automatic snapshots before “significant changes,” capturing modified files, stored **locally, separate from Git**. Click a timeline checkpoint (or Restore Checkpoint/`+` on hover) to preview, then restore — **files only, messages remain**; fork shortens history separately. [official] Format, “significant” trigger, retention, crash behaviour: undocumented — **[unverified]**. [unverified]

### MCP / rules / skills / hooks

- **MCP [official]:** `.cursor/mcp.json` or `~/.cursor/mcp.json`; stdio/SSE/Streamable HTTP; Tools/Prompts/Resources/Roots/Elicitation/MCP Apps (progressive enhancement). Env interpolation, OAuth (PKCE/dynamic/static), Customize toggles, per-server failure isolation, Output → MCP Logs. Enterprise allowlists (command/URL/tool patterns) separate from distribution. Cloud uses team servers at `cursor.com/agents`.
- **Rules [official]:** Project `.cursor/rules/*.mdc` (versioned), User (global), Team (dashboard, enforceable), `AGENTS.md` (nested, specific wins). Activation: `alwaysApply` → every chat; `globs` → matching-file attach; `description` only → agent-selected; neither → manual `@`. `@file` in a rule is a pointer read on demand, not inlined. Apply in Agent/Ask/Plan/Debug, not Tab. `/create-rule` generates one.
- **Skills [official]:** `SKILL.md` folders (optional scripts/refs/assets), Customize → Skills, progressive loading, `/`-invoked one-shot or pinned as Custom Mode, optional sync to Cloud Agents.
- **Hooks [official]:** command (JSON stdio, exit 2 = deny) or prompt (LLM `{ok,reason}`) scripts via `hooks.json` v1 at enterprise/team/project/user/plugin levels (deny>ask>allow; priority Enterprise→Team→Project→User→plugins). Events: `sessionStart/End`, `pre/post/postFailureToolUse`, `subagentStart/Stop`, `before/afterShellExecution`, `before/afterMCPExecution`, `beforeReadFile`, `afterFileEdit`, `beforeSubmitPrompt`, `preCompact`, `stop`, `afterAgentResponse/Thought`, plus Tab hooks and `workspaceOpen`. Matchers filter by tool/subagent/command-regex. Malformed permission-hook output blocks (fail-closed); crash/timeout/non-2 exit fails open unless `failClosed:true`. Cloud: repo command hooks only, subset, none during early read-only turns, no user-home hooks. [official]

## UI/UX deep dive

### Composer + @-mentions

Composer = agent panel (`Cmd/Ctrl+I`, selection pre-attached via `Cmd/Ctrl+L/K`). [official] `@` offers **Files & Folders** (`@auth.ts`, `@src/components/`, `/` drills deeper), **Terminals**, **Chats**, **Git diffs** (`@Commit`, `@Branch`), **Browser**. [official] Guidance: mention when you know the files; otherwise skip — the agent self-searches. [official] 2.0: files render as inline pills, paste preserves tagged context, and many explicit mentions (`@Web`, `@Definitions`, `@Link`, …) were removed for self-gathering. [official] Wider older lists (`@codebase/@docs/@symbol/@web`) are **[third-party/outdated]**. Images paste/drag-drop; voice dictation via mic (`Cmd/Ctrl+Shift+Space`, Agents Window hold `Ctrl+M`); `/` opens skills. [official]

### Tool-call and text/markdown rendering

Guaranteed only at contract level: MCP approval expands to arguments; MCP results expandable in chat; Browser actions/screenshots render in chat beside the pane; generated images inline; browser logs go to greppable files instead of flooding chat. [official] Default collapse/grouping, streaming cadence, and diff-vs-text thresholds are **[unverified]** — no live UI was run and doc screenshots weren’t visually audited. 2.0 changelog (“optimized text parsing,” “simplified rendering to use LSP less”) shows rendering was a perf workstream, not a documented visual grammar. [official] Plans render in an interactive inline-editing editor, not raw Markdown. [official] Pressure is shown by a **context ring** by the input: click → breakdown tray (System/Tools/Rules/Skills/MCP/Subagents/Summarized/Conversation) with hover cross-highlight ring↔row. [official]

### Todo/plan UI

Plan deliverable = the artifact: questions → research → plan → chat/markdown edits → build, with to-dos edited in the plan file. [official] Launch post: “new tools to create/update plans, interactive editor to modify plans inline.” [official] Rich native todo states (pending/in-progress badges, progress bar) are described by a third-party VS Code extension *recreating* Cursor’s `.plan.md` view — native widget detail beyond “editable plan with to-dos” is **[third-party/unverified]**. [third-party]

### Steering/queueing

Two channels, must not be conflated:

1. **Queue:** type while busy + `Enter`; stacks below active task, drag-reorderable, runs sequentially after.
2. **Steer now:** `Cmd/Ctrl+Enter` (“Send now”/double-`Enter` in some surface wording) attaches to the latest user message/tool results, delivered at the **next tool call** — a safe boundary, not mid-action interruption. [official]

Hard Stop (`Cmd/Ctrl+Shift+Backspace`) is separate. Side chats (`/side`, `/btw`, panel `+`): own durable transcript, parent as hidden reference, `@`-mentionable back into main. [official] Clarification questions are non-blocking: agent keeps working, answer incorporates on arrival. [official] Bindings vary slightly by surface wording. [official]

### Inspector/review panes

Live diff view; Agents Window Diffs view (review/commit/PR); Source Control Agent Review; context-ring breakdown tray; Customize sidebar (rules/skills/MCP toggles/cloud sign-ins); Output → MCP Logs and Worktrees Setup; embedded Browser (console/network, element→DOM forwarding to agent) feeding Design Mode. [official]

### Design Mode interaction

Browser-toolbar **Annotate** or `Cmd/Ctrl+Shift+D`; `Esc` unwinds one layer (stroke/edit/note, then exit). [official] Gestures: click element (↑/↓ parent/child), `Shift`+click multi-select, drag area with Draw/Ellipse/Rectangle/Arrow (`Cmd/Ctrl+Z` undo markup), double-click in-place text, CSS inspector, dictation. [official] Batch off: `Enter` sends each note now (mid-run notes behave like typed follow-ups); Batch on: numbered pins collect until one Send; text edits always wait for Send. `Cmd/Ctrl+L` diverts a note into chat; `Option/Alt`+click adds element to chat/note. [official] Agent receives tag/id/classes/attrs, selector path, first 200 chars visible text, size/position, six computed styles, React/Vue/Svelte component+stack if present, plus cropped screenshot. [official]

### Background indicators + keyboard

Documented: agents sidebar/list (“sidebar for your agents and plans”), multi-workspace list, cloud completion notifications (Slack/email/web), shared run URLs (conversation+changes+artifacts), follow-from-anywhere surfaces, per-branch worktree foreground/background movement. [official] Status iconography/colours, agent-tab grids, focus-loss hangs: **[third-party/unverified]**. [third-party]

| Keys | Effect |
|---|---|
| `Cmd/Ctrl+I` / `L`/`K` (selection) | Open composer / send selection |
| `Shift+Tab` | Cycle modes |
| `Cmd/Ctrl+/` | Cycle models |
| `@`, `/` (`Alt+Enter` on skill) | Mentions; skills / pin Custom Mode |
| `Enter` busy / `Cmd/Ctrl+Enter` | Queue / steer at next tool call |
| `Cmd/Ctrl+Shift+Backspace` | Stop run |
| `Cmd/Ctrl+Shift+P` | Open Agents Window / Open IDE |
| `Cmd/Ctrl+P`, `Shift+F` | File finder / search in Agents Window |
| `Cmd/Ctrl+Shift+D`, `Esc`, ↑/↓, `Shift`+click | Design toggle/exit, parent-child, multi-select |

[official]

## Activation occasions

| Occasion | Component | State change | User-visible effect |
|---|---|---|---|
| Workspace open | Indexing, `workspaceOpen` hook | Merkle tree computed; simhash seed copy if team match; changed chunks re-embedded async | Semantic search before full sync; unprovable results filtered [official] |
| Prompt submit | `beforeSubmitPrompt`, rules/skills/MCP | Prompt blockable; rules attached per activation; catalogs enter context | Ring shows Rules/Skills/MCP shares [official] |
| `Shift+Tab` mode switch | Mode gate | Fresh context (per help); Plan blocks code pre-approval; Ask blocks writes | Picker shows new capability set [official] |
| Tool call | Run Mode→sandbox→classifier→approval→hooks | Allowlisted/sandboxed run; else classified or prompted; hook deny blocks | Approval card (MCP args expandable) only when required [official] |
| File edit | Checkpoint, diff, `afterFileEdit` | Snapshot pre-change; edit live; formatter hooks may rewrite | Diff streams in; mid-run Stop/redirect [official] |
| Context full | Compaction, `preCompact` | Older history summarised | Ring “Summarized” segment grows [official] |
| User types while busy | Queue vs steer | `Enter` FIFO queue; `Cmd+Enter` attaches to latest tool result | Queued chips, or steer at next tool call [official] |
| Plan complete | Plan artifact | Markdown saved (home→workspace optional); build separate | Editable plan; explicit build action [official] |
| Complex subtask | Subagent (Explore/Browser/custom) | Clean-context Task spawn, fg/bg, parallel if batched | Summary-only return; bg files in `~/.cursor/subagents/` [official] |
| Worktree create | Setup script | Checkout + `.cursor/worktrees.json` commands run | Isolated branch; Apply/commit/PR paths [official] |
| Cloud run done | Cloud Agents | Branch pushed, PR + artifacts attached | Slack/email/web notification, shared URL [official] |
| Wrong turn | Checkpoint restore | Files revert; transcript kept (fork separate) | Timeline preview→restore [official] |
| MCP server fails | MCP isolation | Call failed; other servers unaffected | Chat error; Output → MCP Logs [official] |
| Debug repro | Instrumentation | Logs added; local debug server collects during user repro | Agent requests repro, fixes from logs, re-verifies [official] |

## Evidence quality and unverified claims

**Strong [official]:** modes/switching; Plan/Debug/Design flows; Agents Window; worktrees + cleanup hazard; cloud environments/artifacts; Run Modes/classifier/sandbox; `permissions.json` vs `sandbox.json`; hooks; rules activation; MCP approval; checkpoint restore; queue-vs-steer; context ring.

**Vendor-confirmed [third-party-vendor]:** Turbopuffer as Cursor’s vector store (migration Nov 2023). Namespace layout, `copy_from_namespace`, fusion method, scale/cost multiples, tree-sitter naming, and embedding-model vendor are **[third-party]** — Cursor’s blog names none of them. [third-party]

**Conflicting/unverified:**

1. **Grok Build rebrand** in live fetches vs Cursor branding in extracts — unresolved; only cross-agreeing semantics used. **[unverified]**
2. **Server embeddings vs on-machine Instant Grep** — possibly different surfaces/eras; no single current-state claim made. **[unverified]**
3. **Allowlist first-token semantics** — third-party/CLI-derived, absent from fetched desktop docs. **[third-party]**
4. Checkpoint internals (“significant” trigger, format, retention, crash recovery), native todo-widget states, tool-render collapse defaults, background status iconography, agent-tab behaviour: undocumented or third-party only. **[unverified]**
5. Numbers (40% cloud PRs, +12.5% accuracy, Turbopuffer 20×) are vendor claims, unaudited. **[third-party]**
6. No live UI executed; doc media not pixel-audited. **[unverified]**

## Transferable patterns for desktop-tauri Code workspace

Borrow behaviours/invariants, not architecture (Rust-side policy, default-off extensions, no decorative dashboards).

1. **Modes as dispatcher-enforced capability gates:** Ask = hard read-only tools (no edits/mutating shell), Plan = investigate + editable plan artifact + separate build action, Debug = hypothesise→instrument→user-repro→evidence→fix→re-verify. Mode switch visibly changes offered tools; new task = fresh context.
2. **Plan as durable Markdown** (paths, references, to-dos), promotable into the workspace and re-runnable after revert — “fix the plan, not the run.” Approval gate survives permissive run modes.
3. **Two-channel steering exactly:** FIFO queue (drag-reorder, after turn) vs steer-now (next tool-call boundary, attached to latest tool result); hard Stop distinct. Show queue inline under the active task.
4. **Context ring + breakdown tray** (System/Tools/Rules/Skills/MCP/Subagents/Summarized/Conversation, hover-linked) — cheapest legible inspector; makes compaction visible.
5. **Separate sandbox (where it may run) from approval policy (whether to ask)** in UI and code. Never first-token allowlists; match full argv shape, every chain segment must qualify. Classifier approval ≠ boundary — keep deterministic Rust policy authoritative.
6. **Checkpoints tied to timeline messages, files-only restore** (fork for history), preview-before-restore, honestly labelled local-not-git — and never auto-delete dirty worktrees/checkpoints silently (invert Cursor’s documented cap behaviour; check git status first).
7. **Diff-first review:** live diff, mid-run stop/redirect, post-run “Find Issues” + branch-vs-main review, `@Branch`-style full-diff self-review. Semantic-commit rework only as explicit invoked skill.
8. **Worktrees with declared setup** (install deps, copy env from root, migrate) + Apply/commit/PR-from-worktree + dirty-aware cleanup. Best-of-N only with side-by-side diffs and the “best” heuristic labelled advisory.
9. **Subagents later, as context isolation:** Explore-style parallel search returning summaries, Browser-style noise filtering; custom agents as frontmatter (`description`→delegation, `readonly`, `model`), depth-2 cap, resumable IDs — only once a native scheduler + per-run token accounting exists.
10. **Extensions Rust-gated, default-off:** rules’ four-way activation (always/glob/agent-selected/manual-`@`) and nested `AGENTS.md` port directly as context selection, with `@file` as pointer-not-copy. Hooks: exit-2/deny blocks, malformed permission output fails closed, crash fails open only on opt-in `failClosed` — executed Rust-side behind a project-trust step, never silent workspace shell. MCP approval must expand to arguments; results expandable, images attachable.
11. **Indexing restraint:** copy invariants (hash-tree diffing, chunk cache, prove-access filtering, semantic+grep hybrid), not the server store. Local-first ⇒ local grep/LSP with cited chunks; remote embeddings opt-in only. Cursor’s material is ambiguous (server vs Instant Grep) — cite neither as settled.
12. **Background legibility, scoped:** one agent list, per-run branch identity, completion notification, shared transcript — no fleet dashboards/cloud VMs until scheduler, secrets isolation, and billing exist.
