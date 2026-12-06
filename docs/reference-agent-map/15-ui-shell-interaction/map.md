# UI shell and interaction — full map

## Scope and sources

This map covers the **UI shell and interaction layer** — frames, panes, key/pointer routing, overlays/dialogs, transcript rendering, queues, status surfaces, theming and layout persistence — in three reference repositories. Source code is authoritative; `docs/reference-agent-map/00-web-research.md:19` was read first and is used only for leads, flagged below where still unverified.

**OpenAI Codex** (Rust TUI, `codex-rs/tui/src/`):

- `app.rs` — `App` (568), `handle_tui_event` (896), `transcript_cells` (608), `overlay` (618), `keymap` (629), `sidebars: HashMap<Option<ThreadId>, SidebarPane>` (698); run wiring in `app/startup.rs:269`.
- `chatwidget.rs` — `ChatWidget` (536); module doc (1–33): committed `HistoryCell`s plus mutable in-flight `active_cell`, transcript-overlay live tail keyed by `ActiveCellTranscriptKey`, bottom-pane busy indicator derived from independent lifecycles.
- `bottom_pane/mod.rs` — `BottomPane` (306) with `view_stack: Vec<Box<dyn BottomPaneView>>` (312); `bottom_pane/view_stack.rs` — centered dialogs keep earlier views as backdrop, only the top receives input. Includes `approval_overlay.rs`, `pending_input_preview.rs`, `status_line.rs`.
- `transcript_view.rs` — `TranscriptView` (105), content anchors, follow/selection/search; `pager_overlay.rs:44` `Overlay::{Transcript, Static, Analytics}`; `keymap/bindings.rs` — `KeymapContext` (`Global|Chat|Voice|Composer|Editor|Vim*|Pager|List|Agents|Approval`, ~17–33); `ui_tree.rs` — bounded extension status-line JSON (20–23: 64 KiB, 256 nodes, depth 16, 16 KiB text); `status/card.rs` — `/status` card with `StatusContextWindowData`.

**The graphical Codex App UI is NOT in this repository.** This checkout has the TUI and app-server (`codex-rs/app-server*`, `sdk/`), not a desktop graphical client. Claims about a Codex desktop Inbox, `/app` handoff, worktree selector or parallel-agent window (`00-web-research.md:19`) are **web-only and unverified here**.

**DeepSeek harness** (TypeScript modular web client):

- `apps/web/src/main.ts` (1–6) — thin entry, `new AppWebEntry(el).run()`; `packages/client/web/src/boot.ts` — `AppWebEntry` (22), `run` (46–85), boot/audit (112–158).
- `packages/host/webserver/src/index.ts` — host `WebServer` (124): named routes, one fallback seat (196), per-render index injection (341–361).
- `packages/client/ui-layout/` — `AppFrame.tsx` (91–218), `columns.ts` pure concession solver (62–77), `stores.ts` transient layout store (48–72), `service.ts` `ILayout`, `index.ts` slot registration into `root` with children `sidebar|conversation|details|shell.overlay` (123–141).
- `packages/client/ui-conversation/.../ConversationRoot.tsx` — resident composer/skeleton (131–399) and persisted content-width preference (16–34); `.../input/queue-store.ts` (1–25); `ui-{sidebar,chat}/README.md` seat and transcript-folding contracts.

**Archived OpenCode** (Go BubbleTea TUI):

- `internal/tui/tui.go` — `appModel` (98), `Update` (182), `moveToPage` (680), `View` (702), `New` (901); global keys (`ctrl+l/c/s/k/f/o/t`, ~44–80).
- `internal/tui/layout/` — `layout.go` interfaces, `split.go` `splitPaneLayout` (23), `container.go`, `overlay.go` `PlaceOverlay` (36).
- `internal/tui/components/chat/` — `list.go` `messagesCmp` (27), `sidebar.go` `sidebarCmp` (20), `editor.go`, `message.go`; `internal/tui/components/dialog/` — permission, filepicker, models, session, commands, help, quit, theme.
- `internal/tui/theme/manager.go` — `Manager` (16), `SetTheme` (44); one file per named theme.

