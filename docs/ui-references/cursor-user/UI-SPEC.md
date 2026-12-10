# Cursor/Grok Build UI spec — synthesized from all 179 screenshots + Tavily (2026-12-09)

Sources: `INVENTORY-1..4.md` (every screenshot in this folder read and
grouped), Tavily research (agent UI patterns, canvas deep-dives, diff
review UX), and coordinator reads. This file is the single target spec;
agents link here instead of re-deriving it.

## Layout system (non-negotiable frame)

- **Three-region shell**: fixed left sidebar (~260px) · centred chat
  column (~740px measure, top-anchored) · optional tabbed right pane.
  The right pane is *opened from chat* (`On <repo>` rail: Files, Changes,
  Terminal, Browser, Canvas, Side Chat) or by clicking a card/row — never
  permanent chrome at home. Open = tabbed surface with constant header
  (`+` new-tab picker, expand, split icons) and a per-tab sub-toolbar.
  Closing it restores the single centred column + `On <repo>` rail.
- **Sidebar anatomy (constant)**: icon row (toggle/search/back/forward),
  primary nav (`New Chat`, `Automations`, `Customize`, selected = grey
  pill), `Repositories` section (repo → chats, right-aligned relative
  ages), bottom stack (dismissible promo/onboarding card, account row
  with initial avatar + gear). Settings swaps rail contents (settings nav
  + back + search), keeps the same bottom stack.
- **Composer is a bottom-centred pill, always.** Mode chip inside it left
  (`Plan ×`), model (`Auto ▾`) + mic + circular morphing action button at
  right (idle grey → orange ↑ when typed → stop square while streaming).
  Run-target row (`This Computer ▾`) sits *under* the pill. Context chips
  (`file.py Lx-y`) dock above/inside the pill. Home composer sits at
  ~55–65% height; thread composer is pinned to the column bottom.
- **Settings/Customize/Marketplace**: left-offset single column (~680–720px),
  sticky search header, scrolling card list. Every settings group is ONE
  rounded card (label + grey description left, control pinned right);
  toggles/dropdowns/steppers/sliders commit instantly — never a Save button.
  Customize rows are single dense cards with hairline separators.
- **Split panes recur**: any chat surface can Split Right/Down recursively;
  each split is a complete chat with its own composer.

## Palette (light theme, sampled from screenshots)

- Surfaces: page `#ffffff`; sidebar `#f7f7f5`-ish; cards/list fills
  `#f5f5f3`; code blocks `#f1f1ef`; user pills `#efefed`; active tab pill
  `#ececea`; hairlines `#e6e6e3` everywhere; shadows only on floating
  menus/composer/lightbox.
- Text: near-black `#141412` primary; `#6f6f6a` secondary; `#8a8a85`
  activity/meta; lighter grey for past-tense activity.
- Accents — strictly three: **blue** `#2f5bff` (toggle-on, links, focus,
  selected-model dot, Annotate/selection outlines); **black** pill buttons
  (primary CTA of a surface: Open Canvas, Browse Marketplace, Upgrade,
  stop); **orange** `#c2570b` text on `#fbeadd` chip reserved for Plan
  mode + Build action. Green/red ONLY for diffs. Mode chips colour-coded:
  Plan orange, Debug pink/red, Ask green, Multitask purple; `/canvas`
  orange text.
- Diffs: additions pale mint `#dcf7e3` row tint + green `+N`; deletions
  pale pink `#fbe3e8` + red `−N`; whole-new-file = mint wash + green
  gutter stripe.
- Editor syntax (light): white bg, grey line numbers + current-line band;
  comments italic slate; keywords pink/magenta italic; types/selectors
  blue; strings purple-pink; numbers red-orange; `var(--…)`/hex red-pink
  with swatches. Full selection = pale blue wash *over* the colours.
- Typography: sans UI ~13px; headings 17–20px semibold (same black);
  mono for code/paths/commands; inline code in prose = grey pill chips
  (blue when linked). Radii: composer/panes 12–16px, cards ~10px, pills
  fully rounded. Airy: 10–14px transcript gaps.

## Transcript grammar

