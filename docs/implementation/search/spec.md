# search — implementation spec (folder 6: inspector panes)

Status: **spec complete, not implemented.** Date: 2026-12-06.
Folder order per `docs/implementation/README.md`: rust-platform (1) → bridge (2) →
state/session (3) → shell (4) → conversation (5) → files/review/search (6).
This folder is not complete, and must not be started as code, until folders 1–3
have landed the seams named under *Prerequisite seams* below.

## Greenfield rule (binding)

New files in this folder are designed from this spec's acceptance criteria and
the cited research maps. Current `src/code-next/features/search/` and old
`src/code/` files are **existing tree (to be replaced folder-by-folder, NOT
copied)** — they are read only as evidence of current behaviour and of the
frozen contracts in `docs/code-rewrite-p0.md` (command names/payload shapes,
caps that are pinned by tests). No component structure, state shape, or styling
approach is ported from them. Every checklist item below traces to a named
source map; the only old-code-derived constraints are the P0 frozen contracts.

## Purpose

Exact, local, always-fresh project search for the Code workspace: find files by
name/path and find exact text in files, including the active task's proposed
(not yet applied) file versions, with honest caps, honest cancellation, and
honest "filtered / not searched" labelling. Search is a **scan-on-query**
engine (`crates/code-search`), not an index: no build state, no server, no
embeddings. Semantic, AST, LSP, and agentic modes are recorded as deferred
with reasons, not half-built.

## Source maps

Read in full for this spec:

- `docs/engineering-deep-map/05-code-search-deep/map.md` — modes table, caps/
  ranking/retention mechanics, indexing costs, transferable plan items 1–9
  (the design basis for this folder).
- `docs/engineering-deep-map/09-parallel-file-editing/map.md` — Phase-1
  parallel-reads gate, C6 read-your-writes (overlay labelling), settle-in-order.
- `docs/reference-agent-map/16-verification-evals/map.md` — evidence discipline,
  replay fixtures (test items).
- `docs/multimodal-masscode-map/04-input-other-files/map.md` — Code reads are
  bounded/range-addressable; search excerpts ≈280 chars in an 11,900-byte
  budget; non-UTF-8 refusal.

Read at large (indexes): `docs/reference-agent-map/README.md`,
`docs/second-agent-map/README.md`, `docs/engineering-deep-map/README.md`,
`docs/multimodal-masscode-map/README.md`, `docs/delegation-playbook.md`,
`docs/code-rewrite-p0.md` (frozen contract: `code_project_matches`,
`code_find_paths`, `code_search_files` names/shapes; additive payload growth
only per set-three `05` plan preamble).

## Existing tree (to be replaced folder-by-folder, NOT copied) — verified 2026-12-06

Measured with `ls`/`wc` in the working tree. This is evidence, not a template.

| Path | Lines | Verified behaviour | Verified gap |
|---|---|---|---|
| `src/code-next/features/search/ProjectSearchNext.tsx` | 51 | Sole file in folder. Literal phrase via bridge `projectMatches`; optional "In {directory}" checkbox when a directory prop exists; hit buttons call `onOpen(path, line)`; outcome line shows count + `limited`; busy re-entry guard. Wired in `src/code-next/CodeWorkspaceNext.tsx:374` as inspector `search` panel. | No paths mode, no proposed hits, no cancel/stale guard, `partialFiles` dropped, error rendered in `role="status"`, inline styles, header comment says "dedicated slice may replace this". |
| `src/code-next/bridge/api-files.ts` | 82 | `projectMatches` (l.79-82), `searchFiles` (l.67-70, **unused anywhere in code-next**), `findPaths` (used only by conversation mention picker). | Bridge types have no `proposed`/`omittedCount` fields (`bridge/types-files.ts:67-77`). |
| `src-tauri/src/code/search.rs` | 79 | `code_project_matches`: root-equality recheck (l.54-57), query ≤200 chars, `spawn_blocking` over crate `find`. | Passes `&BTreeMap::new()` overlay (l.67) and `AtomicBool::new(false)`; `ProjectMatch` (l.35-40) has no `proposed` field — flag dropped twice (set-three `05` anchor 2). |
| `src-tauri/src/code/files.rs` (`code_search_files` l.222-250; `search_for_task` l.252-278) | 279 total | Agent path passes real task overlay + run-stop cancel flag. | UI command passes empty overlay + fresh `false` (same anchor). |
| `crates/code-search/src/lib.rs` | 323 | Literal `line.find(query)` (l.155), overlay-first with `proposed` tag (l.102-112, 186-192), caps 64k entries / 192 MiB / 4 MiB per file / 11,900 output bytes / 10 s (l.15-19), excerpt ≤280 chars starting ≤100 before match (l.155-163), per-line/entry cancel checks, `"Search cancelled."` discards hits (l.152-154, 273-275), one existing test (l.294-322, million-line + `.gitignore`). | One conflated `limited` bool; no ranking, no per-file cap, no omitted count; collection stops at output budget (walk-order bias). |
| `crates/code-search/src/path_filter.rs` | 20 | `excluded()`: dot-components except `.env.example`, generated dirs, credential substrings, `*.pem/.key/.p12`. | — (policy is sound; UI must *state* it). |
| `src-tauri/src/code/file_finder.rs` | 79 | Ranked path finder: exact > prefix > name-contains > path-contains, tie-break length then path, cap 80, 64k/5 s internal bounds. | Not surfaced in search pane (engine done, UI absent). |

