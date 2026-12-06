# Code workspace redesign — research and plan

Status: **planning only**. No product code was changed by this research. Date: 2026-12-03.

Scope: `desktop-tauri/` only. The GPUI `desktop/`, `redchats-desktop/` and archived copies are not part of this work.

## 1. What the reference products actually do

### Cursor, 2026: agent-first "Agents Window"

- A dedicated agent-first window sits alongside the classic editor. The classic layout (file explorer left, agent/chat right) is still available, but users care a lot about layout persistence and sidebar sides — imported VS Code settings and updates have historically flipped the two sidebars (Cursor forum bug reports).
- The Agents Window has three regions: a **left rail listing all active agents across workspaces/repositories**, a **center prompt + conversation**, and a **right inspection pane** with a file browser, a per-agent sandbox terminal, a browser for driving a running app, and a review pane for every edit before commit. Local and cloud agents coexist in one list; cloud agents can attach demos, screenshots and test results, and hand work back with "Move to Local" / "Commit & Push".
- Supporting concepts: Plan Mode for scoping larger work, Agent Review for diffs/checks before merge, plus rules, skills, MCP, subagents and hooks.
- Sources: official docs navigation (`https://docs.cursor.com/docs/agent/agents-window`, `/docs/agent/agent-review`, `/docs/agent/plan-mode`, `/docs/agent/projects`), layout reports on `forum.cursor.com`, and a 2026 product overview at `https://the-decoder.com/new-cursor-3-ditches-the-classic-ide-layout-for-an-agent-first-interface-built-around-parallel-ai-fleets`. A third-party layout walkthrough (`learncursor.dev/.../agents-window`) was cited in search but returned 404 on extraction, so the three-region detail is corroborated by multiple sources rather than that page.

### Windsurf, 2026: Cascade legacy → Devin Desktop / Devin Local

- Official docs now describe Cascade as the **legacy** agent: new conversations start with **Devin Local**. The interaction model that matters is the Cascade one that users learned: **Ask** (read-only exploration), **Plan** (explore, ask clarifying questions, offer multiple options in an interactive interface, write a detailed Markdown plan), and **Code** (full multi-file edits, terminal, dependencies, multi-step work). Modes are switchable in the conversation (`Cmd/Ctrl+.`).
- Long tasks get an **in-conversation Todo list** that both the user and the agent can edit; a separate planning agent refines the long-term plan while the selected model executes short-term actions. There are **named checkpoints and reverts**, **queued messages**, and a documented tool-call budget (20 per prompt) with a Continue control.
- Verification happens next to the agent: browser previews open in a built-in pane, the user can select an element or capture a console error and send it back as pending context, and Quick Review handles diffs.
- Sources: `https://docs.windsurf.com/windsurf/cascade/cascade`, `https://docs.windsurf.com/windsurf/cascade/modes`, `https://docs.windsurf.com/windsurf/previews`, `https://docs.windsurf.com/windsurf/devin-local`, and the pattern summary at `https://www.agentpatternscatalog.org/compositions/windsurf`.

### Google Antigravity: Mission Control + editor + artifacts

- Two deliberate surfaces. **Editor view** is an AI IDE with Tab completion, inline Command and an agent in the side panel. **Agent Manager** is a separate asynchronous "mission control" for spawning and observing multiple agents across workspaces, with an **Inbox** of progress and pending decisions; the two surfaces are designed for instant handoff, not for being merged into one window.
- The core trust mechanism is **Artifacts**: structured deliverables — task lists, implementation plans, code diffs, diagrams, images, browser recordings — reviewed at milestones instead of reading raw tool calls. Plans support **review policies** (request review vs always proceed) and **comments that feed back to the agent**. Planning and Fast modes separate deliberate work from quick local edits. A **Walkthrough** artifact summarizes what changed at completion and may embed screenshots/recordings.
- The browser is part of the verification loop: the agent opens the running app, checks console/network errors, takes screenshots as artifacts, and accepts region comments. The side panel shows subagents, background tasks, goals, documents, artifacts and links side by side with the conversation.
- Sources: `https://antigravity.google/blog/introducing-google-antigravity`, `/product/antigravity-ide`, `/docs/artifacts`, `/docs/artifact-review`, `/docs/side-panel`, `/docs/browser`, `/docs/walkthrough`, `/docs/implementation-plan`.

### Shared pattern worth copying

All three converge on the same shape: **a task/agent list on the left, a conversation in the center, an inspectable evidence pane on the right**; work is grouped into meaningful steps rather than raw tool calls; the user steers with queued messages, plan review and inline comments; verification artifacts (diff, check output, browser evidence) are first-class and persistent. The differences are in emphasis: Cursor keeps an editor-first window, Windsurf emphasizes in-thread Todo/checkpoints, Antigravity emphasizes asynchronous multi-agent orchestration and artifact review.

## 2. What the current Code workspace is

Mapped from `src/code/` and `src-tauri/src/code/` (full file map produced during research):