## What it does and why

All three shells solve four problems differently:

1. **Focus routing.** Exactly one surface receives a keystroke; dismissing a modal must never silently become an answer. Codex layers routing: `BottomPane` decides view-vs-composer, `ChatWidget` decides interrupt/quit (`bottom_pane/mod.rs:1–24`), and modal insert/dismiss invalidates pending key chords. OpenCode checks boolean dialog flags in fixed order in `Update` and swallows `tea.KeyMsg` while a dialog is open (`tui.go:600–680`). DeepSeek elects slots: a package may take over `conversation.composer` only while its request is pending, default composer kept mounted beneath (ui-conversation README).
2. **Identity while hidden.** Closed panes/unselected sessions must not destroy scroll, drafts or subscriptions. Codex sidebar content "survives hiding" (`app/sidebar.rs:1–3`); `TranscriptView` anchors survive history prepends (`transcript_view.rs:1–6`). DeepSeek mounts details at zero width (`AppFrame.tsx:35–38`) and keeps the composer mounted-but-inert across session transitions (`ConversationRoot.tsx:319–349`). OpenCode lazy-loads pages once (`moveToPage`, 680) but otherwise replaces the page view.
3. **Derived status.** Codex's spinner derives from `agent_turn_running` + `mcp_startup_status` (`chatwidget.rs:18–23`). DeepSeek's shell phase computes from lifecycle + active-target set, never stored per target. OpenCode is the counterexample: `show*` booleans, `isCompacting`, `selectedSession` are hand-kept fields on `appModel` (98–141).
4. **Squeezing.** DeepSeek: pure solver (`computeColumns`) — shrink details to floor, auto-close (derived zero, preference untouched), then center below minimum; widening auto-restores. Codex persists sidebar width percent per terminal width (`app/side_pane.rs:213–250`). OpenCode has none: resize just reserves one status row (`tui.go:190–200`).

## Activation occasions

| Occasion / event | Module / path activated | State change | User-visible effect |
| --- | --- | --- | --- |
| Boot / first paint | Codex `app/startup.rs:269`; DeepSeek `boot.ts:46–133`; OpenCode `tui.go:901` | Frame mounts before sessions/plugins settle; DeepSeek boot page lists per-plugin state (118–131) | Skeleton, not blank window; DeepSeek names failed entries (137–158) |
| Blank → first session | DeepSeek `ConversationRoot.tsx:266–276`; OpenCode `SessionSelectedMsg` (`list.go:64–80`) | Hero → docked composer without remounting textarea | No hero/bar flash |
| Resize / narrow | DeepSeek `AppFrame.tsx:120–152` + `columns.ts`; Codex `side_pane.rs`; OpenCode `WindowSizeMsg` fan-out (190–228) | Derived widths recomputed; preferences untouched | Details auto-closes and restores; sidebar → 56px rail below 1024px (`columns.ts:33`) |
| Open/close panel | DeepSeek `ctx.layout` → `stores.ts:56–68`; Codex `app/sidebar.rs:29–42` | Open writes default width; close writes 0, forgets drag width | Panel reopens at contract default |
| Session/thread switch | DeepSeek `AppFrame.tsx:111–118`; Codex per-thread `SidebarPane` (`app.rs:698`); OpenCode page move blocked while busy (680–684) | Details closed on switch (DeepSeek) | No stale details from prior session |
| Approval / picker / modal | Codex `ApprovalOverlay` (`approval_overlay.rs:1–14`); DeepSeek composer takeover; OpenCode permission pubsub → `showPermissions` (262–276) | Input to top view only; chords invalidated (Codex) | Approval surface; Esc meaning declared per kind |
| Steer/queue during run | Codex `PendingInputPreview` (`pending_input_preview.rs:12–31`); DeepSeek `queue-store.ts`; OpenCode editor send | Queue appended; busy-Enter picks Queue vs Steer (DeepSeek) | "Submitted after next tool call" preview |
| Streaming / tool delta | Codex `active_cell` + cached overlay tail (`chatwidget.rs:6–17`); DeepSeek Definitions fold deltas; OpenCode message pubsub (`list.go:100–165`) | Committed history immutable; live tail re-derived | Streaming without rebuilding history |
| Interrupt / quit | Codex 1s double-press window (`QUIT_SHORTCUT_TIMEOUT`, `bottom_pane/mod.rs`), layered Ctrl+C; OpenCode quit dialog + Esc chain (~462–540) | Hint armed, expires on scheduled redraw | "Press again to quit"; dialog dismisses before interrupting |
| Background finishes | Codex `mcp_startup_status`, `unified_exec_processes`; DeepSeek queue projection; OpenCode `AgentEvent` (324–345) | Derived busy recomputed | Spinner clears without refresh |
| Theme change | DeepSeek presenter (DOM writes only); OpenCode `SetTheme` persists (`manager.go:44–66`), `ThemeChangedMsg` re-renders (`list.go:62–66`) | Tokens updated; layout caches invalidated | Whole shell re-skins |
| Boot failure | DeepSeek `boot.ts:81–84,137–158`; Codex startup shutdown (`startup.rs:~290–330`); OpenCode status `InfoMsg` | Failure rendered in place | Named failure list vs status error |

