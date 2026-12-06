# Files — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.

## Purpose

Project file surface: tree, quick-open, open-document tabs, read-only viewer,
and the staging editor that feeds the journalled proposal flow. No file state
is lost on pane or task switches; unsaved edits are explicit and never silently
discarded or auto-applied; every open is host-validated inside the project root.

## Source maps

All paths verified to exist 2026-12-06.

| Code | Exact path |
|---|---|
| RED | `docs/code-agent-redesign.md` |
| P0 | `docs/code-rewrite-p0.md` |
| M06 | `docs/reference-agent-map/06-diff-review-undo/map.md` |
| M10 | `docs/reference-agent-map/10-search-navigation-lsp/map.md` |
| U6 | `docs/second-agent-map/u6-inspector-panels/map.md` |
| U1 | `docs/second-agent-map/u1-composer-input/map.md` |
| X05 | `docs/multimodal-masscode-map/05-agent-output-files-media/map.md` |
| X06 | `docs/multimodal-masscode-map/06-file-attach-ux/map.md` |
| E05 | `docs/engineering-deep-map/05-code-search-deep/map.md` |
| IDX3 | `docs/engineering-deep-map/README.md` |
| IDX4 | `docs/multimodal-masscode-map/README.md` |

## Greenfield file manifest

Folder: `src/code-mode/files/`. Budgets: `.tsx` ≤300, `.ts` ≤300, `.css` ≤400.

| Path | Responsibility |
|---|---|
| `src/code-mode/files/ProjectTree.tsx` | Recursive project tree via bridge seam; expansion state, auto-reveal target |
| `src/code-mode/files/QuickOpen.tsx` | Keyboard quick-open dialog over bridge path results (ranking preserved) |
| `src/code-mode/files/OpenTabs.tsx` | Open-document tabs with preview-tab semantics and dirty guards |
| `src/code-mode/files/DocumentView.tsx` | Read-only highlighted viewer, go-to-line, proposed/original toggle slot |
| `src/code-mode/files/DocumentEditor.tsx` | Staging editor buffer: dirty state, explicit Stage action, conflict notice |
| `src/code-mode/files/InstructionFiles.tsx` | Read-only view of loaded instruction sources with precedence + count |
| `src/code-mode/files/QuickOpenModel.ts` | Pure filter/rank model over bridge-returned paths (exact > prefix > name > path) |
| `src/code-mode/files/files.css` | Tree, tabs, viewer, editor styles |

## Complete traced task checklist

16 tasks: 14 to-implement, 1 deferred, 1 blocked.

