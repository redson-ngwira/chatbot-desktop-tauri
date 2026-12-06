# Host integration — full map

## Scope and sources

This map covers the **host / composition root**: the code that runs before any agent turn — parses argv, loads configuration, builds shared services, chooses a transport, performs the client handshake, wires UI to engine, and owns shutdown. Source code is authoritative; `docs/reference-agent-map/00-web-research.md` was read first and is used only for leads, flagged below where still unverified.

**OpenAI Codex** (Rust, `codex-rs/`):

- `app-server/src/main.rs:86–147` — clap args (`--listen`, `--session-source`, websocket auth, `--strict-config`) mapped to `AppServerRuntimeOptions`.
- `app-server/src/lib.rs:516–1622` — composition root: config, auth, environment manager, SQLite, telemetry, transports, processor + outbound-router tasks; signal drain `ShutdownState` (214–325).
- `app-server-transport/src/transport/mod.rs:84–123` — `AppServerTransport::{Stdio, UnixSocket, WebSocket, Off}`, default `stdio://`; `app-server/src/transport.rs` — per-connection outbound routing/filtering.
- `app-server-protocol/src/protocol/v1.rs:29–88` — initialize types; `protocol/common.rs:531,583,1145` — `initialize`, `thread/start`, `turn/start`.
- `app-server/src/message_processor.rs:190–263,295–,1009–1047` — `ConnectionSessionState` (`OnceLock` handshake), `MessageProcessor::new`, initialize gate.
- `app-server/src/in_process.rs:1–39` — same `MessageProcessor` over bounded in-memory channels, no sockets.
- `tui/src/app_server_session.rs:367–402,1198–` — TUI client: bootstrap (rate-limit fetch deliberately deferred past first frame), session, `start_thread`.
- `exec/src/main.rs:32–44` + `exec/src/lib.rs:282,1069–1074` — headless client: remote endpoint or `InProcessAppServerClient`, then `thread/resume|start` + `turn/start`.

**DeepSeek harness** (TypeScript, Cordis plugin tree):

- `apps/cli/src/bin.ts:24–50` — `parseDshArgs` dispatch to `profile` / `plugin` / `dump-config`.
- `apps/cli/src/profile-boot.ts:118–122,209–307` — shared boot: patch stacking, empty-root rewrite, `boot()`, live-reload watcher, `AppReady` latch, signals.
- `packages/boot/app-boot/src/profile.ts:137–158` — templates: `acp`/`web`/`headless`/`sdk` = `dsh-base` + one surface bundle; `sdk-minimal` alone.
- `packages/bundle/{web-app,headless,sdk-app,acp-app,sdk-minimal}/cordis.patch.yml` — rows inserted/disabled/restated per surface.
- `packages/sdk/{protocol,server,client}/src/` — NDJSON JSON-RPC 2.0, `HarnessSdkJsonRpcServer`, subprocess client/dispose ladder.
- `packages/host/webserver/src/index.ts` + `packages/host/frontend-static/src/index.ts` — generic HTTP carrier (routes, one fallback seat, index injection) and SPA dist server.
- `apps/web/src/main.ts:1–6` — browser entry `new AppWebEntry(el).run()`.

**Archived OpenCode** (Go TUI):

- `main.go` (14 lines) — panic guard, then `cmd.Execute()`.
- `cmd/root.go` (309 lines) — cobra root: config load, DB connect, `app.New`, MCP warm-up, then either non-interactive prompt or Bubble Tea program with a pubsub→TUI bridge goroutine (49–183).
- `internal/app/app.go` (186 lines) — `App` service struct, `New` (42–81), `RunNonInteractive`, `Shutdown` (164–186).

## What it does and why

A host integration answers four questions once, before any turn: **what is composed**, **how a client attaches** (stdio, socket, HTTP, in-process channel, same-process calls), **what the client declares** (identity, capabilities, cwd, model route), and **who owns lifetime** (drain, cancel, exit).

