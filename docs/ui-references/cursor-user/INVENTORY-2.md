# Cursor / Grok Build UI Inventory — Batch 2 (screenshots 46–90)

Source manifest: `/tmp/opencode/shots.txt` lines 46–90. All paths below are
under `docs/ui-references/cursor-user/`. Every image in the range was viewed.

Conventions: "Left rail" = persistent navigation column. OS chrome (Linux top
bar, "Screenshot taken / View image" toasts at top-right in several frames) is
not app UI and is noted only where it obscures content. No approval/permission
dialog appears anywhere in this batch: edits and commands auto-apply and are
reported after the fact as inline activity rows.

Shared shell (nearly every frame): light theme; left rail ~260px with
sidebar/search icons, back/forward arrows, `New Chat`, `Automations`,
`Customize`, `Repositories` section (`nsnx` repo, `General chat` with relative
age `1m`→`18m`, `No Repo`), bottom `Getting Started 1/3` card with
`Connect GitHub` button, user chip `TN tipeze ndalama3` + gear. Center column
is a centered chat transcript (~760px measure) with a pill composer pinned at
the bottom: `+`, placeholder `Send follow-up`, `Auto` model dropdown, mic,
black round stop/send button, and a `This Computer` scope dropdown beneath it.
Top-right of the app: `IDE ↗`, `…`, pane/layout icon.

---

## Group A — Live implementation chat with Plan pane open (streaming edits)

Shared: left rail + center streaming transcript + right pane tabbed
`MT5 Forex Bot` with breadcrumb `nsnx › Plans › MT5 Forex Bot`, plan body
(CLI commands, `Safety defaults`, `Out of scope for v1`), and a `5 To-dos`
checklist with radio-style circles (first item spinner/active, rest empty)
and a `+ New` button. Activity rows in chat are muted grey verbs
(`Running`, `Editing`, `Edited`) with filename in lighter grey and green
`+N` / red `-N` deltas; expandable groups end in `›`/`⌄`. Inline code in prose
is grey-pill mono; file links are blue. Diff blocks are pale-green rounded
rectangles with `+` line markers, line numbers, and syntax colors
(purple strings/values, red/orange keywords). Composer stop button is a black
square-in-circle (shown while running).

### Screenshot_2026-12-07_23_08_31.png
- Screen: `General chat` tab; implementation streaming mid-`config/default.yaml`.
- Unique: status line `Running 2 tools` then `Editing` (second line clipped at
  viewport bottom); one OS screenshot toast over the right pane.

### Screenshot_2026-12-07_23_08_33.png
- Screen: same chat/plan, scrolled slightly.
- Unique: group completed — `Editing 2 files +48 ›` and live status
  `Planning next moves`; two stacked OS toasts top-right.

### Screenshot_2026-12-07_23_08_39.png
- Screen: same; right-pane header now shows `Auto` + truncated `Building…`.
- Unique: `.env.example +8` diff expanded (8 green lines, MT5 credential
  template); `Thought briefly` muted row; next batch `Editing 2 files` /
  `Editing __init__.py` in-progress (dimmed). Circle scroll-to-bottom button
  appears above composer.

### Screenshot_2026-12-07_23_08_44.png
- Screen: same; `default.yaml +40` diff expanded (dry_run, symbols, strategies).
- Unique: blue pill `↓ 1 New Message ×` floating top-center of transcript
  (user scrolled up while streaming); two OS toasts.

## Group B — Same chat, right pane closed → "On nsnx" launcher; transcript widens

Shared: right pane replaced by a sparse top-right launcher list headed
`On nsnx`: `Files`, `Changes`, `Terminal`, `Browser`, `Canvas`, `Side Chat`
(2xl? small icons, grey text). Center column recenters wider. `1 New Message`
pill persists in most frames while user reads history during streaming.

### Screenshot_2026-12-07_23_08_48.png
- Screen: chat full-width; `Edited 3 files +72` (models/__init__/README).
- Unique: `Editing README.md +63` dimmed in-progress at bottom.

### Screenshot_2026-12-07_23_08_54.png
- Screen: same, scrolled a touch further.
- Unique: `Editing README.md +63` then `Editing mt5_client.py` queued rows;
  `Edited README.md +63` above them.

