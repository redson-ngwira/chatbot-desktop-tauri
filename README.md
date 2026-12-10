# Redchats Desktop (Tauri)

A Tauri 2 desktop client for the Redchats Go API. This is a **new, independent repository** next to
`desktop/`. The existing GPUI client in `desktop/` is not modified by work here.

The webview UI is the website's shared React package, copied verbatim into `packages/chat-ui`.
Next.js itself is **not** bundled: the website's `App.tsx`, features, styles, GraphQL client and
`ClientRuntime` adapter are framework-agnostic, so a Vite build renders the same `ChatApp` in the
Tauri webview. Rust owns the host adapter: HTTP proxying with a persisted cookie jar, SSE streaming,
multipart uploads, request cancellation and native file saving.

## Layout

```text
packages/chat-ui/       Verbatim snapshot of website/packages/chat-ui (do not edit here first)
src/                    Vite host: mounts ChatApp, configures the Tauri ClientRuntime
  host/                 App shell (menus, surfaces, folder picking)
  runtime/              Typed API client over Tauri IPC (events, retry, diagnostics)
  code-mode/            Code workspace UI (bridge, session, shell, panes)
crates/                 code-core, code-review, code-search, code-vcs (pure Rust cores)
src-tauri/              Rust Tauri application and API bridge
  src/api/              api_request / cancel_request / save_file commands + proxy
  src/cookies/          Scoped on-disk cookie jar (Rust-only, mode 0600)
  src/code/             Code host: protocol, execution, checks, actuation, extensions
  src/terminal/         User PTY host; src/preview/ browser preview host
  src/lib.rs            Builder and command registration
```

`packages/chat-ui` is a snapshot, not a live link. To adopt website UI changes, copy the directory
again from `../website/packages/chat-ui` and re-run the checks below. Keep edits to shared UI in the
website repo so the two clients do not drift silently.

## Run

Requires Node 24, Rust 1.92+ and the Tauri 2 Linux development libraries (WebKit2GTK 4.1,
JavaScriptCoreGTK 4.1, libsoup 3.0, GTK 3).

```sh
npm install
npm run dev          # Vite dev server on 127.0.0.1:5174
npm run tauri dev    # Tauri window pointed at that dev server
```

For a production build:

```sh
npm run build        # typecheck + static assets in dist/
npm run tauri build  # bundles the Rust app with dist/ embedded
```

`REDCHATS_API_ORIGIN` sets the Go API origin. It defaults to the deployed backend,
`https://redchat-api.onrender.com` — the same origin the existing GPUI client uses. Override it in
the environment before `npm run tauri dev`/`build` for a local backend at `http://127.0.0.1:8088`.
The Rust side reads it at startup. Only HTTPS or loopback HTTP is accepted; a local backend needs
`COOKIE_SECURE=false` for the session cookie. The Render free-tier service may take about 15 seconds
to wake from cold start, so the first request can be slow.

## Desktop releases

A push to the default branch queues a GitHub Actions release. The workflow increments the
`tauri-v` tag series, packages the exact commit, and publishes the validated installers with
SHA-256 checksums. See [the release guide](docs/releases.md) for installer formats and signing status.

## How the bridge works

`src/runtime/api.ts` implements the `ClientRuntime` interface exported by `chat-ui`:

- `request(path, options)` is forwarded to the Rust `api_request` command. The result is rebuilt as
  a browser `Response` with a `ReadableStream`, so `api()`, GraphQL, SSE generation, private media
  previews and downloads use the same code as the website.
- Request bodies (JSON, text, `FormData` uploads, blobs) are base64-encoded for IPC. `FormData` is
  serialized in the webview with an explicit multipart boundary and the matching `Content-Type`.
- `AbortSignal` cancels the Rust task through `cancel_request`; streaming responses stop on cancel.
- The Rust client strips browser-only headers (`Origin`, `Sec-Fetch-*`, `Host`,
  `Content-Length`, hop-by-hop headers) because it is the trusted client, not a browser page. It
  never follows redirects, so a session cookie cannot leak to another host.
- `save_file` opens a native save dialog and writes downloads to disk (256 MiB ceiling).
- Session cookies stay in the Rust cookie jar and never enter the webview JavaScript. They are
  scoped by `Path`, expire using `Max-Age`/`Expires`, and are persisted with mode `0600` to
  `cookies.json` in the app data directory. Cancellation is registered before the request is
  dispatched, so an early Stop cannot leave a running generation behind.