- Codex concentrates composition in one async function: `-c` overrides parsed once, base `Config` derived eagerly "so later components do not need to work with raw TOML values" (`lib.rs:555–562`), then `AuthManager`, `EnvironmentManager`, SQLite, OTEL, and `MessageProcessor` over a typed args struct (`message_processor.rs:265–290`). Clients are interchangeable because transport reduces to `TransportEvent`s in and `OutgoingEnvelope`s out (`lib.rs:189–212`).
- DeepSeek composes *declaratively*: an ordered Cordis patch stack (`profile-boot.ts:145–173`) over a deliberately empty root rewritten every boot so loader write-back cannot bake composed rows into the file (118–122). Surfaces differ by bundle, not code path — web adds HTTP carrier + browser roster while *disabling* base agent rows behind per-session presets (`packages/bundle/web-app/cordis.patch.yml`).
- OpenCode composes *imperatively in one process*: `app.New` hand-wires services + coder agent (`app.go:42–81`); the TUI consumes the same `App` over pubsub (`root.go:249–282`).

## Activation occasions (table)

| Occasion / event | Module / path activated | State change | User-visible effect |
| --- | --- | --- | --- |
| Process start, no client yet | Codex `app-server/src/main.rs:88–147`; DeepSeek `apps/cli/src/bin.ts:24–50`; OpenCode `main.go:8–14` → `cmd/root.go:49–88` | Argv parsed; config loaded. Codex falls back to defaults with a warning unless `--strict-config` (`lib.rs:585–605`); DeepSeek freezes an env snapshot + `cmdlineArgs` before any plugin mounts (`profile-boot.ts:251–263`); OpenCode `os.Chdir(cwd)` then `config.Load`, `db.Connect` (migrations run here) | Help/version exits before any of this; bad config warns but still boots (Codex) or fails fast (OpenCode DB/config error returns) |
| Transport bound | Codex `lib.rs:852–895` (stdio / unix socket / websocket / off, startup lock for unix); DeepSeek webserver `index.ts:220–315` `Service.init` listens immediately; OpenCode none — TUI and non-interactive share the process | Codex: `TransportEvent::ConnectionOpened` registered with outbound router (`lib.rs:1193–1232`). DeepSeek: fallback seat answers 404 until its owner registers (`webserver/index.ts:117–123`) | First client can attach; web URL may exist before any session does |
| Client handshake (`initialize`) | Codex `message_processor.rs:1018–1036` → `InitializeProcessor`; DeepSeek SDK `server.ts:134–168`, client `client.ts:276–280`; OpenCode none | Codex: `ConnectionSessionState.initialized` set once (`OnceLock`), storing experimental-API flag, opted-out notification methods, client name/version, attestation, MCP extensions (`message_processor.rs:198–263`); outbound notifications gated until then (`lib.rs:1302–1330`). DeepSeek SDK: validates provider/model route, mounts DeepSeek LLM fallback only if unowned (149–160) | Client learns server identity (`InitializeResponse`: user_agent, codex_home, platform, `v1.rs:78–88`); startup warnings flush only to initialized connections (`lib.rs:1342–1343`) |
| Thread/session created | Codex `thread/start` (`common.rs:583`) via TUI `start_thread` (`app_server_session.rs:1198–1304`) or exec resume/start (`exec/src/lib.rs:1098–`); DeepSeek SDK `getOrCreateSession` (`server.ts:258–291`); OpenCode `Sessions.Create` (`app.go:122`) | Explicit lifecycle request, separate from handshake; DeepSeek creation is single-flight per id via a pending-promise map (262–270) | Conversation exists before the first prompt; TUI first frame renders before rate-limit prefetch (`app_server_session.rs:367–371`) |
| First prompt / turn | Codex `turn/start` (`common.rs:1145`); DeepSeek `session/prompt` → `agent.followup()` (`server.ts:175–192`); OpenCode `CoderAgent.Run` (`app.go:131`) | Turn admission counted (Codex `turn_admission`, `lib.rs:1080`); DeepSeek re-validates the retained agent against the live registry before and after async attachment admission (181–185) | Streaming output begins; handshake alone never starts work |
| Server-initiated request (approval, elicitation) | Codex `ServerRequest` variants routed per-connection (`transport.rs:204–218`, experimental fields stripped for non-opted-in clients); DeepSeek transport request/response by `id` (`protocol/transport.ts:213–254`) | Pending request parked against a connection/session until the client replies | Approval card in the attaching UI; a disconnected client cannot answer for another |
| Connection closed | Codex `lib.rs:1234–1258`: rpc gate closed, cleanup task spawned, stdio close ends single-client mode; DeepSeek `JsonRpcLineTransport.close()` rejects pending (`transport.ts:87–92`) | Per-connection state dropped; process-scoped state (threads, config) survives multi-client transports | Attachments detach; other clients keep their sessions |
| Shutdown signal | Codex `ShutdownState` (`lib.rs:261–325`); DeepSeek `profile-boot.ts:224–228` + `process-shutdown.ts`; OpenCode deferred `app.Shutdown()` (`root.go:100–106`) | Codex: first signal drains — admission closed, running turns finish, then clients disconnected; second forceable signal forces exit. DeepSeek: SIGTERM → exit 0, SIGINT → 130, 5 s grace then force (`process-shutdown.ts:4,52–63`) | Window closes after in-flight work settles, or forcefully on repeat signal |

