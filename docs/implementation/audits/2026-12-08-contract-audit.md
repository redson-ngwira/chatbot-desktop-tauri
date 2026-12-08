# Backend contract audit — 2026-12-08

Read-only static audit (no live host execution). Every frontend invoke
site in `src/` (ports, `app/tauriDataSource.ts` dynamic `call`/`fire`,
`runtime/`, panes via port wrappers, `host/`) was mechanically diffed
against (a) the `#[tauri::command]` functions in `src-tauri/src` and
(b) the `generate_handler!` registration list in `src-tauri/src/lib.rs`;
argument names were compared camelCase↔snake_case; return DTO fields
were compared field-by-field (serde `rename_all`) against
`src/code-mode/bridge/shapes/*.ts` and the inline DTOs in
`ports/browser.ts`, `ports/canvas.ts`, `ports/terminal.ts`.

Tree audited: HEAD `5b55460` plus uncommitted coordinator edits
(tree was actively changing during the audit; no audit edits were made
outside this file — see "Fixes applied").

## Counts

| Measure | Count |
|---|---|
| Commands registered in `lib.rs` `generate_handler!` | 63 |
| `#[tauri::command]` fns in `src-tauri/src` | 63 (mechanical diff vs registered: **empty both ways**) |
| Unique commands invoked from frontend (`invoke`/`call`/`fire` literals, non-test `src/`) | 63 |
| Intersection (invoked ∩ registered) | 62 |
| Frontend command with **no** Rust fn/registration | 1 (`code_read_spill`) |
| Registered command with **no** frontend caller | 1 (`agent_execute_approved_shell`) |
| Port invoke sites in `ports/*.ts` (non-test) | 55 sites / 46 unique commands |
| **live-ok** (registered, args match, return match, has live caller) | **42** |
| **no-caller** (registered + matching, but no live frontend consumer) | **20** |
| **mismatch** (primary verdict) | **1** (`code_execution_capabilities` return), plus dormant-wrapper mismatches M4–M6 below |
| **unregistered** | **1** (`code_read_spill`) |

## Top gaps

1. **`code_read_spill` is invoked live but does not exist host-side**
   (M1). No Rust fn, no registration. Its only caller
   (`session/loop/tools/spillAccess.ts:100`) will reject at runtime.
   Not fixable by a one-line registration — there is no fn to register.
2. **`code:files-changed` has a frontend listener and a Rust const but
   zero emit sites** (M2), and `onFilesChanged` has no caller.
3. **Delegation additive surface is TS-only** (M4): descriptor/run/job
   fields exist in `shapes/delegation.ts` + `ports/delegation.ts` but no
   Rust DTO or command parameter carries them. Dormant (no live caller).
4. **`browser_action` / `agent_pty_*` / `mcp__*` ticket tools are not in
   the host catalogue** (M5): `code_prepare_tool` refuses them as unknown
   tools. Dormant (no live caller for the actuation port).
5. **`ExecutionCapabilities.platform` is sent by Rust but absent from
   TS** (M3) — the only primary-verdict return mismatch on a canonical
   wrapper.
6. **`agent://event` `session-updated` is handled in TS but never
   emitted by Rust** (M7, minor).

## Command table

Verdict key: **live-ok** = registered + args match + return match +
live (non-port, non-test) caller. **no-caller** = registered and
matching, but the wrapper has no live consumer (ports/tests only, or
none). **mismatch** / **unregistered** as labelled. Rows marked `*`
have a dormant mismatched wrapper/extension (see M4–M6) while the
canonical wrapper matches and is live.

### Sessions & turns (`app/tauriDataSource.ts` dynamic `call`/`fire`)