- **Shell**: fixed three-column CSS grid (sidebar / chat / tools, `src/code/styles/tokens.css:13-20`). The right "tools" column is one scroll stack containing inline tabs `Files | Review | Terminal | Browser`, with worktrees, commits and PR panels nested inside Review (`CodeWorkspace.tsx:205-286`). There is no task/agent rail, no inbox, and no artifact model.
- **State**: 11 hooks passed wholesale as props (`ReturnType<typeof useCodeSession>` etc.), IndexedDB task history (`taskStorage.ts`, scope = account + folder), a Rust-side review journal (`journal.rs`, JSON + lock, phases Proposed→Applying→Applied→Undoing→Conflict), and separate error/notice strings in Git, PR, worktrees, files and session. A single global error banner is the only shared status channel.
- **Conversation**: transcript with collapsed `<details>` tool results, one-line `activity` text, optional checkpoint `<details>`, queued follow-up card (just added in commit `b18d952`), Continue/Stop/Retry controls. Streaming text is shown.
- **Files/review**: tree, fuzzy finder, open-file tabs, read-only highlighted viewer, plain-textarea staging editor, review journal with inline diffs, Git status/commit, worktrees and PR publishing.
- **Verification**: isolated Linux checks and commands through `code_execution_capabilities`, xterm terminal (up to 4 shells), separate preview webview with viewport presets and layout inspection.
- **Bridge**: roughly 35 validated Tauri commands in `src-tauri/src/lib.rs`, with strict path scoping, approval tickets (prepare → decide → execute), snapshot validation before apply/undo and bounded search/output. This is the strongest part of the current implementation and should be preserved.
- **Visible weaknesses**: hook-object-as-props coupling; overloaded Review tab; no command palette / Ctrl+P / panel shortcuts; ApprovalCard shows numbered options with no keyboard shortcuts; narrow layout just stacks three full-height regions; empty states are one-liners; dead `TaskPanel.tsx` and stale CSS selectors; light-only design tokens; hidden-but-mounted terminal keeps sessions alive across tab switches; `folderReady` and `canSwitchFolder` disagree about what blocks an action.

## 3. Design principles for the rewrite

1. **Task-first, not tool-first.** A task has a goal, status, steps, artifacts and history. The conversation is a view of a task, not the whole product.
2. **Artifacts over tool-call noise.** Group tool calls into named steps; promote task lists, plans, diff bundles, check results and walkthroughs to reviewable, persistent cards. Raw tool output stays expandable.
3. **Three-region shell.** Left activity/task rail, center conversation + composer, right contextual inspector with explicit tabs. Panes are resizable, collapsible and layout is persisted per profile.
4. **Mode spectrum.** Ask (read-only), Plan (research, clarifying questions, reviewable plan), Code/Execute (edits + checks). Existing permission modes (ask first, auto-stage, auto-run, isolated YOLO) remain orthogonal and explicit.
5. **Steer while running.** Queued follow-ups (already built), Stop, plan comments, Continue/Retry, and a pending-decisions inbox.
6. **Verify before trust.** Checks, terminal and browser results become evidence attached to artifacts, not disposable log lines.
7. **Keyboard-first.** Command palette, quick-open, panel switching, approval shortcuts, Escape to dismiss, focus restoration.
8. **Continuity.** Tasks, artifacts, inbox and layout survive restarts. No silent state loss on pane switches.

## 4. Target information architecture

```
┌───────────────┬──────────────────────────────┬──────────────────────────────┐
│ Activity rail │ Task conversation             │ Inspector                    │
│               │                              │                              │
│ Tasks         │ Goal / title + status         │ Tabs:                        │
│ Inbox (n)     │ Grouped steps (not raw calls) │  Files | Changes | Plan      │
│ Workspace     │ Artifact cards                │  Terminal | Browser | Checks │
│ Profile/model │ Approval card                 │                              │
│ Settings      │ Stream + composer + queue     │ Diff, editor, evidence       │
└───────────────┴──────────────────────────────┴──────────────────────────────┘
```

Optional later surface (Antigravity-like): a **Mission Control** view with task cards across workspaces, filters, and the inbox — a separate view, not a fourth crammed column.

## 5. Architecture proposal

### Frontend (`src/code/`)

Restructure by concern instead of by current hook graph:

- `shell/` — `CodeShell` (three resizable regions), `ActivityRail`, `InspectorTabs`, `CommandPalette`, layout persistence.
- `features/tasks/` — task list, task card, inbox, new-task flow, status badges.
- `features/conversation/` — timeline, grouped steps, tool details, streaming, approvals, queued follow-up (port existing logic unchanged).
- `features/artifacts/` — artifact registry + renderers for task list, plan, diff bundle, check result, walkthrough, comments/feedback.
- `features/files/` — tree, quick-open, editor, open-file tabs (adapt existing components).
- `features/review/` — change journal, Git diff, commit, worktrees, PR (adapt existing components).
- `features/verification/` — terminal, browser preview, isolated checks, evidence capture.
- `state/` — one typed store (React context + `useReducer`, no new dependency) replacing hook-object-as-props; selectors per pane.
- `bridge/` — thin typed wrappers over the existing Tauri commands; keep names and argument shapes stable.
- `styles/` — token-based light and dark themes, spacing scale, radii, elevation, status colors; remove stale selectors and dead components.

