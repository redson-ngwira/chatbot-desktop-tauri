# Cursor / Grok Build UI inventory — screenshots 91–135

Scope: lines 91–135 of `/tmp/opencode/shots.txt`, all under
`docs/ui-references/cursor-user/`. Every image below was opened and viewed.
Grouped by screen; every filename is listed under its group, with the
per-file delta noted. The OS top bar (window/desktop icons, clock, memory)
and the dark “Screenshot taken / View image” OS toast visible in several
late frames are **not** app UI and are ignored except where noted.

Common chrome to read once, referenced below as “settings shell” / “main shell”:

- **Settings shell:** narrow left rail (~260px, light grey `#f5f5f4`-like on
  white) with `← Back`, a rounded “Search Settings” field, nav rows with
  small outline icons (General, Appearance, Plan & Usage, Agents,
  Cloud Agents ↗, Models, Voice, Source Control, Browser & Network,
  Code Intelligence, Beta, Docs ↗), active row = pale grey rounded pill.
  Rail footer: “Getting Started 1/3” + tiny spinner ring, full-width
  “Connect GitHub” button (GitHub mark), user row (pink initials avatar,
  truncated name) + gear icon. Content column is centred, max ~680px,
  on white; huge empty right margin.
- **Main shell:** same rail skeleton but nav is New Chat / Automations /
  Customize, then Pinned chats (with relative times), Repositories
  (filter + new-window icons, repo row, chat rows), “No Repo”. A dismissible
  promo card sits above the user row in most frames: “Cursor is now Grok
  Build”, GROK BUILD wordmark block, copy about sessions/agents/models
  still being there, black “See our latest updates” button. App menu bar
  (File / Edit / View / Help) appears at very top in IDE frames. Top-right
  of the workspace: `IDE ↗`, `…`, split/layout icon.

Recurring type/colour cues (light theme, all frames): system sans UI text;
page titles ~17px regular (not bold), setting labels ~13px near-black,
descriptions ~12–13px mid-grey directly under the label, section eyebrows
~11px grey sentence-case above each card group. Cards are `#f7f7f7`-ish
with ~10px radius and hairline row dividers; selected nav/active pill is a
slightly darker grey. On-toggles are saturated royal blue with white knob;
off-toggles light grey. Primary action = black pill (white text), secondary
= white/grey pill with hairline border, links/actions-in-row = plain grey
text. Diff additions pale mint, deletions pale pink.

---

## A. Settings › Code Intelligence (scroll pair)

Files:

- `Screenshot_2026-12-08_00_13_39.png`
- `Screenshot_2026-12-08_00_13_44.png`

Screen/layout: Settings shell; content = “Code Intelligence” title, then
section groups **Tab / Codebase / Ignore Files / LSP**, each a single
rounded card of label+description rows, control right-aligned.

Key components/controls:

- Tab card: “Grok Build Tab” toggle **on**; “Partial Accepts ⓘ” off
  (description names the shortcut `Ctrl+RightArrow`); “Suggestions While
  Commenting” on; “Whitespace-Only Suggestions” off; “Ignored Files”
  with a small text input (placeholder `e.g., *.md, **/generated/**`).
  Small grey footnote under the card: “Auto-imports are temporarily disabled”.
- Codebase card: “Index Repositories for Instant Grep” on (“All data is
  stored locally”).
- Ignore Files card: “Hierarchical .cursorignore” off, “Ignore Symlinks in
  .cursorignore Search” off — both descriptions warn a restart is required.
- LSP card: “Enable LSPs” on, “Enable LSPs for Worktrees” off, numeric
  inputs “Maximum Local LSP Workspaces” = `3`, “Maximum Remote LSP
  Workspaces” = `3` (second visible fully only in the next frame).

Per-file delta: `00_13_39` shows the page title and the top of the LSP
group (remote-workspaces row cut at the bottom edge). `00_13_44` is the
same screen scrolled a few dozen px: title gone, remote-workspaces row
fully visible. Thin scrollbar at the far right edge in both.

States/interactions: static settings, no loading. Implied: toggle clicks
apply immediately (no Save button anywhere in Settings), text/number
inputs edit inline, ⓘ affords a tooltip/explanation.

## B. Settings › Browser & Network (dropdown-open variants)

Files:

- `Screenshot_2026-12-08_00_13_48.png`
- `Screenshot_2026-12-08_00_13_52.png`
- `Screenshot_2026-12-08_00_14_01.png`

Screen/layout: Settings shell, “Browser & Network” selected. Two cards:
(browser card, unlabelled) and **Network**.

Controls:

- “Browser Automation — Connected to Browser Tab”, dropdown pill showing
  `Browser Tab ∨`.
- “Browser Protection” off; “Open Local Links in Grok Build Browser” **on**;
  “Open Web Links in Grok Build Browser” off.
- Network card: “HTTP Compatibility Mode” dropdown `HTTP/2 ∨` (description
  recommends HTTP/2 for low-latency streaming, corporate proxy/VPN note);
  “Required Domains” with plain-text actions `Copy Domains` · `Show` on the
  right; “Network Diagnostics” with `Run Diagnostic` text action right.

Per-file delta (the point of the triplet — dropdown open states):

- `00_13_48`: both dropdowns closed; short page, large empty area below.
- `00_13_52`: Browser Automation dropdown open — white rounded menu
  overlapping the card, rows `Off` and `Browser Tab` (selected row greyed
  with a ✓ right-aligned).
- `00_14_01`: Browser menu closed; HTTP Compatibility dropdown open with
  rows `HTTP/2` ✓ / `HTTP/1.1` / `HTTP/1.0`, menu anchored under the pill
  and overlapping the rows below.

