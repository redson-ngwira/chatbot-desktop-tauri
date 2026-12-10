# Cursor/Grok Build parity checklist — Tavily research (2026-12-09)

Research route: Tavily MCP (`tavily_search`, advanced depth, keyed auth) plus
direct fetch of `https://cursor.com/docs/agent/overview`. Sources are named
below; nothing here is inferred from memory. This file is the shared, single
home for the parity target; implementation agents link to it instead of
re-stating it.

## What the target actually does (sources)

- **Modes**: Agent, Ask (read-only; search/read only), Plan (research, ask
  clarifying questions, produce an editable plan; edits only after approval),
  Debug (instrument logs, reproduce, verify hypothesis, then fix).
  `Shift+Tab` / mode picker / `Ctrl+.` rotate modes. Sources:
  `https://infinitytechstack.uk/cursor-academy/composer-agent-mode/plan-mode-ask-mode`,
  `https://claudegpt.si/news/cursor-agent-mode-how-to-switch`,
  `https://www.learncursor.dev/learn/cursor-basics/ask-vs-agent-vs-composer`.
- **Tools**: file create/edit, codebase search, read (incl. images), shell
  commands, browser control (navigate/screenshot/interact), image generation,
  web search, asking clarifying questions. There is no tool-call cap.
  Source: `https://cursor.com/docs/agent/overview` (fetched directly).
- **Checkpoints**: automatic snapshots before significant changes; click a
  checkpoint in the timeline to preview files, restore to revert files only
  (conversation untouched); local and separate from Git.
  Sources: `https://cursor.com/docs/agent/overview`,
  `https://kipt.me/guides/cursor-agent`.
- **Queued messages / steering**: Enter while running queues a message;
  `Cmd/Ctrl+Enter` sends immediately (interrupt); "Send now" steers at the
  next tool call without cutting off in-flight work. Drag to reorder queue.
  Source: `https://cursor.com/docs/agent/overview`.
- **@ mentions**: attach files, folders, terminal output, earlier chats,
  git diffs, built-in browser; multiple mentions per message; each mention
  attaches real context, not literal text. Sources:
  `https://cursor.com/help/customization/context`,
  `https://www.learncursor.dev/learn/cursor-basics/at-mentions-and-context`,
  `https://forum.cursor.com/t/chat-copying-a-prompt-drops-its-context-attachments...`
  (the literal-text bug is the failure mode to avoid).
- **Approvals / run modes**: read/search free; edits to config need approval;
  terminal commands need approval by default; allowlist, auto-review
  (sandbox + classifier) and run-everything modes; MCP tools need approval
  unless allowlisted. Sources: `https://kipt.me/guides/cursor-agent`,
  `https://www.getorchestra.io/knowledge-hub/glossary/cursor-agent`,
  `https://www.setproduct.com/blog/ai-agent-ui-design-patterns`.
- **Live step ledger / batch approval**: vertical step list with pending /
  running / done / failed glyphs, running step pinned; group same-tier
  approvals into one checklist, destructive items alone. Source:
  `https://www.setproduct.com/blog/ai-agent-ui-design-patterns`.
- **Panes**: terminals and browser tabs belong to the project/workspace, not
  a single conversation; they stay across conversations for the same folder.
  Source: `https://forum.cursor.com/t/agent-window-beta-terminal-and-browser-tabs...`.
- **Side chats**: durable side conversation using the parent thread as
  hidden reference context; `@`-mention it back into the main thread.
  Source: `https://cursor.com/docs/agent/overview`.

## Our current gaps (static audit, 2026-12-09)

Frontend (`src/code-mode/`):
1. Composer chips, mode and uploads do not reach the model: `tauriDataSource.send`
   drops `mode`/`attachmentIds`, and editor `ContextChip`s are rendered but
   never serialised. Pure helper `augmentSendText` now exists in
   `composer/composerLogic.ts` (+ tests) — wire it at the send seam.
2. PlanCard Build/Build Locally/Build in Parallel only set local `building=true`;
   no host send. `PanesHost.planSessionId` is not supplied by `CodeApp`, so real
   plans are keyed to a pane-local id.
3. Browser/Canvas/Markdown artifact cards open a generic pane, discarding
   `url`/`file`. The "1 Terminal" context chip is unconditional.
4. Feedback votes are local React state only.
5. Queue-or-steer is sent as an ordinary message; no distinction reaches the host.
6. Settings toggles are local React state only; terminal cwd/user are hardcoded
   (`panes/paneModel.ts`), PR pane never lists PRs, canvas numbers are fixtures.

Rust harness (`src-tauri/src/agent`, `crates/`):
7. Signed-in gateway path sends no tools and no system prompt (backend seam,
   `turns/client/gateway/mapping.rs`) — needs backend work; report as blocked
   on B-PLAN, do not fake it.
8. Approved-shell resume does not bind to the pending record/callId and uses
   process cwd instead of the session root (`tickets/execute.rs`).
9. No turn cancellation: `agent_send_message` has no cancel flag; frontend
   `cancel()` is local-only.
10. Checkpoints fully implemented but no Tauri command/caller; observability
    snapshots not exposed.
11. Committed tree cannot build: load-bearing untracked TS + Rust modules.

## Rule for all agents

- Wire to real host behavior; never invent a fake producer or label a local
  state change as completed agent capability.
- If a seam needs backend support that is not present, record it as blocked
  with the named prerequisite; do not fabricate it.
- Respect file-size budgets and the existing test pattern (`node --test`
  beside TS, `cargo test` beside Rust).
- Do not commit or stage; the coordinator integrates and gates.