## Complete traced task checklist

Status key: **done** = already true of the frozen engine/contract or a decided
design in a cited map; greenfield code must preserve it and prove it by the
acceptance criteria (not a claim that new files exist). **to-implement** =
new greenfield file/behaviour. **deferred** = recorded future option with its
trigger. **blocked** = cannot proceed without the named decision/dependency.

### Modes and semantics

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| S-01 | Literal, case-sensitive substring content scan; no index; scan-on-query | done | set3 `05` modes table + plan preamble; `lib.rs:155`. Greenfield UI labels it "Exact text (case-sensitive)". |
| S-02 | Structured hits `{path, line, excerpt}`, `partialFiles`, `limited` payload | done | Frozen shape, `search.rs:27-40`, bridge `types-files.ts:67-77`. Additive fields only (S-15/S-26). |
| S-03 | Ranked file-name/path finder (exact > prefix > contains > path-contains; ≤80) | done | `file_finder.rs:24-61`; cheapest mode, set3 `05`. |
| S-04 | Search pane exposes a Paths mode over the existing `code_find_paths` contract | to-implement | Engine/bridge exist; pane integration absent today. Mode switch is greenfield state in `useProjectSearchNext`. |
| S-05 | Regex mode: explicit, additive, default literal; own length bound; linear-time engine; `excluded()`/containment stay in front | deferred | set3 `05` plan item 4. Trigger: profiling occasion + dependency decision (set3 `02`); never silent default. |
| S-06 | Packaged `rg` sidecar | deferred | set3 `05` plan item 4: only with profiling evidence; signing/trust cost recorded. |
| S-07 | In-process regex must not become backtracking ReDoS surface | deferred | Set with S-05; Rust `regex` linear-time property is the stated reason in map. |

### Proposed overlay (decision + end-to-end flag)

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| S-08 | **Decision:** UI search covers the active task's proposed overlay (matching agent `read_for_task` precedence), labelled as proposed; with no active task it is disk-only and the label says so | to-implement | set3 `05` plan item 1 + open question 6 (product decision required); set3 `09` C6 (overlay reads labelled "Proposed version for this task", `changes.rs:91-93` via map). Recorded here so the flag is never fed by an always-empty overlay. |
| S-09 | `proposed` boolean added to UI hit payload, end-to-end (host mapping → bridge type → pane) | to-implement | set3 `05` plan item 1; prerequisite seam in rust-platform/bridge folders. Additive field; frozen shape otherwise unchanged. |
| S-10 | Real active-task overlay passed to UI search (not `&BTreeMap::new()`) | to-implement | Same seam; agent path precedent `files.rs:262-275`. Overlay-shadowed disk files skipped by crate (`lib.rs:220`) — no double hits. |
| S-11 | Proposed hits labelled with badge **and** text (never colour alone); opening a proposed hit opens the proposed version via the existing task-read path | to-implement | set3 `05` anchor 2; set2 `u8` label rule. Files folder owns the read path; search owns the label + hand-off. |
| S-12 | Agent formatted `search_files` keeps `[proposed]` text marking | done | `lib.rs:110-113`; task path verified today. |