Unique: dropdown menus are borderless white cards with soft shadow, ~28px
rows, selected row filled light grey with trailing check — the same menu
language reused everywhere below.

## C. Settings › Source Control

File: `Screenshot_2026-12-08_00_14_06.png`

Layout: Settings shell; groups **Pull Requests / Attribution / Branches /
Worktree Cleanup / Grok Build-Managed Worktrees**.

Controls: “Review Provider” dropdown `GitHub ∨` (Origin cursor.com/codebase,
GitHub, or Graphite); “PR Link Destination” dropdown `Inside Grok Build ∨`;
“Manage Origin Settings” with small outlined `Open ↗` button. Attribution:
“Commit Attribution” on, “PR Attribution” on. “Branch Prefix” text input
(placeholder `cursor/`). Worktree Cleanup: two −/+ steppers —
“Max Worktrees” `− 25 +`, “Max Total Size (GB)” `− 50 +` (0 disables).
Footer empty state, centred grey text: “No Grok Build-managed worktrees on
this machine.”

States: empty-list state is plain sentence text, no illustration/button.
Interactions: stepper +/- , dropdowns, external-open button.

## D. Settings › Voice

File: `Screenshot_2026-12-08_00_14_11.png`

Layout: Settings shell; one tall card + **Status Chimes** card.

Controls: “Voice chat” toggle on (description: turning off hides voice chat
everywhere). “Agent Voice” dropdown `Ara ∨` + speaker/preview icon to its
right (changing voice plays a sample). “Speed” dropdown `1x ∨`. “Language”
dropdown `Auto-detect ∨`. “Microphone” dropdown `System Default ∨`.
“Submit Keywords” — a full-width input-like box containing a removable tag
chip `submit ×` (voice chats ignore keywords). Status Chimes rows — Task
Sent, Result Arrives, Needs Decision, Error — each: speaker icon + blue
toggle, all on.

Unique vs other Settings pages: preview-play icon buttons beside a
dropdown; token/tag input inside a settings card; per-row sound-preview
icons paired with toggles.

## E. Settings › Models

File: `Screenshot_2026-12-08_00_14_18.png`

Layout: Settings shell; title “Models” + subtitle “Choose which models
appear in the model picker”. **Task Models** card: “Explore Subagent
Model ⓘ” dropdown `Default ∨`. **Projects** card: “Coordinator effort”
dropdown `Low ∨`. Then one long card beginning with a search field
`Add or search model` + circular refresh icon at its right edge, followed
by one row per model, each with a blue toggle (all on in view): Grok 4.7,
Grok 4.6, Composer 2.5, Claude Opus 5.5, Claude Opus 5, Claude Opus 4.8,
Gemini 4 Neon, GPT-6.2 Sol, GPT-6.1 Sol, GPT-6 Sol, Gemini 4 Carbon,
GPT-5.6 Sol, GPT-5.5, Claude Fable 5.2 … (list continues below the fold).

States/interactions: searchable/checkable model list; refresh icon implies
re-fetching the model catalogue. Scrollable long card — the only
Settings page whose card is a genuine long list rather than form rows.

## F. Settings › Agents (three-frame scroll)

Files:

- `Screenshot_2026-12-08_00_14_22.png`
- `Screenshot_2026-12-08_00_14_31.png`
- `Screenshot_2026-12-08_00_14_38.png`

Layout: Settings shell, “Agents” selected; groups **Conversation /
Third-Party Imports / Context and Tools / Execution and Approvals /
Computer Use / Terminal and Editing**, one continuous scroll.

Conversation card: “Submit with Ctrl + Enter” toggle off (Enter = newline,
primary actions move to `Ctrl+Alt+Enter`); dropdowns right-aligned:
“Default Environment” `Last Used ∨`, “Default Model” `Grok Build Default ∨`,
“New Messages” (while agent working) `Queue ∨`, “Manually Sent Messages
from Queue” `Interrupt ∨`; “Auto-Approve Mode Transitions” off — description
notes Plan/Debug switches ask first and **skip if unanswered within 15
seconds** (approval-with-timeout pattern).

Third-Party Imports: “Include Third-Party Plugins, Skills, and Other
Configs” on; “Import Claude Code Conversations” off.

Context and Tools: “Web Search Tool” on; “Auto-Accept Web Search” off
(“Skip approval dialog…”); “Web Fetch Tool” on; “Wait for MCP
Authentication” on (off = skip auth prompt after 30s); “Sync Skills for
Cloud Agents” on.

Execution and Approvals (the approval centre of the product):
“Run Mode” dropdown `Auto-Review (with Sandbox) ∨` — longer description
says most commands run automatically in the sandbox and a classifier runs
for actions that cannot; “allow lists are still respected”, plus an
underlined `Learn more` link inside the row. “Read Access” dropdown
`System ∨`. “File-Deletion Protection” off. “External-File Protection” on.
“Allowlist Options” — collapsible row (chevron ∨ far right) describing
Shell/MCP/Fetch/Read allowlists for Auto mode.

Computer Use (12th-frame only): grey explanatory line “Always-allowed
apps: Grok Build can use these in any chat without asking. Remove one to
be asked again.” then an empty card with centred text “No always-allowed
apps yet. Choose Always Allow when Grok Build asks to use an app.”
Terminal and Editing: “Legacy Terminal Tool” off.

Per-file delta: `00_14_22` = top (Conversation → Context and Tools start).
`00_14_31` = scrolled (Third-Party Imports → Execution and Approvals top,
Allowlist Options cut off). `00_14_38` = scrolled further (Execution and
Approvals fully, Computer Use empty state, Terminal and Editing). One
screen, three scroll offsets.

