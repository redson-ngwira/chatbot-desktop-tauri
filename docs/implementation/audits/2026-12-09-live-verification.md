# Live verification — Code workspace (2026-12-09)

Live run of the Tauri app on Linux (this machine, headless Xvfb),
driven by synthetic X11 input (`xdotool`) and verified against
screenshots plus the on-disk store/manifests. This exercises the
2026-12-09 addendum in
`docs/decisions/2026-12-08-agent-backend-enterprise-structure.md`
(cancellation, checkpoints, approved-shell) plus the previously
verified read_file turn. All five planned scenarios were exercised;
outcomes below distinguish **observed** from **not observed** exactly.
Per `AGENTS.md` evidence definitions, this promotes only the flows
named here (env-provider path, Linux) to *verified*; everything else
stays *implemented-unverified*.

## Setup (exact commands / env)

Tree state: HEAD `6ba06af` at start (clean tree). During the run,
concurrent sessions edited the shared working tree (Vite HMR reloads
observed in the dev log, `git status` dirty at close — not by this
verification; no feature code was edited here). The frontend dist
was built at 14:52 and the Rust binary rebuilt at 14:58 from the
tree as it stood then; it is therefore "working tree at build time",
not a pristine `6ba06af` checkout.

Temp workspace (all state throwaway, nothing written to the real
profile):

```
/tmp/opencode/live-verify-20261209/
  project/            marker.txt ("MARKER-XYZZY-42\n"),
                      notes.txt ("original-notes\n")
  xdg-data/com.redchats.desktop.tauri/   (XDG_DATA_HOME override)
      agent/threads.json, agent/projects.json, checkpoints/
      cookies.json + cookies/  (copied from the real profile;
                                contents never read or printed)
  mock-extended.py    screenshots/   logs/
```

Provider: the shipped `scripts/mock-openai-sse.py` cannot emit edit,
shell, or slow streams, so a throwaway extended copy
(`/tmp/opencode/live-verify-20261209/mock-extended.py`, shipped
script preserved for the default `read_file` path) adds prompt-keyed
modes on the **last** user message: `EDITFILE` → `write_file` on the
existing `notes.txt`; `SHELLCMD` → `shell` `touch shell-marker.txt`;
`SLOWTURN` → text chunks 2 s apart (~20 s). (First version keyed on
whole history and was poisoned by earlier SLOWTURN prompts; fixed
and re-run — see scenario 5.)

Launch (final, stable route):

```
npm run build                                   # dist/
cargo clean -p redchats-desktop-tauri
cargo build -p redchats-desktop-tauri           # debug binary
nohup npm run preview > logs/preview.log &      # dist on :5174
python3 mock-extended.py 8917 &                 # loopback mock

DISPLAY=:99 Xvfb :99 -screen 0 1600x1000x24 &
DISPLAY=:99 XDG_DATA_HOME=/tmp/opencode/live-verify-20261209/xdg-data \
  REDCHATS_AGENT_STORE=…/xdg-data/com.redchats.desktop.tauri/agent/threads.json \
  REDCHATS_AGENT_GRANTS=…/agent/grants.json \
  REDCHATS_AGENT_API_KEY=mock \
  REDCHATS_AGENT_BASE_URL=http://127.0.0.1:8917/v1 \
  REDCHATS_AGENT_MODEL=mock \
  ./target/debug/redchats-desktop-tauri &
```

Notes on deviations, all forced by the headless environment:

- `xvfb-run npm run tauri dev` was used first and worked, but Vite
  HMR full-reloads (from concurrent tree edits) kept resetting the
  surface to Chat mid-flow. Switched to `vite preview` serving the
  production dist + the debug binary (which targets the configured
  dev URL `127.0.0.1:5174`); no reloads thereafter. Functionally
  identical UI/bridge code paths.
- The native folder-picker dialog renders unpainted under bare
  Xvfb (no WM) and could not be driven. The temp project's
  registration in `agent/projects.json` (the same file the picker
  writes: `[{"path": "…/project", "name": "live-verify-project"}]`)
  was seeded by hand before relaunch; everything after that
  (select repo → New Chat → send → tools → approval) was driven
  through the real UI.