### Collection, retention, caps, ranking

Design basis: set3 `05` *Ranking, caps* and plan items 2, 5, 6. Collection
bounds stay; retention is a separate, shared pass.

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| S-13 | Collection safety caps preserved: 64,000 entries, 192 MiB total, 4 MiB/file (newline-truncated `partial`), 10 s | done | `lib.rs:15-19, 199-219, 247-256`. Raising any cap requires S-36 measurement. |
| S-14 | Output budget 11,900 rendered bytes; excerpt ≤280 chars, ≤100 chars before match, char-boundary safe | done | `lib.rs:117-123, 155-163`. |
| S-15 | Separate canonical collection from retention: count total matches beyond retained page; additive `omittedCount`; **one** retention pass shared by model text and UI payload so surfaces cannot disagree | to-implement | set3 `05` plan item 2 (DeepSeek shape). Engine seam in rust-platform folder; pane displays `omittedCount`. |
| S-16 | Per-file hit cap so one noisy file cannot spend the whole output budget | to-implement | set3 `05` plan item 2 + ranking paragraph. Value set by S-36 corpus test within the existing 11,900-byte budget; no cap raise implied. |
| S-17 | Fair retention across top-level directories (round-robin or equivalent) instead of pure walk order | to-implement | set3 `05` plan item 2 ("consider"). Lands only if S-36 shows first-directory bias; acceptance test in S-35 pins whichever behaviour ships. |
| S-18 | Spill complete formatted result to a bounded spill file on omission; inline becomes head + locator ("N more matches"); spill failure degrades to today's footer | to-implement | set3 `05` plan item 6. Spill location/format is a rust-platform seam decision; pane renders locator text if present, never invents a path. |
| S-19 | Additive limit-reason flags (output / entries-bytes / timeout / cancelled / partial-note) alongside frozen `limited` | to-implement | Map shows one bool conflates five causes (`lib.rs:136-138, 210-219`). Additive only. |
| S-20 | Include filter additive (`*.rs` / extension list) on content and path search, applied before caps bind | to-implement | set3 `05` plan item 5. Host seam; pane passes selected extensions only. |
| S-21 | `partialFiles` surfaced in pane ("only part of X was searched" list), not dropped | to-implement | Payload field exists today (`types-files.ts:75`); current pane ignores it. Note itself consumes output budget in engine — accounting pinned by S-28 test. |

### Cancellation and freshness

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| S-22 | Cancellation semantics decided: cancel = error, **all hits discarded**, no partial result presented as complete | done | Crate behaviour (`lib.rs:273-275`); set3 `05` anchor 3 ("pick partial-vs-error explicitly"). This spec picks error/restore-previous-results-in-UI (S-24). |
| S-23 | Reachable cancellation for UI search: per-request cancel handle replaces `AtomicBool::new(false)` on both UI entry points (`code_project_matches`, `code_search_files`) | to-implement | set3 `05` plan item 3. Host seam (rust-platform): registry by request id **or** generation counter; crate already polls the flag per line/entry. |
| S-24 | Pane cancel affordance + stale-generation guard: a cancelled/superseded query never overwrites newer results; on cancel the previous complete result (if any) stays labelled with its query | to-implement | Acceptance criteria below; generation-guard pattern is a *principle* (see `useWorktreesNext`/`usePullRequestNext` headers in existing tree — behaviour evidence, not code to copy). |
| S-25 | No index build/sync state ever shown; results are disk+overlay at query time | done | set3 `05` indexing strategy 1: scan-on-query is definitionally fresh. Greenfield pane must not cache results across scope/task changes (S-24 guard + scope key). |
| S-26 | Parallel-reads Phase-1 gate: search is a Read-kind operation; overlapping queries/reads obey the execution barrier rules (set3 `09` Phase 1); overlay journal-lock serialisation accepted and measured, not "fixed" by weakening the journal | to-implement | set3 `09` Phase 1 drag note. Gate owned here as acceptance; execution mechanics belong to session/rust folders. |