| command | frontend caller(s) | registered? | args match? | return match? | verdict |
|---|---|---|---|---|---|
| `agent_list_sessions` | `tauriDataSource.ts:103` `call(..., {})` | yes `sessions.rs:272` | yes (State only) | yes `SessionItem{id,title,updatedLabel,status?,unread?,pinned?}` = `data.ts` | live-ok |
| `agent_create_session` | `tauriDataSource.ts:230` `{title}` | yes `sessions.rs:277` | yes `title: Option<String>` | yes `SessionItem` | live-ok |
| `agent_session_messages` | `tauriDataSource.ts:89` `{sessionId}` | yes `sessions.rs:285` | yes | yes `Vec<Message>` (`crates/protocol` Message) = `data.ts ChatMessage` field-for-field | live-ok |
| `agent_rename_session` | `tauriDataSource.ts:250` `fire` `{sessionId,title}` | yes `sessions.rs:293` | yes | yes (`bool`, ignored by TS) | live-ok |
| `agent_set_session_pinned` | `tauriDataSource.ts:243` `fire` `{sessionId,pinned}` | yes `sessions.rs:302` | yes | yes (`bool`) | live-ok |
| `agent_set_session_unread` | `tauriDataSource.ts:255` `fire` `{sessionId,unread}` | yes `sessions.rs:311` | yes | yes (`bool`) | live-ok |
| `agent_fork_session` | `tauriDataSource.ts:265` `{sessionId}` | yes `sessions.rs:320` | yes | yes `Option<SessionItem>` = `SessionItem \| null` | live-ok |
| `agent_archive_session` | `tauriDataSource.ts:276` `fire` `{sessionId}` | yes `sessions.rs:328` | yes | yes (`bool`) | live-ok |
| `agent_models` | `tauriDataSource.ts:121` `{}` | yes `sessions.rs:333` | yes (AppState only) | yes `ModelInfo{id,label,facts?,unavailable?}` = TS `AgentModelItem` | live-ok |
| `agent_send_message` | `tauriDataSource.ts:215` `{sessionId,text,cwd:''}` (`model` omitted) | yes `turns.rs:337` | yes (`model: Option<String>` omitted = None; same pattern as ports passing `undefined`) | yes `SendResult{status,text?}`; statuses `completed\|needs_approval\|max_steps\|error` (`turns.rs:191-217`) = TS union | live-ok |
| `agent_execute_approved_shell` | **none in `src/`** | yes `tickets.rs:410` | n/a (no caller) | `ApprovedShellResult{status,output}` — no TS shape (single-word fields, wire-identical anyway) | no-caller |

### Runtime / platform seams (outside `ports/`)

| command | frontend caller(s) | registered? | args match? | return match? | verdict |
|---|---|---|---|---|---|
| `api_request` | `runtime/request.ts:165` `{requestId,path,method,headers,body,channel}` | yes `api/commands.rs:20` | yes (`request_id,…,channel: Channel<ApiEvent>`) | yes (`()`; payload via Channel — see Events) | live-ok |
| `cancel_request` | `runtime/request.ts:61,84,123` `{requestId}` | yes `api/commands.rs:91` | yes | yes (`()`) | live-ok |
| `save_file` | `runtime/api.ts:18` `{name,data}` | yes `api/commands.rs:100` | yes | yes (`()`) | live-ok |
| `clipboard_files` | `runtime/api.ts:39` (no args) | yes `clipboard.rs:9` | yes (AppHandle only) | yes `Vec<{name,data}>` = Rust `ClipboardFile{name,data}` | live-ok |
| `open_google_sign_in` | `runtime/api.ts:42` `{url}` | yes `browser.rs:36` | yes | yes (`()`) | live-ok |
| `open_app_connection` | `runtime/api.ts:43` `{origin,appId}` | yes `browser.rs:29` | yes (`app_id`↔`appId`) | yes (`()`) | live-ok |
| `pick_folder` | `host/HostApp.tsx:47` (no args) | yes `folders.rs:6` | yes | yes `Option<String>` = `string \| null` | live-ok |
| `api_origin_info` | `ports/projects.ts:130` `{accountId}` → `session/catalog/accountCatalog.ts` | yes `lib.rs:48` | yes (`account_id`↔`accountId`) | yes `OriginInfo{origin,source,accountHash}`; `source` values `"env"\|"default"` (`api/state.rs:94-98`) = TS union `shapes/catalog.ts` | live-ok |

### Projects / files / search (`ports/projects.ts`)

| command | frontend caller(s) | registered? | args match? | return match? | verdict |
|---|---|---|---|---|---|
| `code_open_folder` | `ports/projects.ts:28` (no live consumer) | yes `host.rs:183` | yes `{account}` | yes `Option<ProjectInfo>` = `ProjectInfo \| null` | no-caller |
| `code_root` | `ports/projects.ts:35` (no live consumer) | yes `host.rs:146` | yes `{account}` | yes `Option<String>` (host currently always `None` — documented in `host.rs`, type still matches) | no-caller |
| `code_projects` | `ports/projects.ts:42` (no live consumer) | yes `host.rs:166` | yes `{account}` | yes `Vec<ProjectInfo>` (host currently empty by design) | no-caller |
| `code_reopen_project` | `ports/projects.ts:49` (no live consumer) | yes `host.rs:175` | yes `{account,root}` | yes `ProjectInfo{path,name}` | no-caller |
| `code_list_files` | `ports/projects.ts:56` → `panes/projectScope.ts` | yes `files.rs:274` | yes `{root,path?}` (`path: Option`) | yes `FileEntry{path,kind,sizeBytes?}`, kind `file\|directory` | live-ok |
| `code_read_file` | `ports/projects.ts:63` → `panes/projectScope.ts` | yes `files.rs:279` | yes `{root,path}` | yes `FileContent{path,text,sizeBytes}` | live-ok |
| `code_read_document` | `ports/projects.ts:70` (no live consumer) | yes `files.rs:284` | yes `{root,path}` | yes `DocumentContent{path,text\|null,sizeBytes\|null,binary,oversized,missing}` | no-caller |
| `code_find_paths` | `ports/projects.ts:77` (no live consumer) | yes `search.rs:230` | yes `{root,query,include?}` | yes `FindPathsPayload{generation,paths,omittedCount,limited,limitReasons}` | no-caller |
| `code_search_files` | `ports/projects.ts:94` (no live consumer) | yes `search.rs:239` | names yes `{root,account?,query,mode?,include?}`; **values**: `structural`/`bm25` refused host-side (M6) | yes `SearchPayload{…}` incl. optional `spillPath`/`capabilities` | no-caller* (M6) |
| `code_project_matches` | `ports/projects.ts:113` (no live consumer) | yes `search.rs:256` | names yes (as above); values M6 | yes `SearchPayload` | no-caller* (M6) |