## End-to-end flow

1. **Boot and mount.** DeepSeek: host renders index with a fresh injection table (`webserver/index.ts:347–361`); `AppWebEntry` waits for `__DSH_BOOT_READY__`, creates the module system, prefetches the immediate tier, activates rows, audits fibers active, then mounts via `uiRenderer` (`boot.ts:46–133`). Codex: `App::run` prepares the owned screen, loads local settings, bootstraps the app-server, then `handle_tui_event` (`app.rs:896`) dispatches `TuiEvent::{Key,Paste,Mouse,Resize,Draw,Focus*}`. OpenCode: `New` (901) builds `appModel` with all dialogs/pages and registers `init`/`compact`; `Init` batches component inits plus an async init-dialog check.
2. **Route input by precedence.** Codex: overlay → sidebar → top `BottomPaneView` → composer → `ChatWidget` intents. DeepSeek: slot election picks the live composer; shell stays transparent except drag handles. OpenCode: multi-arguments dialog → global keys (each gated on open-dialog flags) → open dialogs in fixed order → current page.
3. **Submit.** Codex composer stages history/mentions; `ChatWidget` records and sends the op. DeepSeek registers a submission echo *before* serializing, yields one paint, sends; the echo retires atomically when the durable node carries the same `rpcId` (ui-chat README). OpenCode editor emits `SendMsg{Text, Attachments}` (`chat.go:19–22`).
4. **Project the stream.** Codex notifications update/commit cells; `Ctrl+T` overlay shows committed cells plus live tail. DeepSeek folds historical+live entries into a target-neutral `ConversationSnapshot`; Chat folds process rows at `turn/end`. OpenCode appends/updates messages, evicts changed cache entries, re-renders, `GotoBottom` only for the latest message (`list.go:130–165`).
5. **Decide.** Approvals/questions/pickers push a view (Codex `view_stack.push`, `mod.rs:784`), elect a takeover (DeepSeek), or set a flag (OpenCode). Selection always emits an explicit decision event; the shell never judges safety (`approval_overlay.rs:6–14`). Pop restores composer focus when the stack empties (`mod.rs:808–820`).
6. **Resize/reflow.** DeepSeek solves from `(viewport, preferences)` with no hysteresis (`columns.ts:53–56`); drags capture rendered width at start and abandon uncommitted on pointer-cancel. Codex reflows from anchors, not screen rows. OpenCode broadcasts `WindowSizeMsg` to status, page and every dialog.
7. **Switch/dispose.** DeepSeek closes details on session change, never unmounts subtrees (`AppFrame.tsx:199–209`); `dispose()` tears down the fiber tree (`boot.ts:87–93`) and the webserver destroys tracked upgraded sockets explicitly (`index.ts:302–314`). Codex `Drop` impls cancel timers (`app.rs:1682`). OpenCode refuses page moves while busy and has no teardown beyond exit.

## State/data model

