# Files — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.
Binding root (G-01): this folder creates `src/code-mode/files/` only. PLAN
§3.7/§6 `*Next` names under `src/code-next/` are superseded pending the
coordinator's PLAN reconciliation — do not create both trees; this manifest is
the path/count authority for this folder until PLAN is regenerated from it.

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

22 tasks: 19 to-implement, 2 deferred, 1 blocked. (done = 0, greenfield)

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
| F-09 | Loaded-instruction legibility, expanded (G-05, see F-17): sources grouped by scope (**global / workspace / task**) in precedence order (workspace-over-global), footer loaded-count, per-source state, conditional-rule activation notice, and a "show exactly what will be sent" exact-text inspector printing the concatenated context incl. `@path` import fragments | to-implement | P4 §Transferable-4; P3 §Transferable-7; P5 §Component-map-Rules |
| F-10 | Every open/view/attach path is host-validated (`code_read_file`/`code_read_document`) with a stale-pick scope guard (`project:task`); stale picks rejected with a visible alert, never opened outside the root | to-implement | X06 §Flows-3; P0 §Security-path-scoping |
| F-11 | Path-search provider for the conversation `@` picker: fuzzy filter over bridge results, `/` drills deeper, trailing-slash = folder, exclusion policy stated with results; picker UI owned by conversation | to-implement | U1 §Flows-6; X06 §Flows-3 + supplement |
| F-12 | Drag-drop of project files onto the composer (provider-side validator: same host validation + root check as `@`) — needs a proven file-path seam in the webview first | blocked | X06 §Transferable-5/Open-Q7 |
| F-13 | Binary/generated/oversized entries: type notice + open-externally only; excluded/credential paths never rendered as openable text; no fake text view. Archives display manifest-first only (multimodal M-26 owns the pipeline contract); office files never render via a generic unzip view here | to-implement | E05 §Ignore-semantics; X05 §Safety; X04 §Transferable-7 |
| F-14 | Derived-document display hook: viewer can show multimodal derived-text parts with provenance beside the original (filename, method, page/range, truncation, revision — the multimodal manifest, M-28); PDF/page rendering stays with the shared library seam, never a second previewer here. Citation execution owned by F-20 | to-implement | X05 §Transferable-6; IDX4:16 |
| F-15 | Server-side/native highlighting — not built; highlighting stays on the existing JS pipeline seam | deferred | IDX3:13 (crates row: `syntect` never) |
| F-16 | No autosave-to-disk: Stage is the only write to the proposal; after apply the journal state (review folder) is the truth the editor reflects | to-implement | M06 §End-to-end-stage/apply |
| F-17 | Loaded-instructions detail (G-05): per-source state rendered in place — loaded / skipped / **auth-needed** ("Needs authentication") / failed — for instruction sources, skills, MCP, and hooks alike, grouped global/workspace/task with "loaded rules/skills/MCP/hooks by scope with auth/error states in place"; conditional-rule activation notice verbatim pattern "Conditional rules applied: …" when a `paths:`-glob rule activates (unmatched conditional rules cost zero context); **per-file toggles explicitly deferred** in v1 (read-only legibility ships first; toggles are a recorded deferral, not an omission — workspace-over-global precedence is still shown) | to-implement | P4 §Transferable-4; P3 §Transferable-7; P5 §Component-map-Rules (per-file toggles, conditional `paths:` globs) |
| F-18 | Files pane empty states + triad (G-08): why + one action everywhere — no root: "Open a project file" paired with Open folder when `!root`; root but no file open: named why + the single primary action (quick-open/open); loading/error/empty triad per pane state; errors `role=alert`, loading `role=status` (stated in acceptance, grep-verifiable) | to-implement | U9 §Transferable-empty-panes (why + one action; triad per pane; alert/status roles) |
| F-19 | Code-local PDF surface contract against the shared seam (G-32): lazy page rendering bound — **a 600-page PDF must not rasterise at open** (off-screen pages lazy-render at low scale); filmstrip with arrow-key navigation (presentation-viewer parity); selectable text layer kept on; "ask about selection" takes selected text **plus its page/bbox** as the cheapest precise composer scope; ask-about-page(s) from the viewer (current page / filmstrip selection) as scope; keyboard go-to-page / arrow / zoom parity with the presentation viewer. Honest states with remedies: encrypted PDF refused; scanned PDF = "no text layer — OCR/vision needed"; routing downgrade labelled "sent as extracted text; charts not included"; extraction/OCR progress shown **in the viewer and cancellable** | to-implement | X03 §UI/UX (filmstrip lazy-render, selection scope, honest states, keyboard parity) |
| F-20 | Citation/grounding contract, viewer side (G-35; chip format + quote verification owned by multimodal M-29): citations read `[file · p.N]` by **1-indexed logical page**, disambiguated from the printed folio when they differ ("p. 42 of the PDF, printed p. 38" — both shown); coordinates kept with quotes (word/block bbox) so **citation click jumps and highlights**: viewer opens at page N with the cited bbox highlighted; unverifiable quotes are flagged, never presented as verified; OCR/vision-derived text labelled with its layer ("read from the text layer" vs "read from the page image (OCR/vision)") and its uncertainty | to-implement | X03 §Citation/grounding/§Transferable-5 (cite `[file · p.N]`, click jumps and highlights) |
| F-21 | Semantic document/version diff (G-37, files side): **deferred** on the backend read path (multimodal M-16 read path returns per-page text); when adopted: never bytewise diff — per-page extracted-text diff + table diff + side-by-side thumbnails, per-page text hash so "pages 12 and 19 changed" is answerable. Until then binary rows stay named rows (F-13/review R-14), no fake diff | deferred | X03 §Transferable-10 (never bytewise: per-page text hash, table diff, thumbnails) |
| F-22 | Selection-to-composer + editor keyboard contract (G-39, files side): editor selection → composer as context via the named selection chord from the one binding table (`cmd->`/`ctrl->` form or `+`→Selection — keyboard-focus owns the chord id, this folder owns the gesture + focus-return to the editor per K2); DocumentEditor bindings filling the declared `editor` context: Stage chord named, dirty-close prompt keys (confirm/preserve) defined in the table, Esc behaviour declared. Terminal selection→composer is verification V-23's side; generate-commit-message is review R-22's deferral | to-implement | U6 §Transferable-7; P6 §Composer (selection-to-thread `cmd->`/`ctrl->` or `+`→Selection); U7 §Transferable-pane-grammar |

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
- Tree orientation aids (G-38): sticky ancestor rows and single-child directory
  folding are **deferred pending measurement** — "add sticky ancestor rows only
  if tree depth makes orientation a real problem — measure first" (U6
  §Transferable-5); auto-reveal (F-04) ships now, the rest is a recorded
  decision awaiting a depth/orientation measurement on real trees, plus
  compare-two-marked-files deferred with it.
- PDF extraction licence (G-66): **PyMuPDF rejected for this distribution**
  (AGPL — a distributed desktop app ⇒ AGPL obligations reach the conveying
  work; "default decision: do not adopt PyMuPDF for a closed-source desktop
  build" — pdf.js or MIT pdfplumber/pdfminer instead). This folder extracts
  nothing itself; any future server extractor choice is a recorded decision
  and must not assume PyMuPDF (multimodal Boundaries carries the same line).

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
- B8. No root open: Files shows "Open a project file" + Open folder (why + one action); an induced pane error carries `role=alert` (grep-verifiable), loading carries `role=status`.
- B9. Open a ≥600-page PDF via the shared seam: open does not rasterise all pages (lazy bound demonstrable); filmstrip arrows move pages; ask-about-selection inserts text+page/bbox scope; encrypted/scanned fixtures show their honest states with remedies; extraction progress cancels.
- B10. Citation `[spec.pdf · p.17]` click: viewer opens at logical page 17 with the bbox highlighted; where printed folio differs both numbers show ("p. 42 of the PDF, printed p. 38"); a fabricated quote is flagged unverifiable, not shown as verified.