### Proposals & journal (`ports/proposals.ts`)

| command | frontend caller(s) | registered? | args match? | return match? | verdict |
|---|---|---|---|---|---|
| `code_stage_document` | `ports/proposals.ts:22` (no live consumer; host ticket path uses the inner fn) | yes `journal_cmds.rs:107` | yes `{account,root,id,path,after?}` | yes `StageResult{outcome,id,path,revision}` (`outcome: created\|chained\|dropped`) | no-caller |
| `code_changes` | `ports/proposals.ts:35` → `panes/projectScope.ts` (DiffReviewPane) | yes `files.rs:289` | yes `{account,root}` | yes `ChangesPayload{changes,records,verdicts}` field-for-field | live-ok |
| `code_review` | `ports/proposals.ts:43` (no live consumer) | yes `journal_cmds.rs:120` | yes `{account,root,id,revision}` | yes `RecordView{id,path,kind,phase,revision,before,after}` (kind `create\|edit\|delete\|null`, phase lowercase `proposed\|applying\|applied\|undoing\|conflict` verified in `crates/code-review`) | no-caller |
| `code_undo` | `ports/proposals.ts:55` (no live consumer) | yes `journal_cmds.rs:132` | yes | yes `RecordView` | no-caller |
| `code_forget_edit` | `ports/proposals.ts:67` (no live consumer) | yes `journal_cmds.rs:144` | yes | yes `RecordView` | no-caller |
| `code_project_context` | `ports/proposals.ts:79` → `session/loop/run/send.ts`; also `ports/extensions.ts:43` | yes `catalog.rs:338` | yes `{root}` | yes* — canonical TS `ProjectContext{sources,notices}` is a subset of Rust `ExtendedProjectContext{sources,notices,skills,retiredSkills,mcpServers}`; extensions wrapper's extra `acp?` is never sent (M8, minor) | live-ok |

### Runs & tickets (`ports/runs.ts`, `ports/extensions.ts`, `ports/actuation.ts`, `ports/delegation.ts`)

| command | frontend caller(s) | registered? | args match? | return match? | verdict |
|---|---|---|---|---|---|
| `code_begin_run` | `ports/runs.ts:36` → `session/loop/run/send.ts`; dormant `ports/delegation.ts:52` | yes `tickets.rs:367` | canonical yes `{account,root,mode,permissions?}`; **delegation wrapper sends extra `descriptor`/`parentTaskId`/`depthFloor` with no Rust params (M4)** | canonical yes `BeginRunResult{runId,root,mode,permissions}`; delegation `ExtendedBeginRunResult` extras never sent (M4) | live-ok* (canonical) |
| `code_prepare_tool` | `ports/runs.ts:49` → `session/loop/run/send.ts`; dormant `ports/actuation.ts`/`ports/extensions.ts:73` | yes `tickets.rs:378` | names yes `{id,name,arguments}`; **tool names `browser_action`/`agent_pty_*`/`mcp__*` unknown host-side (M5)** | yes `PrepareResult{ticketId,callId,tool,kind,requirement,needsApproval,grantKey}`; `GrantKeyDto` tags `edit-file`/`check-program{argsPrefix}` verified in `tickets/shapes.rs:21` tests | live-ok* (canonical tools) |
| `code_execute_tool` | `ports/runs.ts:61` → `session/loop/run/send.ts`; dormant actuation/extensions wrappers | yes `tickets.rs:388` | yes `{ticketId,decision?,declineReason?}` (`decision: automatic\|once\|always\|decline` = Rust `Decision` lowercase) | yes `ToolResult{callId,tool,ok,output?,error?,trace{ticketId,kind,requirement,outcome}}` | live-ok |
| `code_end_run` | `ports/runs.ts:72` → `session/loop/run/send.ts`; dormant `ports/delegation.ts:119` | yes `tickets.rs:405` | yes `{runId}` | canonical yes `EndRunResult{runId,ended,wasExecuting}` (delegation adds nothing on this command) | live-ok |
| `code_execution_capabilities` | `ports/runs.ts:78`, `ports/extensions.ts:58`, `ports/delegation.ts:72` (no live consumer found) | yes `catalog.rs:343` | yes (no args) | **no — Rust sends `platform: String` (`catalog.rs:120`) absent from TS `ExecutionCapabilities` (`shapes/run.ts:240`); delegation/extensions additive fields (`mcpServers` is `Option`+skip, inner sets `None`; `maxDepth`/`runs`/… absent entirely) (M3/M4)** | **mismatch** |