### Screenshot_2026-12-07_23_08_57.png
- Screen: same.
- Unique: `Edited 2 files +63 ⌄` collapsed group, expanded child
  `Edited README.md +63`, then `Edit attempted` and `Thought briefly` muted
  status rows — failure/retry shown as plain grey text, no error styling.

### Screenshot_2026-12-07_23_09_00.png
- Screen: same; `Edited mt5_client.py +250`; narrative line
  "Scaffold and MT5 client are in place. Next: strategies, risk, and engine.";
  `Explored ›` collapsible row. No new-message pill (at bottom).

### Screenshot_2026-12-07_23_09_10.png
- Screen: same.
- Unique: two stacked in-progress rows `Editing __init__.py` /
  `Editing base.py` (dimmed verbs+nouns); mini page-position ticks visible at
  left edge of transcript.

### Screenshot_2026-12-07_23_09_13.png
- Screen: same.
- Unique: essentially identical to 23_09_10 with `↓ 1 New Message ×` pill
  reappearing and one OS toast; confirms pill appears on scroll-up during run.

## Group C — Same chat, right pane shows file: README preview / Files / code

Shared: right pane returns as tabbed document/code viewer with `+` new-tab,
expand/pop-out icons top-right, back/forward + breadcrumb row, `…`/search/
split icons. Left chat continues streaming (`Editing 5 files +74`,
`Editing registry.py`).

### Screenshot_2026-12-07_23_09_20.png
- Screen: right = `README.md` rendered Preview (`Preview`/`Source` segmented
  toggle, Preview active). Headings (`MT5 Multi-Strategy Forex Bot`, `Stack`,
  `Setup`, `Run`), grey code blocks with purple/orange shell syntax.
- Unique: markdown preview is typeset like a doc page, not raw source.

### Screenshot_2026-12-07_23_09_27.png
- Screen: right = `Files` home: search field `Files, Folders...`, rows
  `Browse Files`, `New File`, section `Recents`, row `README.md`.
- Unique: empty-state file browser; most of pane is blank white space.

### Screenshot_2026-12-07_23_09_31.png
- Screen: right back to `README.md` Preview (same as 23_09_20).
- Unique: chat now `Editing 5 files +74` / `Editing registry.py`.

## Group D — Chat only, to-do progress + test command running

Shared: full-width centered transcript; right launcher list (`On nsnx …`)
returns. Status narration alternates `Planning next moves`, `Thought Ns`
(with `⌄` on first), muted `Edit attempted`.

### Screenshot_2026-12-07_23_09_52.png
- Screen: `Completed 3 of 5 to-dos` summary row; `Edited 6 files +74`,
  `Edited 4 files +221`; GateGuard fact blocks for ema_crossover and
  risk/engine with grey mono pills and blue `models.py` link.

### Screenshot_2026-12-07_23_11_20.png
- Screen: later scroll; blue-centered divider `— New —` marks unseen segment.
- Unique: dense muted activity stack (`Thought 3s`, `Edited risk.py +161`,
  `Edit attempted`, `Thought 5s`, `Edited engine.py +192`, `Thought briefly`);
  `Edited 4 files +331`; live line `Running Create venv, install deps, run tests`.

### Screenshot_2026-12-07_23_11_24.png
- Screen: same run, scrolled.
- Unique: `Completed 4 of 5 to-dos`; per-file rows `Edited main.py +129`,
  `Edited test_strategies.py +88`, `Edited test_risk.py +114`; scroll-to-bottom
  button overlaps text mid-line.

### Screenshot_2026-12-07_23_11_35.png
- Screen: right = `pytest.ini` code tab, only 3 lines (`[pytest]`,
  `pythonpath`, `testpaths`) with blue selection highlight blocks.
- Unique: tiny config file leaves pane mostly empty; left chat shows
  `Ran Install deps and run unit tests`, `Edited pytest.ini +3`.

## Group E — Code tabs (pytest.ini / test_risk.py) + terminal card appears

Shared: right pane tab strip `pytest.ini` + `test_risk.py` + `+`; breadcrumb
`tests › test_risk.py`; traffic-light syntax (red `def`, purple strings,
blue types). Left chat tail unchanged (`Running Create venv…`).

### Screenshot_2026-12-07_23_11_42.png
- Unique: test_risk.py lines 1–46 with large blue selection blocks over
  imports/fixtures (selection highlight, not diff).

