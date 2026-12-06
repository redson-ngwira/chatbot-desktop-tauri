# Search — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.
Binding root (G-01): this folder creates `src/code-mode/search/` only. PLAN
§3.9/§6 `*Next` names under `src/code-next/` are superseded pending the
coordinator's PLAN reconciliation — do not create both trees; this manifest is
the path/count authority for this folder until PLAN is regenerated from it.

## Purpose

Project text search that is honest about what it searched: literal semantics
published, proposals included only when an overlay was really passed, retention
separated from collection, omissions counted, cancellation reachable, and the
exclusion policy (hidden/credential/generated/ignored paths) stated instead of
letting "not found" silently mean "filtered".

## Source maps

All paths verified to exist 2026-12-06.

| Code | Exact path |
|---|---|
| E05 | `docs/engineering-deep-map/05-code-search-deep/map.md` |
| M10 | `docs/reference-agent-map/10-search-navigation-lsp/map.md` |
| P0 | `docs/code-rewrite-p0.md` |

## Greenfield file manifest

Folder: `src/code-mode/search/`. Budgets: `.tsx` ≤300, `.ts` ≤300, `.css` ≤400.

| Path | Responsibility |
|---|---|
| `src/code-mode/search/ProjectSearchPanel.tsx` | Literal project-search UI: query, retained results page, omitted/limited honesty lines, exclusion footer, Stop-search control |
| `src/code-mode/search/SearchResults.ts` | Structured result types/helpers (`proposed`, `omittedCount`, limitation reasons) — additive payload model shared with bridge types |
| `src/code-mode/search/SearchSession.ts` | Generation counter + per-request cancellation wiring; stale generations discarded |
| `src/code-mode/search/search.css` | Panel, result rows, badges, footer styles |

## Complete traced task checklist

16 tasks: 12 to-implement, 3 deferred, 1 blocked. (done = 0, greenfield)

**Proposed decision (adopted by SE-01, recorded here):** the project-search UI
searches the current task's proposal overlay when a task is bound to the scope
(the `proposed` flag then means something true), and is explicitly **disk-only
with that stated in the panel** when no task is bound. An empty overlay passed
as if it were a searched proposal set is forbidden — a flag that is always
`false` is worse than no flag. (E05 §Transferable-1; M10 §Transferable-flag.)

| ID | Task | Status | Source |
|---|---|---|---|
| SE-01 | Adopt the proposed decision above: overlay-aware when task-bound (flag preserved end-to-end), disk-only-and-labelled otherwise; never empty-overlay pretence | to-implement | E05 §Transferable-1; M10 §Transferable-preserve-flag |
| SE-02 | Structured results carry `proposed` additively; limitation reasons distinguished (output budget vs entry/byte caps vs timeout vs partial files); `omittedCount` reports matches beyond the retained page. **Partial files are listed distinctly** (G-46, SE-16): files truncated at the last newline are named in their own footer line, never folded into `omittedCount` | to-implement | E05 §Transferable-2/§Ranking (partial files truncate at last newline "and are listed"); M10 §Transferable-collection-vs-retention/§State-model (`partialFiles`) |
| SE-03 | One retention pass shared by the panel list and its count text (surfaces cannot disagree); per-file hit cap and round-robin retention across top-level directories so one noisy tree cannot spend the whole budget | to-implement | E05 §Ranking/§Transferable-2; M10 §Flows-6 |
| SE-04 | Publish literal semantics in the panel: case-sensitive literal substring, ±~280-char excerpts — not regex, not fuzzy | to-implement | E05 §Transferable-4; M10 §Transferable-guidance |
| SE-05 | Wire UI cancellation through the bridge seam (per-request flag or generation counter): Stop-search works, stale-generation results never overwrite newer ones | to-implement | E05 §Transferable-3/anchor-3; M10 §Transferable-cancellation |
| SE-06 | Additive include filter (extension/glob) control, shrinking the scanned set before caps bind; no index implied | to-implement | E05 §Transferable-5 |
| SE-07 | Spill locator on omission: when the backend supplies a spill path, show "Full result stored at … — N more matches" with Open; spill failure degrades to narrow-your-search advice | to-implement | E05 §Transferable-6; M10 §Flows-7 |
| SE-08 | State the exclusion policy in the panel (hidden/credential/generated/ignored paths never searched; entry/byte/time caps) so "not found" is never misread as "absent from disk" | to-implement | E05 §Ignore-semantics |
| SE-09 | Keep path-list finding (name ranking) a separate control from content search; neither masquerades as the other | to-implement | E05 §Modes-table; M10 §Transferable-finder |
| SE-10 | Regex mode as explicit opt-in (default stays literal, own length bound, exclusion/containment gate in front); in-process vs packaged-`rg` decided only with profiling evidence | deferred | E05 §Transferable-4; M10 §Transferable-argv-discipline |
| SE-11 | AST/structural search — no mode until a proven parser/language occasion exists | deferred | E05 §Modes-table |
| SE-12 | Semantic/vector search and any server-side index (incl. BM25-over-code) — blocked until a recorded decision covers local model, chunk-cache placement, sync necessity, and the privacy statement | blocked | E05 §Transferable-7/§Indexing |
| SE-13 | LSP navigation as a closed precision aid (definition/references/implementation/hover, workspace/document symbols; transient docs; poison-on-cancel teardown); diagnostics stay with checks unless merged into its grouped shape | deferred | E05 §Transferable-8; M10 §Transferable-LSP |
| SE-14 | Hand-authored fixtures before any claim: proposed ordering + flag through UI mapping, cancel-mid-search, omitted count under a shrunken budget, per-file fairness, exclusion paths, NUL/non-UTF-8 isolation | to-implement | E05 §Transferable-9 |
| SE-15 | Scope binding + stale-root rejection (G-46): results render **only under the root+task scope they were queried for** — the payload binds `(project_root, task)` and the panel discards a result set whose scope no longer matches, showing a labelled stale state instead of another project's hits (the desktop root check rejecting a stale `project_root` is the workspace-key idea); a scope change mid-search discards in-flight results with that label, never silently re-homes them | to-implement | M10 §Transferable-LSP (stale `project_root` rejection = workspace key); SE-05 generation guard companion |
| SE-16 | Partial-files footer (G-46): a UI line listing partial files distinctly from omitted matches — partial files (truncated at last newline, hits beyond the truncation not searched) are named as partial, separate from `omittedCount` matches-beyond-retention; acceptance in B7 | to-implement | E05 §Ranking; M10 §State-model (`partialFiles` in the UI type) |