States: approval-relevant defaults are mostly “ask/classify” rather than
“auto-allow”; empty states are centred grey sentences inside the same card
surface.

## G. Settings › Plan & Usage

File: `Screenshot_2026-12-08_00_14_42.png`

Layout: Settings shell; content is just two side-by-side cards (the page is
otherwise empty white space).

Cards: “Included Usage” with `52%` top-right (small circular status icon
beside it), a thick blue progress bar ~half full, “Resets Jan 7, 2027”
below. “Premium” card: “Cursor, Grok Bot, Grok, and X in one plan, with
more coding usage.” + outlined button `Upgrade to Premium`.

Unique: only Settings page using a two-column card row and a progress bar;
the usage-limit consequence of this screen appears in the chat (group K).

## H. Settings › Appearance (theme, density, typography, motion)

Files:

- `Screenshot_2026-12-08_00_14_47.png`
- `Screenshot_2026-12-08_00_15_04.png`
- `Screenshot_2026-12-08_00_15_11.png`
- `Screenshot_2026-12-08_00_15_19.png`

Layout: Settings shell; groups **Theme / Agent Conversations / Colors /
Typography / High Contrast / Motion / Fun / Privacy** in one scroll.

Theme card: “Theme” dropdown `System ∨` (light/dark/high-contrast).
Agent Conversations: “Tool Call Density” slider (black dot at far left,
end labels `Compact` … `Detailed`); “Chat Width” slider (dot slightly
right of centre, end labels `Narrow` · `780px` · `Wide`); “Code Block
Word Wrap” off; “Themed Diff Backgrounds” on.
Colors: “Hue” slider with grey dot + small pale preview circle at right;
“Intensity” slider dot at left with `0%` value at right; “Reduce
Transparency” off.
Typography: steppers “Zoom” `− 100% +`, “Code Font Size” `− 12 +`;
“UI Font Family” dropdown `System font ∨`; “Code Font Family” dropdown
`System monospace ∨` followed by a **live diff preview** inside the card:
pink deletion row `1  return a + b;`, green addition rows
`1  const result = a + b;` / `2  return result;` (red keywords, blue
identifiers) — the themed-diff colours are themselves the demo.
High Contrast: “Follow System High Contrast” on. Motion: “Reduce Motion”
dropdown `System ∨`. Fun: “Give the Agent a Confetti Cannon” off.
Privacy: “Hide Email Address” off.

Per-file delta: `00_14_47` = top of page (title → Typography start, diff
preview just peeking at the bottom edge, pink). `00_15_04` = scrolled to
Typography/High Contrast/Motion/Fun/Privacy with the full diff preview.
`00_15_11` = same scroll position but the Code Font Family dropdown is
**open**: white searchable menu (`Search fonts` field at top, selected
`System monospace` ✓ with divider, then font names each rendered in its
own face — Monospace, AR PL UMing CN/HK/TW/MBE, Cousine, DejaVu Sans Mono,
Fira Code…), menu extends below the card over following sections.
`00_15_19` = identical to `00_15_04` with the menu closed (near-duplicate).

Unique: sliders with endpoint labels and a mid value label (780px, 0%);
stepper controls; the diff-colour preview; “Fun” section (confetti cannon)
beside Privacy; font menu lists fonts in their own typefaces.

## I. Customize › Marketplace browse (scroll sequence)

Files:

- `Screenshot_2026-12-08_00_15_41.png`
- `Screenshot_2026-12-08_00_15_52.png`
- `Screenshot_2026-12-08_00_15_58.png`

Screen/layout: Main shell with **Customize** selected; content column
centred (~720px). Sticky header block that stays put while the list
scrolls under it (visible unchanged in all three frames): a pale lavender
promo banner (“Meet Grok Bot — AI teammates you can give real work to”,
black circle logo, outlined `Get Grok Bot` pill, `×` dismiss), a search
field `Search Plugins, Skills, MCPs…` with a solid black `Manage` pill
button attached at right, and filter pills: `All` (selected, grey fill),
`Grok Build Marketplace`, `Personal`, `+ Add Marketplace` (all outlined).

Body: category sections, each headed by a ~14px title, listing plugin rows
in two columns: rounded-square app icon, bold-ish name, truncated grey
one-line description, light-grey `Add` pill at the row’s right edge.
Section footers are small grey text links: `Show 5 more`, `Show 26 more`, …

Per-file delta (one long page, three scroll offsets):

- `00_15_41`: **Discover** — horizontal carousel of three larger cards
  (Atlassian, Datadog, Figma) with a circular `>` arrow overlapping the
  right edge; **Featured** — Atlassian, Datadog, Figma, Google Drive +
  “Show 5 more”; **Ecc** — single row + `…` menu at section right;
  **Developer Tools** begins (1Password Developer Tools, Adaption,
  AgentMail, Algolia Productivity) + “Show 34 more”.
- `00_15_52`: **Infrastructure** (Appwrite, AWS Amplify, AWS Core, AWS
  Deployments) + “Show 26 more”; **Security** (Aikido — icon only, no
  description line, Auth0, Apiiro Guardian, Bright Security) + “Show
  25 more”; **Agent Skills & Memory** begins (Adapter, Agent Compatibility,
  CLI for Agents, ClickHouse Loom) + “Show 17 more”.
- `00_15_58`: Agent Skills & Memory repeated at top (scroll overlap proof),
  then **DevOps** (Bitrise, Browserstack, Buildkite, Chrome DevTools for
  Agents) + “Show 16 more”; **Databases** (AWS Databases, Azure Cosmos DB,
  CockroachDB, Elastic) + “Show 13 more”.