- **Codex:** `App` owns `chat_widget`, `transcript_cells` (608), `transcript_view` (611), `overlay` (618), `keymap`/`key_chord_matcher` (629–630), `thread_event_channels` (675), `sidebars` (698), `agents_overview` (695), pending requests, daemon handles. `ChatWidget` owns `bottom_pane`, `stream_controller`, `turn_lifecycle`, `mcp_startup_status`, `interrupts` (deferred interruptive UI). Modal state *is* stack depth — no booleans. `TranscriptView` owns only reading state: `Position::{Latest,Reading(Anchor)}`, `LayoutCache`, live-tail key `(width, ActiveCellTranscriptKey)`, selection/search/disclosure; anchors are `(EntryKey, index, offset, row_bias)`. `UiTree` is the extension model: tagged nodes, `deny_unknown_fields`, hard caps.
- **DeepSeek:** geometry is a transient store `{sidebar, details, narrow, narrowExpanded}` (`stores.ts:23`) that **never persists** — reload restores defaults (ui-layout README:76). The exception is conversation content width in `localStorage` (`dsh.conversation.contentWidth`), read defensively and committed only after real travel (`ConversationRoot.tsx:16–34, 92–114`). Queue state is a pure projection of the session snapshot, reference-stable (`queue-store.ts:1–25`). Cross-plugin surface is just three actions (`service.ts`).
- **OpenCode:** one struct holds `width/height`, pages/`loadedPages`, status, and ten `show*` booleans with components (`tui.go:98–141`). `messagesCmp` caches per-width rendered content (`cacheItem{width, content}`, list.go:27); `sidebarCmp` keeps a `modFiles` diff-stat map fed by re-subscribing after each event (`sidebar.go:28–50`). Theme is a global mutex-guarded `Manager` (manager.go:16–26).

## Context management

The shell does not manage model context and must not feed display facts back as input (DeepSeek packages state "Model Experience: None"). Verified surfaces: Codex `/status` derives percent/tokens/window from snapshots (`status/card.rs`); extension status items arrive as bounded `UiTree`s. DeepSeek's `ContextMeter` keeps provider-exact percent for bar length and separates the heuristic breakdown (`ContextMeter.tsx:88–136`). OpenCode is the cautionary case: the TUI triggers compaction itself at `tokens ≥ 95% × window && AutoCompact` (`tui.go:339–340`) with a "Summarizing…" overlay — precisely the coupling Codex/DeepSeek keep inside the agent loop (see `01-agent-loop/map.md`).

## Background/spawned work

Codex: per-thread event-listener tasks (`thread_event_channels`), background voice widgets, dynamic-tool tasks by request id, a retained daemon-restart handle so shutdown can't interrupt stop-then-start; MCP startup tracked per `(server, environment)` keeps the composer busy until the round settles. DeepSeek: plugin bundles load behind the boot page (immediate-tier prefetch, `boot.ts:103–110`); detached sends keep typing available during flight; upgraded sockets tracked in a `Set` for disposal. OpenCode: pubsub subscriptions (session/message/file/log) with per-event re-subscribe (`sidebar.go:76–95`); compaction as a goroutine reflected in the overlay (`tui.go:306–345`); busy page-move refusal as shell admission control.

## Failure, cancellation, recovery

Input routing is the main failure mode. Codex invalidates pending chords on any modal change — including deferred prompts/approval advances that don't alter keymap context (`bottom_pane/mod.rs:5–8`) — and layers Ctrl+C (view → history-search cancel → interrupt/double-quit); remotely resolved requests are dismissed from visible *and* deferred queues (`dismiss_app_server_request`, chatwidget.rs ~1045–1075). DeepSeek drags handle `pointercancel`/`lostpointercapture` idempotently, abandoning uncommitted (`ConversationRoot.tsx:104–127`). OpenCode's flag order means two dialogs can coexist only if handlers clear siblings (quit does; others partially) — a latent focus-bug class the other designs avoid structurally. Boot: DeepSeek names inactive entries and refuses to mount half a shell (`boot.ts:137–158`); Codex shuts down all sessions on startup error; OpenCode degrades to status-bar errors. Recovery: DeepSeek resize recovery is automatic (pure solver); Codex restores exact widths per terminal size and anchors survive prepends; OpenCode invalidates width-keyed caches on theme/message change.