### Versioning (`ports/versioning.ts`)

| command | frontend caller(s) | registered? | args match? | return match? | verdict |
|---|---|---|---|---|---|
| `code_git_status` | `ports/versioning.ts:27` (no live consumer) | yes `git.rs:300` | yes `{root}` | yes `GitSummary` all 14 fields; `GitFileChange.kind` values exactly the TS union (`crates/code-vcs/src/git.rs:52-66` `kind_of`, incl. camelCase `typeChanged`) | no-caller |
| `code_git_action` | `ports/versioning.ts:34` (no live consumer) | yes `git.rs:305` | yes `{root,action}`; nested `GitActionRequest{kind,paths?,message?,path?,staged?}` with `deny_unknown_fields` matches TS exactly | yes `GitActionResult{kind,success,stdout,stderr}` | no-caller |
| `code_pull_request_context` | `ports/versioning.ts:41` → `panes/prHost.ts` | yes `git.rs:310` | yes `{root}` | yes `PullRequestContext` 9 fields (`crates/code-vcs/pull_request.rs:169`); `disabledReason` camelCase values match; `RemoteRef`/`RemoteKind{https,sshurl,sshscp}` match | live-ok |
| `code_open_pull_request` | `ports/versioning.ts:48` → `panes/prHost.ts` | yes `git.rs:317` | yes `{root,prNumber?}` (`pr_number`) | yes `OpenPullRequestResult{url}` | live-ok |
| `code_worktrees` | `ports/versioning.ts:58` (no live consumer); dormant `ports/delegation.ts:80` | yes `host.rs:198` | yes `{root}` | canonical yes `WorktreeInfo{path,headSha,branch,detached,bare,locked,prunable}` (`crates/code-vcs/worktrees.rs:14`); delegation `run`/`worktreeRun` extras never sent (M4) | no-caller |
| `code_switch_worktree` | `ports/versioning.ts:65` (no live consumer); dormant `ports/delegation.ts:101` | yes `host.rs:209` | yes `{root,target,editorDirty?}` (+ optional `runId` accepted host-side, unused there) | canonical yes `WorktreeSwitchResult{path,root}`; delegation `run` extra never sent (M4) | no-caller |
| `code_worktree_create` | `ports/versioning.ts:77` (no live consumer) | yes `worktree_create.rs:243` | yes `{root,name,branch,baseRef}` (`base_ref`) | yes `WorktreeCreateResult{path,branch}` | no-caller |

### Preview & terminal (`ports/preview.ts`, `ports/terminal.ts`)

| command | frontend caller(s) | registered? | args match? | return match? | verdict |
|---|---|---|---|---|---|
| `code_open_preview` | `ports/preview.ts:27` → `panes/browserPreview.ts` | yes `lib.rs:148` (`host_commands`) | yes `{owner,project,id,address}` | yes `PreviewOpened{id,origin,address}` (`preview/dto.rs`) | live-ok |
| `code_control_preview` | `ports/preview.ts:39` → `panes/browserPreview.ts` | yes `lib.rs:160` | yes `{owner,project,action}`; action union internally-tagged `kind`: `navigate{address}\|back\|forward\|reload\|focus\|viewport{width,height}` = Rust `PreviewAction` (`preview/address.rs:84`) | yes `PreviewControl{action}` | live-ok |
| `code_inspect_preview` | `ports/preview.ts:50` → `panes/browserPreview.ts` | yes `lib.rs:170` | yes `{owner,project}` | yes `InspectReport` — Rust `#[serde(flatten)] ValidatedReport` + `hostWidth/hostHeight/sizeMismatch` = TS fields exactly (`preview/report.rs:62`) | live-ok |
| `code_close_preview` | `ports/preview.ts:67` → `panes/browserPreview.ts` | yes `lib.rs:179` | yes `{owner,project}` | yes `PreviewClose{closed}` | live-ok |
| `agent_current_dir` | `ports/preview.ts:60` → 5 pane hosts (`browserPreview`, `canvasHost`, `terminalHost`, `projectScope`, `prHost`) | yes `host.rs:156` | yes (no args) | yes `string` | live-ok |
| `terminal_start` | `ports/terminal.ts:55` → `panes/terminalHost.ts` | yes `lib.rs:69` | yes `{owner,project,cols,rows}` | yes `TerminalStarted{sessionId,shellId,shellPath,cols,rows}` (`terminal/delegates.rs:9`) | live-ok |
| `terminal_write` | `ports/terminal.ts:67` → `terminalHost.ts` | yes `lib.rs:80` | yes `{…,sessionId,data}` | yes `TerminalWrote{bytesWritten}` | live-ok |
| `terminal_resize` | `ports/terminal.ts:79` → `terminalHost.ts` | yes `lib.rs:91` | yes `{…,cols,rows}` | yes `{cols,rows}` | live-ok |
| `terminal_close` | `ports/terminal.ts:92` → `terminalHost.ts` | yes `lib.rs:110` | yes `{…,sessionId}` | yes `{outcome}` (string) | live-ok |
| `terminal_poll_output` | `ports/terminal.ts:113` → `terminalHost.ts` | yes `lib.rs:129` | yes `{…,maxChunks?}` (`max_chunks`) | yes `TerminalPoll{text,chunkCount,droppedProgressChunks,transcriptOmittedBytes,readerDone,phase}`; phase values `alive\|draining\|exited\|closed` (`delegates.rs:60-65`) | live-ok |
| `terminal_list` | `ports/terminal.ts:123` → `terminalHost.ts` | yes `lib.rs:120` | yes `{owner,project}` | yes `TerminalInfo[]` 9 fields exact | live-ok |

