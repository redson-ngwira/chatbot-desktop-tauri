# Second agent map — index

Status: **complete set, agent-written.** Date: 2026-12-06.
Scope: documentation only. No product code changed.

This second set extends [`../reference-agent-map/`](../reference-agent-map/README.md) (the 18-component map of Codex, DeepSeek Harness, and archived OpenCode) in the three directions requested:

- **Products via web** — Claude Code, Cursor, Windsurf/Devin, Gemini CLI, Cline, Zed/ACP researched from official docs (Tavily search/extract + direct fetches), every claim tagged official / source / third-party / unverified.
- **UI/UX cross-product** — how things are actually shown and touched: composer, tool-call rendering, text rendering, todo/plan lists, steering, inspector panels, keyboard/focus, background indicators, states/onboarding, mode/model switching.
- **Deeper pass on the same three repos** — config & providers, errors & observability, testing infrastructure, read at greater depth than set one.

## Products (p1–p6)

| # | Product | Headline |
|---|---|---|
| [p1](p1-claude-code/map.md) | Claude Code | Full component map across terminal/IDE/desktop/web surfaces. Tavily input figures ("~43 tools", "13k buffer", "micro-compact") flagged unverified where current official docs conflict. |
| [p2](p2-cursor/map.md) | Cursor | Agents Window, modes, parallel/cloud agents, run modes. TurboPuffer confirmed by TurboPuffer itself (Nov 2023 migration), not named by Cursor; indexing pipeline left unresolved between Server Embeddings and Instant Grep; live-doc naming anomaly flagged. |
| [p3](p3-windsurf-devin/map.md) | Windsurf / Devin | Date-stamped identity transition: official 2026-06-02 Devin Desktop rebrand, Cascade legacy, Devin Local primary. Acquisition date/price, mode taxonomy, and tool-cap (20 vs 40) source disagreements recorded, not smoothed. |
| [p4](p4-gemini-cli/map.md) | Gemini CLI | Checkpoint shadow-repo + `/restore` re-proposal, hierarchical `GEMINI.md`, policy-engine approval hierarchy, five sandbox backends, June-2026 Antigravity transition noted. |
| [p5](p5-cline-vscode/map.md) | Cline (+ Roo contrasts) | Plan/Act, shadow-git checkpoints with 3-way restore, per-category auto-approve, browser tool, MCP marketplace; Focus Chain deprecated (historical only). |
| [p6](p6-zed-acp/map.md) | Zed + ACP | Three thread kinds (native, ACP external, terminal); ACP v1 contract incl. `session/request_permission` scoping; v1/v2 version skew and plan-panel rendering explicitly unverified. |

## UI/UX cross-product (u1–u10)

| # | Surface | Headline |
|---|---|---|
| [u1](u1-composer-input/map.md) | Composer & input | Four-outcome submit plane (send / queue / steer / interrupt+send) is the shared anatomy; 11 interaction flows incl. paste bursts, IME, held-key repeats. |
| [u2](u2-toolcall-rendering/map.md) | Tool-call rendering | Collapsed rows, grouped batches, diff evidence in approvals, live output, six render states (pending→unknown). |
| [u3](u3-text-rendering/map.md) | Text rendering | Tail-block commit gating vs whole-document re-parse; effort ≠ visibility for reasoning; reader-attributed scroll follow (24–48px) vs unconditional bottom-lock. |
| [u4](u4-todo-plan-ui/map.md) | Todo / plan / goal UI | **No product shows a completion %** and none verified user check-off/reorder of agent checklists. Plan review converges: blocking review → feedback → approve-to-build. |
| [u5](u5-conversation-steering/map.md) | Timeline & steering | Three-bucket steers (Codex), busy-Enter queue↔steer policy (DeepSeek), Esc-interrupt-only (archived OpenCode). Edit/fork points are turn-initial-only where verified. |
| [u6](u6-inspector-panels/map.md) | Inspector panels | Tabbed single-column vs docks vs free pane workspaces; concession-solver layout (DeepSeek) vs hard width cliffs; proposal-vs-git diff separation. |
| [u7](u7-keyboard-focus/map.md) | Keyboard & focus | Three shortcut anatomies (VS Code commands, TUI context machines, web arbitration). Audited gaps in our host/Code handlers: no context model, no approval keys, no ⌘P/palette chords yet. |
| [u8](u8-background-indicators/map.md) | Background indicators | Precedence rules (action-required > running; interrupt hint > background summary); no product labels work "hung" — stale phrasing must stay honest. |
| [u9](u9-states-onboarding/map.md) | States & onboarding | 25-row state catalog across products; scoped banner stacks and inert/blocked/ready composer postures vs our single-string global error. |
| [u10](u10-model-profile-switching/map.md) | Mode / model / profile | Composer-adjacent switchers win; mid-task switching rules vary (Codex refuses mode switch mid-turn; per-run frozen mode in ours). |

## Deeper pass, same three repos (d1–d3)

| # | Topic | Headline |
|---|---|---|
| [d1](d1-config-providers-deep/map.md) | Config & providers | Precedence/file formats, capability negotiation (tools, context windows), credential storage, per repo, cited. |
| [d2](d2-errors-observability-deep/map.md) | Errors & observability | Codex split stream/request retry budgets + droppable bounded log sink; DeepSeek durable `llm/retry` events, cancellation-wins; archived OpenCode unredacted debug dumps as cautionary case. |
| [d3](d3-testing-infrastructure-deep/map.md) | Testing infrastructure | Codex ~20,900 inline tests/nextest CI shards; DeepSeek 129-scenario recorded replay with three-way compare and 100%-per-file gate; OpenCode 4 test files total. Smallest useful harness for us specified (scripted fixtures, no live models). |

## Cross-cutting UI/UX lessons for desktop-tauri Code

1. **Steering is a first-class state, not a button.** Queue, steer, and interrupt+send are distinct outcomes of the same Enter keypress in mature products (`u1`, `u5`). Our single-slot `queuedPrompt` + side-by-side Queue/Stop is a starting point, not the destination.
2. **Checklists are agent-owned snapshots; plans are user-reviewable artifacts.** Never render a fake completion % (`u4`). If todos arrive, a collapsed read-only strip above the composer beats reviving `TaskPanel.tsx`.
3. **Reasoning visibility ≠ reasoning effort** (`u3`, `u10`). Separate controls; our transcript has no reasoning field yet — backend-gated.
4. **Layout must degrade by concession, not cliff** (`u6`). Percent-persisted inspector width and mount-all-panes identity (already partly true here) beat breakpoints that hide tools.
5. **Keyboard is a contract** (`u7`): approval keys, focus restoration after dialogs, Escape ladder, history recall. Audited gaps are listed concretely in `u7`'s transferable section.
6. **States are designed, not incidental** (`u8`, `u9`): precedence rules for indicators, scoped error banners instead of one global string, honest unknown/stale language.
7. **Evidence discipline held:** web claims tagged and dated; several set-one Tavily figures were corrected or downgraded by set two (Claude buffers/tools, OpenCode background features, Cursor indexing internals). Nothing here was run live or screenshotted — pixel-level UI claims rest on docs/source text.

## Boundaries held

Documentation only (`docs/second-agent-map/`); no product code, no `packages/chat-ui/**`, no website or GPUI edits; no live model/backend/OAuth flows; no billable requests. Shared-UI recommendations (chat-ui renderer) are marked website-first wherever they appear.

## Next step

With both sets complete (37 maps total), choose a component slice and write the behavior-level plan for our Code workspace traced end to end — the maps above are the evidence base, in the order: reference behavior → our current behavior → gap → plan.