## Scope and limitations

This repository delivers the shared chat/Work UI running in a Tauri window with a real API bridge,
plus a native Code workspace (the **Code** button or Ctrl/Cmd+Shift+C). Code opens a user-chosen
folder and exposes scoped `list_files`, `read_file`, `search_files`, `write_file` and `edit_file`
tools to a tool-capable model through `POST /api/agent/turn`. Writes and edits are staged, shown as
a before/after diff, and written only after approval; applied edits can be undone. Paths are
constrained to the chosen folder, with symlinks, absolute paths, parent traversal, hidden/credential
paths and dependency trees rejected. The editor and proposal journal use a 64 KiB file limit. The
agent can read numbered ranges from the first 4 MiB of a UTF-8 file.

**Ask** explores and answers with read-only project tools. **Plan** explores and can save a Markdown
plan in the task. Choose **Approve and build** to send that plan back as an implementation request.
The native runtime blocks agent edits and commands in both Ask and Plan. **Build** uses the separate
execution permissions beside the composer.

The native `redchats-code-search` crate powers the path finder and literal repository search. It
uses ignore rules and reads bounded files in the selected tree. The model sees matching lines and
requested excerpts. The provider catalog’s `contextWindow`, `maxOutputTokens`, and `tools` fields
inform model selection and input budgeting. Desktop Code still caps account-model transcript
payloads at 148,000 bytes independently of the provider’s token window.

On Linux with Bubblewrap, Code can run isolated offline project
checks directly in the desktop process. It supports fixed Go build and test, Cargo check and test,
Python unittest, and Node test recipes. The runner uses a disposable source snapshot, read-only
during execution. It can overlay proposed edits for verification before you apply them. No host
dependency caches or network access are provided. Dependencies must be available within the isolated
environment. Active checks are cancellable. The agent can use `run_project_command` with any
executable available on the isolated system PATH or an executable `./script` from the project's
selected directory. It uses the project's own build, test, and debugging instructions. Each
command receives a literal argument array, an optional working directory, and the current task’s
proposals when requested. The writable copy and its generated files are discarded. Output,
execution time, and scratch space are bounded. Account Code negotiates this capability with the
backend and uses the previous command catalog with older backends. Native macOS and Windows
isolation remains open.
Apps opens OAuth in the system browser so the user can finish the connection on the website using the same Redchats account. Returning to desktop reloads the saved connection. Google sign-in for the desktop client remains unverified. Native-mode uploads do not report byte progress (the shared UI
disables that path when a `ClientRuntime` is configured). Bodies and response chunks cross IPC as
base64 strings, which is fine for normal chats and 8 MiB attachments but is not ideal for very large
exports. Tauri's webview cannot run Next.js Route Handlers; `/api` traffic is proxied in Rust instead.

A restrictive CSP is configured in `src-tauri/tauri.conf.json`; Tauri adds its own IPC nonces at
build time. Remote images, map tiles and audio remain allowed because the shared UI renders them.

Work and Scheduled tasks need an always-on backend worker. For local use, run the API with
`WORK_PROCESS=all`.

## Startup and offline use

The desktop opens the workspace from installed assets while the account request runs in the background. Switching to Code keeps Chat and Work mounted, preserving the current conversation and draft during the session. Temporary Chat uses the selected model from the existing workspace.

When the system reports that it is offline, Chat and Work accept a draft and keep sending unavailable until reconnection. Code opens the local workspace without checking the Redchats account. A previously loaded account Code workspace keeps its local project open if a refresh fails. Remote models, account data that has not been loaded, and cloud Work still need a connection.

## Local Code