### Browser & canvas (`ports/browser.ts`, `ports/canvas.ts`)

| command | frontend caller(s) | registered? | args match? | return match? | verdict |
|---|---|---|---|---|---|
| `agent_browser_devices` | `ports/browser.ts:49` (no live consumer) | yes `browser.rs:234` | yes (no args) | yes `BrowserDevice{name,width,height,dpr,mobile}` | no-caller |
| `agent_browser_navigate` | `ports/browser.ts:56` → `panes/BrowserPane.tsx:96` | yes `browser.rs:240` | yes `{url}` | yes `{url,title}` | live-ok |
| `agent_browser_screenshot` | `ports/browser.ts:63` → `panes/BrowserPane.tsx:97` | yes `browser.rs:253` | yes `{deviceName?}` (`device_name`) | yes `{device,width,height,byteLen,pngBase64}` | live-ok |
| `agent_browser_pick` | `ports/browser.ts:70` (no live consumer) | yes `browser.rs:267` | yes `{x,y}` | yes `Pick{selector,tag,text,rect{x,y,width,height}}` | no-caller |
| `agent_canvas_list` | `ports/canvas.ts:23` → `panes/canvasHost.ts:20` | yes `canvas.rs:47` | yes `{root}` | yes `CanvasListItem{path,component,title}` | live-ok |

### Spill (`ports/spill.ts`)

| command | frontend caller(s) | registered? | args match? | return match? | verdict |
|---|---|---|---|---|---|
| `code_read_spill` | `ports/spill.ts:20` → **live caller** `session/loop/tools/spillAccess.ts:100` | **no — no Rust fn exists** | undefined (assumed `{locator}`) | undefined (assumed `{locator,text,bytes}`, `shapes/media.ts:102`) | **unregistered** |

## Mismatches (file:line both sides)

### M1 — `code_read_spill` invoked but unregistered (live impact)
- TS: `src/code-mode/bridge/ports/spill.ts:20` `invoke('code_read_spill', { locator })`;
  return type `SpillReadResult` at `src/code-mode/bridge/shapes/media.ts:102-106`.
  Live caller: `src/code-mode/session/loop/tools/spillAccess.ts:100`
  (`read: (loc) => codeReadSpill(loc)`).
- Rust: no `code_read_spill` fn anywhere in `src-tauri/src` (grep: zero
  hits for the command name; the only spill-adjacent hits are
  `search.rs` `spill_path` fields and a stale comment at `lib.rs:237`).
  Absent from `generate_handler!` (`src-tauri/src/lib.rs`).
- Effect: every spill read rejects with a Tauri "command not found"
  error. No one-line fix exists (no fn to register).

### M2 — `code:files-changed` listened for, never emitted
- TS: `src/code-mode/bridge/ports/files.ts:10` (`FILES_CHANGED_EVENT`),
  `:25` `listen<FilesChanged>(…)` with payload `{paths: string[]}`
  (`files.ts:13`). `onFilesChanged` has **zero callers** in `src/`.
- Rust: const defined at `src-tauri/src/agent/protocol.rs:15`, but the
  only `.emit(` sites in `src-tauri/src` are the four `AGENT_EVENT`
  emits in `src-tauri/src/agent/turns.rs:392,432,435,443`. No watcher
  emits `code:files-changed`. (Not to be confused with the chat-message
  kind `"files-changed"`, which is unrelated.)

### M3 — `code_execution_capabilities` return: Rust `platform` missing in TS
- Rust: `src-tauri/src/agent/catalog.rs:113-123` — `ExecutionCapabilities`
  has `platform: String` (line 120) plus `mcp_servers: Option<…>` skipped
  when `None` (the inner fn always sets `None`, `catalog.rs:331-333`).