## Boundaries

- **P0 frozen contracts only**: command names `code_project_matches`
  (P0: name frozen if the WIP lands — payloads grow additively only),
  `code_find_paths`, `code_search_files`, `code_list_files`, `code_read_file`.
  This folder renames none and reshapes none; `proposed`/`omittedCount` are
  additive fields owned with the bridge folder.
- The native in-process search crate is the engine (rust-platform folder);
  this folder owns presentation, retention display, and cancellation gestures.
- Forbidden: server indexes/embeddings without the SE-12 recorded decision,
  shelling out to host `rg` from the UI, searching credential/generated paths,
  presenting a filtered result as complete, `chat-ui`/GPUI edits.
- Model-tool guidance ownership (G-45): the model-facing literal-semantics
  text plus the no-shell-search steering ("use this tool instead of shell
  `grep`/`rg`/`find`", incl. literal-substring-not-regex semantics) is
  **owned by the session folder** (tool descriptions); SE-04's panel line is
  the user-facing twin of that text, not a second copy of it. This folder
  tasks no tool-description text.

## Acceptance criteria

Visual:
- V1. Panel states its semantics line ("literal substring · disk + task proposals" or "disk only") and its exclusion footer without requiring a tooltip hunt.
- V2. Results show a `[proposed]` badge where applicable, an omitted-count line when retention cut results, and limitation reason text distinct per cause.

Behavioural:
- B1. With a task bound and a staged proposal containing the query: the hit appears badged proposed; with no task bound the same query shows the disk-only label and no proposed badges.
- B2. Query matching >budget results: panel shows retained count, omitted count, and (if supplied) a working spill locator; narrowing the query recovers the rest.
- B3. Start a search on a large tree, press Stop: results clear to a cancelled state promptly; start a second search — the first's late results never appear.
- B4. Search for a string present only in a `.gitignore`d/credential path: zero hits, and the footer policy explains why zero is possible.
- B5. Regex metacharacters (`.*`, `[`) search literally and find literal occurrences, proving no silent regex interpretation.
- B6. Fixtures in SE-14 pass; `npm run build` passes; no server/index call exists in this folder.
- B7. Mid-search scope change (root/task switch): in-flight results are discarded with a labelled stale state and never render under the new scope; a search hitting a partial file shows the partial-files footer line naming it, distinct from the omitted-count line.