## End-to-end flow

1. **Parse and freeze launch facts.** Codex parses clap/`-c` overrides, resolves `CODEX_HOME`, builds one base `Config` (`lib.rs:557–605`). DeepSeek's launcher parses only its own flags (first unrecognized token starts inner args, `apps/cli/src/args.ts:1–13`), then snapshots env + `cmdlineArgs` into the root context *before any entry mounts* (`profile-boot.ts:251–263`). OpenCode validates format, chdirs, loads config, connects/migrates DB (`root.go:67–94`).
2. **Compose services.** Codex constructs auth, environment manager, state DB (corruption recovery, `lib.rs:682–699`), telemetry, then transport acceptors (852–895). DeepSeek stacks bundle → profile → home (`$DSH_HOME/cordis.patch.yml`) → `--patch` overlays → telemetry switch, then `boot()` over the empty root (156–173, 251). OpenCode hand-wires services, starts LSP in a goroutine (`app.go:48–81`).
3. **Start background spine.** Codex spawns outbound-router and processor loops separately so slow writes never block requests (`lib.rs:191–212,979–1041`), plus OTEL/home-metrics tasks on the shutdown token (965–977). DeepSeek mounts timer/HMR/watchers only for `patchReload:'live'` (270–300). OpenCode fires MCP fetch in a goroutine, 30 s timeout, both modes (`root.go:109,195–207`).
4. **Attach a client.** Codex registers an `OutboundConnectionState` (writer queue, initialized/experimental atomics, opted-out set) per `ConnectionOpened` (`lib.rs:1199–1232`). DeepSeek registers named/upgrade routes and at most one fallback (`webserver/index.ts:165–202`); the SPA dist claims it and must pass browser auth before any index byte is read (`frontend-static/index.ts:88–91,139`). OpenCode bridges five pubsubs into one buffered TUI channel (`root.go:249–282`).
5. **Handshake.** Codex rejects every non-initialize request with "Not initialized" (`message_processor.rs:1054–1056`) and rejects experimental methods for connections that did not opt in (1058–1063). DeepSeek SDK server rejects `session/prompt` before `initialize` (176). OpenCode has no handshake: same-process trust is assumed.
6. **Create thread/session, then turn.** The client issues `thread/start` (or resume/fork) and only then `turn/start`; exec resolves resume thread ids through the same APIs before its first turn (`exec/src/lib.rs:1098–1120`). The TUI bootstrap collects account/model/catalog data and defers rate-limit fetch past first paint (`app_server_session.rs:367–371`).
7. **Stream both ways.** Requests enter via the processor loop; output leaves via the router, filtered per connection (experimental/opted-out suppressed; slow consumers disconnected on full queue, `transport.rs:142–194,234–258`). In-process embedders skip sockets but keep identical envelopes/backpressure (`in_process.rs:18–39`).
8. **Drain and exit.** Codex samples running-turn/admission counts *before* handling events so a just-published turn is observed, disconnects clients, snapshots threads for managed daemons, then breaks (`lib.rs:1122–1151`). DeepSeek coalesces to one disposal, escalating on second interrupt (`process-shutdown.ts:65–76`). OpenCode cancels subscriptions (5 s wait), then LSP shutdowns (5 s each, `root.go:261–280`; `app.go:164–186`).

## State/data model