- TS: `src/code-mode/bridge/shapes/run.ts:240-247` —
  `ExecutionCapabilities{enforcement,backend,reason,checkPrograms,writableChecks,tools}`;
  no `platform`. Extra wire field is ignored by JS, so this is a shape
  drift, not a runtime break. (Header comment at `catalog.rs:16` even
  documents the additive `platform`.)

### M4 — Delegation additive surface exists only in TS (dormant)
- TS args: `src/code-mode/bridge/ports/delegation.ts:52-60` sends
  `descriptor`, `parentTaskId`, `depthFloor` to `code_begin_run`.
  Rust: `src-tauri/src/agent/tickets.rs:368-374` accepts only
  `account, root, mode, permissions`. (Extra keys are expected to be
  ignored by Tauri's arg extraction, but the contract is not honoured:
  nothing is stored/echoed.)
- TS returns: `src/code-mode/bridge/shapes/delegation.ts`
  (`ExtendedBeginRunResult`, `ExtendedDelegationCapabilities`,
  `ExtendedWorktreeInfo{run,worktreeRun}`, `ExtendedWorktreeSwitchResult{run}`,
  plus `RunRecord`/`JobRecord`/`DescriptorSnapshot`/…).
  Rust: zero hits for `RunRecordDto`, `DescriptorSnapshot`,
  `SubagentResultDto`, `ParentLinkDto`, `StopRequestDto`, `WakeModeDto`
  in `src-tauri/src` + `crates/`. Host returns are the plain DTOs
  (`BeginRunResult` `tickets/shapes.rs:10`, `WorktreeInfo`
  `crates/code-vcs/src/worktrees.rs:16`, `WorktreeSwitchResult`
  `host.rs:79`, capabilities `catalog.rs:113`).
- Dormancy: `codeBeginDelegatedRun`, `codeDelegationCapabilities`,
  `codeDelegatedWorktrees/Runs`, `codeSwitchWorktreeForRun`,
  `stopDelegatedRun` have no non-port, non-test callers. Canonical
  wrappers (`runs.ts`, `versioning.ts`) match. The TS types mark every
  additive field optional, so nothing fabricates data — but the fields
  will always be absent.

### M5 — Ticket tool names `browser_action` / `agent_pty_*` / `mcp__*` refused host-side (dormant)
- TS: `src/code-mode/bridge/shapes/actuation.ts:177` (`BROWSER_TOOL_NAME
  = 'browser_action'`), `:178-184` (`agent_pty_open/send/read/interrupt/close`);
  ports at `ports/actuation.ts:48` (`prepareBrowserAction`), `:79`
  (`prepareAgentPtyTool`); `ports/extensions.ts:73` (`prepareMcpTool`,
  any `mcp__<server>__<tool>` name).
- Rust: the prepare registry is built solely from
  `redchats_tools::builtin_specs()` (`src-tauri/src/agent/tickets.rs:88-94`),
  whose 15 names are `edit_file, find_paths, git_status, glob, grep,
  list_files, project_context, project_matches, read_document,
  read_file, run_project_command, search_files, shell, stage_document,
  write_file` (`crates/tools/src/lib.rs:142-227`). `prepare_tool_inner`
  validates first (`tickets.rs:290-292`) → `UnknownTool` command error;
  dispatch likewise (`tickets/dispatch.rs:331`).
- The ports' own comments already disclose this seam. No live callers
  of `prepareBrowserAction`/`prepareAgentPtyTool`/`executeBrowserAction`
  exist outside the ports/tests.
- Related asymmetry (not a break): Rust catalogue tools `write_file`,
  `edit_file`, `grep`, `glob`, `shell` are **not** in the TS
  `CodeToolName` union (`shapes/run.ts:47-57`). `PrepareResult.tool` is
  a plain `string` in TS, so host tickets for those tools still type-check.

### M6 — Search `mode` values `structural` / `bm25` accepted by TS type, refused by host
- TS: `src/code-mode/bridge/shapes/project.ts:121`
  `SearchMode = 'literal' | 'regex' | 'structural' | 'bm25'`, passed
  through `ports/projects.ts:94,113`.
- Rust: `src-tauri/src/agent/search.rs:117-127` (`map_mode`) returns
  `Err` for `structural`/`bm25` ("not advertised by this host") and for
  unknown modes. The advertisement it returns always sets
  `regex: Some(true)`, `structuralGrammar: None`, `bm25: None`
  (`search.rs` `search_inner`), so a UI that gates on
  `capabilities` (as the TS comments prescribe) never sends them — but
  the port type alone permits a call the host rejects. Arg **names**
  match; this is an arg-**value** contract gap.

### M7 — `agent://event` variant `session-updated` never emitted (minor)
- TS handles it: `src/code-mode/app/tauriDataSource.ts` (`AgentEventWire`
  union + `handleAgentEvent` `session-updated` → `refreshSessions()`).
