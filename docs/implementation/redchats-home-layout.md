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
- **planned (P2/P3, tracked follow-ups — not built here)**
  - Folder `commands/*.md` and `rules/*.mdc` injected into agent
    turns (slash-command dispatch from folders).
  - Folder `hooks.json` execution wired into the turn loop
    (`crates/hooks` exists, unwired by design).
  - Per-project `mcps/` runtime + folder plugins executing
    (marketplace install exists for skills; plugin execution does not).
  - `useCanvasState` persistence to a `.canvas.data.json` sidecar
    (currently in-memory per app run); `useCanvasAction` events
    have no host listener yet.
  - TSX canvases execute in the webview JS context behind an
    import allowlist — not a security sandbox (see canvasRuntime).

## Evidence

Rust: `cargo test` for `home_layout`, `canvas`, `agent-canvas`
registry (split to `registry/tests.rs` for the size ratchet).
TS: `canvasRuntime.test.ts`, `canvasDocumentV2.test.ts`,
`customizeData.test.ts`, `canvasHost.test.ts`, `tsc`, `vite build`.
