# Code rewrite — P0 baseline and contract freeze

Status: **P0 in progress.** Date: 2026-12-06. Method: measured from working tree (includes
uncommitted WIP — re-measure from HEAD before declaring freeze final). Playbook:
[`delegation-playbook.md`](delegation-playbook.md). Evidence: 66 research maps in `docs/*-map/`.

## Decision (user-approved 2026-12-06)

- Complete rewrite of Code mode **from scratch**: new tree `src/code-next/`
  (`shell/`, `features/`, `state/`, `bridge/`, `styles/` per redesign §5). Old `src/code/**`
  is *not* edited during the rewrite; it stays as the running fallback until cutover (P7
  deletes it). New code is written fresh against the frozen contract below — patterns and
  logic are ported by reimplementation, not by moving old files.
- Many agents allowed, per research (`x1` Bun: peak 64 instances / 4 worktrees; `x4`:
  bounded by review/integration). Our cap: max 3–4 *write* agents in flight, disjoint folders,
  coordinator reviews every diff, serial integration.
- `packages/chat-ui/**` is **not** rewritten (synced website copy, 52,284 lines). Shared-UI
  needs remain website-first.

## Frozen contract (no changes during rewrite without recorded decision)

### Tauri commands (34 Code-related, registered in `src-tauri/src/lib.rs`)

`code_*` (30): `code_stage_document`, `code_changes`, `code_review`, `code_undo`,
`code_forget_edit`, `code_project_context`, `code_open_folder`, `code_root`, `code_projects`,
`code_reopen_project`, `code_list_files`, `code_read_file`, `code_read_document`,
`code_find_paths`, `code_search_files`, `code_project_matches` (WIP, currently uncommitted —
freeze only if WIP lands), `code_git_status`, `code_git_action`, `code_pull_request_context`,
`code_open_pull_request`, `code_worktrees`, `code_switch_worktree`, `code_begin_run`,
`code_prepare_tool`, `code_execute_tool`, `code_end_run`, `code_local_models`,
`code_local_turn`, `code_cancel_local_turn`, `code_execution_capabilities`.
`preview::*` (4): `code_open_preview`, `code_control_preview`, `code_inspect_preview`,
`code_close_preview`.
Plus host commands outside Code scope, unchanged: `api_request`, `cancel_request`,
`save_file`, `pick_folder`, `open_app_connection`, terminal commands.

### Persistence (no migration during rewrite)

- IndexedDB: database `redchats-desktop-code`, store `histories` (`src/code/taskStorage.ts:3,12-13`),
  scope prefix `redchats:code-tasks:v1:` (`taskHistory.ts:30`), legacy localStorage read-through.
- Layout prefs: `redchats:code-layout:v1:<profile>` (`workspaceLayout.ts:11`).
- Rust review journal: `VERSION = 1` (`journal.rs:14`), file named by
  `scope_digest("<account>\0<root>")`, lock file `<scope_digest(root)>.lock`; version mismatch rejected.
- Task model types (`src/code/types.ts`): `Turn{role,content,calls?,toolId?,failed?,trace?}`,
  `ToolCall{id,name,arguments}`, `ChangeView`, `GitSummary`, `ProjectContext` — new tree mirrors
  these shapes at the bridge boundary; internal new types may differ behind the bridge.

### Security invariants (carry over, do not weaken)

Session cookies only in Rust; only `main` webview may invoke commands (`lib.rs` label gate);
path scoping in `paths.rs` (relative-only, no symlinks/traversal/hidden/credential paths,
depth ≤32, 64 KiB editor limit); approval tickets prepare→decide→execute, single-use;
snapshot re-validation before apply/undo.

## Measured inventory (working tree, 2026-12-06)

| Area | Files | Lines |
|---|---|---|
| `src/code/**` (rewrite source material) | 84 | 6,121 TS/TSX + 2,094 CSS = 8,215 |
| `src-tauri/src/code/**` (Rust, kept; P6 extraction only) | 29 | 3,957 |
| `crates/code-search` + `crates/local-model` | — | 851 (343 + 508) |
| `packages/chat-ui` snapshot (not rewritten) | 398 | 52,284 |
| Largest single frontend file | `hooks/useCodeSession.ts` | 513 |

Existing uncommitted WIP (project-search panel + menu redesign, 17 modified files) is *not*
part of old-tree edits going forward; it freezes as-is for reference/fallback. If it lands,
`code_project_matches` joins the frozen list permanently.

## Phase gates (from `x5` playbook)

- **P0 (this doc):** freeze list + inventory + visual baseline checklist (screenshots:
  Code workspace at desktop width, narrow width, account screen, running task with tool rows,
  review diff, terminal, browser pane — capture when app launched; not yet captured).
- **P1:** new shell + tokens + state + bridge under `src/code-next/`, compiles, not yet default.
- **P2:** conversation grouped steps + diff-bundle artifact in new tree.
- **P3:** files/quick-open/editor. **P4:** terminal/browser/checks evidence. **P5:** task rail/inbox.
- **P6:** crate extraction per set-three `16` (trigger-gated). **P7:** cutover + delete old tree.

## Exit criteria for P0

- [x] Command/persistence/journal contract enumerated above
- [x] Delegation playbook written and user-approved direction (many agents, PR/merge flow)
- [ ] Re-measure from HEAD (exclude WIP) and amend if counts differ
- [ ] Visual baseline screenshots captured (requires launching built app)
- [ ] User sign-off on freeze list