- Rust defines it (`src-tauri/src/agent/protocol.rs:166`) but no emit
  site constructs it (emits are only `AssistantDelta`, `Message`,
  `ToolUpdate`, `TurnError`, `TurnDone` — see Events). Effect: session
  metadata changes made elsewhere do not live-refresh the list via
  event; the invoke-then-refetch path still converges.

### M8 — `acp` on extended project context never sent (minor, dormant)
- TS: `src/code-mode/bridge/shapes/extensions.ts:102-114`
  (`ExtensionsContext.acp?`, `ExtendedProjectContext.acp?`).
- Rust: `ExtendedProjectContext` (`catalog.rs:99-107`) has
  `sources, notices, skills, retired_skills, mcp_servers` — no `acp`.
  Optional in TS, so tolerated; `codeSkillsCatalogue`/`codeMcpCatalogue`
  (also no live callers) read the fields that do exist.

## Events audit

Frontend `listen(` sites (non-test `src/`): only two Tauri listeners
exist — `ports/files.ts:25` and the dynamic `listenFn` in
`app/tauriDataSource.ts:169`. Plus one Tauri `Channel` (not `listen`).

| event | frontend listener | Rust emit site(s) | payload match? | verdict |
|---|---|---|---|---|
| `agent://event` | `app/tauriDataSource.ts:40` const, `:169` `listenFn(AGENT_EVENT, …)`; handler union `AgentEventWire` | `turns.rs:392` `AssistantDelta{sessionId,messageId,text}`; `turns.rs:432` via `event_for_message` (`turns.rs:312-325`: Tool→`ToolUpdate`, else `Message`); `turns.rs:435` `TurnError{sessionId,message}`; `turns.rs:443` `TurnDone{sessionId,workedLabel}` (always `None` at this site) | yes — TS union = Rust `AgentEvent` (`agent/protocol.rs:147-167`, tag `type`, kebab variants, camelCase fields); nested `MessageDto` = TS `ChatMessage` (`data.ts`) field-for-field incl. `thoughtLabel/thoughtBody/workedLabel`, `diff{oldNo,newNo}` | live-ok, except `session-updated` never emitted (M7) |
| `code:files-changed` | `ports/files.ts:10,25`; payload `{paths}` | **none** (const only, `protocol.rs:15`) | n/a | **mismatch (M2)**; also no frontend caller of `onFilesChanged` |
| `api_request` Channel (`ApiEvent`) | `runtime/request.ts:107` `new Channel<ApiEvent>(…)` handling `status`/`chunk`/`end`/`error` | `api/proxy.rs:34,46,57,64,69` sends `ApiEvent::Status/Chunk/Error/End` over the command's `Channel<ApiEvent>` | yes — TS `ApiEvent` (`runtime/events.ts`) = Rust `api/events.rs` field-for-field, incl. `statusText` and `Error{code,message,phase,status?,retryAfterMs?}` (skip-if-none) | live-ok |
| `redchats-agent-data-changed` | `app/CodeApp.tsx:47` `window.addEventListener` | n/a — DOM `Event` dispatched locally at `tauriDataSource.ts:131` | n/a (not a Tauri event) | internal, live-ok |

Drift-risk note: Rust carries **two** wire-identical DTO copies —
`src/agent/protocol.rs` (`MessageDto`, `AgentEvent`, `SessionDto`, used
for emits) and `crates/protocol/src/items/mod.rs` (`Message`,
`AgentEvent`, `SessionItem`, used by session commands). Verified
field-for-field identical today; nothing enforces they stay so.

## Shapes spot-check (field-by-field)

