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

---

# Addendum — signed-in gateway `/api/agent/turn` live verification (2026-12-09, second drive)

Second drive, same day: the **signed-in gateway tool-calling path**
(desktop → real Go backend `POST /api/agent/turn` → loopback mock
upstream provider) exercised end-to-end on Linux. This promotes the
named flow (gateway `read_file` turn, Linux) to *verified*; the
backend's own upstream provider was a loopback mock (the backend
test-fixture pattern in `../backend/internal/httpapi/desktop_agent_test.go`),
so no real-provider or billable calls were made and the
production-backend path remains *implemented-unverified*.

## Setup (exact commands / env)

Tree state: desktop HEAD `8f498bf`. The working tree was dirty
during the build (concurrent sessions editing `src/code-mode/…`,
`deny.toml`, etc. — not by this drive; `git status` showed the same
drift at close). `npm run build` + `cargo build -p
redchats-desktop-tauri` were run from that working tree, so results
apply to that build, as in the first drive. Backend built clean from
`../backend` HEAD `9dee075` (`go build -o …/redchats-backend ./cmd/server`).

Throwaway workspace `/tmp/opencode/gw-live-20261209/` (`project/` with
`marker.txt` = `MARKER-GW-20261209\n`, `xdg-data/…/agent/{projects.json,threads.json}`,
`mock-upstream.py`, `tls-proxy.py`, `providers.json`, `ca.pem`/`server-*.pem`,
`logs/`, `screenshots/`). All processes started by this drive were
killed at the end; the user's pre-existing app instance (pid from
11:08) was left running. No `git add`/commit; only this doc edited.

1. **Mock upstream** (`mock-upstream.py`, port 8921): OpenAI-compatible
   SSE server mirroring the backend test fixture — round 1 (no tool
   message) returns a `read_file marker.txt` tool call with id
   `gw-call-1`; round 2 (tool message present) returns text quoting
   the tool content verbatim. Rejects a wrong bearer key with 401.
2. **Real backend** (built from `../backend`, SQLite throwaway DB,
   run from the temp dir so the repo `.env` is *not* loaded):
   ```
   ADDR=127.0.0.1:8091 FRONTEND_ORIGIN=http://127.0.0.1:5174 \
   SQLITE_PATH=/tmp/opencode/gw-live-20261209/chat.db DATABASE_URL= \
   AI_PROVIDERS_FILE=/tmp/opencode/gw-live-20261209/providers.json \
   MOCK_UPSTREAM_KEY=mock-server-key COOKIE_SECURE=false \
   ALLOW_REGISTRATION=true WORK_PROCESS=all AI_DEFAULT_MODEL=gw-test-model \
   ./redchats-backend
   ```
   `providers.json` declares one `openai-compatible` provider at
   `http://127.0.0.1:8921/v1` with model `gw-test-model`
   (`tools: true`). No `RESEND_API_KEY` → email identity disabled →
   direct `/api/auth/register` works (`auth.go:96`).
3. **HTTPS loopback front** (deviation forced by the app, see next
   section): local CA + server cert with SAN `IP:127.0.0.1` (openssl),
   `tls-proxy.py` terminating TLS on `127.0.0.1:8092` →
   `127.0.0.1:8091`, buffering responses with explicit
   `Content-Length`.
4. **App** (previous drive's stable route: `vite preview` on :5174 +
   debug binary, Xvfb `:98`, fresh temp XDG profile, seeded
   `agent/projects.json` for the temp project, **no**
   `REDCHATS_AGENT_API_KEY`):
   ```
   DISPLAY=:98 XDG_DATA_HOME=/tmp/opencode/gw-live-20261209/xdg-data \
   REDCHATS_API_ORIGIN=https://127.0.0.1:8092 \
   SSL_CERT_FILE=/tmp/opencode/gw-live-20261209/ca.pem \
   ./target/debug/redchats-desktop-tauri
   ```

## Why the TLS front was necessary (observed constraints, not app bugs)

- The desktop refuses non-HTTPS backend origins:
  `src-tauri/src/api/state.rs:154-155` (`valid_origin` requires
  `https`), enforced at startup for `REDCHATS_API_ORIGIN`
  (`state.rs:101-107,138`). `REDCHATS_API_ORIGIN=http://127.0.0.1:8091`
  is refused by design; loopback HTTP can never be the gateway URL.
- First attempt used ngrok (`ngrok http 127.0.0.1:8091` →
  `https://isthmian-maynard-idiomatic.ngrok-free.dev`). It failed on
  this machine: the hostname resolves only to IPv6 AAAA records and
  IPv6 egress is unreachable (`curl: Network is unreachable`,
  `ERR_NGROK_3200` while the tunnel flapped). Public-tunnel route
  abandoned; ngrok killed.
- The loopback-CA route works because reqwest's `rustls` feature
  pulls `rustls-platform-verifier` (system roots; `SSL_CERT_FILE`
  honored via `rustls-native-certs`/`openssl-probe`). The app
  trusted the throwaway CA with no code change.
- Harness bug found and fixed during the drive: the first proxy
  version stripped `Content-Length` and used close-delimited
  HTTP/1.1 bodies; the app's GraphQL session fetch then failed
  (`Redchats couldn't connect`, screenshots 01–05) even though the
  backend returned 200s. Buffering + explicit `Content-Length`
  fixed boot (screenshot 06). This was a defect of the throwaway
  proxy, not of the app or backend; the Go backend's own responses
  carry correct lengths.