### Screenshot_2026-12-07_23_11_48.png
- Unique: test_risk.py scrolled to lines 58–104; above composer a pill
  `1 Terminal` + `↓` appears — terminal presence indicator.

### Screenshot_2026-12-07_23_11_56.png
- Unique: terminal pops open as a card directly above composer:
  header `1 Terminal`, collapse `—`, row `›_ Create venv, install deps, run tests 12s`.

### Screenshot_2026-12-07_23_12_03.png
- Screen: right tab switches to orange-tinted `∞ Grok Build (pyth…` terminal:
  banner `Agent is using this terminal. It's read-only.`, mono command
  `$ python3 -m venv .venv && … pytest -q`, blinking block cursor.
- Unique: explicit read-only agent-terminal state; left chat adds
  `Waiting up to 1m 43s for shell`, `Editing .gitignore`; left rail age `3m`.

## Group F — Subagent review chat ("Python review forex bot")

Shared: top shows two chat tabs (`General chat`, italic
`Python review forex bot` with spinner dot). User prompts are right-aligned
pale-grey rounded bubbles. Agent activity is a muted one-line-per-tool trace
(`Read risk.py L1-162`, `Ran …`, `Grep ped …`, `Thought 14s`). Composer is
disabled-looking: placeholder `Follow-ups aren't available for this subagent`,
greyed mic/send. Final answer uses numbered headings, `[CRITICAL]` bold tags,
blue file links (`src/risk.py`), grey mono pills.

### Screenshot_2026-12-07_23_14_47.png
- Screen: subagent start — same review prompt bubble duplicated twice (prompt
  + echo), attribution row `General chat` with filter icon under first bubble.
- Unique: `Thought briefly`, `I'll review…`, `Exploring 5 files, 3 searches,
  ran 2 commands`, `Running List tests and run lint/pytest`.

### Screenshot_2026-12-07_23_16_35.png
- Screen: full read/search/run trace, then second `— New —` divider and final
  answer begins: `1) Critical — fix now`, first finding (position sizing).
- Unique: trace rows dimmer than answer text — clear hierarchy.

### Screenshot_2026-12-07_23_16_38.png
- Screen: answer continued — 4 more `[CRITICAL]` items, then
  `2) High-value small fixes` bulleted list. One OS toast top-right.

### Screenshot_2026-12-07_23_16_39.png
- Screen: answer end — `3) Fine to ignore (for now)` bullets, bold
  `Verdict: Block …`, footer action icons (copy, fork/branch) + `Just now`.
- Unique: message-level actions only appear on the completed answer.

## Group G — Settings: Plan & Usage

### Screenshot_2026-12-07_23_17_01.png
- Screen/route: Settings shell. Left settings nav replaces chat rail:
  `← Back`, `Search Settings` field, items `General`, `Appearance`,
  `Plan & Usage` (selected, grey pill), `Agents`, `Cloud Agents ↗`, `Models`,
  `Voice`, `Source Control`, `Browser & Network`, `Code Intelligence`,
  `Beta`, `Docs ↗`. Getting Started/user footer retained.
- Main: heading `Plan & Usage`; two cards side by side: `Included Usage 52%`
  with blue progress bar + `Resets Jan 7, 2027`; `Premium` card "Cursor, Grok
  Bot, Grok, and X in one plan…" with outlined `Upgrade to Premium` button.
- Unique: settings content column starts at left-of-center, large empty right
  area; cards are flat pale-grey on white.

## Group H — Fix-up run hits usage limit; editor selection → chat/side-chat

Shared: left chat `General chat` + `Python review forex bot` tabs; right code
tabs `mt5_client.py`, `risk.py`. Activity rows now show red negatives
(`Edited risk.py +6 -5`, `Edited mt5_client.py +90 -13`). A white banner card
sits above the composer: `You've hit your usage limit` / `Premium gives you
more Agent usage, plus Grok Bot, Grok, and X.` with black pill button
`Upgrade to Premium`. Composer gains blue context chips `risk.py L127-130`
(file icon + line range) and the send button becomes a light up-arrow (idle).

### Screenshot_2026-12-07_23_53_40.png
- Unique: inline red/green diff in chat for risk.py sizing fix; right editor
  shows cursor at `return OrderRequest(` (line 129).