| shape file | Rust counterpart | verdict |
|---|---|---|
| `shapes/run.ts` | `tickets/shapes.rs` + `crates/code-core/policy.rs` | match, except `ExecutionCapabilities.platform` (M3). `Permissions{stageEdits,runChecks}`, `Decision`, `Requirement` (`needsApproval`), `ApprovalOutcome` (`grantedByAlways`, `approveAndRemember`, …), `GrantKeyDto` all verified against serde spellings + Rust wire tests. `CheckToolResult`/`ReadBatch*` have no Rust DTO — TS-side interpretations of `ToolResult.output: unknown` (dispatch returns text/JSON strings), not a wire contract. |
| `shapes/versioning.ts` | `git.rs`, `crates/code-vcs/{git,pull_request,worktrees,github}.rs`, `host.rs`, `worktree_create.rs` | match field-for-field (see table rows); `GitFileChange.kind` producer values = TS union exactly. |
| `shapes/extensions.ts` | `catalog.rs` | match for `SkillSummary/SkillPolicy/RetiredSkill/Mcp*Descriptor`; `acp` never sent (M8); `scope` is a Rust `String` emitting only `"project"` today (TS union is a superset). |
| `shapes/catalog.ts` | `lib.rs` (`OriginInfo`) for `OriginInfo`; `CodingModel/CodingCatalog` have **no Rust DTO** (backend `/api/session` JSON via runtime `request()`, parsed tolerantly in `session/catalog/accountCatalog.ts`) | `OriginInfo` match; catalog types are an HTTP-payload contract outside the Tauri surface — not audited against Rust here. |
| `shapes/delegation.ts` | **none in Rust** | mismatch (M4), dormant. |
| `shapes/preview.ts` | `preview/{dto,report,address}.rs` | match field-for-field incl. flattened `InspectReport`. |
| `shapes/session.ts` | `crates/protocol` approvals (`PendingApproval{callId,tool,kind,prompt,detail}`) for that one type | `PendingApproval` matches. `Turn`/`ToolCall` are session-internal persistence shapes, not returned by any command (message wire type is `Message`/`ChatMessage`, verified above). |
| `shapes/media.ts` | none for spill types | `SpillLocator`/`SpillReadResult` have no Rust counterpart (M1). Remaining types are provider-edge/persistence shapes; upload rides HTTP (`ports/upload.ts` → `/api/uploads`), not a Tauri command. |
| `shapes/actuation.ts` | `terminal/delegates.rs` for the *terminal* DTOs in `ports/terminal.ts` (all match); no Rust `browser_action`/`agent_pty_*` DTOs | terminal DTOs match; actuation tool/envelope types mismatch host catalogue (M5). Inline `ports/browser.ts` DTOs (`BrowserDevice/NavigateResult/Screenshot/Pick`) match `agent/browser.rs` exactly. |
| `shapes/project.ts` | `files.rs`, `search.rs`, `catalog.rs`, `host.rs` | match; `SearchPayload.spillPath`/`capabilities` optional in TS vs skip-if-none in Rust (compatible); mode values M6. |
| `shapes/proposal.ts` | `files.rs` (`ChangeView/RecordView/ChangesPayload`), `journal_cmds.rs` (`StageResultDto`), `crates/code-review` enums | match; `RecordKind`/`RecordPhase` string values verified against crate producers. |

## Faults audit (`bridge/faults.ts`)

- **Codes/phases match exactly.** TS `BRIDGE_ERROR_CODES`
  (`faults.ts`) = `runtime/events.ts` `ErrorCode` (10 codes) =
  Rust `api/error_classify.rs` `ErrorCode::as_str` (10 codes, same
  spellings: `connect, timeout, http-status, stream-interrupted,
  cancelled, auth-denied, sandbox, capability-denied, cold-start-html,
  unknown`). Phases `connect|status|stream` match Rust `Phase`.
  `BridgeFaultWire{code,phase,status?,retryAfterMs?,message?}` matches
  the Rust `ApiEvent::Error` wire shape (`api/events.rs`) field-for-field.
- **But the adapter is dead code:** `toBridgeFault` /
  `normalizeBridgeErrorCode` have **zero callers** outside
  `faults.ts` (+tests). The live error path for the proxy channel is
  `runtime/events.ts`/`transportError.ts` directly. Retired display
  keys (`MODEL_UNAVAILABLE`, …) are mapped in `faults.ts` but no Rust
  site emits them (grep: none).
- **Agent/code command errors bypass E1 entirely:** all `agent`/`code`
  commands return `Err(String)` prose (e.g. `"session not found"`,
  `"no active run"`), which Tauri delivers as a rejected promise.
  Callers surface `String(err)`; nothing routes them through
  `toBridgeFault`. So the E1 taxonomy currently covers only the
  `api_request` channel, not code-mode invoke failures.
- `willRetry` correctly never appears on the Rust wire (TS-side verdict
  only) on both sides. No mismatch in the taxonomy itself.

## Fixes applied

**None.** Both permitted fix classes were checked mechanically and
neither applies:

1. *Missing one-line registrations for existing Rust fns:* none missing.
   Mechanical diff: 63 `#[tauri::command]` fns ≡ 63 registered names.
   `code_read_spill` (M1) has no Rust fn at all.
2. *TS port arg-name typos:* none found. Every port/`call`/`fire`
   argument object was diffed against Rust params in camelCase
   (`ticketId`↔`ticket_id`, `prNumber`↔`pr_number`, `baseRef`↔`base_ref`,
   `deviceName`↔`device_name`, `maxChunks`↔`max_chunks`,
   `sessionId`↔`session_id`, `accountId`↔`account_id`,
   `declineReason`↔`decline_reason`, `editorDirty`↔`editor_dirty`, …).
   The only non-matching keys are the intentional delegation additives
   (M4), which are not typos.

`npx tsc --noEmit` run after the audit: **exit 0** (no TS edits made).
No Rust edits. Nothing committed. Pre-existing untracked/working-tree
changes from parallel work were left untouched.
