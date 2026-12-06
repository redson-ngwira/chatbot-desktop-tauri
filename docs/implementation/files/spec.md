# files — implementation spec (folder 6: files pane, viewer/editor, project search)

Status: **spec complete (rewrite/expand); implementation not started.** Written 2026-12-06.
No prior `files/spec.md` existed in the tree at inspection time; this file is the
complete spec, expanding the folder’s surface from the cited maps only.
Folder order per `docs/implementation/README.md`: … shell (4) → conversation (5) →
**files / review / search / tasks / verification (6)** → … This spec governs
`src/code-next/features/files/` and — because no separate search spec exists in
this assignment — traces the Project Search UI in `features/search/` as a
files-adjacent surface. If a standalone `search/` folder spec is later commissioned,
the search rows (FI-24…36) move there unchanged; the Rust items remain
rust-platform/bridge-owned either way.

> **Greenfield mandate (binding).** This folder is designed new from the
> principles and acceptance criteria below, traced to the researched maps.
> The current `src/code-next/features/files/` (and the 51-line
> `features/search/ProjectSearchNext.tsx`) and the old `src/code/**` tree are
> **existing tree (to be replaced folder-by-folder, NOT copied)**. The previous
> frontend rewrite’s port-by-copying-old-behavior is the named anti-pattern
> (implementation README, “Why this exists”). No task below is justified by
> “match current file X”. Legitimate reads of existing code are limited to
> **frozen contracts**: Tauri command names/shapes (`code_list_files`,
> `code_read_file`, `code_read_document`, `code_find_paths`,
> `code_search_files`, `code_project_matches`, `code_stage_document`,
> `code_project_context`), the 64 KiB editor limit, path-scoping rules, and
> journal format (`docs/code-rewrite-p0.md`).

Status vocabulary: `done — preserve` = frozen contract already satisfied,
must survive the rebuild (not folder completion); `to-implement` = greenfield
build (including copy-port-only behaviors); `deferred` = out of phase with
reason + trigger; `blocked` = named external dependency/decision.

## Purpose

Own everything the user touches to *find, open, read, and edit project files*:
the file tree, open-file tabs, the read-only highlighted viewer, the draft
document editor staging into the review journal, quick-open (file finder),
project instructions display, and the project text-search panel. The folder is
the inspector’s “where is it / what does it say / let me change it” surface;
applying staged changes belongs to review, rendering timeline results to
conversation, and executing search itself to the Rust `code-search` crate
behind the bridge.

## Source maps (exact paths; read in full before writing code here)

Read at large: the four set indexes, `docs/delegation-playbook.md`,
`docs/code-rewrite-p0.md`, `docs/code-agent-redesign.md` (§§2–6: files/quick-open/
editor phase P3, preview-tab and unsaved-state exit criteria),
`docs/implementation/README.md`, `docs/file-size-guidelines/map.md`.

Read in full:

- `docs/reference-agent-map/10-search-navigation-lsp/map.md` — literal walker,
  caps, overlay-first ordering, the dropped `proposed` flag, unreachable UI
  cancellation, collection-vs-retention separation, LSP-as-precision-aid.
- `docs/engineering-deep-map/05-code-search-deep/map.md` — verified anchors:
  UI path drops `proposed` twice (`search.rs` empty overlay **and** missing
  field), cancellation reachable from tasks only; modes compared (literal /
  regex / finder / AST / semantic / LSP / agentic); transferable plan 1–9.
- `docs/second-agent-map/u6-inspector-panels/map.md` — preview-tab semantics,
  auto-reveal, sticky ancestors (measure-first), quick-open as the modal
  finder, hidden-identity rule for this pane.
- `docs/second-agent-map/u1-composer-input/map.md` — only the finder/@
  boundary (token-bound picker is conversation-owned; the finder *surface*
  and its ranking contract are traced here).
- `docs/reference-agent-map/06-diff-review-undo/map.md` — viewer
  before/after (proposed/original) toggle fed from `ChangeView`.
- `docs/multimodal-masscode-map/06-file-attach-ux/map.md` — Code attach door
  (paperclip = active tab), excerpt-at-send model, cap constant.