### Screenshot_2026-12-07_23_54_16.png
- Unique: near-duplicate of previous; editor cursor moved into the call,
  selection cleared. Diff/banner unchanged.

### Screenshot_2026-12-07_23_54_22.png
- Unique: code lines 141–147 selected (blue); floating mini-toolbar over the
  selection: `Add to Chat ⌘L` (dark kbd chip) | `Add to Side Chat`.
  Main composer now carries chip `risk.py L127-130`.

### Screenshot_2026-12-07_23_54_33.png
- Screen: right pane becomes a third tab `New Side Chat` (empty white pane)
  with its own composer holding chip `risk.py L141-147`; footer under it reads
  `Side Chat · General chat   This Computer`. Main chat keeps its chip+banner.
- Unique: side chat is a peer pane with independent composer/context.

### Screenshot_2026-12-07_23_54_50.png
- Unique: back to risk.py editor; selection popup still floating; main
  composer now stacks three chips (`L127-130`, `L141-147`, `L141-147`) —
  duplicate chips allowed, no dedupe.

## Group I — Customize: plugin detail + marketplace tabs

Shared: left rail with `Customize` selected. Main column (~740px, left-offset)
with pale-lavender banner card `Meet Grok Bot — AI teammates you can give real
work to`, `Get Grok Bot` outline pill + `×` dismiss. Below: search field
`Search Plugins, Skills, MCPs…`, black pill `Browse Marketplace`, filter pill
row (`All ⌄`, `Plugins`, `MCPs`, `Skills`, `Subagents`, `Rules`, `Commands`,
`Hooks`) + funnel icon at right. Lists are grouped cards: section label +
count, rows with small square icon tile, name, one-line grey description
(truncated with `…`), trailing `…` menu.

### Screenshot_2026-12-08_00_07_00.png
- Screen/route: `Customize › code-review` detail. Breadcrumb top-left.
  Header: box icon, `code-review` + grey `Imported` badge; right actions
  `Uninstall` (text), `Private ⌄`, `Try in Chat` (pills). Body: description,
  `Anthropic · 1.0.1` meta, `Commands 1`, single pale card row
  `code-review — Code review a pull request` with command glyph.
- Unique: detail-page pattern vs list; no banner/search here.

### Screenshot_2026-12-08_00_07_29.png
- Screen: Customize, `MCPs` pill selected (grey fill).
- Sections: `Needs Attention 2` — `context7` (amber dot, "Needs Authentication",
  blue `Sign In` link right), `telegram` (red dot, "Error - Show Output");
  `Connected 3` — `chrome-devtools`/`Origin`/`playwright` (green dots,
  "N tools enabled", Plugin/User badges); trailing `New MCP Server` add row.
- Unique: health-state grouping with colored presence dots.

### Screenshot_2026-12-08_00_07_33.png
- Screen: `Skills` selected. `User 78` group + `+ New` button; 5 visible rows
  (ask-matt, benchmark-model, canvas, captions-overlay, changelog-video),
  `Show 73 more ⌄`; `Plugins 303` group with 5 rows, `Show 298 more ⌄`.
- Unique: long-list truncation pattern with count-expansion links.

### Screenshot_2026-12-08_00_07_38.png
- Screen: `Subagents` selected. `User 1` (`gama`) + `+ New`; `Plugins 68`
  rows (a11y-architect, agent-evaluator, architect, build-error-resolver,
  chief-of-staff…), `Show 63 more ⌄`. Funnel-glyph icon tiles.

### Screenshot_2026-12-08_00_07_41.png
- Screen: `Rules` selected. Single `User 15` list, name-only rows
  (accessibility, agents, code-review, coding-style, design-quality,
  development-workflow, fastapi, git-workflow, hooks, patterns, performance,
  production-readiness, README, security, testing) each with `…`; list icon
  tiles; `+ New` top-right.

### Screenshot_2026-12-08_00_07_45.png
- Screen: `Commands` selected. `User 0` (empty group still labeled, `+ New`)
  and `Plugins 4`: cancel-ralph, code-review, help, ralph-loop — lightning-bolt
  tiles. Shows empty-user-group state without collapsing the section.