States/interactions: browse-only (nothing installed yet → every row says
`Add`); search + source filter pills; `Manage` (black) is the installed-view
entry; `+ Add Marketplace` adds a source. Descriptions are single-line
truncated with ellipsis at a fixed column width.

## J. Marketplace › Figma detail + install modal & installing state

Files:

- `Screenshot_2026-12-08_00_16_17.png`
- `Screenshot_2026-12-08_00_16_24.png`
- `Screenshot_2026-12-08_00_16_31.png`

Screen/layout: Main shell (Customize still selected); workspace header
becomes a breadcrumb `Marketplace › Figma`. Title row: Figma icon in
rounded square + “Figma” (~18px), and at the far right a solid blue pill
`Add to Cursor`. Under it: one-line description (“Turn designs into code,
push UI back to Figma, and create Design, FigJam, and Slides files.”),
metadata row with small icons: publisher `Figma`, `Verified by Grok Build`
(badge icon). **MCPs 1** — one grey full-width row (plug icon + “Figma”).
**Skills 18** — one grey card listing skill rows (lightning icon, monospace-ish
skill name such as `figma-3d-transforms`, `figma-code-connect`,
`figma-design-to-code`, truncated grey description), footer link
`View 13 More`.

Per-file delta:

- `00_16_17`: detail page, not installed (`Add to Cursor` blue button).
- `00_16_24`: clicking it opens a centred modal over a grey scrim: app icon,
  “Figma”, `Figma · Verified by Grok Build`, description, then two radio
  rows in a bordered box — `Add for Myself` (selected, blue radio, user
  account shown as sublabel) and `Add to Project` / `nsnx` (unselected,
  greyed). Footer: outlined `Cancel`, solid black `Add Plugin`. `×` top-right
  of the modal.
- `00_16_31`: same modal in **installing** state — primary button now
  disabled grey `Installing…`; behind the scrim the detail header has
  already flipped to the installed state (`Uninstall` text action,
  `Private ∨` dropdown pill, grey `Try in Chat` pill replacing the blue
  button). Install is optimistic in the header while the modal is still open.

Unique: scope-choosing radio modal (personal vs project) as the install
confirmation; verified-publisher + MCP/skill manifest structure on detail
pages; blue is reserved for this one primary CTA (elsewhere black).

## K. Main IDE chat (split editor) + usage-limit state

File: `Screenshot_2026-12-08_00_42_27.png`

Screen/layout: full IDE window. Left rail (main shell, now with “Pinned ›
General chat 47m”, repo `nsnx` with “No agents yet”, “No Repo”, and the
Grok Build promo card above the user row). Centre column = chat panel with
its own tab strip (`General chat` active pill, `Python review forex bot`,
`+`, right side `IDE ↗` / `…`). Right column = editor panel, tab
`risk.py` + `+`, breadcrumb `src › risk.py`, window controls (`…`, search,
split) top-right.

Chat body (the agent timeline, compact density): grey one-line activity
rows — `Thought 1s` (faded), `Edited risk.py +6 −5` (green/red counts),
repeated Edited rows for `mt5_client.py` (+2, +3, +10, +90 −13 …),
`Read mt5_client.py L165-264`, `Thought 14s`, `Edited engine.py +3`,
`Edited rsi_mean_reversion.py +11 −5`, `Edited test_risk.py +8`,
`Thought 2s`, and `Ran Re-run tests and list project files`. Under the last
activity: tiny icon row (like, dislike, copy, fork) + `1h ago`.
Then the terminal artifact card: **“20 Files Changed”** left, `Review`
text action right; file rows with type icons (requirements.txt +6,
.env.example +8, default.yaml +40, __init__.py +1, all counts green) and
`… Show 16 more`.

Below the card, an in-chat usage-limit banner (the Plan & Usage consequence):
“You’ve hit your usage limit / Premium gives you more Agent usage, plus
Grok Bot, Grok, and X.” with a black `Upgrade to Premium` pill at right.

Editor: Python `risk.py`, line numbers, faded folded-code gutter marks,
syntax colours (red keywords, blue types/numbers), a blue selection
highlight over `def _position_size(` and its first lines.

Composer (bottom-centre, pill-shaped, hairline border): context chips
above/inside it — blue file-reference chips `risk.py L127-130`,
`risk.py L141-147`, `risk.py L141-147`; a floating selection toolbar
hovers just above the composer: `Add to Chat  Ctrl L` | `Add to Side
Chat  Ctrl Shift S` (keyboard hints as tiny grey kbd chips). Inside the
composer right side: `Auto ∨` model/mode dropdown, microphone icon, black
circular waveform (voice) button. Under the composer: `This Computer ∨`
environment selector (+ tiny spinner at far right).

States: completed turn (timestamped, reaction row), interrupted-by-quota
error state (usage limit), editor selection active. Unique in batch: the
only frame where chat and a code editor share the window before the
right-hand pane becomes Files/Changes/Canvas (groups L–R).

## L. General-chat conversation + composer mode system & popovers

Files:

- `Screenshot_2026-12-08_00_43_24.png`
- `Screenshot_2026-12-08_00_43_31.png`
- `Screenshot_2026-12-08_00_43_37.png`
- `Screenshot_2026-12-08_00_43_42.png`
- `Screenshot_2026-12-08_00_43_50.png`
- `Screenshot_2026-12-08_00_44_05.png`
- `Screenshot_2026-12-08_00_44_15.png`