- `docs/multimodal-masscode-map/05-agent-output-files-media/map.md` — honest
  previews per class; binary/executable/archive files get no inline fake
  preview; reuse shared previewers website-first (chat-ui boundary).

## Current code verified — existing tree (to be replaced folder-by-folder, NOT copied)

Measured 2026-12-06 (`wc -l`). Inventory only — presence is not completion:

| Path | Lines | Existing-tree contents (do not transcribe) |
|---|---|---|
| `features/files/FilesPaneNext.tsx` | 294 | Tabs + breadcrumbs + viewer/editor/excerpt/loading/error precedence. No dirty-close confirmation (its own docstring admits this); tree rendered below the viewer. |
| `features/files/FileTreeNext.tsx` | 213 | Flat navigate mode is what the root wires; an expand-in-place recursive mode exists in props but is never wired (`expandedPaths`/`onToggleDirectory` unused by the root). Filter, parent button, active-tab highlight; no auto-reveal scroll. |
| `features/files/CodeViewerNext.tsx` | 253 | Read-only viewer: 18 highlight.js grammars registered at module scope, go-to-line, line click-select, copy-with-status. Single `content` prop — no before/after toggle. |
| `features/files/DocumentEditorNext.tsx` | 117 | Textarea draft editor: dirty dot, Stage/Discard, Ctrl/Cmd+S, stage error. Plain textarea only. |
| `features/files/useCodeFilesNext.ts` | 189 | Root/listing/tabs state; `openFile(path, line)`, generation-guarded listings; drafts keyed by root in the documents hook. |
| `features/files/useCodeDocumentsNext.ts` | 183 | `readDocument` load with line-excerpt fallback (6-before/16-total window), per-root drafts, CRLF-preserving `stageDocument`, single-flight staging. |
| `features/files/useSavedProjectsNext.ts` | 45 | Recently-opened projects listing (consumed by the tasks rail). |
| `features/files/useProjectInstructionsNext.ts` | 45 | Fetches project instructions — but the existing root **never renders** `sources`/`notices`; the fetch is dead UI weight today. |
| `features/search/ProjectSearchNext.tsx` | 51 | Minimal panel: draft + local-directory checkbox, `busy` re-entry guard only, hits rendered without `proposed`, `partialFiles` silently dropped, outcome string for `limited`. No generation counter, no cancel. |

Verified Rust/bridge facts the rebuild inherits as contracts or defects
(traced below, owned in rust-platform/bridge folders): `crates/code-search`
`find()` searches the proposed overlay first and tags `hit.proposed`
(text `[proposed]`), caps 64k entries / 192 MiB / 4 MiB per file / 11,900
output bytes / 10 s, literal case-sensitive substring; `src-tauri/src/code/
search.rs` maps hits **dropping `proposed`** and passes an **empty overlay**
and a fresh `AtomicBool::new(false)`; bridge `ProjectMatch` has no
`proposed` field (`bridge/types-files.ts:67-71`); only the model task path
(`search_for_task`) preserves proposals and real cancellation end-to-end.

## Principles

1. **Greenfield from principles** (mandate above). The viewer/editor/tree are
   designed from acceptance criteria, never transcribed from the copy-port.
2. **Locate before you read; read before you edit — precisely.** Search is a
   bounded, typed, cancellable scan; results are leads verified by opening
   the file at the line. Shell-string discovery (`rg` via exec) is rejected:
   the bounded in-process walker behind `excluded()`/containment is the
   safer default for untrusted projects (set1-10).
3. **A flag fed by an empty overlay is worse than no flag.** Search results
   must never feign a searched proposal set; `proposed` is end-to-end or
   the UI declares itself disk-only (set3-05 anchor 2).
4. **Collection ≠ retention.** Safety caps bound *collection*; one retention
   pass shapes both model text and UI payloads, with an omitted count. One
   noisy file must not spend the whole output budget (set3-05; set1-10).
5. **Drafts are precious and scoped.** Per-root drafts survive tab/pane
   switches, never leak across projects, and staging is a single-flight,
   CRLF-preserving hand-off to the review journal — editing never writes the
   workspace file directly (set1-06).