### Screenshot_2026-12-08_00_07_53.png
- Screen: `Hooks` selected. Groups by source (`Claude User 2`, `superpowers 1`,
  `ralph-loop 1`, `ecc 21`): rows `sessionStart`/`stop`/`preToolUse` + truncated
  shell command in grey. Footer row `Execution Log 105` + `Clear log` button
  (trash icon). Page scrolls (scrollbar visible).

## Group J — Turn complete: Files Changed card → Changes review pane

### Screenshot_2026-12-08_00_08_03.png
- Screen: back in main chat, turn finished. Trace ends `Ran Re-run tests and
  list project files`; message actions (thumb up/down, copy, fork) + `51m ago`.
- Key component: summary card `20 Files Changed` with `Review` link top-right;
  file rows with type icons and green `+N` right-aligned; `… Show 16 more`.
  Usage-limit banner + 3 composer chips persist below.

### Screenshot_2026-12-08_00_08_13.png
- Screen: right pane tab `Changes` (with `±` icon) — full-turn diff list:
  header `Last Agent Turn +1552 ⌄`, per-file headers (`config/default.yaml +40`
  … `New` label right, green), entire file body pale-green.
- Unique: diff review is a first-class pane, not just inline chat diffs.

### Screenshot_2026-12-08_00_08_24.png
- Screen: same Changes pane with scope dropdown open under `Last Agent Turn`:
  `Last Agent Turn +1552 ✓`, `Uncommitted`, `Staged`, `Unstaged`,
  `Commits ›` (submenu arrow). White rounded menu with shadow, green count.
- Unique: review scope = agent-turn vs git-state filtering in one menu.

### Screenshot_2026-12-08_00_08_47.png
- Screen: right pane back to `mt5_client.py` editor (breadcrumb `src ›
  mt5_client.py`); selection on `df = df.iloc[:-1]` lines with floating
  `Add to Chat ⌘L | Add to Side Chat` toolbar (same pattern as Group H).
- Unique: chat activity row `Edited risk.py +6 -5 ›` now collapsed/clickable;
  `20 Files Changed` card still visible above banner.

## Group K — New Agent start screen (empty state)

### Screenshot_2026-12-08_00_13_06.png
- Screen/route: fresh `New Agent` chat (left rail now lists `New Agent 1m`
  selected, `General chat 18m`, `Chat introduction 3mo`, `No Repo` above).
- Layout: huge empty upper area; bottom-third centered column:
  scope row `Start from scratch ⌄` + `This Computer ⌄`; large rounded composer
  with placeholder `Plan, Build, / for skills, @ for context`, `+` button,
  `Auto ⌄`, mic, black voice/record button; below it a mode chip
  `Plan New Idea ⇧Tab`; suggestion list rows with icons:
  `Deploy my prototype`, `Review my database`, `Start with a plan`,
  `Debug an issue` (bold label + grey description). Footer center:
  Claude→Grok import card `Import your Claude Code conversations — Sync your
  chats and continue them in Grok Build`.
- States/interactions: empty/ready (not streaming); hints teach `/` skills,
  `@` context, `⇧Tab` plan mode. Up-arrow/stop morphs by state elsewhere.

## Group L — Settings: Beta

### Screenshot_2026-12-08_00_13_24.png
- Screen/route: Settings (`Beta` selected in same nav as Group G). Heading
  `Beta`; one pale-grey card holding two setting rows:
  `Update Access` — "By default, get notifications for stable updates…"
  with `Default ⌄` select; `Agents Window Type` — "Try the beta Agents
  Window… Switching restarts Grok Build…" with `Default ⌄` select.
- Cues: label 13px dark, description 12px grey, selects are white pills with
  grey border at card right edge.

### Screenshot_2026-12-08_00_13_27.png
- Screen: same Beta page with the `Update Access` dropdown open: white menu,
  `Default ✓` (grey highlighted/active row) and `Nightly` below, overlapping
  the second setting row. Checkmark on current value; otherwise identical.

---

## Batch patterns

### Recurring layout system
- Three-pane shell: fixed left rail (nav + repo/chat tree + onboarding card +
  user) · center chat column (tab strip on top, transcript, pinned pill
  composer) · right pane (tabbed: Plan / Files / Changes / Terminal /
  markdown preview / code editor / Side Chat), closable to a minimal
  `On nsnx` launcher list (Files, Changes, Terminal, Browser, Canvas,
  Side Chat) which lets the chat column widen/recenter.