### Native (`src-tauri/` and new `crates/`)

Keep the Tauri command names, argument shapes, IndexedDB schema and review-journal format unchanged during the UI rewrite; add compatibility adapters only when a new UI concept needs new data (artifacts, layout prefs, task index).

After the UI contract is stable, extract stable logic from `src-tauri/src/code/` into workspace crates so it can be unit-tested without a webview:

- `crates/code-core` — scope/path validation, budgets, transcript/tool DTOs.
- `crates/code-review` — journal, staged edits, apply/undo, unified diff.
- `crates/code-runtime` — approval tickets, permissions, tool dispatch, isolated checks/commands.
- `crates/code-vcs` — git status, worktrees, commit and PR preparation.
- `crates/agent-client` — account turn + NDJSON streaming + local Ollama adapter.

`crates/local-model` already exists and stays. Extraction is a separate phase, not a prerequisite: no new dependencies until the need is concrete.

## 6. Phased delivery and exit criteria

- **P0 — Baseline and contract.** Capture screenshots of the current Code workspace on the existing display; record the current command/data contract. Exit: visual baseline and a written compatibility checklist.
- **P1 — Shell and design system.** Three-region resizable shell, activity rail, inspector tabs, persisted layout, light/dark tokens, keyboard model, accessible focus states. Exit: existing panes render in the new shell with no feature loss; `npm run build` green.
- **P2 — Conversation and artifacts.** Grouped steps, plan/task-list/diff/check/walkthrough artifacts, review policies, comments, approvals with keyboard, queued follow-up preserved, checkpoint and Continue/Retry folded into artifacts. Exit: a full coding task can be run and reviewed without opening a raw tool log.
- **P3 — Files and quick-open.** File tree, Ctrl+P finder, editor tabs, staging with unsaved-state handling. Exit: no loss of file state on pane switches; command palette covers all frequent actions.
- **P4 — Verification surfaces.** Terminal, browser preview and checks as inspector tabs with evidence attached to artifacts. Exit: a check failure and a browser finding are both visible as artifact evidence, and Stop cancels cleanly.
- **P5 — Task manager and inbox.** Persistent task list, pending-decision inbox, background/completed states; then consider parallel agents and a Mission Control view. Exit: two tasks can be left in different states and resumed accurately after restart.
- **P6 — Rust crate extraction and tests.** Move stable modules into `crates/*`, keep command surface unchanged, add unit tests. Exit: `cargo test --manifest-path src-tauri/Cargo.toml` green plus existing integration build.
- **P7 — Cleanup and docs.** Delete dead components and stale CSS, update README and this plan with verified/unverified status.

Each phase ends with `npm run build`, `cargo test`, `npm run tauri -- build --debug --no-bundle`, and a visual check against the baseline. Live model, Work and OAuth flows still require explicit authorization and a configured backend; builds are not proof of live behavior.

## 7. Open dependencies and decisions

- **Backend support for Plan mode / artifacts.** `POST /api/agent/turn` validates a client transcript and rejects client-supplied system prompts. A real Plan mode and artifact feedback may need a server-side change. Client-only prompt phrasing is the fallback. Decision required before P2.
- **Parallel agents.** Attractive (Cursor/Antigravity) but needs a native run scheduler and probably server-side task metadata. Recommend P5 or later, not in the first slice.
- **Artifact screenshots/recordings.** Need storage location, size limits and redaction rules; browser evidence can start as text (URL, console errors, selected element) with screenshots later.
- **Theme.** Dark-first or light+dark from P1.
- **Local Ollama profile.** Keep both profiles in the new shell or ship account-first.
- **Visual baseline.** Requires launching the built app on the existing display and capturing screenshots before P1.

## 8. Recommended first slice

P1 + P2 as one vertical slice: new shell and design system, with the conversation/timeline and one artifact type (the review diff bundle) fully working in it. That gives a visible, testable improvement while leaving the validated native bridge and persistence formats untouched. P3–P5 then fill in the panes and task orchestration; P6 extracts crates once the seams are proven.

## Sources

- Cursor docs: https://docs.cursor.com/docs/agent/agents-window , https://docs.cursor.com/docs/agent/agent-review , https://docs.cursor.com/docs/agent/plan-mode , https://docs.cursor.com/docs/agent/projects
- Cursor 3 overview: https://the-decoder.com/new-cursor-3-ditches-the-classic-ide-layout-for-an-agent-first-interface-built-around-parallel-ai-fleets
- Windsurf/Devin docs: https://docs.windsurf.com/windsurf/cascade/cascade , https://docs.windsurf.com/windsurf/cascade/modes , https://docs.windsurf.com/windsurf/previews , https://docs.windsurf.com/windsurf/devin-local
- Antigravity: https://antigravity.google/blog/introducing-google-antigravity , https://antigravity.google/product/antigravity-ide , https://antigravity.google/docs/artifacts , https://antigravity.google/docs/artifact-review , https://antigravity.google/docs/side-panel , https://antigravity.google/docs/browser , https://antigravity.google/docs/walkthrough , https://antigravity.google/docs/implementation-plan