Screen/layout (shared): Main shell; centre chat column is now full-width
(the right editor pane is closed) with a centred reading column (~780px —
matches the Appearance “Chat Width 780px” default). Same tool-trace listing
as group K, reaction row + `1h ago`, same “20 Files Changed / Review” card.
Far-right edge: a slim context rail headed `On nsnx` with icon rows
**Files / Changes / Terminal / Browser / Canvas / Side Chat** — these open
the right-hand panes seen in groups M/N/Q. Bottom: composer pill
`Send follow-up`, `+` button left, `Auto ∨` + mic + black waveform button
right, `This Computer ∨` underneath, and a small outlined `Resume` pill
floating just above the composer (visible whenever no mode chip is set —
the turn was quota-interrupted, so “Resume” is the continued-run affordance).

Composer mode chips (the `/`-command modes become coloured inline chips at
the composer’s left edge, each with an × to remove):

- `00_43_24`: pink/red tinted chip `Debug ×` + typed text “Debug issues”.
- `00_43_31`: purple/lavender chip `Multitask ×` (“Coordinate tasks” being
  typed); OS “Screenshot taken” toast top-right (not app UI).
- `00_43_42`: green tinted chip `Ask ×` + placeholder “Ask questions” —
  chip applied, popover closed.

`+` (attach/mode) popover — `00_43_37`: white rounded menu anchored above
the composer, header search field `Search skills, context, chats…`, rows
with small coloured icons: `Plan — Generate an implementation plan`
(orange), `Debug — Pinpoint the root cause of an issue` (red),
`Multitask — Orchestrate multiple subagents in parallel` (purple),
`Ask — Answer questions without making edits` (green, currently
highlighted/selected grey), a divider, then `Attach` (paperclip) and
`MCP` with a `>` submenu arrow. Choosing a row collapses it into the
coloured composer chip (see `00_43_31`/`00_43_42`).

`MCP` submenu popover — `00_43_50`: replaces the menu body; header now has
a back arrow + `Search MCPs…` and a `Manage ↗` action at right. One row per
MCP server with icon, name, status text, and per-row control: Origin
(toggle on), Cursor Subscriptions (on), **Context7 — “Needs Authentication”**
with blue `Sign In` link, Playwright (on), **Telegram — “Error” in red**
with `Show Output` link, Chrome DevTools (on); small ⓘ icons beside each
toggle. This is the batch’s clearest error/auth state surface.

Per-file delta otherwise: `00_44_05` and `00_44_15` are the clean base
state (no chip, no popover) — near-duplicates of each other. So: one
conversation, two base frames, two chip-applied frames (`00_43_24` Debug,
`00_43_31` Multitask — plus the applied Ask chip at `00_43_42`), one
`+`-popover frame (`00_43_37`), one MCP-submenu frame (`00_43_50`).
Verified individually: `00_44_21` is **not** a base frame — it is the
Files-pane streaming frame in group M.

States: idle/completed turn with `Resume`; empty composer vs text-entered
(mic/waveform button stays black-circular throughout); error + needs-auth
rows in MCP popover. Keyboard hint visible only via Settings text here
(`Ctrl+RightArrow` partial accept is in group A); the `+` popover is the
mouse equivalent of typing `/`.

## M. Chat + Files pane (streaming)

File: `Screenshot_2026-12-08_00_44_21.png`

Layout: chat column left (same trace, now ending with a faded
“Planning next moves” — a turn is **in flight**), right pane opened from the
“On nsnx” rail as a tabbed panel: tab `Files` (active grey pill) + `+`,
back/forward arrows under it. The composer’s right button is now a black
circle with a white **stop square** (streaming state) instead of the
waveform. OS toast top-right (not app UI).

Files pane content: search field `Files, Folders…`; two action rows with
icons `Browse Files`, `New File`; section `Recents` listing file rows —
type icon, filename, grey folder suffix: `risk.py  src`, `mt5_client.py  src`,
`pytest.ini`, `test_risk.py  tests`, `README.md`. Mostly empty pane below —
the pane is a launcher/recents surface, not a tree.

Unique: recents-with-folder-suffix rows; stop-button swap as the universal
“agent is streaming” signal in the composer.

## N. Chat answer + Changes diff pane (selection & view-switch menu)

Files:

- `Screenshot_2026-12-08_00_44_52.png`
- `Screenshot_2026-12-08_00_45_01.png`
- `Screenshot_2026-12-08_00_45_20.png`
- `Screenshot_2026-12-08_00_45_39.png`

Shared layout: chat left now shows the completed assistant answer in prose
markdown — bold lead-in “Recommendation: Python + MetaTrader 5, not Go.”,
paragraphs, a `What we’ll build` bold subhead with a bullet list, closing
line “Approve the plan and I’ll start scaffolding.” Reaction row now reads
`Just now`. The “20 Files Changed” card sits below the answer. Note: despite
the approval-requesting prose there are **no Approve/Reject buttons** — the
next action is typing in `Send follow-up`.

Per-file delta:

- `00_44_52`: chat full-width, right rail (On nsnx: Files/Changes/…) visible,
  composer focused (caret in “Send follow-up”); no right pane open this frame.
- `00_45_01`: **Changes** pane open on the right (tab `Changes` + `+`;
  expand/split icons top-right). Sub-header: `Last Agent Turn +1552 ∨`
  (turn-scoped diff selector) with `…`/split icons. First file diff:
  `config/default.yaml  +40` header with green `New` tag at right; entire
  file tinted pale mint (new file), line numbers, YAML syntax colours
  (green keys, purple strings, maroon numbers). Second file header peeking
  at the bottom: `src/strategies/__init__.py  +5  New`.