### Scope, exclusions, file types

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| S-27 | Scope = project root, a directory, or a single file (crate `start` already supports all three) | done | `lib.rs:173-182, 194-209`; `search.rs:58-63` directory resolve. |
| S-28 | Greenfield pane scope control fed by the files folder seam (current directory or chosen path), never by the pane fetching its own tree | to-implement | Folder boundary: files folder (6, sibling) owns tree state. Pane receives typed `scope` props. |
| S-29 | Exclusion policy stated in pane help text: generated dirs, dot-paths (except `.env.example`), credential-named files, `*.pem/.key/.p12`, and git-ignored files are not searched — "not found" may mean "filtered" | to-implement | `path_filter.rs:12-20`; set3 `05` ignore-semantics paragraph ("should be a stated policy"). Policy itself: done in engine. |
| S-30 | Binary/non-UTF-8/NUL files are never content-searched; per-file isolation (one bad file never fails the query) | done | `lib.rs:257-263`. Greenfield UI must not claim binaries were searched (label per S-29). |
| S-31 | Searching inside PDF/image/archive/office binaries | deferred | Extraction pipelines belong to verification/files + backend (set4 `03`/`04`); search stays UTF-8 text only. Trigger: a file-scoped extraction endpoint exists and is verifyable. |

### Future modes (recorded, not built)

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| S-32 | LSP symbols/definitions/references as precision aid (closed ops, `$/cancelRequest` + teardown, unavailable ≠ empty) | deferred | set3 `05` plan item 8. Trigger: rust-platform LSP lifecycle decision; `checks/` remains diagnostics meanwhile. |
| S-33 | Semantic / BM25-over-code / embedding / server index | deferred | set3 `05` plan item 7: **barred without a recorded decision** (model size/quality, chunk-hash cache, sync, privacy statement; free-tier + secrets agreements). Collection/retention seam (S-15) is the future plug-in point, candidates-to-verify only. |
| S-34 | Agentic parallel exploration (bounded calls × turns, restricted tools) | deferred | set3 `05` modes table; blocked on subagent scheduler (set1 `11`, P5+). Results would be candidates to verify by exact search, never proof. |

### Tests and measurement

| ID | Item | Status | Trace / evidence |
|---|---|---|---|
| S-35 | Extend the million-line/`.gitignore` crate fixture: proposed ordering + flag through UI mapping; cancel-mid-search → error, no partial hits; omitted-count under shrunken budget; per-file fairness; dotfile/credential/generated exclusion; NUL/non-UTF-8 isolation; partial-note accounting | to-implement | set3 `05` plan item 9. Scenarios owned here; harness owned by verification spec. |
| S-36 | Measure scan percentiles on a large real tree before raising any cap (S-13) | to-implement | set3 `05` plan item 9. Manual measurement recorded in the folder PR; no cap change without it. |