1. Start Ollama and install a model with tool support. The desktop connects to the default Ollama
   address at `127.0.0.1:11434`. For an offline installation, enable Ollama's local-only setting
   before starting the service. See the [Ollama local FAQ](https://docs.ollama.com/faq).
2. Open **Code** and choose **Use Local Code**. No Redchats sign-in is needed. Open a project
   folder, select an installed model, and describe the change.
3. Review the proposed edits in **Review**. If a run stops or the model connection drops,
   **Continue task** sends the saved conversation and settled tool results to the selected model.

Local Code sends prompts, attached excerpts and tool results only to the loopback model endpoint.
The Rust client disables HTTP proxies and redirects and filters models that advertise a remote
host or model. Redchats has no cloud fallback in this profile. Ollama itself needs to be installed
and running separately. The account-backed Code profile uses the configured Redchats API. Recent servers stream
assistant text and return a final envelope with validated tool calls. Earlier servers return
the completed step as JSON through the same endpoint.

The local profile has its own saved tasks and review records per folder. File tools, approvals
and Linux project checks use the existing native Code runtime. The user-operated terminal is
available from either profile. Local Code displays assistant text as it arrives and records the
completed reply in the task. Tools become actionable after Ollama completes the step.
Model quality and effective context depend on the installed model and its Ollama configuration.

## Saved coding tasks

Code keeps task drafts, transcripts, and model choices in this device's IndexedDB, separately
for each profile and selected project folder. Existing tasks in localStorage are copied when reopened. Reopen the same folder after restarting
Redchats to pick up a saved task. If a model has become unavailable, Code uses an available model
with tool support.

The Code workspace shows tool calls beside the conversation that requested them. Expand a row to
inspect its arguments and output. **Trace** in the inspector collects the task’s calls and can filter
commands or failures. Linux checks and commands stream bounded standard output and error while
running. **Review** opens proposed files for approval. The inspector can be
resized from its divider using the mouse or arrow keys. At narrow widths, switch between **Tasks**,
**Task**, and **Inspect** in the toolbar. Pane visibility and width are saved per profile.

**Projects** saves folders opened through Code and lists the active project’s tasks beneath it.
Switching projects restores that folder’s saved task history. In the composer, use **+** or type
**@** at the start of a word to find a project file and attach a text excerpt to the task.

A stopped or interrupted task can be reopened for review and a follow-up. If Redchats closed while
an action was awaiting approval, reopen its task to inspect the exact arguments and choose **Approve
once and continue** or **Discard approval**. The decision is scoped to the restored action. Redchats
clears the pending record before execution and records other interrupted requests in the transcript.

When the history outgrows the model request, Code preserves the current request and recent tool
rounds. It saves a compact record of earlier requests, proposed edits, check outcomes and inspected
paths for the model. Expand **Model context checkpoint** in the task to see this record. The full
conversation stays available in the task. Checkpoints are assembled from the saved transcript
without an additional model request. Code estimates the input budget from the selected model
and adjusts it for repository instructions and attached files. Account Code uses the smallest
known budget across configured tool-capable routes. Local Code uses Ollama’s allocated context
when available, with model settings and a conservative default for unloaded models. The estimate
uses byte limits to account for differences between model tokenizers.

## Review history and project context

Proposed edits and undo records are stored separately from task transcripts, in the desktop app's
local data directory. They contain before and after text and stay scoped to the signed-in account
and selected folder. Reopen the folder to recover them. If an apply or undo operation was interrupted,
Review checks the file it finds on disk. A file matching neither saved version is marked for
inspection. Removing a review record leaves the file on disk intact.

Within a Code task, the agent can read, search, and refine its pending edits, including files and
folders it proposes creating. Review shows one cumulative diff per file against the working copy.
The working copy changes when you apply the proposal. Review checks the displayed revision before
applying or discarding, and applying checks for edits made on disk since staging.
Agent checks that include proposals use the changes from the requesting task. Proposals saved by
older versions remain available from Review and enter check snapshots after you apply them.

Code follows `AGENTS.md` from the chosen project root to the active directory, with
`AGENTS.override.md` taking precedence at each level. The composer shows the active scope and source
paths. Select up to four text files from the Files toolbar to include bounded excerpts in the task.
These excerpts and enabled repository instructions are sent to the model when the backend advertises
support. The selected folder and the review journal stay on the device.

## Git worktrees

Open a Git repository root in Code and choose **Review → Worktrees → New worktree**. Redchats creates
a new branch from the current commit and opens its checkout. Unsaved editor changes must be staged
or discarded before switching checkouts. Uncommitted changes on disk stay in their original checkout.

The Worktrees list shows the primary checkout and linked checkouts managed for the current Code
profile. Open a checkout from the list to switch the files, task history, review, terminal, and preview
scope. Managed worktrees stay on disk after closing the app and can be reopened from the repository’s
Worktrees list. Creation requires local Git and an existing commit.

## Local Git commits

From **Review → Working tree**, stage individual files with **+**. In **Staged in Git**, remove a
file from the index with **−**, or enter a message and choose **Commit staged changes**. Git commits
the index using the repository’s normal identity, signing configuration, and hooks. Code rechecks
the branch, parent commit, and index before invoking Git. If Review cannot display the full staged
file list, use Git in Terminal to inspect and commit the complete index.

## GitHub pull requests

From a repository root, open **Review → Pull request**, select a head remote and a base
repository and branch. **Open GitHub comparison** works for an already-published branch.
For a local branch, choose **Publish and compare**, then confirm the destination and commit.
Git pushes the displayed commit to the selected branch using your local credentials. Code opens
GitHub’s pull-request form for review and submission in your browser.

GitHub.com SSH and HTTPS remotes are supported, including separate remotes for a fork and its
upstream. Each publish operation uses one push destination. The app does not force-push, publish
uncommitted changes or submit the pull request.

## Execution permissions

Choose an approval mode beside the Code composer. **Ask first** prompts before staging an edit
or running an isolated command. **Auto-stage edits** and **Auto-run isolated commands** grant
those permissions separately. **YOLO · isolated commands** grants both when the isolated runner is available. File
proposals still appear in Review for you to apply. The agent cannot use your interactive terminal.

The desktop binds each run to the active task, profile, and selected project. Approval authorizes
the exact tool request presented by the desktop, and each request can be resolved once. Choosing
an approval option for the task applies to later calls of that type. Opening another task or
project resets the selection. **Stop** revokes the active run and cancels isolated commands.

## Project terminal

Open **Terminal** in Code or press Ctrl+backtick. **Start shell** opens your system shell in the
selected project folder. **New shell** opens another tab, with up to four shells per project.
Each tab has its own process and scrollback. Switch tabs to keep a development server running
while using another shell. **Stop shell** leaves its output visible in the tab. Closing the tab
closes its terminal. Project or profile changes close all of the previous project’s shells.
The interactive shells use your desktop account’s permissions. Agent checks run in their separate
isolated environment.

PTY support uses portable-pty, also used by the Codex reference, with xterm.js for rendering.
None of the Codex app-server code is required to start a terminal.

## Project browser

Start the project’s development server from the Terminal pane. Open **Browser**, enter its local
HTTP or HTTPS address, and choose **Open**. The preview runs in a separate window with a private
webview. The Browser pane provides back and forward navigation, reload, focus, and close controls.
Choose Phone, Tablet, or Desktop to resize the preview window and inspect responsive layouts.
The pane shows the page title, last loaded address and measured window size. **Copy page details**
copies those fields to the clipboard. Close the current preview before switching to a different
development origin.

Choose **Inspect layout** to capture CSS viewport and document dimensions, device pixel ratio,
navigation timings when available, and a bounded list of elements extending beyond the horizontal
viewport. Refresh the report after editing the page. **Copy report** includes the local origin and
path so you can share the measurement. The report stays in the Browser pane and the clipboard.

The preview follows local top-level navigation within the selected origin. It has no Redchats
desktop command access. Pop-ups, downloads, and supported web permission requests are denied.
Pages can still load resources over the network as allowed by the webview. Closing the project
or switching profiles closes the associated preview. The preview is user-operated.

## Verification

The **Windows desktop preview** workflow builds a Windows x64 NSIS installer for the selected GitHub
revision and uploads it as a workflow artifact. It is a preview build with no release tag or signing.
On Windows with the Tauri prerequisites installed, run `npm ci` and
`npm run tauri -- build --bundles nsis -- --locked` from this repository. The local installer appears
under `src-tauri/target/release/bundle/nsis/`.

```sh
npm install
npm run build                                   # TypeScript + Vite static build
cargo test --manifest-path src-tauri/Cargo.toml # cookie scope/expiry and Code path/atomic-write tests
cargo check --manifest-path src-tauri/Cargo.toml
npm run tauri -- build --debug --no-bundle      # full frontend + Rust integration build
npm run ui:sync                                 # re-copy website/packages/chat-ui after UI edits
```

Verified in this workspace: the frontend build, 5 Rust unit tests, the full debug Tauri build, and
a launch on the existing X display that created a window without crashing. The deployed backend at
`https://redchat-api.onrender.com` answered `/api/health` with HTTP 200 (about 13 s cold start).
No live login, streaming generation, upload or OAuth flow was exercised, so provider availability,
session creation against a real backend and sign-in remain unverified here. Browser/Playwright suites in `website/` exercise the website
host, not this Tauri host. No provider credits are spent by these checks.
