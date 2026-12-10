# Search — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `blocked` / `rejected` (done = 0). No task is parked.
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
| `src/code-mode/search/ProjectSearchPanel.tsx` | Project-search UI: query, mode switch (Literal/Regex/Structural, capability-gated), retained results page, omitted/limited honesty lines, exclusion footer, Stop-search control |
| `src/code-mode/search/SearchModes.ts` | Pure mode model: literal/regex/structural validation, pattern length bounds, invalid-pattern error states |
| `src/code-mode/search/LspNavigation.ts` | SE-13 closed-ops client (definition/references/implementation/hover/symbols) over the bridge seam; cold-absent server = named unavailable state |
| `src/code-mode/search/SearchResults.ts` | Structured result types/helpers (`proposed`, `omittedCount`, limitation reasons) — additive payload model shared with bridge types |
| `src/code-mode/search/SearchSession.ts` | Generation counter + per-request cancellation wiring; stale generations discarded |
| `src/code-mode/search/search.css` | Panel, result rows, badges, footer styles |

## Complete traced task checklist

17 tasks: 16 to-implement, 0 blocked, 1 rejected. (done = 0, greenfield)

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
| SE-10 | Regex mode as explicit opt-in, to-implement sequenced in PLAN F22-T4 on rust RP-U20 (cross-folder rust-platform request: `mode` on `code_project_matches`/`code_search_files`, default literal, in-process `regex` crate case). Engine decided here: **in-process Rust regex** (linear-time, no packaged-`rg` sidecar to package/sign/trust — E05 §Transferable-4; packaged-`rg` form rejected on that rationale). Own bounds: pattern length ≤512 chars, per-file/per-run timeouts from the existing collection caps; `excluded()`/containment gate runs in front exactly as literal mode; an invalid pattern is a named error state in the panel, never a silent literal fallback. UI: Literal \| Regex segmented control, default Literal, semantics line updates per mode | to-implement | E05 §Transferable-4; M10 §Transferable-argv-discipline |
| SE-11 | AST/structural search, to-implement sequenced in PLAN F22-T4 on rust RP-U21 (cross-folder rust-platform request: tree-sitter-backed structural patterns as an additive mode parameter, **exactly one pinned grammar chosen by the F22 experiment** — RP-U21's starting point is invocation parsing for bash/PowerShell (structural *parsing*, not code understanding, per eng-02's verified Codex use); a code grammar (e.g. Rust/TypeScript metavariable patterns such as `unwrap_$X`) joins only if that experiment proves the occasion, and grammar + crate versions are pinned together). Query shape: structural pattern with metavariables for the chosen grammar, parsed host-side; unsupported language/syntax, or an experiment that does not prove the occasion, is the named `unavailable-by-platform` state in the panel, never silent absence and never a fake AST result. UI: Structural mode appears in the mode switch only when the backend advertises the capability for the pinned grammar; overlay/proposed semantics (SE-01/SE-02) apply identically | to-implement | E05 §Modes-table/§Transferable-4 (structural mode row); rust RP-U21 (PLAN F22) |
| SE-12 | Server-side semantic/vector search and server-synced index (incl. BM25-over-code hosted anywhere off-device) — **REJECTED** (b): E05 §Indexing-3/§Transferable-7 — chunk/embedding/path transfer off-device at build time is a structural privacy cost, and no server index exists without the recorded decision covering local model, chunk-cache placement, sync necessity, and the privacy statement; this client makes that decision now: nothing leaves the device. Safe alternative to-implement: SE-17 local-only ranking | rejected | E05 §Transferable-7/§Indexing |
| SE-13 | LSP navigation as a closed precision aid, to-implement sequenced with PLAN F22 search completion after the rust LSP host (producer: rust task **RP-U25** LSP host — rust-platform folder, PLAN F22 sequence, strictly earlier within F22 before search completion: extension-routed language servers over stdio, per-(provider, workspace) serialisation, poison-on-cancel teardown, transient documents; the UI half below ships against the named unavailable state until RP-U25 lands; checked at the PLAN F22 gate). Closed ops only: definition / references / implementation / hover / `workspace/symbol` / `documentSymbol`; server absent or cold is a named unavailable state, never an empty result masquerading as "not found"; diagnostics stay with checks unless merged into its grouped shape. UI: navigation actions on results and editor seams (`LspNavigation.ts`), workspace key seeded from the existing root-equality check (SE-15) | to-implement | E05 §Transferable-8; M10 §Transferable-LSP |
| SE-14 | Hand-authored fixtures before any claim: proposed ordering + flag through UI mapping, cancel-mid-search, omitted count under a shrunken budget, per-file fairness, exclusion paths, NUL/non-UTF-8 isolation | to-implement | E05 §Transferable-9 |
| SE-15 | Scope binding + stale-root rejection (G-46): results render **only under the root+task scope they were queried for** — the payload binds `(project_root, task)` and the panel discards a result set whose scope no longer matches, showing a labelled stale state instead of another project's hits (the desktop root check rejecting a stale `project_root` is the workspace-key idea); a scope change mid-search discards in-flight results with that label, never silently re-homes them | to-implement | M10 §Transferable-LSP (stale `project_root` rejection = workspace key); SE-05 generation guard companion |
| SE-16 | Partial-files footer (G-46): a UI line listing partial files distinctly from omitted matches — partial files (truncated at last newline, hits beyond the truncation not searched) are named as partial, separate from `omittedCount` matches-beyond-retention; acceptance in B7 | to-implement | E05 §Ranking; M10 §State-model (`partialFiles` in the UI type) |
| SE-17 | Local BM25-over-code candidate ranking (safe alternative to SE-12's rejected server form), to-implement sequenced in PLAN F22-T4 on rust RP-U19 (cross-folder rust-platform request: experiment first — BM25-over-code vs walk-order tiering on a large-tree fixture, experiment table recorded either way; if the experiment does not prove the occasion the mode reports the named unavailable state and unranked scan-on-query remains, never a fake ranking): in-process inverted index built on-device per project root, stored as a derived, deletable cache under app-data (never in the workspace, never synced, evictable whole); code-aware tokenisation (snake_case/camelCase splitting) per E05 §Modes. Candidates plug into the SE-02/SE-03 collection/retention seam as **leads to verify by exact search**, never as proof, and the panel states the privacy shape in words ("index stays on this device") with a Delete-index action. Proposed-overlay hits still merge at query time in memory; proposals are never written to disk to be indexed | to-implement | E05 §Transferable-2/§Indexing-2 (inverted index, derived and deletable) |

## Boundaries

- **P0 frozen contracts only**: command names `code_project_matches`
  (P0: name frozen if the WIP lands — payloads grow additively only),
  `code_find_paths`, `code_search_files`, `code_list_files`, `code_read_file`.
  This folder renames none and reshapes none; `proposed`/`omittedCount` are
  additive fields owned with the bridge folder.
- The native in-process search crate is the engine (rust-platform folder);
  this folder owns presentation, retention display, and cancellation gestures.
- Forbidden: server indexes/embeddings/sync in any form (SE-12 rejected —
  local-only SE-17 instead), shelling out to host `rg` from the UI, searching
  credential/generated paths, presenting a filtered result as complete,
  `chat-ui`/GPUI edits.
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

- B8. Regex mode (SE-10): switching to Regex and querying `fn\s+\w+_test` returns pattern hits under the same exclusion footer; an invalid pattern (`[`) in Regex mode shows the named invalid-pattern error and zero results-not-literal; the same pattern in Literal mode still searches literally (B5).
- B9. Structural mode (SE-11): a structural pattern in a file of the one pinned grammar (RP-U21 experiment choice) returns shape matches; the same query in an unsupported language — or with no grammar proved — shows the named `unavailable-by-platform` state. LSP (SE-13): definition/references on a symbol resolve through the closed ops; with no server configured the panel shows unavailable-by-absence, never "not found".
- B10. Local index (SE-17/RP-U19): the F22 experiment table is recorded either way; where ranking ships, candidates are ordered with exact-search verification still required (a semantic lead that fails exact verification is labelled unverified), stale-index results are labelled, and corrupt index → quarantine + rebuild; Delete-index removes the app-data cache and later queries run unranked scan-on-query; where the experiment refutes ranking, the panel shows the named unavailable state and scan-on-query only.

## Deferred-status closure (revision)

| ID | Was | Now |
|---|---|---|
| SE-10 | deferred | to-implement (in-process regex decided; sequenced PLAN F22-T4/RP-U20 after rust mode param; checked at PLAN F22 gate) |
| SE-11 | deferred | to-implement (sequenced PLAN F22-T4/RP-U21 one-pinned-grammar experiment; checked at PLAN F22 gate) |
| SE-12 | blocked (internal decision) | rejected server form (E05 privacy structure); local alternative SE-17 to-implement |
| SE-13 | deferred | to-implement (sequenced with PLAN F22 search completion after rust RP-U25 LSP host (rust-platform folder, PLAN F22, strictly earlier within F22); checked at PLAN F22 gate) |