## Transferable patterns for desktop-tauri Code workspace (src/code/shell/, CodeWorkspace.tsx, components/; docs/code-agent-redesign.md sections 2-5)

Current state already lands parts of §§2–5: per-profile persisted layout (`shell/workspaceLayout.ts:10–42`, key `redchats:code-layout:v1:{profile}`, width 320–760), six inspector tabs with pending badge (`shell/InspectorTabs.tsx:5–26`), keyboard-operable divider (`shell/InspectorDivider.tsx:4–28`), `Ctrl+\`` terminal toggle and custom search/tasks events (`CodeWorkspace.tsx:113–140`). Gaps and ports:

- **Derived width, not stored truth** (DeepSeek `columns.ts:62–77`): add a pure concession solver over the existing key — inspector shrinks to a floor, then derives closed with preference untouched — instead of clamping one stored width and stacking regions when narrow (§2 weakness).
- **Mounted-but-hidden identity** (Codex sidebar; DeepSeek zero-width details): `TerminalPane` already stays mounted via `visible` (`CodeWorkspace.tsx:299–306`); extend the rule to Browser/Files panes and state it in `shell/` so new panes inherit it (§3.8).
- **Precedence as data** (Codex `view_stack`): today precedence is scattered — Composer Enter/`@` gates (`Composer.tsx:78–101`), `ApprovalCard` state, `CodeChat` guards. Introduce one ordered surface stack (composer < file-finder < approval < plan-approval) in `shell/`; only the top gets keys; dismissal restores focus to the opener (generalize `CodeWorkspace.tsx:88–92`); declare Esc per surface so it never means "continue without answering" an approval.
- **Keyboard-first approvals** (§3.7): `ApprovalCard.tsx:28–56` shows numbered options with no bindings. Add an approval context — `1–4` select, `Enter` submit, `Esc` skip — rendering its hint line from the same binding table that handles keys.
- **Three-bucket queue** (Codex `PendingInputPreview`): label the single `queuedPrompt` card (`useCodeSession.ts:55,420–429`) with *when* it sends (next step vs turn end), and complete the Stop-vs-Queue seat swap (`Composer.tsx:139–163`) per DeepSeek's rule: empty draft ⇒ Stop, actionable text ⇒ Queue Send.
- **Derived status** (§3.2/3.6): replace five hook error strings funnelled into one banner (`CodeWorkspace.tsx:41,199–206`) with one derived busy/status surface; keep exact token counts visually distinct from heuristic values (DeepSeek `ContextMeter`).
- **Boot honesty** (DeepSeek `boot.ts:137–158`): extend the account screen's named checking/error states (166–192) to pane mount failures.

Boundaries unchanged from `01-agent-loop/map.md`: no Tauri command renames, no IndexedDB/journal format changes; new shell state folds into the existing layout key or task record. Bounded `UiTree`-style caps apply only if artifacts ever accept plugin fragments.

## Open questions / unverified claims

1. **Codex graphical App UI is absent here.** `00-web-research.md:19` (Inbox, Automations, `/app` handoff, worktree selector) has no source in this checkout — only `codex-rs/tui`, `app-server*`, `sdk/`. All graphical-Codex claims remain unverified.
2. DeepSeek Electron shell was not read (host notes Electron uses `file://`+IPC, `webserver/index.ts:4–5`); Claude/Cursor/Windsurf shells in web research are likewise web-only, corroborated only via `code-agent-redesign.md` §§1–2. Newer TypeScript OpenCode (SSE) is not this Go TUI.
3. Codex `agents_overview`/sidebar chooser state machines were located, not fully read; claims rest on fields/doc comments cited.
4. DeepSeek `ui-slots` engine internals were not audited; election order rests on AppFrame/registration code and the ui-conversation README chain contract.
5. OpenCode dialogs beyond `tui.go` routing were sampled by header/size, not read line-by-line.
6. No build, screenshot or live run of any shell was performed; all claims are static readings, and Redchats citations will drift.