- **Codex:** process state is `run_main_with_transport_options` locals handed to `MessageProcessorArgs` (`lib.rs:1046–1075`). Thread store is process-scoped so config reloads cannot move threads between backends (`message_processor.rs:326–349`). **Per-connection** state splits deliberately: `ConnectionState` in the processor loop (`transport.rs:40–68`) vs writer-only `OutboundConnectionState` in the router (70–104) — no shared mutable map. Handshake is a `OnceLock`, set once, read lock-free (`message_processor.rs:195,260–262`).
- **DeepSeek:** state is the Cordis context — plugin-provided services (`webServer`, `connection`, `webStartup`, `webRuntime`, `loader`, `llm`, `agents`), wired by injection order. Patch rows are id-keyed (whole-config replace); surface bundles *disable* base rows rather than delete them so reordering cannot resurrect them. The rewritten-empty `cordis.yml` is anti-state: loader anchor only, never accumulates rows (`profile-boot.ts:80–84,118–122`). Readiness is a one-shot latch committed only after boot + host setup, fiber still active (301–305).
- **OpenCode:** plain `App` struct — services + coder agent + mutex-guarded `LSPClients`/watcher cancels (`app.go:25–40`). Config is a package-global singleton (`config.Get()`, `app.go:84–97`): simple, but nothing stops a service reading it before load.
- **DeepSeek SDK server** at small scale: `sessions`/`sessionCreations` maps, `shuttingDown`/`initialized` flags, disposers, and liveness re-validation against `ctx.agents` because agent-loop reload can dispose agents while records survive (`server.ts:30–32,81–86,178–198`).

## Context management

In host terms, "context" is everything proved or frozen at attach time:

- **Frozen launch snapshot (DeepSeek).** Env materialized once in the launcher (`bin.ts:29–35`; SDK `launch.ts:145–149`), provided before mounting; inner argv likewise one immutable `cmdlineArgs` snapshot (`profile-boot.ts:256–262`). Live reload re-reads user files per generation and clones patch objects — the loader mutates insert rows in place, so reuse would bake a user override into the bundle default forever (231–250).
- **Capability negotiation (Codex).** `InitializeCapabilities` (`experimental_api`, `request_attestation`, `required_human_approval`, `explicit_gateway_oauth`, `opt_out_notification_methods`, MCP extensions, `v1.rs:46–74`) is enforced, not advisory: router strips experimental fields/notifications for non-opted-in clients (`transport.rs:116–126,196–218`), processor rejects experimental methods (`message_processor.rs:1058–1063`), startup warnings flush only after initialized (`lib.rs:1302–1343`).
- **Web trust (DeepSeek).** Bind/trusted hosts resolve once into `webStartup`/`webRuntime`; the generic webserver knows no harness concepts and serves no files — the composing app owns dist serving (`webserver/index.ts:1–6`).
- **cwd/config (OpenCode).** Chdir precedes config load so relative paths resolve against the project (`root.go:72–91`).
- **Not context:** no host treats handshake as model-credential auth. Codex binds a connection to an auth-*owner* snapshot (`connection_auth.rs:10–28`) and gates credential reads so no browser opens before initialize selects a login policy (`message_processor.rs:320–323`).

## Background/spawned work

- Codex: router, processor, thread-listener `JoinSet`, cleanup tasks, models-refresh, skills watcher, OTEL reloader, home metrics — spawned at the root, tied to `transport_shutdown_token`/handles (`lib.rs:965–1041,1081–1084`). Outbound queues are bounded: full queue disconnects that client (`transport.rs:176–188`); optional progress is dropped to preserve room for required responses (167–175).
- DeepSeek: Cordis fibers (activation, HMR watchers), webserver upgraded sockets (destroyed explicitly — Node omits them from `closeAllConnections`, `webserver/index.ts:302–314`), SDK children via EOF → SIGTERM → SIGKILL ladder (`dispose.ts:82–98`; graces 6 s/3 s, `client.ts:404–406`).
- OpenCode: MCP warm-up (30 s), LSP init, summarization, five TUI subscription goroutines (`root.go:134–153,195–207,249–259`). Consumer >2 s loses messages with a warning, never back-pressures producers (`root.go:233–240`).

## Failure, cancellation, recovery