- `00_45_20`: same split, window captured slightly cropped/shifted (desktop
  peeking at the right edge — capture artefact, not UI); a text selection
  (system selection renders vivid purple here) covers YAML lines 14–21
  inside the diff, and a small floating white pill toolbar appears at the
  selection’s edge: `Add to Chat  Ctrl L` | `Add to Side Chat  Ctrl Shift S`
  — identical affordance to the editor-selection toolbar in group K, now
  in a diff view. Verified individually as the selection frame.
- `00_45_39`: same cropped split, selection gone, and the
  “Last Agent Turn” selector’s **dropdown is open**: white shadow card
  anchored under the selector with rows `Last Agent Turn +1552` ✓,
  `Uncommitted`, `Staged`, `Unstaged`, `Commits ›`, overlapping the diff.

States: completed answer; new-file diffs fully green with `New` tags;
turn-scoped vs working-tree-scoped diff switching.

## O. Chat overflow menu, inline diff, new-messages pill (streaming catch-up)

File: `Screenshot_2026-12-08_01_03_49.png` (verified individually)

Screen/layout: chat full-width (no right pane), rail time now `4m`, the
conversation has continued past group N — a later user follow-up and answer
are in the transcript. Content, top to bottom:

- An **inline expanded diff** inside the transcript (not a side pane):
  header `Edited mt5_client.py +1 −1 ∨`, code block lines 4–10 with line 7
  as a pink deletion (`- from datetime import datetime`) over a green
  addition (`+ from datetime import datetime, timezone`).
- Activity rows `Edited mt5_client.py`, `Ran Re-run tests and list project
  files`, then collapsible `Thought briefly ∨` **expanded** to reveal the
  agent’s internal reasoning in grey prose (“I’ve created the plan. I
  should give the user a clear summary of the recommendation and wait for
  them to approve before executing.”), followed by the same final
  Recommendation answer as group N.
- Reaction row (like/dislike/copy/fork, no timestamp visible).
- A right-aligned light-grey **user bubble**: “so now how can i actually
  package this should it not have a web interface for it whther it will
  use next js or fast api or djangoo with templates i dont know”.
- `Worked for 1m 9s ∨` duration row for that follow-up turn.
- Floating pale-blue pill mid-transcript: `↓ 5 New Messages ×` (new
  streamed messages arrived while the user was scrolled up), and a
  circular jump-to-bottom `↓` button just above the composer.
- Composer `Send follow-up` with `Auto ∨`, mic, black waveform button;
  `This Computer ∨` below.

Workspace `…` menu (open at top-right, anchored under the active `…`
button): `Split Down Ctrl+Shift+D`, `Split Right Ctrl+D`, divider,
`Unpin`, `Rename`, `Mark as Unread`, divider, `Fork`, `Move to ›`
(hovered — its flyout card reads “No destinations available / No
compatible environments are currently available”), `Copy ›`, divider,
`Archive Ctrl+Shift+E`. Keyboard shortcuts shown right-aligned in muted
grey.

This frame precedes group P: the split sequence begins 7 seconds later
(`01_03_56`).

States: streaming-while-scrolled (new-messages pill + jump-to-bottom),
expanded thought transparency, disabled `Move to` submenu (empty-state
flyout), nothing destructive without the menu.

## P. Split panes: recursive New Agent empty states (split right/down growth)

Files:

- `Screenshot_2026-12-08_01_03_56.png`
- `Screenshot_2026-12-08_01_04_04.png`
- `Screenshot_2026-12-08_01_04_28.png`
- `Screenshot_2026-12-08_01_04_58.png`
- `Screenshot_2026-12-08_01_05_09.png`
- `Screenshot_2026-12-08_01_05_13.png`

Shared empty-pane anatomy (every pane is a full independent chat surface):
grey pill tab at top-left (`New Agent`, or `General chat` for the original),
`…` at top-right of the pane; the composer block sits low-centre — above it
two small selectors `nsnx ∨` and `This Computer ∨`; a large rounded-rectangle
composer with placeholder “Plan, Build, / for skills, @ for context”,
`+` circle bottom-left inside, `Auto ∨` + mic + black waveform circle
bottom-right; beneath the composer two outline pills `Plan New Idea
⇧Tab` and `Multitask`; beneath those, suggestion rows (small icon squircle,
bold label, grey description, hairline separators): `Deploy my prototype —
Put a project on a shareable live link`, `Review my database — Check
schema, indexes, and risky access rules`, `Start with a plan — Align on
implementation before writing code`, `Debug an issue — Find root causes
and fix tricky bugs` (4th row only fits in wider panes).

Per-file progression (the batch’s clearest interaction sequence):

- `01_03_56`: **Split Down** — original General chat on top now ends with a
  slim card “1 File Changed / mt5_forex_bot_….plan.md  +60 −84 / Review”;
  one empty New Agent pane below it.
- `01_04_04`: **Split Right** applied to the top pane — General chat left
  (now showing the later “Packaging: one Python package with `nsnx serve`
  …” answer + same plan card, `4m ago`) and a New Agent pane at top-right,
  while the bottom New Agent pane from the previous frame remains,
  spanning the full width below both.
- `01_04_28`: two empty New Agent panes side by side (the General chat
  closed/replaced); right pane’s composer caret is active.
- `01_04_58`: three columns on top, another New Agent below the right
  column; the top-right pane’s `…` menu is **open** with the minimal
  pane-menu variant: `Split Down  Ctrl+Shift+D`, `Split Right  Ctrl+D`
  (highlighted), `Close Panel  Ctrl+Shift+W`-style `Ctrl+W` — note: this
  pane-menu has only split/close entries, unlike the full chat menu in
  group O.