**Checklist count: 36 items — done 10 (S-01, S-02, S-03, S-12, S-13, S-14, S-22, S-25, S-27, S-30), to-implement 19 (S-04, S-08, S-09, S-10, S-11, S-15, S-16, S-17, S-18, S-19, S-20, S-21, S-23, S-24, S-26, S-28, S-29, S-35, S-36), deferred 7 (S-05, S-06, S-07, S-31, S-32, S-33, S-34), blocked 0.** (S-29 is counted once, as to-implement for the labelling work; its engine-policy half is done and traced in the row. S-07 shares S-05's trigger.)

## File manifest and budgets

Budgets per `docs/file-size-guidelines/map.md` tripwires: component ≤250 target
(watch 400), pure `.ts` ≤300, hook ≤300 with body ≤200, per-feature CSS ≤400,
Rust ≤300 target / 450 must-review. One exported component per file.

Owned (greenfield, under `src/code-next/features/search/` unless noted):

| Path | Responsibility | Budget |
|---|---|---|
| `ProjectSearchNext.tsx` | Pane shell: mode switch (Exact text / Paths), scope label + include filter control, query form, cancel button, results list, limited/partial/omitted footers, proposed badge. Props-driven; no fetching of its own. | ≤250 lines |
| `useProjectSearchNext.ts` | Query lifecycle: busy/error/results state, generation guard, cancel dispatch, scope/task keying. | ≤300, body ≤200 |
| `searchDisplay.ts` (pure) | View-model derivation: hit grouping by file for display, count/omitted/partial/limited labelling, proposed labelling. No I/O, host order preserved (fairness is engine-side, S-17). | ≤300 |
| `searchTypes.ts` | Mode, scope, and additive hit view types (consumer-side mirror; bridge types stay canonical). | ≤150 |

Styles: `src/code-next/styles/features/search.css` — **new** per-feature sheet
(replaces today's inline styles), ≤400, `cn-search*` hooks only.

Prerequisite seams (owned by earlier folders; this folder is incomplete without
them, and must not stub them):

- `src-tauri/src/code/search.rs` + `crates/code-search/src/lib.rs` (folder 1,
  rust-platform): S-09/S-10 payload + overlay, S-23 cancel registry, S-15/S-16/
  S-17/S-19 retention, S-20 include filter, S-18 spill. Command names frozen;
  payloads additive only.
- `src/code-next/bridge/api-files.ts` + `types-files.ts` (folder 2): additive
  `proposed`/`omittedCount`/limit-reason fields and cancel-capable wrapper for
  `projectMatches`/`searchFiles`.
- Files folder (6, sibling): typed scope prop (S-28) and proposed-version open
  path (S-11).

Tests: scenario definitions listed in S-35 live in the verification-owned
replay harness (`src-tauri/tests/fixtures/code-tools/…` per verification spec);
crate unit tests extend `crates/code-search/src/lib.rs` tests (folder 1).

## Boundaries

- Frozen (P0): command names `code_project_matches`, `code_find_paths`,
  `code_search_files`, `code_list_files`, `code_read_file`; query ≤200 chars;
  root-equality check; caps in S-13/S-14 until S-36 measurement justifies a
  recorded change. Payload growth is additive and optional for old consumers.
- No index, no watcher, no server, no embeddings in this folder (S-33/S-34
  deferred with triggers). No `rg`/tree-sitter/LSP dependency without the
  recorded decisions named in S-05/S-06/S-32.
- Proposed versions are never written to disk to be searched; overlay merge is
  in-memory at query time (set3 `05` watch-costs paragraph).
- Pane never fetches its own file tree (files seam), never calls Tauri directly
  (bridge only), never stores results in IndexedDB or any new key.
- A green build/typecheck is not proof of search behaviour; acceptance below
  requires the replay/unit evidence named.

## Acceptance criteria

1. Exact-text mode: querying a known literal in a fixture tree returns hits
   with correct path/line/excerpt; case differs → no hits, labelled exact.
2. Paths mode: ranked results match engine order (exact > prefix > contains >
   path-contains), ≤80, `limited` labelled.
3. Proposed: with an active task holding a staged proposal, a term present
   only in the proposed version is found and badged proposed (text + badge);
   opening it shows the proposed version. With no active task, the pane states
   disk-only scope. (S-08–S-11; fails if overlay is empty-fed.)
4. Cancellation: starting a search on the million-line fixture and cancelling
   discards all hits with the cancelled state shown; a superseded query's late
   result never overwrites a newer query's results. (S-23/S-24.)
5. Caps/retention: output never exceeds the 11,900-byte rendered budget;
   `omittedCount` > 0 exactly when matches were retained out; one noisy file
   cannot consume the whole budget (S-16 test); `partialFiles` listed. (S-15–S-21.)
6. Exclusions: `.gitignore`d, dot-path, generated-dir, and credential-named
   fixtures never appear; pane help text states the policy. (S-29.)
7. Binary isolation: a NUL/non-UTF-8 fixture is skipped, sibling text hits
   still return. (S-30.)
8. Triad: loading (`role="status"`), error (`role="alert"`, previous results
   preserved and labelled), empty ("No matches…") are distinct states; errors
   are pane-scoped, never the global banner.
9. Evidence: `npm run build`, `cargo test --manifest-path src-tauri/Cargo.toml`
   (incl. S-35 scenarios) pass; visual check of desktop + narrow widths recorded
   as *seen* or explicitly "not visually verified". Folder is
   `implemented-unverified` until then, per `docs/implementation/README.md`.