- **Startup.** Codex: invalid config → defaults + `ConfigWarningNotification` unless strict; untrusted approval policy always fatal; SQLite corruption rebuilt with notice; unix startup lock prevents daemon races (`lib.rs:585–605,674–699`). DeepSeek: listen failure fails the fiber (`webserver/index.ts:219–222`); `installFailLoud` disposes on uncaught errors (`profile-boot.ts:226–228`). OpenCode: config/DB/agent errors abort startup (`root.go:85–104`; `app.go:75–78`).
- **Per-request.** Codex disconnects slow/dead connections at the router, never the process (`transport.rs:142–194`). DeepSeek transport ignores malformed lines, `-32601`/`-32603` for unknown/handler failures, rejects pending on close (`transport.ts:56–61,226–238,264–268`). OpenCode drops slow TUI messages after 2 s and continues (`root.go:233–240`).
- **Cancellation.** Codex closes the rpc gate before cleanup; stdio EOF ends single-client mode (`lib.rs:1239–1257`). DeepSeek shutdown is single-flight; second interrupt force-exits (`process-shutdown.ts:52–76`). OpenCode defers `app.Shutdown()` in both modes (`root.go:105–106`); panics recovered at main/TUI/MCP/subscription boundaries, preferring quit/log (`main.go:9–11`; `root.go:136–138,187–193,197,219`).
- **Recovery.** Codex managed daemons snapshot threads during drain, restart-recover on boot (`lib.rs:1034–1040,1088–1118`). DeepSeek SDK shutdown awaits pending creations, disposes agents/adapter/subscriptions, aggregates failures (`server.ts:205–236`). OpenCode: none — restart replays stored messages (`01-agent-loop/map.md`).

## Transferable patterns for desktop-tauri Code workspace (`src/main.tsx`, `src/app/DesktopApp.tsx`, `src/host/HostApp.tsx`, `src/runtime/api.ts`, `src-tauri/src/lib.rs` webview guard, `src-tauri/src/api/proxy.rs`, `cookies/store.rs`; cookies stay in Rust, never in webview JS)

Desktop-tauri already has this shape: `src/main.tsx` freezes config (`configureClient(tauriRuntime)`, 11) before `createRoot` (18–24); `DesktopApp.tsx` passes through to `HostApp`, which owns surface switching, lazy `CodeWorkspace` behind `codeVisited` (80–84), and the `pick_folder` bridge (22–30); `runtime/api.ts` + `runtime/request.ts:145–170` adapt Tauri `Channel<ApiEvent>` to `fetch` `Response`s; Rust `lib.rs` registers commands, manages stores (55–62), rejects non-`"main"` webviews (63–72); `api/proxy.rs` streams base64 chunks; `cookies/store.rs` owns the jar. **Cookies stay in Rust, never in webview JS**: loaded via `AppState.session: OnceCell` (`state.rs:39`; `commands.rs:39–50`), injected only in Rust (`headers.rs:44–48`), applied/saved in the proxy (`proxy.rs:40–41`), persisted `0600` (`cookies/store.rs:26–40`), stripped from forwarded headers (`headers.rs:52–73`). JS strips hop headers (`request.ts:13–23`) but never sees values.

Patterns worth porting, with contract boundaries kept:

- **One composition root, frozen before mount.** Decide everything `configureClient` needs in `main.tsx:11–16` or Rust `AppState::new` (`state.rs:73–95`), never mutable JS globals mid-session (OpenCode's `config.Get()` is the anti-pattern). Keep `DesktopApp.tsx` a pass-through; no second entry.
- **Explicit initialized gate.** Treat `HostApp`'s swallowed `callAPI('/session')` (`HostApp.tsx:16–20`) as a named latch (Codex `OnceLock`; DeepSeek `AppReady`): session-needing commands (folder pick, Code open) await it. Keep swallow-and-continue for prefetch (first paint must not block), but make readiness observable state.
- **Separate loops; bounded queues; reserve-before-await.** Rust already reserves request id *before any await* and stores the handle under lock (`commands.rs:31–37,67–84`) — reuse verbatim for long Code commands. `proxy.rs:53–55` breaks on channel error but has no bounded-queue disconnect; if Code streaming grows, copy `transport.rs:176–188`: drop optional progress, disconnect only the slow consumer.
- **Capability filtering at the router.** `response_headers` stripping `set-cookie` (`headers.rs:52–73`) is Codex's per-connection filtering, desktop-style. Sanitize JS-declared path/method/headers on both sides (`request.ts`, `headers.rs`); secrets added only in Rust; never forward cookie headers across the JS seam.
- **Webview label as connection gate.** `lib.rs:63–72` ≡ Codex rpc gate and DeepSeek `authorizeIndex` (`frontend-static/index.ts:88–91`): untrusted webviews get no commands/boot payload. Keep it at invoke dispatch; serve any future preview data via Rust handlers, never by relaxing the label or injecting cookies/tokens into preview JS.
- **Host- vs session-plane ownership.** Keep shared registries in Rust `.manage()` stores keyed by task/run (`CookieJar`, `AppState.active` `state.rs:40`, `CodeStore`, `lib.rs:56–60`); per-surface ephemeral state stays in React (`HostApp.tsx:13,79`). Never move cookies/run tickets/credentials into JS to make them reactive — DeepSeek keeps cross-realm registries host-owned for the same reason.
- **In-process by default; no localhost server.** Codex drops sockets with semantics intact (`in_process.rs:18–39`); DeepSeek's webserver serves no files (`webserver/index.ts:1–6`). Tauri `invoke`+`Channel` already is that channel — a local HTTP Code server would only add an auth problem. Keep `request.ts`'s `Response` shim as sole adapter.
- **Coalesced, escalating shutdown.** First window-close drains (`cancel_request`, `commands.rs:88–95`), second forces; seam is `on_window_event(...close_when_main_closes)` (`lib.rs:61–62`). Cancellation removes-then-aborts (`state.rs:27–32`) so aborted tasks cannot resurrect registry entries.
- **Lazy mounting, host-kept state.** Keep `codeVisited` laziness (`HostApp.tsx:80–84`, cf. DeepSeek fallback-until-registered); Code's mount-time needs (folder/session) should come through the initialized latch, not fresh unchecked invokes.

Contract boundaries: **do not rename Tauri commands** (`api_request`, `cancel_request`, `code_begin_run`, `code_prepare_tool`, `code_execute_tool`, `code_end_run`, `code_project_context`, …), **do not expose cookies to webview JS** in any form (header, event, log, or storage), **do not relax the `label == "main"` guard** in `lib.rs:65`, and **do not change `Channel<ApiEvent>` event names** consumed by `runtime/request.ts:93–124` without changing both sides together.

## Open questions / unverified claims

1. Web research describes OpenCode as Hono REST+SSE on `localhost:4096` with `server.connected`/`session.idle` events. **Unverified against this checkout**: the archived Go source has no HTTP server at all; composition is same-process. Those claims belong to the newer TypeScript product, not inspected here.
2. Web research mentions Codex Desktop `/app` handoff, Inbox/Automations surfaces, and IDE extensions. **Unverified here**: only `tui/src/app_server_session/` and `exec/` were read. The desktop/TUI bootstrap deferral of rate-limit fetch is verified (`app_server_session.rs:367–371`); any `/app` session handoff mechanics are not.
3. Codex remote-control enrollment/pairing (`remote_control_processor`, `start_remote_control`, `lib.rs:920–963`) was located but its pairing protocol and auth-token handling were not traced. Do not port pairing semantics from this map.
4. DeepSeek web browser-half authentication (`connection.authorizeIndex`, trust fence from `webRuntime`) is referenced but the browser client implementation was not read; only the host-side call sites are verified (`frontend-static/index.ts:139`; web bundle `connection` row). Cookie/token storage in that browser client is **unknown** and must not be copied into desktop-tauri, where cookies stay in Rust regardless.
5. DeepSeek profile templates are registered in code (`profile.ts:137–158`), but first-use materialization into `$DSH_HOME/profiles/*` (directory creation, module linking/healing) was only skimmed; the on-disk layout after first boot is unverified.
6. Codex `ConnectionAuth` binding (`connection_auth.rs`) was read only at its doc/struct level; whether an auth change mid-connection revokes in-flight turns was not verified.
7. How Tauri serves the built Vite dist to the `"main"` webview (asset protocol vs custom protocol) was not inspected in this pass; claims about `main.tsx` being the sole entry are based on `src/` only.
8. No live model request, Work execution, OAuth, or desktop launch was exercised; all claims above are static source reading only.