- `01_05_09`: four columns across the top + one below centre (5 panes);
  same pane menu open at top-right.
- `01_05_13`: further splitting — at least six panes in an irregular
  nested grid (a narrow left column, two middle columns, two stacked
  right panes, one at bottom-centre); suggestion text truncates/elides
  (“Deploy my pr…”, “Review my da…”, “Start with …”) as panes shrink;
  controls wrap (`Multitask` pill drops to its own line in the narrowest
  pane) but nothing disappears.

States: empty/new-chat state in every pane; no loading. Unique: panes are
fully recursive chat surfaces (not tabs), splits compose horizontally and
vertically in the same window, and the empty state scales down by
truncation rather than collapsing to a compact form.

## Q. New Chat + Canvas pane (empty canvas)

File: `Screenshot_2026-12-08_01_15_55.png`

Layout: main shell, **New Chat** selected in the rail. Workspace split two
columns. Left = new-chat surface: the same low-centre composer as group P,
but with a typed slash command — orange `/canvas` token + “Make me a
canvas that” (unfinished) — and because text is present the composer’s
right button becomes a black circle with a white **up-arrow (send)**
instead of the waveform. Below the composer: `Plan New Idea ⇧Tab` /
`Multitask` pills and the same four suggestion rows. At the very bottom of
the left column, a footer strip appears that replaces suggestions in other
states: Claude-code logo → `···` → Grok logo, “Import your Claude Code
conversations / Sync your chats and continue them in Grok Build”.

Right = **Canvas** pane: tabs `± Changes` (inactive) and `Canvas` (active
grey pill with pen-nib icon) + `+`; pane sub-header “Canvas” + list icon
top-right. Body is a centred empty state: small pen-icon in a rounded
outline square, “Create a New Canvas” (medium, ~14px), grey subtext “Build
a dashboard, document, or other artifact”, and a light-grey pill button
`New Canvas`.

States: empty canvas (pre-creation), send-ready composer. Interaction
implied: `/canvas` slash command in chat creates/populates the Canvas pane;
`New Canvas` creates one directly.

## R. “Dummy data canvas” chat — streaming while Canvas pane still empty

Files:

- `Screenshot_2026-12-08_01_16_13.png`
- `Screenshot_2026-12-08_01_16_17.png`

Layout: same two-column split as group Q. Left chat is now a named
conversation — tab `Dummy data canvas`, rail shows it selected (`1m`) above
the older `Use the code-review plugin in… 33m`. User bubble (right-aligned,
light grey) reads “/canvas Make me a canvas that has dammy data” (orange
`/canvas` token inside the bubble). Assistant turn in flight: black
preamble sentence (“I’ll create a canvas with dummy data — reading the
canvas skill and SDK types first so it matches the expected format.”),
then grey activity lines, composer in **streaming/stop** state (black
circle, white stop square), placeholder `Send follow-up`. Right Canvas pane
unchanged: still the “Create a New Canvas” empty state.

Per-file delta (streaming progression):

- `01_16_13`: `Thought 1s`; `Exploring 3 files` (present-progressive);
  `Using canvas`; a faded “Planning next moves” at the bottom edge.
- `01_16_17`: activity lines have completed/expanded — `Explored 3 files`
  (past tense), a fuller black sentence “Using the canvas skill — checking
  SDK exports and whether any canvases already exist.”, `Exploring 4 files,
  2 searches ›` (expandable row), `Reading chart-primitives.d.ts`. OS
  screenshot toast overlays top-right (not app UI).

Unique: activity verbs flip tense as steps complete (Exploring → Explored);
the artifact pane stays empty for the whole observed streaming window —
no skeleton in the Canvas pane, creation is a discrete later event.

---

## Batch patterns

### Recurring layout system

1. **Three surfaces, one shell.** Settings (rail + centred ~680px form
   column), main workspace (rail + centred ~780px chat column + optional
   right pane), and the marketplace (rail + centred ~720px browse column).
   The right-hand pane — editor, Files, Changes, or Canvas — is always a
   tabbed column (`Tab pill +  …  expand/split icons`) docked beside the
   chat, never a modal. Panes split recursively (Split Right/Down), each
   split pane being a complete chat surface.
2. **Sticky composer, scrolling transcript.** The composer pill is pinned
   to the bottom of its pane with the environment selector
   (`This Computer ∨`) tucked underneath it; transcripts scroll above it.
   Marketplace Settings pages invert this: sticky search/filter header,
   scrolling card list beneath.
3. **Cards-in-a-column for settings.** Every settings group is one rounded
   card of label/description rows with the control pinned right; section
   eyebrows sit above the card. No Save buttons — toggles, dropdowns,
   steppers and sliders commit immediately.
4. **Activity-first transcript.** Agent work is rendered as compact grey
   one-liners (`Thought 14s`, `Edited file +N −M`, `Read file Lx-y`, `Ran …`)
   in chronological flow, with `+green/−red` diff counts inline in the
   line itself; the final prose answer and a “Files Changed” summary card
   terminate the turn.

### Colour palette (light theme)

- Backgrounds: white page, `#f5f5f4`-ish rail and selected-pill grey,
  `#f7f7f7` cards, hairline `#e5e5e3` dividers. Text: near-black labels,
  mid-grey (`#6b6b68`-ish) descriptions/activity lines, lighter grey for
  past-tense/completed activity.
