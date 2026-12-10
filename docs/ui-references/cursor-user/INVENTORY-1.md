# Cursor / Grok Build UI — Screenshot Inventory 1 (shots 1–45)

Source list: `/tmp/opencode/shots.txt` lines 1–45. Every image below was opened
and viewed. Paths are relative to `docs/ui-references/cursor-user/`.

Notes on reading these shots:

- All Grok Build shots are the **light theme**, wide (~1920px) desktop window
  with the OS window chrome and top system bar visible. The OS bar, and the
  dark “Screenshot taken / View image” toast that appears in shots 28, 29, 36,
  37-crop, 39, 44, 45, are **not part of the app** and are ignored below except
  where flagged.
- Shot 1 is **not Grok Build** — it is the existing Redchats Code screen, the
  thing being replaced / used as a counter-reference. It is inventoried first.
- Near-duplicates are grouped. Within a group the shared layout is described
  once, then each filename gets its own heading with its delta.

---

## Group A — Redchats Code reference (pre-existing app, not Grok Build)

Shared layout: native title bar “Redchats”, menu row `File Edit View Help`,
mode tabs `Chat and Work | Code` (Code selected, grey pill). Left task rail
(~250px, very pale blue-grey `#f4f7fa`-ish) under segmented `Tasks | Inspector`
(tabs as small outlined pills, Tasks blue-outlined selected). Main pane:
transcript area with a `Prompts / Expand all / ctrl+o expands the transcript`
toolbar row. User bubbles are pale blue-grey rounded rectangles (~10px radius)
right-aligned in a narrow column, each with two small white pill buttons
inside: `Copy plain`, `Edit and resend`. Assistant text is left-aligned dark
navy/black serif-free text, ~16px, generous line-height, no bubble.

### Screenshot_2026-12-07_21_58_31.png

- **Screen:** Redchats Code mode, command palette open over the Tasks view.
- **Layout regions:** top menu + mode tabs; account row; palette input +
  wrapping shortcut-chip cloud; `Keyboard shortcuts` button; left Tasks rail
  (`New task` solid blue button, filter input, `Filter and sort`, CURRENT TASK
  card, “Waiting on you” empty note, `Collapse task rail to icons` at bottom);
  main transcript (right 75%).
- **Key components/controls:** `Switch account` button + orange warning text
  “Switch blocked: account switching is not wired here.”; `Command palette
  (Ctrl+Shift+P)` button; search field “Type a command…”; ~20 shortcut chips
  (`Close Window globalCtrl+W`, `Quit globalCtrl+Q`, `Toggle Sidebar
  globalCtrl+Shift+S`, `Find globalCtrl+F`, `Zoom In globalCtrl+=` highlighted
  with blue outline = keyboard focus, `Zoom Out`, `Actual Size Ctrl+0`,
  `Toggle Full Screen globalF11`, `Pane 1..6 listCtrl+1..6`, `Quick Open
  codeCtrl+P`, `Command Palette codeCtrl+Shift+P`, `Cycle Model codeCtrl+/`,
  `Cycle Mode (Ask → Plan → Build) composerShift+Tab`, `Steer Current Run
  composerCtrl+Enter`, `Prompt History Search composerCtrl+R`,
  `Expand/Collapse All Transcript codeCtrl+O`); hint line “↑/↓ move · Enter
  runs · Esc closes”.
- **Visible states:** palette open, one chip keyboard-focused; task list shows
  one task “hello — Done · 0s” with green dot, star/pencil/archive/trash icon
  row; “Waiting on you” empty state with explanatory grey text. Transcript:
  completed turns, no streaming.