- Chat tabs live in the center column header (`General chat`, subagent name in
  italic with activity dot); rightpane keeps its own independent tab strip.
- Settings and Customize reuse the same left rail but swap its contents
  (settings nav / Customize selected) and use a left-offset single column with
  generous white space — no centered measure for settings cards.

### Color palette (light theme, visually sampled)
- Background: warm paper white (`#FBFBF9`-ish); left rail and cards a step
  greyer (`#F4F4F2` / `#F7F7F5`); hairline borders `#E6E6E1`.
- Text: near-black `#1A1A18` primary; activity/meta grey `#8A8A85`; faint
  in-progress rows lighter still.
- Accents: additions green text (`+48`) on pale green diff fill (`#E3F6E8`);
  deletions red on pink fill (`#FBE3E8`); links/selection/progress blue
  (`#2F5BFF`-ish selection `#B9D2F5`); syntax purple strings, red keywords;
  health dots green/amber/red; primary buttons solid black with white text
  (only `Upgrade to Premium`, `Browse Marketplace`, stop button break the
  otherwise outline-button system). Grok Bot banner is pale lavender-blue.
- Typography: sans UI text ~13px, headings 17–20px semibold; mono for code,
  file paths, commands (grey pill chips inline in prose, blue when linked);
  12px grey descriptions under row titles. Radii: composer/panes ~12–16px,
  cards ~10px, pills fully rounded. Spacing is airy: transcript rows breathe
  (~10–14px gaps), lists are single dense cards with hairline row separators.

### Component inventory
Left rail nav + repo tree with relative ages; Getting Started card; user chip;
chat tabs; transcript rows (user bubbles right-aligned grey; assistant prose;
muted activity rows `Edited/Editing/Ran/Explored/Thought Ns/Edit attempted`
with `+N/-N` and `›/⌄` disclosure); inline green/red diff blocks; `1/2 New
Messages` pill + scroll-to-bottom circle button; `— New —` divider;
`Completed N of 5 to-dos` + Plan pane checklist; composer (attach `+`, context
chips `file.py Lx-y`, `Auto` dropdown, mic, send/stop morph button,
`This Computer` scope); terminal pill/card + read-only agent terminal tab;
code editor tabs/breadcrumbs/selection popup (`Add to Chat ⌘L`, `Add to Side
Chat`); markdown Preview/Source toggle; Files home (search, Browse/New,
Recents); `20 Files Changed` Review card; Changes pane with scope menu
(Last Agent Turn/Uncommitted/Staged/Unstaged/Commits); usage-limit banner;
Plan & Usage cards with progress bar; Beta setting rows+selects; Customize
banner, search, filter pills, grouped lists with icon tiles, status dots,
`Show N more`, `…` row menus, `+ New`; New Agent suggestion rows and
import-conversation footer card.

### The 5 UX details a reimplementation must match
1. **Live activity narration in-place.** Streaming work appears as quiet grey
   rows inside the transcript (`Editing x.py`, `Thought briefly`,
   `Edit attempted`, `Ran …`) with green `+N`/red `-N` deltas and expandable
   inline diffs — progress without leaving chat, and failures stay un-alarmed.
2. **Scroll-away awareness.** While streaming, scrolling up raises a blue
   `↓ N New Message(s) ×` pill and a circular bottom-jump button; a `— New —`
   divider later marks the segment you missed.
3. **Composer as context tray.** Selected editor lines become removable blue
   chips (`risk.py L141-147`) via `Add to Chat ⌘L` / `Add to Side Chat`
   floating toolbar; the send button morphs stop (black square) → up-arrow,
   and subagent composers disable with explanatory placeholder text.
4. **Right pane is a tabbed workbench, not a preview.** Plan, Files, Changes
   (agent-turn vs git scopes, `+1552`), agent read-only terminal, rendered
   README, and code are peer tabs; closing it collapses to the `On nsnx`
   launcher and the chat recenters. A `20 Files Changed → Review` card bridges
   chat to the Changes pane at turn end.
5. **Limits and health are inline, not modal.** Usage exhaustion is a soft
   banner card above the composer with one black `Upgrade to Premium` pill;
   MCP health uses grouped `Needs Attention`/`Connected` sections with
   colored dots and text actions (`Sign In`, `Error - Show Output`).