| ID | Task | Status | Source |
|---|---|---|---|
| F-01 | Project tree from the bridge seam; expansion state survives pane hides (mounted identity, shell-owned host) | to-implement | RED §6-P3; U6 §States-must-survive |
| F-02 | Quick-open: ranked results (exact > prefix > name-contains > path-contains, cap pinned by bridge), arrows+Enter open, Esc closes and refocuses the opener; chord owned by keyboard-focus seam | to-implement | M10 §Transferable-finder-rank; U6 §Transferable-5 |
| F-03 | Preview-tab semantics: single-click preview is replaced by the next preview; double-click or edit promotes to permanent; a dirty tab is never auto-replaced | to-implement | U6 §Transferable-5 |
| F-04 | Auto-reveal: opening a file from chat/trace/diff scrolls it into view in the tree and honours the requested line in tree and viewer | to-implement | U6 §Transferable-5; U6 §Flows-open-by-event |
| F-05 | Read-only viewer: highlighted content, line numbers, go-to-line; optional proposed/original toggle fed from review `ChangeView` (default content path unchanged for other callers) | to-implement | M06 §Transferable-viewer |
| F-06 | Staging editor: explicit Stage action via `code_stage_document`; dirty state visible; close, tab switch, and pane hide never silently discard (confirm or preserve); 64 KiB editor limit pinned and explained when hit | to-implement | RED §6-P3-exit; P0 §Security-limits |
| F-07 | Conflict state: staged `before` no longer matching disk shows a conflict notice with reload action — never a recomputed diff posing as the proposal; resolution routes through review Discard/Forget | to-implement | M06 §Transferable-exactness |
| F-08 | Mounted identity per task scope: scroll, caret, dirty buffer survive inspector tab switches; task switch restores that task's own open set | to-implement | M15 (via U6 §Transferable-3); RED §3.8 |
| F-09 | Loaded-instruction legibility: list instruction sources in precedence order with a loaded count; read-only | to-implement | IDX3:26 (set-three 08 summary) |
| F-10 | Every open/view/attach path is host-validated (`code_read_file`/`code_read_document`) with a stale-pick scope guard (`project:task`); stale picks rejected with a visible alert, never opened outside the root | to-implement | X06 §Flows-3; P0 §Security-path-scoping |
| F-11 | Path-search provider for the conversation `@` picker: fuzzy filter over bridge results, `/` drills deeper, trailing-slash = folder, exclusion policy stated with results; picker UI owned by conversation | to-implement | U1 §Flows-6; X06 §Flows-3 + supplement |
| F-12 | Drag-drop of project files onto the composer (provider-side validator: same host validation + root check as `@`) — needs a proven file-path seam in the webview first | blocked | X06 §Transferable-5/Open-Q7 |
| F-13 | Binary/generated/oversized entries: type notice + open-externally only; excluded/credential paths never rendered as openable text; no fake text view | to-implement | E05 §Ignore-semantics; X05 §Safety |
| F-14 | Derived-document display hook: viewer can show multimodal derived-text parts with provenance beside the original; PDF/page rendering stays with the shared library seam, never a second previewer here | to-implement | X05 §Transferable-6; IDX4:16 |
| F-15 | Server-side/native highlighting — not built; highlighting stays on the existing JS pipeline seam | deferred | IDX3:13 (crates row: `syntect` never) |
| F-16 | No autosave-to-disk: Stage is the only write to the proposal; after apply the journal state (review folder) is the truth the editor reflects | to-implement | M06 §End-to-end-stage/apply |

## Boundaries

- **P0 frozen contracts only**: `code_list_files`, `code_read_file`,
  `code_read_document`, `code_find_paths`, `code_stage_document`,
  `code_forget_edit`; path fence (relative-only, no symlink/traversal/hidden/
  credential paths, depth ≤32, 64 KiB editor limit) is Rust-enforced and never
  weakened client-side. No new command shapes from this folder.
- Review folder owns proposal apply/undo/conflict resolution UI; this folder
  owns the editor buffer and staging gesture only. Conversation owns the `@`
  picker UI; this folder owns its path-search provider. Multimodal owns
  derived-text production; this folder only displays it.
- Forbidden: `packages/chat-ui/**` edits (shared previewers/highlighting are
  website-first), GPUI `desktop/`, writing files directly from the editor,
  opening paths outside the project root, silently dropping dirty buffers.

## Acceptance criteria

Visual:
- V1. Tree, tabs, viewer, editor render at desktop and narrow widths with dirty tabs visibly marked and the preview tab visually distinct from permanent tabs.
- V2. Viewer shows line numbers and a go-to-line affordance; toggling proposed/original (when a proposal exists) shows the proposed side labelled, default view unchanged.

Behavioural:
- B1. Open files from chat, trace, and quick-open: each reveals in the tree at the requested line; quick-open ranking puts exact name matches first.
- B2. Single-click three files in sequence: one preview tab cycles; double-click pins it; edit a preview tab: it becomes permanent and a dirty close prompts instead of discarding.
- B3. Edit a file, hide the inspector pane, switch tabs, return: buffer, caret, and scroll are intact. Switch tasks and back: each task's open set is restored.
- B4. Type past the 64 KiB limit: staging refuses with the limit named; no partial stage occurs.
- B5. Stage an edit, change the file on disk externally, reopen: conflict notice shows with reload; no recomputed diff is presented; Discard/Forget in review clears it.
- B6. Open a binary or credential-path file via any seam: type/exclusion notice, no text dump, no crash.
- B7. `npm run build` passes; this folder performs no direct file writes (only the frozen stage command via bridge).