- Bare Xvfb has no window manager: the webview intermittently
  paints black after surface switches. Reliable recipe found:
  raise+focus the window, click, then a small move/resize nudge to
  force repaint. Screenshots via ImageMagick `import -window root`
  (no maim/scrot on this machine; `import` + `xdotool` present).
- Signed-in surface in the temp profile comes from the copied
  cookie files; without them the app shows the signed-out splash
  (first-launch screenshot 01).
- No billable or real-provider model calls were made; all model
  traffic went to the loopback mock. No `git add`/commit performed.
  All verification processes (app, preview, mock, Xvfb) were killed
  at the end; the user's pre-existing app instance was left running.

## Scenario outcomes

### 1. App loads signed-in; Agent tab shows real (empty) session list — OBSERVED

Chat surface loads signed-in (`02c-agent-tab-repaint.png`,
`12-preview-launch.png`: "What's on your mind, redson?", account
chip, gateway model list). Agent tab then shows the real Rust-backed
list from the temp store: seeded repo with "No agents yet" and no
sessions (`09-agent-recipe.png`, `13-agent-stable.png`). Not mock
fixtures — the store file did not exist before launch.

### 2. Mock tool call (read_file) renders and persists — OBSERVED

New Chat created a real session (`14-new-chat2.png`: sidebar entry +
tab). Sending "Please read marker.txt and tell me what it says"
produced, in the mock log, round 1 `(system,user)` → tool execution
→ round 2 `(system,user,tool)`, and in the UI the tool row
`Read marker.txt ›` plus final reply
"The file says: marker.txt: MARKER-XYZZY-42."
(`16-after-send.png`). Persisted in `threads.json` as thread
`new-chat-1`, `status: done`, `root` = temp project, messages:
user → tool (`detail: MARKER-XYZZY-42`) → assistant with the quoted
reply.

### 3. Cancellation (Stop during a slow turn) — OBSERVED (with timing caveat)

`SLOWTURN` streams chunks 2 s apart; socket-live deltas paint
incrementally (`22-after-stop.png` shows partial text mid-stream).
Three attempts:

- Attempts 1–2: Stop clicks landed on the model selector (the open
  Changes pane covers the composer's right edge, where the Stop
  button renders after the model menu) or after the stream had
  already completed; both turns finished naturally with complete
  assistant rows. Inconclusive by timing, recorded honestly.
- Attempt 3 (pane closed, click ~4–5 s into the stream at the
  Stop button visible in `31-slow3-streaming.png`): the turn
  settled with **no assistant completion appended** — the store
  shows the user message only (`user-12`), thread `status: done`,
  composer idle (`33-slow4-stop.png`), no hang. This matches the
  documented `TurnOutcome::Cancelled` semantics. The mock saw no
  client disconnect (writes kept buffering), so the precise seam at
  which the flag was observed during the env-provider stream read
  is not established by this run — only the outcome (settled, no
  completion, no hang) is claimed.

### 4. Checkpoint on edit (pre-edit snapshot) — OBSERVED (store); UI listing NOT observed

`EDITFILE` → `write_file notes.txt`: UI shows `Wrote notes.txt ›`
(`18-after-edit.png`), file content became `edited-by-mock`, and
`<app-data>/checkpoints/manifest.json` gained exactly one entry
before the write: `checkpoint-1-afef7ed31bcc066e`, path `notes.txt`,
15 bytes, sha256 `afef7ed3…f50` matching the blob
`blobs/checkpoint-1-….bin`, whose content is the original
`original-notes\n`. The Changes pane opened but showed only
"No changes to review" (`19-changes-pane.png`); no checkpoint
section was reachable by scrolling, so the pane listing/restore/
delete UI remains **not exercised** (manifest-level evidence only).

### 5. Guardian approval for shell — OBSERVED