- Accents: royal-blue toggles and primary CTAs (`Add to Cursor`), black
  pills for the main action of a surface (Manage, Add Plugin, Upgrade,
  voice/send buttons), pale lavender for the Grok Bot promo banner.
- Mode-chip families are colour-coded everywhere they appear: Plan =
  orange, Debug = pink/red, Ask = green, Multitask = purple; `/canvas` is
  orange text in both composer and user bubble.
- Diffs: additions pale mint `#dcf7e3`-ish full-row tint with green `+N`
  counts and a green `New` tag; deletions pale pink with red `−N`.
  Syntax: red keywords, blue identifiers/types/numbers, purple strings.
- Status colours are used sparingly and literally: red only for errors
  (Telegram “Error”, −N counts, Debug chip), blue links for recovery
  actions (Sign In, Show Output).

### Component inventory

- **Toggles** (blue on / grey off) — the default settings control.
- **Dropdown pills** — small white outlined `Value ∨` buttons; open menu =
  white shadow card, grey-filled selected row with trailing ✓.
- **Searchable menus** — font picker and MCP picker add a search field at
  the menu top; font rows render in their own typeface.
- **Steppers** (`− value +`), **sliders** with endpoint labels
  (Compact/Detailed, Narrow/780px/Wide) and live value (0%), **numeric/text
  inputs** right-aligned in rows, **tag/token input** (submit keywords),
  **radio-card modal** (personal vs project install scope).
- **Composer pill** — `+` button, mode chip(s) with ×, free text,
  `Auto ∨` model selector, mic, and a circular black action button that
  swaps by state: waveform (voice, empty), up-arrow (send, text present),
  stop square (streaming).
- **Popover above composer** (from `+`) — search header + colour-icon mode
  rows (Plan/Debug/Multitask/Ask), Attach, MCP › submenu with per-server
  toggle/status rows and Sign In / Show Output recovery links.
- **Floating selection toolbar** — `Add to Chat Ctrl L | Add to Side Chat
  Ctrl Shift S` pill anchored to editor/diff text selections, with tiny
  grey kbd chips.
- **Files-changed card** — “N Files Changed”, `Review` action, per-file icon
  + green count rows, `Show N more` expander.
- **Context chips** in composer (`risk.py L141-147`) and **user bubbles**
  (right-aligned light-grey rounded rect) vs left-aligned assistant prose.
- **Menus**: chat `…` menu (Split Down/Right with shortcuts, Unpin, Rename,
  Mark as Unread, Fork, Move to ›, Copy ›, Archive) vs minimal pane `…`
  menu (Split Down/Right, Close Panel); diff-scope dropdown (Last Agent
  Turn / Uncommitted / Staged / Unstaged / Commits ›).
- **Empty states as centred grey sentences** inside the normal card/pane
  surface (“No Grok Build-managed worktrees…”, “No always-allowed apps
  yet…”, “No destinations available” flyout), plus one illustrated empty
  state (Canvas: icon in outline square + title + subtext + button).
- **Progress**: thin blue usage bar with `%` and reset date; `Installing…`
  disabled button text; tiny spinner rings (Getting Started 1/3, under
  composer).

### The 5 most important UX details a reimplementation must match

1. **The composer is a mode system, not a text box.** Modes (Plan/Debug/
   Multitask/Ask, plus slash commands like `/canvas`) insert as coloured
   chips with × at the composer’s left; the `+` popover lists the same
   modes with one-line descriptions, a search field, Attach, and an MCP
   submenu showing live per-server state (on/needs-auth/error with
   Sign In / Show Output). Placeholder text teaches the grammar:
   “Plan, Build, / for skills, @ for context”. The circular button’s icon
   (waveform → up-arrow → stop-square) is the only streaming affordance.
2. **Agent work is legible as a compressed activity log.** One grey line
   per step with inline `+green −red` counts, thinking shown as timed
   “Thought Ns” rows that can expand to reveal reasoning, verbs that flip
   tense when a step completes, and each turn closed by reaction icons,
   a duration (“Worked for 1m 9s”), and a Files-Changed card with Review.
   A reimplementation that streams only final prose loses the product’s
   core trust surface.
3. **Approvals are settings, defaults, and timeouts — not dialogs.**
   Run Mode = Auto-Review (with Sandbox) + classifier, Auto-Accept Web
   Search off, mode transitions ask but auto-skip after 15s, MCP auth
   waits or skips after 30s, file-deletion/external-file protections are
   independent toggles, and “always-allowed apps” start empty. In-chat,
   plan approval is requested in prose with no buttons; continuation after
   a quota cut-off is a single `Resume` pill above the composer.
4. **Right pane is a swappable, splittable workspace.** Files / Changes /
   Terminal / Browser / Canvas / Side Chat dock beside the chat as tabs;
   Changes diffs are scoped (Last Agent Turn +N / Uncommitted / Staged /
   Unstaged / Commits), new files are fully mint-tinted with a `New` tag,
   and any editor/diff selection gains the Add-to-Chat /
   Add-to-Side-Chat floating pill with `Ctrl L` / `Ctrl+Shift+S` hints.
   Chat panes themselves split right/down recursively, each a full chat
   surface whose empty state truncates rather than collapses.
5. **Settings commit instantly in a single card grammar.** Label +
   grey description + right-aligned control (blue toggle, `Value ∨` pill,
   stepper, slider, or input) inside one pale card per section — no Save,
   no forms, no modals. The same grammar carries the approval centre
   (group F), the model picker list, and appearance controls including
   Tool Call Density and Chat Width sliders that directly govern the
   chat surfaces in groups K–R; matching those two sliders’ visible
   effects matters more than any individual toggle.