- User: buttonless grey pills, right-aligned. (Our counter-example shot
  #1 has in-bubble Copy/Edit buttons — Grok does not.)
- Assistant: plain prose (no bubble). Above it, two-tone meta line
  `Thought 2s` / `Thought briefly` (verb grey, duration lighter).
- Activity narration instead of spinners: muted one-liners in flow —
  `Exploring 1 search, ran 1 command`, `Edited 6 files +74`,
  `Running pytest…`, `Planning next moves`, `Completed 3 of 5 to-dos`.
  Past-tense = lighter grey. Inline `+green/−red` counts live *in* the
  activity line.
- Tool calls are named, collapsible cards (verb + target + stat); six
  states need distinct looks: queued, running, done, failed, cancelled,
  waiting-approval. Success collapsed by default; failures open with
  error/input/logs visible.
- Structured results attach as cards *inside* the transcript: Files
  Changed (→ Review), canvas/browser attachment cards (thumbnail +
  black pill CTA), annotation cards (element thumbnail + numbered
  marker). Feedback row (👍👎 copy fork + timestamp) only under the
  final answer of a turn.
- `— New —` divider + `N New Messages` pill (scrolls away; click →
  bottom). Todo progress mirrors in chat line, plan header, checklist.
- Limits/health inline, never blocking dialogs: usage banner in-flow,
  status dots (green/amber/red) on MCP rows, `Resume` pill after a
  quota cut-off.

## Right-pane surfaces

- **Changes**: quantitative everywhere — header `Last Agent Turn +1556 −77`
  (scope menu: Last Agent Turn / Uncommitted / Staged / Unstaged /
  Commits), per-file rows with typed badges (JS orange, TS blue, `#` pink,
  tsx teal), `+N −M` counts, `New` labels, revert arrows, checkboxes for
  batch select; per-file cards open the diff (mint/pink wash). Hunk-level
  accept/reject inside the diff; undo after apply.
- **Canvas**: agent-generated *live React artifacts* (dashboards, reports,
  mini-tools), not screenshots. Created via chat card (`Created X — a
  canvas is a live React panel…`) with thumbnail + black `Open Canvas`
  pill; renders beside chat as a tab; persists in the workspace canvas
  list; reopenable/editable. First-party components: tables (sort/filter),
  charts (line/bar/scatter/pie), diagrams, boxes/cards, diffs, todos.
  Empty state = icon + one-liner + CTA (same reused pattern).
- **Browser**: full Annotate mode — pale-blue banner ("Click or drag to
  select"), blue pane outline, element selector tags (`div#rso`,
  `div.KYaZsb`), floating "Describe the change" pill; annotations become
  numbered chat cards with thumbnails; agent asks rather than guessing.
  Responsive mode (device size, Fit), X-ray outlines, rulers, DevTools.
  `···` menu: Capture Screenshot, Hard Reload, Clear Cookies…
- **Terminal**: agent-owned terminal declares itself — banner "Agent is
  using this terminal. It's read-only." Light monospace surface.
- **Editor**: syntax palette above; selection floats the `Add to Chat ⌘L`
  / `Add to Side Chat` pill; current-line band; dirty dot.
- **Plan**: document pane (full right-pane width) with stack tables,
  architecture diagram + zoom lightbox, code blocks, to-do checklist;
  mirrored by `Review Plan` card pinned at chat foot; Build split-menu
  (Build Locally / Build in Parallel) with `Building…` + `N/5` progress.

## Gaps vs our app (2026-12-09) → wave assignments

| # | Gap | Slice |
|---|-----|-------|
| G1 | Agent mode still has an env-key direct-provider path; user decision: Render backend is the only model provider | W1 Rust backend-only |
| G2 | No syntax highlighting in editor live view, chat code/diffs (plain text) | W2 panes highlight (highlight.js is already a dependency) |
| G3 | Tool-call/activity rendering partial; no six-state card system, no usage banner + Resume | W3 chat rendering |
| G4 | Changes pane lacks quantitative header, typed badges, New/revert/checkbox chrome, scope totals | W4 changes quantitative |
| G5 | Canvas is source-view only, never executed | W5 canvas execution |
| G6 | Browser annotate uses screenshot points, no real element identity (`agent_browser_pick` unused) | W6 annotate pick |

Standing rules for every slice: link this spec (never copy it); wire to
real host behavior, never fabricate a producer; `node --test` beside TS,
`cargo test` beside Rust; file-size budgets; no git add/commit (coordinator
integrates); report implemented vs unverified honestly.