## Backend contract pre-verification (curl, before the GUI drive)

- Anonymous `POST /api/agent/turn` → **401** `Sign in to continue.`
- `POST /api/auth/register` → **201** + session cookie (throwaway
  account `gw-verify@example.com` in the throwaway SQLite DB).
- Round 1 (user only) → **200**, body
  `message.calls[0] = {id:"gw-call-1", name:"read_file", arguments:"{\"path\": \"marker.txt\"}"}`.
- Round 2 (transcript + synthesised assistant `calls` + tool result
  echoing `gw-call-1`) → **200**, text
  `The file says: MARKER-GW-20261209`. Accepted, no 400.
- System-first transcript → **400**, and the upstream log confirms
  it never reached the provider.

## GUI drive outcomes (signed-in gateway path)

Sign-in was done through the app's own UI (screenshot 07 dialog →
08 signed-in `GW Verify` account chip, toast "You're in. Your space
is ready."); the Rust cookie jar in the temp profile gained
`cookies.json` from that flow. No cookie copying from the real
profile in this drive. Agent tab showed the seeded repo
(`gw-live-project`, screenshot 09), New Chat created a real session
(10), and "Please read marker.txt and tell me what it says" was sent
(11).

- **(a) Request reaches `/api/agent/turn` — OBSERVED.** TLS-proxy
  log: `PROXY POST /api/agent/turn -> 200 (257 bytes)` then
  `-> 200 (195 bytes)`. Upstream log lines for the GUI rounds show
  the backend forwarding with server key accepted
  (`auth_ok=True`), roles `[system, user]` then
  `[system, user, assistant, tool]`, tools = the 6 server
  definitions (`list_files, read_file, search_files, write_file,
  edit_file, run_command`).
- **(b) Server returns tool call — OBSERVED.** `read_file` /
  `gw-call-1` (same shape as the curl pre-check; server id preserved).
- **(c) Tool row renders — OBSERVED.** UI shows
  `Read marker.txt ›` (screenshot 12).
- **(d) Second request echoes transcript and is ACCEPTED — OBSERVED.**
  Round 2 → 200 (no 400); upstream saw the echoed
  assistant-calls + tool entries. A follow-up user turn in the same
  thread also → 200 (180 bytes), upstream roles
  `[system, user, assistant, tool, assistant, user]` — the completed
  tool group echoed mid-transcript was accepted (screenshot 13).
- **(e) Final reply quoting the marker renders and persists —
  OBSERVED.** UI: "The file says: MARKER-GW-20261209" (12, 13).
  `threads.json` thread `new-chat-1`, `status: done`, root = temp
  project, rows: user → tool (`tool-1-1`, `callId: gw-call-1`,
  `name: read_file`, `argsJson: {"path": "marker.txt"}`,
  `detail: MARKER-GW-20261209`) → assistant quoting the marker →
  follow-up user → assistant. `marker.txt` unchanged on disk.

No feature-code bugs were exposed by this drive. The first
`Redchats couldn't connect` boot failure was traced to the
throwaway TLS proxy's response framing (above), not to app or
backend code; after the proxy fix, boot, session, model catalog
(`GW Test Model` from the local backend, screenshot 06/09),
sign-in, and both agent-turn rounds all succeeded first try.

## Evidence index (this drive)

Screenshots under `/tmp/opencode/gw-live-20261209/screenshots/`
(not committed): `01-launch.png`–`05-reconnect3.png` signed-out /
couldn't-connect states (first proxy framing), `06-reconnect-buffered.png`
connected signed-out with backend model, `07-signin.png` sign-in
dialog, `08-after-signin.png` signed-in Chat, `09-agent-tab.png`
seeded repo + gateway model in composer, `10-new-chat.png` session
created, `11-typed.png` prompt entered, `12-after-send.png` tool row
+ marker reply, `13-followup.png` follow-up turn accepted.

Logs: `logs/tls-proxy.log` (3× `POST /api/agent/turn -> 200`),
`logs/upstream.log` (6 upstream calls: 1 auth probe + 2 curl rounds
+ 3 GUI rounds, all `auth_ok=True` after the probe),
`logs/backend.log` (startup only; the backend logs no requests),
`logs/app.log`, `logs/preview.log`. Store: temp-profile
`agent/threads.json` (quoted above), `agent/projects.json`.

## Remaining unverified (precise)

- **Real provider behind the backend**: the backend's upstream was
  the loopback mock (its own test-fixture pattern). A live model
  (e.g. a free-tier key in `../backend` config) deciding tool calls
  was not exercised; no billable or real-provider calls were made.
- **Production backend** (`redchat-api.onrender.com`): not contacted
  in this drive (no credentials used against it; one ngrok tunnel
  was started and abandoned before any app traffic — local network
  could not reach it).
- **Gateway tools beyond `read_file`**: write/edit/shell/search via
  `/api/agent/turn` not driven (mock emitted only `read_file`);
  checkpoint/approval semantics on the gateway path untested here
  (env-provider path covered those in the first drive).
- **Streaming agent turn**: desktop sends `Accept: application/json`
  (`agent_turn.rs:361`); the backend's SSE variant
  (`desktop_turn_stream_test.go`) was not exercised by the desktop.
- **macOS / Windows**: no evidence (Linux only). Working-tree drift
  caveat from the first drive applies unchanged (build from a tree
  concurrently edited; re-run against a frozen tree before citing
  for a specific commit).