- **Typography/color/spacing cues:** blue primary (`New task`, focus outline
  ~#2f6bff on white); body text near-black on white; muted grey secondary;
  chips are white pills with hairline border and grey shortcut suffix run
  directly against the label (no gap control). Dense, small (~12–13px) UI type
  in the palette/rail vs larger transcript type.
- **Interactions implied:** ↑/↓ navigate chips, Enter run, Esc close; click
  chip to run; expand/collapse transcript; edit-and-resend a past prompt;
  filter/sort tasks; star/rename/archive/delete task.
- **Unique vs Grok shots:** this is the only shot with a blue primary colour,
  in-bubble action buttons on user messages, a shortcut-chip palette, and the
  `Chat and Work / Code` segmented tab. Grok Build (below) uses none of these.

---

## Group B — Grok Build home / New Chat (empty composer)

Shared layout (shots 2–4, 16–18): three regions.

1. **Left sidebar** (~260px, off-white `#f7f7f5` vs white main): top icon row
   (sidebar-toggle, search magnifier; back/forward arrows right-aligned,
   often disabled grey). Nav items with small line icons: `New Chat` (selected
   = light grey pill `#e9e9e7`, dark text), `Automations`, `Customize`.
   Section header `Repositories` with tiny filter + new-folder icons at right.
   Repo row `No Repo` (house icon) in the empty state. Bottom: dismissible
   announcement card “Cursor is now Grok Build” with GROK BUILD logo tile,
   copy “All your existing sessions, agents, and models are still here.” and a
   solid black pill button `See our latest updates`; below it the account row
   (orange `TN` initial avatar, name `tipeze ndalama1`, gear icon right).
2. **Main canvas:** almost entirely empty white space in the upper 2/3. The
   composer block sits low-centre (~55–65% down, ~600px wide column).
3. **Composer:** two small selectors above the box — `Start from scratch ▾`
   and `🖥 This Computer ▾` — then a large white rounded-rectangle input
   (~16–20px radius, hairline border `#e3e3e0`, faint shadow) with placeholder,
   a `+` circle button bottom-left inside, and bottom-right controls:
   model selector, microphone icon, solid black circular send button with a
   white waveform/“dictate-send” glyph. Top-right of the window: `IDE ↗`,
   `…`, and a split-view icon, all small muted text/icons.

Typography shared: system sans, ~13px sidebar/menu text, ~14px composer text,
muted grey (`#71716c`-ish) for placeholders/secondary, near-black primary.
Spacing is airy: the composer is the only dense element; everything else is
whitespace. Hairlines, not shadows, separate most regions.

### Screenshot_2026-12-07_22_54_36.png

- **Screen/route:** Grok Build home, New Chat empty state, `No Repo`.
- **Below-composer suggestions:** mode chip `Plan New Idea ⇧Tab`, then four
  one-click starter rows separated by hairlines, each icon + bold label +
  grey description: `Build from a design` / “Turn a frame into working UI in
  this repo”; `Deploy my prototype` / “Put it on a live link anyone can open”;
  `Start with a plan` / “Align on implementation before writing code”;
  `Debug an issue` / “Find root causes and fix tricky bugs”.
- **Bottom centre:** import banner — Claude-sparkle icon `···` Grok-cube icon,
  “Import your Claude Code conversations / Sync your chats and continue them
  in Grok Build”.
- **State:** empty/idle, composer focused (caret in placeholder).
- **Unique:** only home shot showing the four starter rows, the `Plan New
  Idea` chip, and the Claude-import banner. Later home shots (16–18) are in
  the out-of-usage state and lose all of this.

### Screenshot_2026-12-07_22_54_45.png

- **Screen:** same home, with the composer **slash/attach menu open** under
  the input (triggered from the `+` button or typing `/`).
- **Menu:** white rounded card with search field “Search skills, context,
  chats…”, then rows with coloured glyph icons + bold name + grey description:
  `Plan` (orange sliders icon) “Generate an implementation plan”; `Debug`
  (red bug-x) “Pinpoint the root cause of an issue”; `Multitask` (purple
  orbit) “Orchestrate multiple subagents in parallel”; `Ask` (green chat)
  “Answer questions without making edits”; hairline divider; `Attach`
  (paperclip); `MCP` with a right chevron `>` (submenu implied).
- **State:** menu open, nothing selected/highlighted visibly; composer text
  cleared to placeholder.
- **Interactions implied:** type to filter the menu; ↑/↓ + Enter; `MCP` opens
  a chained submenu; Plan/Debug/Multitask/Ask insert a mode/skill chip into
  the composer (see shot 31).
- **Unique:** the only shot of this `/` menu. Note the placeholder text in the
  (closed) composer of shots 2–4: “Plan, Build, / for skills, @ for context”.

### Screenshot_2026-12-07_22_54_54.png

- **Screen:** same home, **model picker open**, anchored to the bottom-right
  of the composer and opening *downward* (overlapping the starter rows and
  import banner).
- **Menu:** search field “Search models”; list, each row = model name (dark)
  + effort suffix (grey): `GPT-5.5 Medium`, `Claude Fable 5.2 High`,
  `GPT-6.2 Astra High`, `Claude Fable 5 High`, `Grok 4.5 High Fast`,
  `GPT-5.6 Terra Medium`, `Claude Sonnet 5.5 High`, `Muse Wonder High`,
  `Claude Sonnet 5 High`; selected row `auto/best-free` in a grey pill with a
  check/chevron at right; footer row `More Models` (muted).
- **Composer delta:** model button now shows `auto/best-free ▾` on a light
  grey pill background (open state); a blue dot precedes it in closed shots.
- **Unique:** only model-picker shot in this range; shows effort levels are
  part of the model identity in the picker.

### Screenshot_2026-12-07_22_58_16.png

- **Screen:** home again, now in **out-of-usage / subscription-blocked state**.
- **Deltas vs shot 2:** composer placeholder is “You're out of usage”;
  starter rows, `Plan New Idea` chip and import banner are gone; model button
  reads just `Auto ▾`, send button is a disabled-looking grey waveform circle,
  mic greyed. Directly under the composer, a bordered card: title “Cursor
  Subscription Required”, body “Agent and Edit rely on custom models that
  require a paid subscription. Please upgrade to a paid subscription or
  disable API keys.”, and a solid black pill button bottom-right
  `Upgrade to Premium`.
- **Floating tooltip** above `Start from scratch`: small white card “Select
  Workspace  Ctrl+. / Start from scratch” — a keyboard-hint tooltip for the
  workspace selector.
- **State:** blocked/error (paywall), not loading.
- **Unique:** only shot with the subscription-required card and the
  `Ctrl+.` workspace tooltip.

### Screenshot_2026-12-07_22_58_23.png

- **Screen:** same blocked home, with the **`This Computer` run-target menu
  open** over the composer.
- **Menu:** small white card, header label `Run on` (grey), rows `This
  Computer` (laptop icon, checkmark at right = selected) and `Remote Machine`
  (monitor icon, right chevron = submenu).
- **Unique vs 16:** shows run-target is a two-option menu with a chained
  submenu for Remote; everything else identical to shot 16.

### Screenshot_2026-12-07_22_59_45.png

- **Screen:** same blocked home, with a **cascading workspace-picker open**
  from the sidebar’s Repositories `+`/new-folder icon.
- **Menus (two chained cards):** left card — search “Search repos, cloud
  environments…”, section `Workspaces`, rows `This Computer >` (highlighted
  grey = hovered/selected), `Remote`, divider, `Use Existing... >`,
  `New Folder`. Right card (submenu for This Computer) — search “Search This
  Computer…”, muted empty-state row “No projects”, divider, `Open Folder`.
- **Sidebar delta:** account row at bottom now shows a red circular `R`
  avatar + “Redson Ngwira” (account switched between shots 17 and 18;
  shots 2–17 show `TN / tipeze ndalama1`). Announcement card still present.
- **Interactions implied:** hover drives the second-level menu; search filters
  repos/environments; `Open Folder` is the escape hatch when no projects exist.
- **Unique:** only shot of the workspace/repo picker and the only one with
  this account identity.

---

## Group C — Customize: Plugins / MCPs / Skills / Subagents / Rules

Shared layout (shots 5–11): left sidebar as in Group B but with `Customize`
selected (grey pill). Main content is a centred column (~720px) starting
lower than in Settings:

- **Promo banner:** pale lavender-blue rounded card — black circular bot icon,
  bold “Meet Grok Bot”, grey sub “AI teammates you can give real work to”,
  right side outline pill button `Get Grok Bot` + `×` dismiss.
- **Search row:** long pill search input “Search Plugins, Skills, MCPs…” +
  solid black pill button `Browse Marketplace`.
- **Tab row:** account selector pill `tipeze ndalama1 ▾`, divider, then pill
  tabs `Plugins | MCPs | Skills | Subagents | Rules | Commands | Hooks`
  (selected tab = grey filled pill, others white/hairline), filter icon at far
  right.
- **List card:** full-width rounded card (`#f6f6f4` fill) of rows separated by
  hairlines; each row = small rounded-square icon tile left, bold title,
  grey subtitle/description (truncated with `…`), optional right-side meta.

### Screenshot_2026-12-07_22_55_08.png

- **Screen:** Customize → **Plugins** tab. Header row above list: “Installed
  8” left, `Edit` text button + `+ Add` outline pill right.
- **Rows:** `code-review` (Anthropic), `context7` (Upstash), `ecc` (Affaan
  Mustafa), `playwright` (Microsoft), `ralph-loop` (Anthropic), `Superpowers`
  (Jesse Vincent), `telegram` (“Telegram channel for Claude Code — messaging
  bridge with built-in access control. Manage pairing, allowlists, and policy
  v…”), `typescript-lsp` (no subtitle). Icon = grey cube-in-tile for all.
- **Unique:** only Plugins-tab shot; establishes tile+title+vendor row pattern.

### Screenshot_2026-12-07_22_55_13.png

- **Screen:** Customize → **MCPs** tab. List split into two sections:
  `Needs Attention 2` then `Connected 3`, then a `+ New MCP Server / Add a
  Custom MCP Server` row card.
- **Rows:** Needs Attention — `context7` [Plugin pill] “Needs Authentication”
  with amber dot, blue `Sign In` link right; `telegram` [Plugin] “Error -
  Show Output” with red dot. Connected — `chrome-devtools` [Plugin] green dot
  “33 tools enabled”; `Origin` [User pill, black logo tile] green dot
  “Connecting…” (in-progress state); `playwright` [Plugin] green dot
  “25 tools enabled”.
- **State cues worth copying:** status is a small coloured dot at the icon’s
  lower-left + muted status text; counts (“33 tools enabled”) are the subtitle.
- **Unique:** only shot showing MCP health states (auth/error/connecting/
  connected) and the per-server `Plugin`/`User` provenance pill.

### Screenshot_2026-12-07_22_55_18.png

- **Screen:** Customize → **Skills** tab. Extra info banner under the tabs:
  pale lavender card “Use your skills with Cloud Agents / Sync your local
  skills to use them with Cloud Agents. Any changes will update automatically.”
  with outline `Sync` pill + `×`. List header “User 78” + `+ New` pill right.
- **Rows (scrollable, ~12 visible):** lightning-bolt tile icon, bold skill
  name, one-line truncated description, `…` overflow menu at right per row:
  `ask-matt`, `benchmark-model`, `canvas`, `captions-overlay`, `changelog-video`,
  `claude-handoff`, `code-review`, `codebase-design`, `cut-the-curve`,
  `debug-model`, `diagnosing-bugs`, `domain-modeling`, …
- **Unique:** only Skills shot; shows the long-list pattern (count header,
  per-row `…`, truncated descriptions) and the Cloud-Agents sync banner.

### Screenshot_2026-12-07_22_55_24.png

- **Screen:** Customize → **Subagents** tab, **empty state**.
- **Body:** centred bordered card: bold title “Delegate Work to Subagents”,
  grey explanation “Subagents are specialized assistants that run in their own
  context window so Agent can parallelize and stay focused.”, two buttons:
  grey filled `+ New` and outline `Documentation`.
- **Unique:** only empty-state Customize tab; template for “no items yet”
  (centred title + one-sentence rationale + create/docs actions).

### Screenshot_2026-12-07_22_55_39.png

- **Screen:** Customize → Subagents with **one user subagent, and a split
  editor/preview pane opened on the right**.
- **Left list:** header “User 1” + `+ New`; single row: funnel icon tile,
  `gama`, grey “Describe when Agent should delegate to this subagent.”, `…`.
- **Right pane (new region):** tab bar with `Browser` (globe icon) and active
  tab `gama.md` (markdown icon) + `+`; breadcrumb `home > vincent > .cursor >
  agents > gama.md`; segmented `Preview | Source` (Preview selected, grey);
  `…`, search, and side-panel icons. Body: `Properties` section — rows
  `name` → `gama`, `description` → “Describe when Agent should delegate to
  this subagent.”, `+ Add property` — then the rendered body line “You are a
  specialized subagent. Describe its role and how it should respond.”
- **Interactions implied:** clicking a list row opens its file in the right
  pane (Preview/Source toggle = rendered markdown vs raw); properties are
  editable frontmatter-style fields.
- **Unique:** first appearance of the right-hand document pane and of
  frontmatter `Properties` — both recur in Group F (plan documents).

### Screenshot_2026-12-07_22_55_47.png

- **Screen:** Customize → **Rules** tab, right document pane still showing
  `gama.md` unchanged (stale selection retained across tab switch).
- **Left list:** header “User 15” + `+ New`; rows are plain names, list-icon
  tile, `…` right: `accessibility`, `agents`, `code-review`, `coding-style`,
  `design-quality`, `development-workflow`, `fastapi`, `git-workflow`, `hooks`,
  `patterns`, `performance`, `production-readiness`, `README`, `security`,
  `testing` (15 rows, no descriptions).
- **Unique:** only Rules shot; rows are name-only (no subtitle), unlike
  Plugins/Skills.

### Screenshot_2026-12-07_22_56_07.png

- **Screen:** identical left side to shot 10 (Rules list), but the right pane
  has switched to a **Browser tab running Google Search for “hi”**.
- **Right pane delta:** tab bar now `Google Search` (active) + `gama.md` +
  `+`; nav row back/forward/refresh; address bar
  `google.com/search?q=hi&…` with `Annotate` link and two small icons right.
  Page content: Google search UI (query pill “hi”, Chichewa-localised tabs
  `Zithunzi Kanema Short videos Web Mabuku Zachuma Tools`, “Lowani” button),
  image results for “Hi”, a yellow language prompt card (“Looking for results
  in English?”), “People also ask” accordion rows, Cambridge Dictionary
  result.
- **Why it matters:** proves the right pane is a generic tabbed surface
  (Browser / file / plan / terminal / changes / canvas) — the same chrome
  hosts a live web page. The Google content itself is user content, not app UI.
- **Unique:** only shot with a loaded web page in the Browser pane.

---

## Group D — Settings (full-page)

Shared layout (shots 12–15): **different left rail** — `← Back` pill button at
top, pill search “Search Settings”, then a settings nav list with line icons:
`General`, `Appearance`, `Plan & Usage`, `Agents`, `Cloud Agents ↗`, `Models`,
`Voice`, `Source Control`, `Browser & Network`, `Code Intelligence`, `Beta`,
`Docs ↗` (selected = grey pill). Bottom of rail: onboarding card “Getting
Started 1/3 ◌” + grey button `Connect GitHub` (GitHub glyph), then account row
(`TN tipeze ndalama1` + gear). Main column (~680px, left-of-centre) starts
with a ~17px page title, grey subtitle, then section labels in small grey
caps-ish text and grouped setting cards (`#f6f6f5` fill, ~12px radius, rows
separated by hairlines). Each row: bold label (13–14px), grey description
(12–13px) beneath, control right-aligned. Controls seen across the group:
dropdown pills (`System ▾`, `Default ▾`, `Low ▾`, `GitHub ▾`), blue toggle
switches (on = saturated blue `#2f5bff`-ish, knob right; off = grey),
sliders (black/grey knob on light track with end labels), and `− value +`
steppers in outlined pills.

### Screenshot_2026-12-07_22_57_34.png

- **Screen:** Settings → **Models**. Title “Models”, subtitle “Choose which
  models appear in the model picker”.
- **Sections:** `Task Models` card — row “Explore Subagent Model (?)” /
  “Choose a model or use the cost- and availability-aware default” with
  `Default ▾`. `Projects` card — “Coordinator effort” / “A new Project's
  coordinator starts at this effort. You can change it in the chat's model
  picker.” with `Low ▾`. Then a model-enable card: search pill “Add or search
  model” + refresh icon; one row per model with a blue ON toggle at right:
  `Grok 4.7, Grok 4.6, Composer 2.5, Claude Opus 5.5, Claude Opus 5, Claude
  Opus 4.8, Gemini 4 Neon, GPT-6.2 Sol, GPT-5.6 Sol, GPT-5.5, Claude Fable
  5.2, GPT-6.2 Astra, Claude Fable 5, Grok 4.5…` (list continues below fold).
- **Unique:** only Models-settings shot; toggles are all on and all blue.

### Screenshot_2026-12-07_22_57_39.png

- **Screen:** Settings → **Appearance**. `Theme` card — “Choose between
  light, dark, or high contrast themes” with `System ▾`.
- **Agent Conversations** card: `Tool Call Density` slider (knob far left,
  end labels `Compact` / `Detailed`, desc “Adjust how much detail is shown
  for tool calls”); `Chat Width` slider (knob ~1/4, labels `Narrow`, `780px`,
  `Wide`); `Code Block Word Wrap` toggle OFF; `Themed Diff Backgrounds`
  toggle ON.
- **Colors** card: `Hue` slider (“Choose a tint color”, grey knob + pale
  swatch circle at right end); `Intensity` slider at `0%`; `Reduce
  Transparency` toggle OFF (“Replace translucent surfaces with opaque
  backgrounds”).
- **Typography** card: `Zoom` stepper `− 100% +`; `Code Font Size` stepper
  `− 12 +`; `UI Font Family` dropdown `System font ▾`; `Code Font Family`
  dropdown `System monospace ▾`; a pink-highlighted row begins below the fold.
- **Unique / most copyable:** this is the spec for chat density/width —
  density and width are sliders, code-wrap and diff-theming are toggles, and
  there is an explicit tint/hue system at 0% intensity by default.

### Screenshot_2026-12-07_22_57_46.png

- **Screen:** Settings → **Plan & Usage**. Two side-by-side cards (wider than
  the usual single column): left `Included Usage` with `0%` right-aligned,
  a thin empty progress track, and grey “Resets Dec 8, 2026”; right
  `Premium` — “Cursor, Grok Bot, Grok, and X in one plan, with more coding
  usage.” + outline button `Upgrade to Premium`.
- **State:** 0% used, no chart. Rest of page empty.
- **Unique:** only usage/billing shot; only two-up card row in Settings.

### Screenshot_2026-12-07_22_57_52.png

- **Screen:** Settings → **Source Control**.
- **Pull Requests** card: `Review Provider` dropdown `GitHub ▾` (“Choose
  Origin (cursor.com/codebase), GitHub, or Graphite for pull request links on
  web and desktop”); `PR Link Destination` dropdown `Inside Grok Build ▾`;
  `Manage Origin Settings` with outline `Open ↗` button.
- **Attribution** card: `Commit Attribution` toggle ON (“Mark Agent commits
  as co-authored by Grok Build”); `PR Attribution` toggle ON.
- **Branches** card: `Branch Prefix` text input with placeholder `cursor/`.
- **Worktree Cleanup** card: explanatory grey line, then `Max Worktrees`
  stepper `25`, `Max Total Size (GB)` stepper `50` (long descriptions wrap
  under the label).
- **Footer:** section label “Grok Build-Managed Worktrees” + centred muted
  empty-state line “No Grok Build-managed worktrees on this machine.”
- **Unique:** only Source Control shot; shows number steppers, text input,
  and an external-link (`Open ↗`) button style alongside dropdowns/toggles.

---

## Group E — Chat transcript (single pane, then split with right tabs)

Shared chat layout (shots 19–36):

- **Left sidebar** as Group B, but `Repositories` now contains `nsnx` (folder
  icon) with the chat indented under it (`hello`/`General chat`, grey selected
  pill, relative time `1m` at right, tiny status glyph — dots/grip — at left).
  Bottom changes: the Grok announcement card is replaced by the onboarding
  card `Getting Started 1/3 ◌` + `Connect GitHub`; account becomes
  `tipeze ndalama3` (pink `TN` avatar). `No Repo` row remains below `nsnx`.
- **Chat header:** title pill top-left (`hello` → later `General chat`) with a
  small laptop/This-Computer icon inside the pill. Top-right: `IDE ↗`, `…`,
  split-view icon.
- **Transcript column:** centred, ~740px max width. **User** messages: short
  light-grey (`#efefed`) fully-rounded pills, right-aligned, dark text, no
  buttons. **Assistant** messages: no bubble, left-aligned at column edge.
  Above each assistant reply a small muted-grey meta line: `Thought briefly`
  (word “Thought” darker than “briefly”), `Thought 2s`, `Thought 5s`, or an
  activity line (`Exploring 1 search, ran 1 command`, `Planning next moves`,
  `Running Inspect workspace contents`) with the verb darker and the object
  lighter grey. After a completed reply, a quiet icon row (thumb-up,
  thumb-down, copy, fork/branch) + relative time (“Just now” → “1m ago”).
  Reply body ~15px, line-height ~1.55, bold inline lead-ins in lists.
- **Right rail (single-pane shots):** at the far right, a narrow muted list
  headed `On nsnx` with icon+label rows: `Files`, `Changes`, `Terminal`,
  `Browser`, `Canvas`, `Side Chat`. Clicking one opens it as a right pane
  (shots 21–25) — this rail is the launcher, not a permanent panel.
- **Composer (bottom centre):** pill input, placeholder `Send follow-up`,
  `+` circle left, `Auto ▾` model selector + mic right, and the circular
  action button: **black with white stop-square while streaming**, black with
  white waveform when idle, **orange with white up-arrow when text is
  typed** (shot 32). Under the composer a small muted run-target row
  `🖥 This Computer ▾` and a tiny circular spinner at its right end while busy.
  A small `⌄` scroll-to-bottom pill floats above the composer when scrolled up.

### Screenshot_2026-12-07_23_03_56.png

- **Screen:** chat “hello”, **streaming/thinking state** (first reply).
- **Content:** user pill `hello` top-right; assistant side shows only the
  activity line “Planning next moves” (grey) — no answer text yet.
- **Composer:** `Send follow-up` with black stop button = run in progress,
  stoppable; `Auto`, mic; busy spinner under composer right.
- **Header/sidebar:** chat title pill `hello`; sidebar chat row `hello` with a
  4-dot grip glyph and `1m`.

### Screenshot_2026-12-07_23_04_00.png

- **Screen:** same chat, **reply completed**.
- **Content:** `Thought briefly` meta, then one-line answer “Hello. What
  would you like to work on?”; feedback icon row + “Just now” now visible.
- **Composer:** idle — black waveform button (not stop), caret in field.
- **Unique:** canonical completed-turn anatomy (thought label → answer →
  feedback row → timestamp).

### Screenshot_2026-12-07_23_04_06.png

- **Screen:** same completed chat, now **split**: right pane = **Files** tab.
- **Right pane:** tab bar `Changes | Browser | Files(active pill) | +` with
  expand + split icons right; sub-toolbar back/forward arrows and `…`,
  search, panel icons. Body: centred search pill “Files, Folders…”, then two
  text rows with icons: `Browse Files`, `New File`; section label `Recents`
  with nothing under it (empty state).
- **Chat delta:** title pill renamed `General chat`; transcript column narrows
  to the left half. Everything else identical to shot 20.
- **Unique:** first split-pane shot; defines the right-pane tab bar chrome
  reused by every later split shot.

### Screenshot_2026-12-07_23_04_15.png

- **Screen:** same split chat, right pane switched to **Browser** tab.
- **Right pane delta:** tab bar `Changes | Browser(active) | +`; nav row
  back/forward/refresh + search-or-URL field; body centred search pill
  “Search or enter URL…”, section `Recents`, two rows with cube logo:
  `Grok Build Changelog — cursor.com/changelog`, `Grok Build Docs —
  cursor.com/docs` (name dark, URL muted grey on same line).
- **Unique:** only empty-Browser-tab shot (contrast shot 11’s loaded page).

### Screenshot_2026-12-07_23_04_27.png

- **Screen:** same split chat, right pane = **Canvas** tab.
- **Right pane delta:** single tab `Canvas` + `+`; thin sub-header row labelled
  `Canvas` with a list icon at right. Body is a centred empty state: outlined
  rounded-square icon tile with pen/ruler glyph, bold “Create a New Canvas”,
  grey line “Build a dashboard, document, or other artifact”, grey pill
  button `New Canvas`.
- **Unique:** only Canvas shot; the empty-state pattern here (icon tile +
  title + one-liner + single CTA button) matches the Subagents empty state.

### Screenshot_2026-12-07_23_04_35.png

- **Screen:** same split chat, right pane = **Terminal** tab.
- **Right pane delta:** tab `zsh` + `+`; sub-header row `zsh` with a
  panel-toggle icon at right. Body: a live shell prompt in monospace —
  green/blue coloured `(vincent@vincent) - [~/Desktop/tests/nsnx]` and a
  `$` with block caret. Rest of pane empty white (terminal has no themed
  background).
- **Unique:** only embedded-terminal shot; prompt colours come from the
  user’s shell theme, not the app.

### Screenshot_2026-12-07_23_04_42.png

- **Screen:** same split chat, right pane = **Changes** tab.
- **Right pane delta:** tab `Changes` + `+`; sub-header `Uncommitted ▾`
  (branch-like dropdown, icon left) with `…` and panel icons right. Body
  centred empty state: grey line “Use a Git repository to track changes” +
  outline pill button `Initialize Repository`.
- **Unique:** only Changes shot; shows the not-a-git-repo empty state and its
  single recovery action.

### Screenshot_2026-12-07_23_05_01.png

- **Screen:** back to single-pane chat (right pane closed, `On nsnx` rail
  back). Second user turn sent.
- **Content:** first turn complete at top; new user pill `create a forex
  trading bot`; assistant activity line “Planning next moves” — streaming.
- **Composer:** stop button shown (running); sidebar grip glyph reappears on
  the active chat row.
- **State:** streaming, second turn.

### Screenshot_2026-12-07_23_05_21.png

- **Screen:** same turn, **first assistant text streamed in**.
- **Content:** `Thought 2s`; body “Forex bots involve a lot of design choices
  (broker, strategy, paper vs live). I'll check the workspace, then outline a
  concrete plan before building.”; activity lines below: `Exploring 1 search,
  ran 1 command` (verb dark, rest grey), `Planning next moves`, and a third
  line clipped at the bottom edge (scrolling/fading).
- **Unique:** clearest shot of stacked activity lines under a streamed reply.

### Screenshot_2026-12-07_23_05_22.png

- **Screen:** same turn, still streaming; activity advanced.
- **Delta:** third activity line now readable: `Running Inspect workspace
  contents`. (OS “Screenshot taken” toast top-right — not app UI.)

### Screenshot_2026-12-07_23_05_24.png

- **Screen:** same turn, streaming continues.
- **Delta:** activity lines back to `Exploring 1 search, ran 1 command` /
  `Planning next moves` (the Running line resolved into the summary). Two OS
  screenshot toasts stacked top-right — not app UI. No other change.

### Screenshot_2026-12-07_23_05_32.png

- **Screen:** same turn, **mode-switch approval card** appears inline.
- **Card:** white rounded card with hairline border and an **orange progress/
  accent bar along its bottom edge** (partially filled — a countdown/timeout
  affordance). Header: swap icon + “Switch to Plan Mode?” with “Plan Mode” in
  orange. Body (grey): “A forex trading bot has major trade-offs (broker API,
  strategy, paper vs live, risk controls). Planning first will lock those
  choices before we scaffold code.” Footer row: `Always ask ▾` (frequency
  selector, left), `Skip` (muted text button), solid orange pill `Switch
  Ctrl+↵` (right) — the only orange primary button seen in chat so far.
- **State:** awaiting approval; turn paused. Sidebar chat dot turns orange.
- **Unique:** only approval-card shot; defines the inline “agent proposes a
  mode switch” pattern (rationale + Always ask/Skip/confirm + shortcut).

### Screenshot_2026-12-07_23_05_38.png

- **Screen:** same turn, **switch accepted**.
- **Deltas:** card now reads “Switched to Plan Mode” (orange, past tense, no
  buttons, no accent bar); composer gains an **orange-tinted `Plan ×` chip**
  (sliders icon) before the placeholder text `Plan changes`; activity line
  below the card: “Planning next moves” (streaming resumed).
- **Composer variants to copy:** mode chip lives *inside* the composer pill,
  left of the text, removable via its `×`.

### Screenshot_2026-12-07_23_05_43.png

- **Screen:** same turn, Plan Mode, streaming. Transcript scrolled slightly.
- **Content:** new `Thought 2s`, lead sentence “A forex bot can look very
  different depending on a few choices. Two decisions will shape the whole
  build:”, activity lines `Explored available tools` (past tense now),
  `Planning next moves`. Composer still `Plan ×` + “Plan changes”, stop
  button active.

### Screenshot_2026-12-07_23_06_53.png

- **Screen:** same chat, **assistant question complete; user composing reply**.
- **Content:** the two-decision question rendered as markdown: bold numbered
  headings `1. Broker / execution target?`, `2. Strategy style?`, bullet lists
  with bold lead-ins (`Paper/sim only`, `OANDA`, `MetaTrader 5`, `Trend`,
  `Mean reversion`, `You have a specific ruleset`), closing line “Reply with
  those two picks (e.g. “paper + EMA crossover”) and I'll lock a concrete
  build plan.”; feedback row + `1m ago`.
- **Composer:** multi-line text entered (“wewill use meta trader 5 whther you
  will use golang on tech stack i dont know what the best option on trategy
  it can use many multiple strategies which we can switch”) — the pill grows
  taller; send button is now **solid orange circle with white up-arrow**;
  `Plan ×` chip remains.
- **Unique:** only shot with typed (unsent) composer text; shows composer
  auto-grow and the orange send affordance.

### Screenshot_2026-12-07_23_07_03.png

- **Screen:** user reply sent; assistant streaming again.
- **Content:** user pill with the MT5/Golang message; `Thought 5s`; one-line
  streamed reply “MT5 points us away from Go for the trading core — I'll lock
  a stack and multi-strategy design around that, then write the plan.”;
  glyph gutter at left of transcript shows two tiny horizontal ticks (the
  turn-margin marker used while streaming). Composer back to `Plan ×` +
  “Plan changes” with stop button.

### Screenshot_2026-12-07_23_07_07.png

- **Screen:** same turn, **`Thought 5s` expanded** (chevron now visible).
- **Content delta:** reasoning becomes readable muted-grey prose under the
  thought label: “The user wants: 1. MetaTrader 5 as the broker/platform …”
  followed by paragraphs on Python vs Golang/MQL5/ZMQ, platform caveats, and
  plugin architecture. A circular `⌄` scroll-to-bottom button floats above
  the composer. The streamed one-liner from shot 34 is below this block
  (not visible in this crop — transcript scrolled up).
- **Unique:** shows thought blocks are collapsible/expandable and render in
  smaller muted type than the answer.

### Screenshot_2026-12-07_23_07_10.png

- **Screen:** same expanded thought, scrolled further; thought concluding.
- **Content delta:** more reasoning visible (Python as best choice, Go only
  as separate service, hybrid MQL5+ZeroMQ, two starter strategies named);
  then bold/dark answer line repeats “MT5 points us away from Go…”, followed
  by activity line “Writing plan”. (OS screenshot toast top-right.)
- **State:** transitioning from reasoning → writing the plan document.

---

## Group F — Plan document pane + Review/Build approval (split chat + plan)

Shared layout (shots 37, 40–45): left sidebar and chat column as Group E
(narrower now, ~40% width). Right pane is a **plan document**:

- Tab bar: plan tab (`MT5 Forex Bot` with sliders icon and a small status dot)
  + `+`; expand and split icons right.
- Breadcrumb row: `nsnx › Plans › MT5 Forex Bot`; right-aligned model
  selector `Auto ▾` and mode button (orange `Build` split-button, later
  `Building…` disabled).
- Document body: markdown rendered at ~15px, headings bold 20–24px, tables
  with hairline borders and light header row, inline code as grey-filled
  chips, code blocks as `#f1f1ef` rounded rectangles with syntax colouring
  (green keys, purple strings/values, red numbers in the YAML shot), and a
  Mermaid-style architecture diagram (grey rounded boxes, thin grey elbow
  arrows).
- In the chat column, a `Review Plan` card (white, hairline, title + summary,
  `–` collapse icon top-right, orange `Build` split-button bottom-right)
  and/or a `Created Plan` card (label + plan name + `>` chevron) anchor the
  approval. A `Plan` pill and the composer with `Plan ×` chip sit below.

### Screenshot_2026-12-07_23_07_16.png

- **Screen:** plan written; **Review Plan approval** state.
- **Right pane (top of plan):** H1 “MT5 Multi-Strategy Forex Bot”, H2 “Stack
  decision”, bold lead “Use Python, not Go, for the trading core.”, 3-column
  table (`Layer | Choice | Why`: Runtime/Python 3.11+, Terminal/MetaTrader 5,
  Config/YAML + `.env`, Logging/structured JSON logs), two rationale
  paragraphs (one bold lead “Linux note:”), H2 “Architecture”, diagram
  partially visible (config.yaml → Engine → StrategyRouter/RiskManager/
  MT5Connector → EMA_Crossover / RSI_MeanReversion / Bollinger_Breakout /
  MetaTrader5).
- **Chat column:** expanded `Thought 5s` reasoning above; `Review Plan` card
  with title “MT5 Forex Bot”, summary “Build a MetaTrader 5 forex bot in
  Python with a pluggable multi-strategy engine (config-switchable), shared
  risk controls, and an MT5 connector — Go is a poor fit for direct MT5
  access.”, orange split `Build` button (main + `▾`) bottom-right; below it a
  `Plan` pill, scroll-down arrow, composer (`Plan ×`, “Plan changes”, `Auto`,
  mic, waveform button), `This Computer ▾` row.
- **Interactions implied:** read/edit plan in right pane; approve via orange
  `Build`; split-button chevron offers build variants (see shot 42).

### Screenshot_2026-12-07_23_07_28.png

- **Screen:** **diagram lightbox/modal** opened over the whole app (diagram
  clicked in the plan).
- **Layout:** dimmed app behind; large white rounded modal filling most of
  the window showing the architecture diagram enlarged (boxes: `config.yaml`,
  `Engine`, `StrategyRouter`, `RiskManager`, `MT5Connector`, `EMA_Crossover`,
  `RSI_MeanReversion`, `Bollinger_Breakout`, `MetaTrader5`). Small floating
  toolbar top-right inside the modal: zoom-out magnifier, zoom-in magnifier,
  reset, `×` close — each in its own subtle pill segment.
- **Unique:** only diagram-lightbox shot; defines image/diagram zoom viewer
  chrome (dim backdrop, corner toolbar, ×).

### Screenshot_2026-12-07_23_07_38.png

- **Screen:** same diagram lightbox, **zoomed in one step**.
- **Delta:** diagram boxes larger (text ~2× shot 38); zoom-out icon in the
  corner toolbar now appears highlighted/active. Nothing else changes.
- **Note:** near-duplicate of shot 38 by design — compare the toolbar glyph
  state to read the zoom level.

### Screenshot_2026-12-07_23_07_49.png

- **Screen:** lightbox closed; plan pane scrolled to middle; chat shows the
  plan-completion state.
- **Right pane:** H2 “Initial strategies (switchable)” — “Ship three so
  switching is real from day one:” numbered list (EMA crossover, RSI mean
  reversion, Bollinger breakout, bold lead-ins); “Active set in config, e.g.:”
  + YAML code block with syntax colours (`symbols: - EURUSD - GBPUSD`,
  `strategies: EURUSD: ema_crossover…`, `risk: risk_per_trade_pct: 0.5…`,
  `dry_run: true`); H2 “Project layout” + plain monospace tree block
  (`nsnx/ README.md requirements.txt .env.example config/default.yaml src/
  main.py # CLI entry…` with inline comments).
- **Chat delta:** `Created Plan` card (“MT5 Forex Bot”, right chevron) above
  the feedback row; `Review Plan` card still pinned lower with orange
  `Build`. Chat scrolled so its top is mid-reasoning (muted grey).

### Screenshot_2026-12-07_23_07_58.png

- **Screen:** plan pane scrolled to end; chat unchanged from shot 40.
- **Right pane:** numbered steps 4–6 of the trading loop; “CLI:” with two
  bullets whose commands are grey inline-code chips (`python -m src.main run`,
  `python -m src.main backtest --strategy ema_crossover --symbol EURUSD`);
  H2 “Safety defaults” bullets (`dry_run: true` chip bolded inline); H2 “Out
  of scope for v1” bullets; footer section “5 To-dos” + `+ New` pill, then a
  checklist of 5 items each with an empty circle radio at left (Scaffold
  Python project…; Implement MT5 connector…; Add strategy base + EMA, RSI,
  Bollinger…; Implement RiskManager…; Wire CLI…).
- **Unique:** only shot showing the plan’s to-do checklist in the document
  pane (states change in shots 44–45).

### Screenshot_2026-12-07_23_08_06.png

- **Screen:** identical to shot 41, plus the **`Build` split-button menu open**.
- **Menu:** small white card anchored above the orange `Build` button in the
  chat column’s Review Plan card, two rows: `Build Locally`, `Build in
  Parallel`. (The identical orange `Build ▾` in the plan pane header,
 top-right, is a second instance of the same control.)
- **Unique:** only shot of the Build-variant menu — the Plan→Build approval
  has exactly two execution targets.

### Screenshot_2026-12-07_23_08_12.png

- **Screen:** **Build started** (Plan→Build handoff executed).
- **Chat deltas:** Review Plan card replaced by a new turn card: header row
  `Build ⚙ MT5 Multi-Strategy Forex Bot` in a wide pill, sub-row
  `○ 5 To-dos` (count only); below, `Thought briefly` + “Implementing the MT5
  multi-strategy bot from the plan. Starting with project scaffolding.”;
  activity lines `Exploring 1 search, ran 1 command`, `Planning next moves`.
  A floating pill `↓ 1 New Message ×` appears above the transcript (new
  message arrived while scrolled up). Composer placeholder back to
  `Send follow-up`, stop button active (run in progress), `Plan` mode pill
  now shown as a small standalone pill at the composer’s top-left edge.
- **Plan pane delta:** header mode button now reads `Building…` (muted/
  disabled) next to `Auto ▾`; to-do circles still empty.
- **State:** executing.

### Screenshot_2026-12-07_23_08_19.png

- **Screen:** build executing, mid-first-to-do. Near-duplicate of shot 43.
- **Chat deltas:** activity lines updated — `Edited requirements.txt,
  explored 1 search, ran 1 command`; a bold lead sentence “Presenting
  GateGuard facts, then scaffolding.”; `Exploring 1 search, ran 1 command`;
  `Running Confirm no existing project files`. Build card sub-row now shows
  the active to-do text + progress `1/5`: “○ Scaffold Python project: deps,
  config, models, .env.example, README — 1/5”.
- **Plan pane delta:** first to-do’s radio becomes a **dashed/spinning circle**
  (in-progress); other four remain empty circles. This is the only
  in-progress to-do state in the range.
- **Unique:** shows to-do progress mirrored in three places — chat build card
  (`1/5`), chat sub-row text, and plan-pane checklist spinner.

### Screenshot_2026-12-07_23_08_24.png

- **Screen:** build executing, further into the first to-do. Near-duplicate of
  shots 43–44.
- **Chat deltas:** `Explored 1 search, ran 1 command ▾` (now collapsible,
  chevron); nested detail line “Searched files `**/*` in nsnx” with a small
  white result card “No files found”; then a bold heading “GateGuard facts
  (scaffold)” and a numbered list with bold lead-ins and inline-code chips:
  `Callers: README.md (pip install -r requirements.txt)…`, `No duplicate:
  Workspace has no project files…`, `Data I/O: None…`, `User instruction:
  "Implement the plan as specified… Do NOT edit the plan file itself."`;
  activity lines `Running 2 tools`, `Editing`. `↓ 1 New Message ×` pill again
  visible; composer idle-looking (`Send follow-up`, mic, stop still black).
- **Plan pane:** unchanged from shot 44 (first to-do still spinning).
- **Unique:** only shot showing expanded tool-call detail (search pattern →
  “No files found” card) and structured “facts” output inside the transcript.

---

## Batch patterns

### Recurring layout system

1. **Three-region shell.** Left sidebar (~260px) + main column + optional
   right pane. The right pane is never permanent chrome at home; it is opened
   from the chat’s `On <repo>` rail (Files/Changes/Terminal/Browser/Canvas/
   Side Chat) or by clicking a list row / plan card, and once open it is a
   **tabbed surface** (`+` to add a tab; tabs for Browser, file preview,
   plan, terminal `zsh`, Changes, Canvas) with expand/split icons top-right
   and a per-tab sub-toolbar. Closing the pane returns to the single-column
   chat with the `On nsnx` rail restored (shot 26).
2. **Sidebar anatomy is constant** across home/chat/Customize: icon row
   (toggle, search, back/forward), primary nav (`New Chat`, `Automations`,
   `Customize`) with selected item as a grey pill, `Repositories` section
   (repo → chats tree, relative timestamps right-aligned), and a bottom stack
   (dismissible promo/onboarding card, then account row with initial avatar +
   gear). Settings swaps this rail for a settings nav + `← Back` + search, and
   keeps the same bottom onboarding card + account row.
3. **Centred content column.** Chat transcript (~740px), Customize lists
   (~720px) and Settings (~680px) all use a narrower-than-window centred
   column on white; the plan document uses the full right pane width. Content
   is top-anchored with large empty space below when short — no cards float
   mid-screen except the home composer block, which sits at ~55–65% height.
4. **Composer is always a bottom-centred pill** (home:centre-low; chat:
   bottom-centre of the chat column). Mode appears *inside* it as a chip
   (`Plan ×`); model (`Auto ▾` / `auto/best-free ▾`), mic, and a circular
   action button sit at its right end; run target (`This Computer ▾`) is a
   small muted row *under* the pill. The pill grows vertically with typed text.

### Colour palette (light theme)

- **Surfaces:** page white `#ffffff`; sidebar a step warmer/greyer
  (`#f7f7f5`-ish); cards/list fills `#f5f5f3`–`#f6f6f4` (settings cards,
  customize lists, code blocks `#f1f1ef`); user chat pills `#efefed`;
  hairline borders `#e6e6e3`-ish everywhere; shadows are almost absent (only
  floating menus/composer/lightbox have a soft shadow).
- **Text:** near-black primary (`#141412`-ish), secondary muted grey
  (`#6f6f6a`), tertiary/activity grey (thoughts, “Exploring…” objects, hints).
  Headings are the same black, just larger/bolder — no separate heading colour.
- **Accents (three only):** **blue** `#2f5bff`-ish for toggle-on, links
  (`Sign In`), selected-model dot, and focus; **orange/burnt-orange**
  (`#c2570b` text on `#fbeadd`-ish chip; solid `#d96a11`-ish button) reserved
  exclusively for Plan mode and the Build action; **black** pill buttons for
  primary promotions (`Browse Marketplace`, `See our latest updates`,
  `Upgrade to Premium`, `Get Grok Bot` is outline). Status dots: green
  (connected), red (error), amber (needs auth), orange (awaiting decision).
- **Promo/info banners** use a pale lavender-blue fill (`#eceef7`-ish) —
  “Meet Grok Bot”, the Cloud-Agents sync banner. Syntax highlighting in code:
  green keys, purple strings, red numbers, on the grey block fill; inline
  code chips are light grey with dark text.
- **Tint system exists but is off by default:** Appearance offers Hue +
  Intensity at 0% (shot 13), i.e. the shipped light theme is deliberately
  neutral warm-grey/white.

### Component inventory

- **Pills & buttons:** nav pill (selected grey), tab pill (selected grey),
  dropdown pill (`Auto ▾`, `System ▾`), solid black pill CTA, outline pill
  (`+ Add`, `+ New`, `Sync`, `Open ↗`), orange split-button (`Build ▾` with
  chevron segment), orange mode chip (`Plan ×`), bare text buttons
  (`Skip`, `Edit`, `Sign In` link-blue), icon-only buttons (search, filter,
  `…`, chevrons, gear, expand/split).
- **Inputs:** pill search fields with magnifier (“Search Plugins, Skills,
  MCPs…”, “Files, Folders…”, “Search or enter URL…”, “Add or search model”),
  plain text input (branch prefix), segmented `Preview | Source` toggle,
  `− value +` steppers, sliders with end-labels, blue toggle switches,
  radio-circle to-do items (empty / dashed-spin in-progress).
- **Lists & rows:** icon-tile + title + grey subtitle rows (Plugins, Skills,
  MCPs, Rules), status-dot + provenance-pill (`Plugin`/`User`) MCP rows,
  sectioned lists with counts (`Installed 8`, `User 78`, `Needs Attention 2`,
  `Connected 3`, `5 To-dos`), per-row `…` overflow, truncated one-line
  descriptions.
- **Menus:** composer `/` menu (search + coloured-icon rows + chained `MCP >`),
  model picker (search + name/effort rows + selected pill), run-target menu
  (`Run on` header, checkmark, `Remote Machine >`), workspace cascade
  (search, `This Computer >` → submenu with “No projects” + `Open Folder`),
  Build split menu (`Build Locally` / `Build in Parallel`).
- **Chat system:** user pill (right, grey, buttonless), assistant plain-text
  blocks, `Thought <duration|briefly>` meta lines (expanded thoughts render
  smaller muted prose), activity lines (`Exploring…`, `Running…`, `Planning
  next moves`, `Writing plan`…), feedback icon row (thumb up/down, copy,
  fork) + relative time, inline approval cards (mode-switch with orange
  accent bar + `Always ask ▾ / Skip / Switch Ctrl+↵`; `Review Plan` card with
  orange `Build`; `Created Plan >` card; `Build … ○ 5 To-dos` progress card),
  `↓ N New Message ×` pill, scroll-to-bottom `⌄` button, streaming stop
  button / busy spinner under composer.
- **Document pane:** breadcrumb (`nsnx › Plans › MT5 Forex Bot`), rendered
  markdown (tables, grey code blocks, inline-code chips), frontmatter
  `Properties` editor (name/description rows, `+ Add property`), Mermaid-like
  diagrams with a zoom lightbox (corner toolbar: zoom −/+/reset/×).
- **Empty states (one pattern, reused):** centred icon tile or icon+text,
  bold title, one muted sentence, single action — Subagents (“Delegate Work
  to Subagents” + `+ New`/`Documentation`), Canvas (`New Canvas`), Changes
  (“Use a Git repository…” + `Initialize Repository`), Files/Browser
  (search pill + `Recents`), worktrees (“No Grok Build-managed worktrees…”),
  “No projects”, “No files found”.

### The 5 UX details a reimplementation must match

1. **Thought/activity micro-typography in the transcript.** Assistant turns
   are plain left-aligned text (no bubble, no avatar) preceded by a small
   muted meta line — `Thought briefly` / `Thought 2s` / `Thought 5s`, then
   streamed answer text, then quiet activity lines with a darker verb
   (`Exploring`, `Running`, `Planning`) and lighter object. Thoughts expand
   in place to smaller muted prose. This two-tone (dark verb/light object,
   dark “Thought”/light modifier) system is the signature of the chat and
   appears in nearly every chat shot (19–45).
2. **User messages are tiny grey pills, right-aligned, with nothing on them**
   — feedback/copy/fork actions live only under assistant replies, with a
   relative timestamp. (Contrast shot 1’s Redchats bubbles, which carry
   `Copy plain`/`Edit and resend` buttons.) The composer mirrors this
   restraint: `+`, mode chip, model `Auto ▾`, mic, one circular button whose
   glyph/color encodes state (black waveform = idle/send-ready for dictation,
   black stop-square = streaming, orange up-arrow = text entered).
3. **Plan is a first-class mode, not a message type.** Switching is proposed
   inline with an approval card (rationale, `Always ask ▾` frequency, `Skip`,
   orange `Switch Ctrl+↵`, orange bottom accent bar) (shot 30); once accepted
   the card flips to past tense and a removable orange `Plan ×` chip sits
   inside the composer (shot 31). The plan itself opens as a document in the
   right pane (breadcrumb, tables, diagrams, to-dos) while approval happens
   in a `Review Plan` card in chat with an orange split `Build` button whose
   menu is exactly `Build Locally` / `Build in Parallel` (shots 37, 42).
4. **Progress is mirrored in three places and never uses a spinner bar.**
   Build progress shows as the chat build card (`○ <first to-do> … 1/5`), the
   plan header button flipping to `Building…`, and the plan-pane checklist
   circle turning into a dashed spinning ring (shots 43–45). New output while
   scrolled up surfaces as a floating `↓ 1 New Message ×` pill rather than
   yanking scroll. Tool detail expands inline (`Searched files **/* → No
   files found` card, `GateGuard facts` list).
5. **The right pane is one tabbed surface for everything** — Browser (with
   recents of Changelog/Docs), Files, Terminal (`zsh` prompt in the user’s own
   shell colours), Changes (`Uncommitted ▾`), Canvas, file preview
   (`Preview | Source` + frontmatter Properties), and plan documents all share
   identical tab/`+`/expand/split chrome and sub-toolbars (shots 9, 11,
   21–25, 37). Launching is from the chat’s muted `On <repo>` icon rail
   (Files/Changes/Terminal/Browser/Canvas/Side Chat). A reimplementation must
   reproduce this “chat left, tabbed work surface right” split — it is where
   the agent’s artefacts live — plus the light, hairline-bordered, mostly
   pill-shaped component language (grey selected pills, black primary pills,
   orange reserved for Plan/Build, blue only for toggles/links/focus).