`SHELLCMD` → `shell` `touch shell-marker.txt` (mutating,
non-allowlisted). The turn rendered the pending tool row
`Ran touch shell-marker.txt ›` and the approval card
"Run shell? — touch shell-marker.txt — [Approve once] [Reject]"
(`35-shell2.png`) without executing (no `shell-marker.txt` on disk
at that point). After clicking **Approve once**, the card cleared,
an executed tool row was appended (`36-approved.png`), and
`shell-marker.txt` (0 bytes) existed in the project. Store confirms both halves: tool row detail
"guardian requires approval for this command; not executed", then
a `tool-approved-1` row. (The shipped mock could not emit this;
the extended throwaway copy did. Reject path and Always-grant
persistence were not clicked.)

## Evidence index

Screenshots (under `/tmp/opencode/live-verify-20261209/screenshots/`,
not committed — paths only):

| File | Shows |
|---|---|
| `01-launch.png` | first load, signed-out splash (pre-cookie-connect) |
| `02c-agent-tab-repaint.png`, `12-preview-launch.png` | signed-in Chat surface |
| `09-agent-recipe.png`, `13-agent-stable.png` | Agent tab, real empty session list, seeded project |
| `14-new-chat2.png` | real session created under project |
| `16-after-send.png` | read_file tool row + final reply |
| `18-after-edit.png` | write_file tool row + reply |
| `19-changes-pane.png` | Changes pane: "No changes to review" (no checkpoint section) |
| `22-after-stop.png`, `31-slow3-streaming.png` | incremental streaming; Stop button visible |
| `33-slow4-stop.png` | cancelled turn settled, composer idle |
| `35-shell2.png` | guardian approval card for `touch shell-marker.txt` |
| `36-approved.png` | post-approval executed tool row |

Store/manifest evidence (temp app-data, quoted above):

- `agent/threads.json`: 3 threads (`new-chat-1/2/3`), all
  `status: done`; per-message kinds/text as detailed per scenario.
  Cancelled turn = user-only tail. Approval = guardian tool row +
  `tool-approved-1` row.
- `checkpoints/manifest.json` + blob: one entry, sha256 matches
  blob, blob = pre-edit `notes.txt` content.
- `project/`: `marker.txt` unchanged, `notes.txt` =
  `edited-by-mock\n`, `shell-marker.txt` created 15:13 by the
  approved shell call.
- Mock log (`logs/mock.log`): round1/round2 role sequences per
  turn; no disconnect lines.

## Remaining unverified (precise)

- **Real provider / gateway path**: untouched by design (no
  credentials, no billable calls). Env-provider (loopback mock)
  only. The signed-in gateway turn path (incl. B-PLAN: no
  tools/system prompt) remains as previously recorded.
- **Checkpoint UI**: pane listing, restore, and delete via the
  Changes pane not exercised (section not reachable in this run);
  only the turn-loop snapshot + manifest/blob verified.
- **Approval variants**: Reject and Approve-always (grant
  persistence in `grants.json`) not clicked; forbidden-command and
  sandbox-unavailable outcomes not exercised live.
- **Cancellation mechanism timing**: outcome verified (settled, no
  completion appended, no hang) on the fast-click attempt; the
  seam placement inside the streaming read is inferred, not
  instrumented. Cancellation during tool execution (not stream
  read) untested.
- **Native folder picker / repo onboarding dialog**: unusable
  headless here; project registration was seeded into
  `projects.json` instead.
- **macOS / Windows**: no evidence (Linux only, per-OS columns
  stay red). Unsigned releases unchanged.
- **Working-tree drift**: binary/dist were built mid-run from a
  tree being concurrently edited by other sessions; results apply
  to that build, and should be re-run against a frozen tree before
  being cited for a specific commit.

## Verdict

On Linux, against the loopback mock provider: session creation,
read_file turn with tool-result round-trip, pre-edit checkpoint
snapshot, guardian approval → sandboxed execution, and turn
cancellation settling without completion are **verified live**
(2026-12-09). Checkpoint-pane UI, approval reject/always variants,
real-provider and gateway turns, and all non-Linux platforms remain
**implemented-unverified**.
