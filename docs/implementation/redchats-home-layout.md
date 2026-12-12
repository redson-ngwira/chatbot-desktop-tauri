# Redchats home layout (`~/.redchats/` + `<project>/.redchats/`)

Mirror of Cursor's `~/.cursor/` + `.cursor/` folders (studied from
the local `~/.cursor` tree, `~/.cursor/skills-cursor/canvas/SKILL.md`
+ SDK `.d.ts` files, and https://cursor.com/blog/canvas), adopted
2026-12-11. One real folder per Customize feature; no fixture rows.

## Tree

```text
~/.redchats/                  <project>/.redchats/
  skills/                       skills/     (+ reads: .agents/skills, .cursor/skills)
  agents/                       agents/     (+ reads: .cursor/agents)
  commands/                     commands/   (+ reads: .cursor/commands)
  rules/                        rules/      (+ reads: .cursor/rules)
  plans/                        plans/
  plugins/{local,cache}/        plugins/
  projects/<slug>/canvases/     canvases/   (project canvas library, versioned)
  projects/<slug>/mcps/         hooks.json  (+ read: .cursor/hooks.json)
  hooks.json / mcp.json         mcp.json    (+ read: .cursor/mcp.json)
```

`<slug>` = absolute workspace path, components joined with `-`
(non `[A-Za-z0-9_-]` runs collapse to `-`), e.g.
`home-vincent-projects-chatbot-desktop-tauri`.

## Status

- **implemented (P0+P1, this change)**
  - `src-tauri/src/agent/home_layout.rs`: scaffold (`agent_home_init`,
    idempotent, symlink-refusing), `customize_lists` folder scans
    fed through `code_project_context.customize`, home-canvas
    fenced read (`agent_canvas_read_home`).
  - Customize Skills/Subagents/Rules/Commands/Hooks/Plugins tabs
    list the real folders (MCPs list `mcp.json` names via the
    existing descriptors, now including `.redchats/mcp.json`).
    Opening Customize scaffolds the tree once per workspace.
  - Canvas: project `canvases/*.canvas.tsx|json|html` **and**
    home-library canvases are discovered (`agent_canvas_list`,
    `home: true` rows). `.canvas.tsx` compiles live against the
    `cursor/canvas` SDK surface (`canvasSdk.tsx` + `canvasRuntime.ts`,
    allowlisted imports, inline data only); `.canvas.json` renders
    the widened typed blocks; `.canvas.html` renders sandboxed.
    Zoom pill + annotate (block/point) work for all three. Raw
    source/JSON is never shown; errors offer "Ask Agent to fix".
  - Agent guidance (`turns/canvas_result.rs`): TSX-first authoring
    rules injected for `/canvas` and canvas/dashboard/chart/
    visualize/plot requests; canvas cards recorded for `.tsx` too.
  - Identity: desktop prompts state Redchats was created by
    Redson Ngwira (desktop gateway prompt + backend
    `desktop_coding_instructions.go`).
- **implemented (P2, 2026-12-11 follow-up)**
  - Folder rules injected into agent turns: `turns/project_context`
    appends `.redchats/rules` + `.cursor/rules` (+ plugin rule
    folders, project then home) as bounded instruction sources.
  - Folder commands dispatch: `/<name>` loads
    `.redchats/commands/<name>.md` (+ `.cursor`/plugin folders)
    instructions for the turn (`skill_catalog::turn_commands`);
    built-ins stay reserved, agents keep precedence.
  - Folder `hooks.json` execution wired at ticket dispatch
    (`agent/hooks_gate.rs` over `redchats-hooks`, fail-closed):
    `beforeShellExecution` + `preToolUse` can deny a tool before
    it runs; `postToolUse`/`postToolUseFailure` messages are
    appended afterwards. Config discovery includes plugin folders.
  - Plugin components execute: plugin `skills/` discovered by
    `redchats-skills`, plugin `agents/` by `agent_profiles`
    (own `.redchats` folders win on name conflicts).
  - Canvas state: `useCanvasState` persists to a fenced
    `.canvas.data.json` sidecar (`agent_canvas_data_read/write`),
    hydrated before first render; `useCanvasAction` `openFile`
    opens the editor, chat actions post to the parent chat.
- **implemented-unverified (Plan Mode parity, 2026-12-12)**
  - `switch_mode` tool: Code turns explore first, then the model
    can propose Plan mode; the host pauses on a timed card
    (20s → Skip, like Cursor) with an Always-ask preference
    (`agent/mode_switch.rs`, `settings.json` key
    `modeSwitchPreference`). On Switch the same turn continues
    read-only in Plan mode and the composer chip flips; settled
    cards persist as `mode-switch` transcript segments.
  - Plan documents mirror to `<project>/.redchats/plans/
    <slug>.plan.md` (Cursor frontmatter: name/overview/todos/
    isProject) on record; `plans.json` stays the registry.
    `todo_write` rewrites plan checkboxes and the `build`
    progress segment during Build; Build(Locally|in Parallel)
    rides the existing task-subagent machinery for parallel.
  - Plan pane renders markdown tables/code/mermaid (lazy,
    click-to-zoom lightbox) and the parsed To-dos checklist
    (`+ New` persists); chat gains the counted activity rollup
    and real `+N −N` edit stats from the host diff pair.
  - Not live-verified with a model yet: the switch prompt,
    question-style compliance, and Build todo flow need a real
    drive (see UI-SPEC gap table). Structured clarifying-question
    panel (Cursor 2.1+) is still planned; questions currently
    ride plan guidance as numbered markdown (launch-era form).
- **planned (P3, tracked — not built)**
  - Per-project `mcps/` runtime execution. Blocker: tool specs for
    gateway turns are server-owned (`/api/agent/turn`), so local
    MCP tools (`redchats-mcp::McpManager`, currently unwired)
    need a backend contract change before they can be offered;
    only MCP names from `mcp.json` are listed today.
  - Plugin *code* execution beyond folder components
    (skills/agents/commands/rules/hooks above are data folders,
    already executed); marketplace install exists for skills.
  - TSX canvases execute in the webview JS context behind an
    import allowlist — not a security sandbox (see canvasRuntime).

## Evidence

Rust: `cargo test` for `home_layout`, `canvas`, `agent-canvas`
registry (split to `registry/tests.rs` for the size ratchet).
TS: `canvasRuntime.test.ts`, `canvasDocumentV2.test.ts`,
`customizeData.test.ts`, `canvasHost.test.ts`, `tsc`, `vite build`.