6. **Preview tabs, permanent on intent.** Browsing replaces a preview tab;
   double-click/edit promotes it (u6#5, Zed semantics). Opening from
   chat/search/diff auto-reveals in the tree.
7. **Honest non-previews.** Binary, oversized, excerpt-only, and error states
   say what they are and what to do; no fake diff/preview is ever rendered
   (set4-05).

## Complete task checklist

### Tree, tabs, navigation

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| FI-01 | Flat listing: direct-children entries, navigate, parent button, substring filter, loading/empty states | u6#5 | to-implement | Rebuild; listing generation-guarded so stale responses never land. |
| FI-02 | Expand-in-place recursive tree **or** an explicit recorded decision for flat-only: if expanded mode ships, wire `expandedPaths`/toggle with keyboard tree navigation and collapsed-ancestor hiding (filter shows all matches) | u6#5 | to-implement | Existing tree carries an unwired second mode — the rebuild must wire it or delete it from the manifest. No dead props. |
| FI-03 | Preview-tab semantics: single-click opens a preview tab replaced by the next preview; double-click or Edit promotes to permanent | u6#5 | to-implement | Prevents tab spam while browsing; dirty preview tabs are never silently replaced (FI-06). |
| FI-04 | Auto-reveal: opening a file from chat/trace/search/diff scrolls the tree row into view and highlights it (tree honours `selectedLine` too, not only the viewer) | u6#5 | to-implement | `scrollIntoView` on the active row when the pane opens the file. |
| FI-05 | Tab/draft identity survives inspector tab switches and region collapse (shell SH-09 mount rule consumed here) | u6#3; set1-15 | to-implement | Files owns the state, shell owns the mounting; acceptance tested jointly. |
| FI-06 | Dirty-tab close confirmation: closing a dirty tab (or replacing a dirty preview tab) requires explicit Discard confirmation | redesign P3 exit (“unsaved-state handling”); u6#5 | to-implement | Existing slice has explicitly no dirty-close confirmation. Folder/profile switch blocking already exists at the root (shell SH-29) and stays. |
| FI-07 | Breadcrumb path segments navigate to ancestor directories | u6 anatomy | to-implement | Rebuild; keyboard-operable buttons. |

### Viewer and document editor

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| FI-08 | Highlighted read-only viewer over the whole document (multi-line tokens intact); unknown extension or highlighter failure renders plain text, never an error wall | u6; set4-05 | to-implement | Grammar set registered explicitly; language table split to its own module in the rebuild so the component stays ≤250. |
| FI-09 | Go-to-line form is the keyboard path; line numbers are clickable but out of tab order; `initialLine` selects + scrolls into view on mount | u6#5 | to-implement | Rebuild semantics; line select notifies the pane. |
| FI-10 | Copy-full-file with a `role=status` outcome line (success text and failure text both spoken) | u3 copy rules | to-implement | Clipboard failure degrades to inline text, never silent. |
| FI-11 | Proposed/original toggle: viewer can show `before` vs `after` for a path with a pending/applied `ChangeView`, `content` (disk) remains the default for all other callers | set1-06 (viewer bullet) | to-implement | Data supplied by review folder (RV-10); rendering owned here. Byte-identical sides to what `code_review` applies. |
| FI-12 | Line-excerpt fallback: when a full read fails but a target line exists, show the labelled read-only excerpt window near the line; primary error wins if the excerpt also fails | set3-05 (partial honesty) | to-implement | Excerpt is visibly labelled read-only, never styled as the full file. |
| FI-13 | Document load errors render scoped inside the pane (role=alert), not via the shell’s global banner | u6; u9 pattern | to-implement | Pane-level error banner must not hide tabs/tree. |
| FI-14 | Edit entry only from a fully loaded document; drafts held per-root (survive tab switches, never leak across projects/folders) | set1-06; redesign P3 | to-implement | Draft creation normalizes newlines for dirty comparison against the normalized original. |
| FI-15 | Draft editor: textarea with dirty dot (aria-labelled), spellcheck off, Ctrl/Cmd+S stages a dirty draft without form submit | redesign P3 | to-implement | Rebuild; staging disabled while a stage is in flight. |
| FI-16 | Stage hand-off: single-flight, CRLF preserved when the original was uniformly CRLF, success discards draft + notifies (review refresh), failure keeps the draft with a scoped `stageError` | set1-06 (journal flow) | to-implement | Editor never writes the file itself; `code_stage_document` is the only path. |
| FI-17 | Frozen editor limits preserved: 64 KiB document cap and path scoping enforced by the bridge/Rust, surfaced honestly (FI-18), never truncated silently in the UI | code-rewrite-p0 | done — preserve | Limit lives in Rust `paths`/`readDocument`; rebuild must not raise or bypass it. |
| FI-18 | Binary / non-UTF-8 / oversized honest state: named message + remedy (open externally / file too large), no fake preview, no partial garbage | set4-05 (per-class honest preview) | to-implement | Covers the failure arm of FI-12. Office/PDF previews, if ever needed in Code, go through the shared chat-ui detail surfaces website-first — never a Code-local second previewer. |
| FI-19 | Project instructions actually render: sources/notices from `code_project_context` shown in the pane (or the fetch is deleted) | u6#10 ingredients | to-implement | Today the hook result is fetched and discarded by the root. Empty state must be honest. |

### Folder/project switching (files state aspects)

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| FI-20 | Saved-projects reopen and folder open reset listing/tabs/selection/filter for the new root; stale listings generation-dropped; drafts of the old root never surface under the new one | redesign P3; set1-15 identity | to-implement | Root-change guards (busy/dirty) are shell SH-29; reset semantics owned here. |
| FI-21 | “Attach active tab” action (paperclip) in the Files toolbar, wired to session `attachFile` with the shared cap constant and spoken refusal at cap | set4-06 entry points | to-implement | Dep: conversation CO-20/21 (constant + tray). No silent no-op when full. |

### Quick-open (finder surface)

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| FI-22 | Quick-open finder surface: keyboard-navigable listbox over `code_find_paths` (180ms-class debounce, stale-response dropping, limited-results footer), opened from Files (`onFind`) and the keyboard-focus folder’s chord | u6#5; u1#3 boundary | to-implement | Today `onFind` is optional and never wired by the root. Chord ownership: keyboard-focus folder; listbox/finder behavior: here. Distinct from the composer’s caret-bound `@` picker (CO-19). |
| FI-23 | Finder ranking contract preserved through the bridge: exact > prefix > name-contains > path-contains, cap 80, command name frozen | set1-10; set3-05 modes | done — preserve | Ranking lives in Rust `file_finder.rs` behind frozen `code_find_paths`; the rebuild consumes it unchanged. |

### Project search: proposed flag, retention, cancellation

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| FI-24 | Stale-result guard: generation counter — a superseded search never overwrites newer results, including across root/directory changes | set3-05 plan 3 | to-implement | Today only a `busy` re-entry guard exists; a slow earlier query can still land after a newer one in edge timings. |
| FI-25 | **Decide the `proposed` source first (product decision):** either the UI search receives the current task overlay (as the model path does), or the UI is explicitly declared disk-only in its copy | set3-05 plan 1; open Q6 | blocked | A flag fed by an empty overlay is always false and *worse than absent*. No UI or Rust field lands before this decision is recorded. |
| FI-26 | `proposed` end-to-end: add the field to Rust `ProjectMatch` + mapping, additive bridge type, and a visible `[proposed]` chip per hit in the panel | set1-10; set3-05 plan 1 | to-implement | Gated on FI-25. Ordering (overlay first) already exists in the crate. |
| FI-27 | Collection/retention separation: canonical hit collection under the existing safety caps, one retention pass for model text and UI payload, additive `omittedCount` (keep `limited` for compatibility) | set3-05 plan 2; set1-10 | to-implement | Rust-owned (`crates/code-search`); files folder owns consuming/displaying `omittedCount` (“N more — narrow the search”). |
| FI-28 | UI cancellation end-to-end: per-request cancel registry in Rust replacing `AtomicBool::new(false)` at the UI boundary, cancel affordance in the panel, cancelled ⇒ typed outcome, no partial hits presented as results | set3-05 plan 3; set1-10 | to-implement | Rust + bridge owned outside this folder; panel wiring here. Task path already proves the pattern. |
| FI-29 | Include filter additive (`*.rs`-style extension/pattern param on `find`/`find_paths`), shrinking the scanned set before caps bind | set3-05 plan 5 | to-implement | Additive parameter only; command names frozen. |
| FI-30 | Literal semantics published everywhere the user/model meets search: case-sensitive **literal substring, not regex** — in panel copy and tool guidance | set3-05 plan 4; set1-10 | to-implement | Panel placeholder today says “Symbol or exact text” without stating literal/case rules. |
| FI-31 | Regex search mode | set3-05 plan 4 | deferred | Only as an explicit additive mode defaulting to literal, with its own length bound and `excluded()`/containment in front. In-process regex preferred over a packaged-`rg` sidecar unless profiling says otherwise. |
| FI-32 | Spill the complete result to a bounded file with a locator (“Full result stored at …, N more”) instead of truncating into silence | set3-05 plan 6; set1-10 | deferred | Needs a spill-store design (location, retention, redaction) in rust-platform. Until then FI-27’s omitted count is the honest floor. |
| FI-33 | LSP precision aid (definition/references/implementation/hover; `workspace/symbol`, `documentSymbol`), DeepSeek shape | set1-10; set3-05 plan 8 | deferred | Closed op set, extension-routed, transient documents, poison-on-cancel teardown. `checks/` remains the diagnostics substitute meanwhile. No LSP exists in the tree today. |
| FI-34 | Server index / embeddings / BM25-over-code | set3-05 plan 7 | deferred | Explicitly barred without a recorded decision (local model size/quality, chunk-hash cache, sync necessity, privacy statement). Scan-on-query stays the default; measure percentiles before raising any cap. |
| FI-35 | Display `partialFiles` in the panel (“only part of X was searched” per file) instead of dropping the field | set1-10; set3-05 | to-implement | Bridge already carries it; the existing panel discards it. |
| FI-36 | Hit activation opens the file **at the line** and auto-reveals it in the tree (FI-04) | u6#5; set3-05 | to-implement | Consumes FI-04; excerpt fallback (FI-12) covers unreadable-at-line cases. |

Checklist totals: **36 tasks — 2 done–preserve (FI-17, FI-23), 29 to-implement,
1 blocked (FI-25), 4 deferred (FI-31, FI-32, FI-33, FI-34).**

## File manifest and budgets

Budgets (`docs/file-size-guidelines/map.md`): component ≤250 / watch 250–400 /
>400 review; pure logic ≤300; hook ≤300 (body ≤200); per-feature CSS ≤400.

| File | Responsibility | Current | Budget | Disposition |
|---|---|---|---|---|
| `features/files/FilesPaneNext.tsx` | Pane composition: tabs, toolbar, viewer/editor precedence | 294 (watch) | ≤250 | Replace |
| `features/files/FileTreeNext.tsx` | Tree (FI-01/02/04) | 213 | ≤250 | Replace |
| `features/files/CodeViewerNext.tsx` | Viewer (FI-08…13) | 253 (watch) | ≤250 | Replace |
| `features/files/languageGrammars.ts` | **New.** Extracted grammar registrations + extension map (frees CodeViewerNext) | — | ≤300 | New |
| `features/files/DocumentEditorNext.tsx` | Draft editor (FI-14…16) | 117 | ≤250 | Replace |
| `features/files/useCodeFilesNext.ts` | Root/listing/tabs/preview-tab state (FI-03/20) | 189 | ≤300 | Replace |
| `features/files/useCodeDocumentsNext.ts` | Loads, drafts, staging (FI-12/14/16) | 183 | ≤300 | Replace |
| `features/files/useSavedProjectsNext.ts` | Saved projects listing | 45 | ≤300 | Replace |
| `features/files/useProjectInstructionsNext.ts` | Instructions fetch → rendered (FI-19) | 45 | ≤300 | Replace |
| `features/search/ProjectSearchNext.tsx` | Search panel (FI-24/26/28/30/35/36) | 51 | ≤250 | Replace (see search-folder note in header) |
| `styles/features/files.css` | Files pane/tree/tabs styles | 396 (watch) | ≤400 | Replace |
| `styles/features/viewer.css` | Viewer/editor styles | 244 | ≤400 | Replace |

Rust/bridge items traced here but **not** owned by this folder:
`crates/code-search/src/lib.rs` (FI-27 collection/retention, FI-29 include),
`src-tauri/src/code/search.rs` + `files.rs` (FI-26 field, FI-28 cancel
registry), `src/code-next/bridge/types-files.ts` + `api-files.ts` (field
additions). They land in rust-platform (1) / bridge (2) order; this folder
consumes their additive payloads. No new Tauri command names are introduced.

## Boundaries

- **Frozen contracts:** command names/shapes listed in the mandate; 64 KiB
  editor limit; path scoping (`excluded()` credential/generated pruning,
  canonical containment, depth ≤32) in front of every read/search; journal
  `VERSION=1` — staging writes proposals only, never workspace files.
- **Owned here:** tree/tabs/viewer/editor/finder/panel rendering + their
  hooks’ client state; search UI semantics (copy, states, generation guard).
- **Not owned:** search engine internals & cancellation registry (Rust),
  diff computation (review), `@` picker + attach tray (conversation),
  inspector mounting (shell), shared chat-ui previewers (website-first),
  GPUI `desktop/` (untouched).
- **Forbidden:** direct `invoke` (bridge only); a second local
  Office/PDF previewer; silently-closed dirty tabs; presenting a
  disk-only search as proposal-aware (FI-25); raising caps without FI-34’s
  measurement gate.

## Acceptance criteria (checkable)

Tree & tabs:

1. Filter narrows instantly; clearing restores; a slow listing for directory A
   never overwrites directory B’s entries (generation guard).
2. Single-click three files in sequence → one preview tab changes, no tab
   spam; double-click promotes; Edit promotes (FI-03). A dirty preview tab is
   not replaced without confirmation (FI-06).
3. Opening a file from conversation search/diff scrolls its tree row into
   view highlighted, viewer lands on the requested line (FI-04/36).
4. Collapsing the inspector or switching tabs and returning preserves tree
   scroll, filter text, open tabs, and the dirty draft (FI-05, with shell).

Viewer & editor:

5. Go-to-line: valid line selects + scrolls; out-of-range input is a no-field
   no-op; line-number click selects without scrolling (FI-09).
6. Copy succeeds with “Copied file” status; simulated clipboard failure shows
   the failure text inline (FI-10).
7. Edit → type → Stage: review pane gains the proposal, draft clears, dirty
   dot gone; CRLF file keeps CRLF after staging (FI-16). Stage failure keeps
   the draft and shows the scoped error (FI-13/16).
8. Closing a dirty tab asks; Discard needs the explicit confirm (FI-06);
   switching folders with a dirty draft is blocked with the reason (shell).
9. Binary file, >64 KiB file, and excerpt-only load each show their honest
   labelled state (FI-12/18) — screenshots retained.
10. Proposed/original toggle shows byte-identical `before`/`after` for a
    pending change and defaults back to disk content on other files (FI-11).

Search & finder:

11. Finder: exact-name query outranks prefix/contains/path hits; limited
    footer appears at the cap; stale debounced responses never land (FI-22/23).
12. Search: two rapid queries — the older result set never overwrites the
    newer (FI-24, fixture with delayed stub). Cancel during a long scan
    produces a cancelled outcome with no partial-hit list once FI-28 lands.
13. Per the FI-25 decision: either hits carry `[proposed]` chips for overlay
    matches and disk hits are unmarked (FI-26), or the panel copy explicitly
    declares disk-only and no chip is rendered. Either way the omitted count
    and `partialFiles` notes are visible (FI-27/35) — asserted in the panel
    against a stubbed payload, not by live backend.
14. Panel copy states literal, case-sensitive semantics (FI-30).

Visual checks (retained screenshots):

15. Files pane at inspector floor width and wide: tabs (incl. dirty dot),
    breadcrumbs, tree filter, viewer with syntax colors, editor with dirty
    state, excerpt/binary/error states, search panel with hits/partial/limited
    states — light and dark. Implemented vs verified reported separately.

## Status

Spec complete. **36 tasks: 2 done–preserve, 29 to-implement (greenfield),
1 blocked (FI-25 product decision), 4 deferred.** Starts after conversation
(5); Rust search items (FI-26…29) sequence in rust-platform/bridge order and
gate the panel’s final states.
