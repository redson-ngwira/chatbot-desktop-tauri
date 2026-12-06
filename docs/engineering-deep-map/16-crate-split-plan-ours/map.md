# Crate-split plan for desktop-tauri

## Scope and sources

**Decision: create no new crates now. Start producing feature code after the P0 baseline, inside the current structure (`src-tauri/src/code/` as modules of the one Tauri host crate), and extract crates only at P6 — then only the few that pass §3, in the order paths/types → review → VCS. The five crates in `docs/code-agent-redesign.md` §5 (`code-core`, `code-review`, `code-runtime`, `code-vcs`, `agent-client`) are a menu, not a batch; `code-runtime` as a whole and `agent-client` should not be created until a concrete second consumer exists.**

This map answers the user's question — *when do we start producing code?* — which is different from *how do we eventually lay out crates?* The redesign already orders this correctly: extraction is P6, "a separate phase, not a prerequisite" (`docs/code-agent-redesign.md:102,112`), with command names, IndexedDB schema and journal format unchanged during the UI rewrite (`:92`). This map makes that operational: measured sizes, extraction criteria, a gated sequence, and corrections to §5 where inventory disagrees.

Sources, in authority order. First, local measurement on 2026-12-06: `wc -l` over `src-tauri/src/code/` and `crates/`, plus the inter-module `use` graph (§2). Second, `docs/code-agent-redesign.md` §5–§6 (`:73–115`) and its P0–P7 phasing. Third, `docs/reference-agent-map/README.md` and its two checkouts: Codex at `/home/vincent/clones/references/codex/` (README: ~303K LOC, ~136 crates, `:10`; present checkout's `codex-rs/Cargo.toml` lists 176 members — see Open questions) and DeepSeek Harness at `/home/vincent/clones/deepseek-harness/` (247 `package.json` at `packages/<group>/<name>/` depth, counted this week). Fourth, the sibling maps this topic depends on, `01-folder-structure-large-projects/map.md` and `02-rust-crates-dependencies/`, which did not exist at writing time (empty directories) — so nothing here borrows their conclusions.

Scope is the Rust side of the Code workspace only. No code moves are proposed, no command renamed, no format changed. Frontend (`src/code/`, 8,215 lines) and the `packages/chat-ui` snapshot are out of scope except as non-goals in §6.

## Current inventory (module sizes table)

Measured per file, grouped by logical module. Verified totals: `src-tauri/src/code` = **3,957 lines, 29 files**; `crates/` = **851 lines, 7 files**; combined = **4,808 lines**. `src-tauri/src/lib.rs` registers 30 `code_*` commands behind the `"main"`-webview guard; all of `src-tauri/src` is 5,583 lines, so `src/code` is ~71% of the host.

| Module | Lines | Files | Tauri-coupled? |
|---|---:|---|---|
| `code/git` | **756** | `git.rs` 298, `pull_request.rs` 217, `actions.rs` 165, `github.rs` 76 | Commands only; `run_git`, `Repository::parse` plain |
| `code/checks` | **736** | `mod.rs` 251, `sandbox.rs` 250, `snapshot.rs` 110, `catalog.rs` 51, `programs.rs` 46, `output.rs` 28 | `Channel` in `mod`/`output`/`sandbox`; catalog/programs pure |
| `code/changes` | **431** | `changes.rs` 253, `proposal.rs` 178 | `State` in `changes.rs`; proposal logic plain |
| `code/execution` | **307** | `mod.rs` 238, `policy.rs` 69 | `State` in `mod.rs`; `policy.rs` pure (+1 test) |
| `code/files` | 278 | `files.rs` 278 | `State` + `AppHandle` (picker) |
| `code/local_model` | 246 | `mod.rs` 162, `definitions.rs` 84 | `State` + `Channel`; uses `redchats-local-model`, `checks::catalog::Check` |
| `code/worktrees` | 231 | `mod.rs` 149, `repository.rs` 82 | `State` + `AppHandle`; core uses `git::run_git` |
| `code/tools` | 154 | `tools.rs` 154 | Uses `execution::ToolKind`, `files`, `changes`, `checks` |
| `code/journal` | 146 | `journal.rs` 146 | **None** — `Phase`, `EditJournal`, `JournalPath`; format `VERSION = 1` |
| `code/context` | 140 | `context.rs` 140 | `State`; instruction discovery is plain walking |
| `code/paths` | 129 | `paths.rs` 129 | None except `root_of(&CodeState)`; `resolve`, `atomic_write*`, `scope_digest`; re-exports `code-search::excluded` |
| `code/projects` | 123 | `projects.rs` 123 | `State` + `AppHandle` |
| `code/file_finder` | 79 | `file_finder.rs` 79 | `State`; ranking plain, search via `code-search` |
| `code/search` | 79 | `search.rs` 79 | `State`; re-exports `code-search` walkers |
| `code/state` | 79 | `state.rs` 79 | DTOs `FileEntry`/`ChangeView`/`StagedChange` **and** store `CodeState` (`active_run: Option<execution::Run>`, `journal`) |
| `code/mod.rs`+`tests.rs` | 43 | 20+23 | Wiring; only paths tests (2) |
| `crates/code-search` | 343 | `lib.rs` 323, `path_filter.rs` 20 | None; only `ignore` dep; 1 test |
| `crates/local-model` | 508 | `ollama.rs` 198, `stream.rs` 157, `conversation.rs` 79, `context_window.rs` 66, `lib.rs` 8 | None; `reqwest`/`serde` |

Three facts drive the plan. **(1) Coupling is thin and layered.** Tauri types (~100 mentions) sit almost entirely in command signatures (`State`, `AppHandle`, `Channel`); cores (`paths::resolve`, `journal`, `run_git`, `catalog`, `policy`) take `&Path`/values. Extraction is mostly moving files minus `State`, except three structural knots §4 must untie: `state.rs` mixes DTOs with a store referencing `execution::Run` and `journal::Phase`; `tools↔execution` reference each other (`ToolKind`/`Tool`); `local_model/definitions` imports `checks::catalog`. **(2) Tests are scarce for non-crate reasons.** Five unit tests exist in scope (paths 2, git 2, policy 1, plus `code-search` 1); in-module `#[cfg(test)]` already works (`git.rs:270`, `policy.rs:26`), so missing tests are a writing problem P0–P5 must fix in-module, with or without crates. **(3) The two existing crates are the precedent.** `code-search` and `local-model` were each extracted when a webview-free seam already existed (capped walker; Ollama `Turn`/`LocalModel`), consumed solely via path dependencies in `src-tauri/Cargo.toml`, no workspace above them. Seam-first, incremental — that pattern, not Codex's shape, is the model.

Scale check: Codex's crates serve multiple hosts (TUI, app-server, headless exec; reference map 18) at two orders of magnitude beyond 4,808 lines. DeepSeek's ~247 packages serve a TS plugin platform (web/headless/SDK/ACP profiles, Cordis patch bundles) where a package costs no compile edge. Neither ratio transfers to a single-host 3,957-line Rust tree.

## Extraction criteria

A module earns a crate only by passing **all five**. Failing one means "stay a module, with discipline" (§5).

**C1. Testable without a webview.** Core compiles/tests with no `tauri`/`State`/`Channel`/`CodeStore` — inputs are `&Path` and plain DTOs. Test: *does `cargo test -p <crate>` run headless without building Tauri?* `paths`, `journal`, `git` core, `catalog` nearly pass today; `execution`/`tools` and the `local_model` adapter pass only after §4's cycle is broken.

**C2. A real second consumer exists or is scheduled.** A crate boundary turns `pub(crate)` into a public API promise. Today there is one host (`lib.rs`, main-webview only) and the GPUI client is out of scope (`AGENTS.md`). Hypothetical reuse ("tests might want this") does not count; scheduled P0–P7 work does. This alone kills `agent-client` and defers `code-runtime`.

**C3. Dependencies acyclic and downward.** Host → feature crates → leaf crates → std/third-party; never back to the host, never sideways (shared types sink down). Current violations are exact: `paths::root_of(&CodeState)` makes the leaf depend on the store; `state.rs` DTOs reference `Phase`/`Run` from modules below. Fixing direction is part of extraction cost, budgeted in §4 — not discovered mid-move.

**C4. Size/churn justify overhead.** A crate costs a manifest, public surface and a place in every refactor. Amortised only above ~400–600 stable lines, or where churn ≫ neighbours. Pass: `git`+`worktrees` (987), `checks` (736), `changes`+`journal` (577). Fail: `file_finder`/`search`/`state` (79 each) — crates smaller than their own overhead debates.

**C5. Compile parallelism measured, not assumed.** Splitting parallelises only our 3,957 lines; cold builds are dominated by `tauri`/`wry`/`reqwest`. Real benefit is the edit–test loop (`cargo test -p code-review` skips the Tauri host), not CI. Gate: time host `cargo test` today, re-time after; unmeasured benefit does not justify a crate. (No timings taken for this map — Open questions.)

Scoring §5 against C1–C5:

| Proposal | C1 | C2 | C3 | C4 | Verdict |
|---|---|---|---|---|---|
| `code-core` | Almost (`root_of`) | Indirect | No today | ~250: no | **First, minimal** — paths + leaf DTOs only, as foundation |
| `code-review` | Yes post-refactor | P6 test lane | Yes (core only) | 577: yes | **Second** |
| `code-vcs` | Yes (`run_git`) | Weak | Yes (core only) | 987: yes | **Third**, if C2 firms up |
| `code-runtime` | No (cycle, `Channel`) | No | No | Inseparable | **Do not create as one crate**; maybe `checks` alone later |
| `agent-client` | Ollama half done | No (account turn in `src/api`+TS) | — | Ollama half already a crate | **Reject**; `local-model` is this extraction, shipped |

## Proposed crates and dependency graph

**At most four new crates, in order, each its own change at P6, each independently revertible with the command surface byte-identical.** Names keep §5's where the proposal survives; `code-checks` is separated from §5's `code-runtime` because checks is extractable and dispatch is not.

**Step 1 — `crates/code-core` (~180–250 lines moved).** `paths.rs` (129) with `root_of` taking `&Path` (account check stays in host wrapper); leaf DTOs `FileEntry`/`ChangeView` split from `state.rs`; `excluded` still via `code-search`. Explicitly excluded: `StagedChange`/`Phase` (Step 2 owns them), `CodeState`/`CodeStore` (host), and §5's "transcript/tool DTOs" — those live in TS (`src/code/types.ts`) and `src/api`; Rust duplicates now would manufacture contract drift (§6) for zero consumers. Churn beyond move: ~50–100 lines at call sites. Deps: `serde`, `code-search`, std.

**Step 2 — `crates/code-review` (~550–650 moved).** `journal.rs` (146) + non-command core of `changes.rs`/`proposal.rs` (431 minus five command wrappers, which stay host-side over `State<CodeStore>`). `Phase`/`StagedChange`/`EditJournal`/`JournalPath`/`JournalTransaction` move as one sealed unit — this is the durability contract (`VERSION = 1`, `MAX_RECORDS = 120`) — with format/phase/conflict tests written first in the new crate. Deps: `code-core`, `serde`. Churn: 100–200 lines replacing `State` params with `&Path` + journal handle.

**Step 3 — `crates/code-vcs` (~850–950 moved).** `git.rs` core (298), `actions.rs` (165), `github.rs` (76, pure parsing — cheapest tests in the tree), `pull_request.rs` (217), `worktrees/` (231), minus six wrappers. Deps: `code-core`, `serde`, `reqwest` (`Url`). Largest, least urgent: passes C4, weak on C2, and C1 is already reachable in-module. Do it only if Step 2 proves the pattern pays; stopping after Step 2 is a complete end state.

**Step 4 (optional, trigger-gated) — `crates/code-checks` (~600–680 moved).** `checks/` (736) minus the `Channel` adapter (~70 lines stay host). Preconditions: stream sink becomes a trait/callback (today `CommandOutput` serialises to a Tauri `Channel`); `catalog::Check` (51) sinks to `code-core` or host keeps depending on `code-checks` for `local_model/definitions`. Also faces linux-only shape honestly: `sandbox.rs`/`snapshot.rs` are `cfg(target_os = "linux")`/unix today. Extract only if P4 makes checks the churn centre, or a port is scheduled.

**Explicitly not created.** *`code-runtime`*: as §5 draws it (tickets 307 + dispatch 154 + checks 736) it internalises rather than breaks the cycle — `tools` needs `execution::ToolKind` and calls `changes`/`checks`/`files`; `execution` needs `tools::Tool`+`CodeStore`; `CodeState` stores `execution::Run`. One crate would publish that triangle instead of removing it. Correct path: policy types (`policy.rs`, 69 lines) may sink to `code-core`; dispatch stays host modules; a runtime crate is reconsidered only with a `Tool` trait seam **and** a C2 consumer. *`agent-client`*: the Ollama half already shipped as `crates/local-model` (508) — that was the seam-first extraction. The account half (`POST /api/agent/turn`, NDJSON) lives in `src-tauri/src/api/` + TS `src/runtime/`, outside `src/code`; a Rust crate today would duplicate the TS client. Revisit only when a non-Tauri host is scheduled (C2), drawing the boundary around `src/api`, not `src/code`.

```
redchats-desktop-tauri (host only: lib.rs commands, CodeStore, api/cookies,
                        terminal/preview/browser, code/* command adapters)
  ├── code-review  ──► code-core ──► code-search (existing)
  ├── code-vcs     ──► code-core
  ├── code-checks  ──► code-core          (Step 4, optional)
  ├── local-model  (existing; host adapter stays in host)
  └── code-search  (existing)
Stay host modules: files 278, context 140, projects 123, search 79,
file_finder 79, tools 154, execution dispatch 238, local_model adapter 246,
state-store remainder
```

Rules: (a) no arrow back to host, none sideways between feature crates — shared types sink to `code-core` or stay host; (b) follow the existing path-dependency pattern (`publish = false`, edition 2024, `rust-version = "1.92"`, cf. `crates/code-search/Cargo.toml`); a root Cargo workspace is a separate Step-1 decision, never bundled with a move; (c) command wrappers never move — 30 `code_*` names/signatures stay in `lib.rs`, delegating down. If all four steps happen, ~2,200–2,500 of 3,957 lines move; ~1,500–1,700 stay (adapters, dispatch, store). Crates hold logic; host holds Tauri.

## Phasing tied to redesign slices and start-of-code gate

> **Start producing feature code as soon as P0 exits — in the current structure, creating no crate.** P0 exit (redesign `:106`) is a visual baseline plus written contract checklist: 30 commands, journal format, IndexedDB keys frozen. Waiting for P6 would invert the redesign's own order (`:108–112`) and put P1–P5 features behind infrastructure that buys them nothing.

**Seam discipline for pre-P6 feature code** (makes later extraction a move, not a rewrite; costs nothing): (1) new logic takes `&Path`/values; `State`/`AppHandle`/`Channel` only in the command fn; (2) new DTOs are serde structs, `rename_all = "camelCase"`, TS twin updated in same change; (3) persistence via `paths` helpers only; journal `VERSION` unchanged without written migration; (4) in-module `#[cfg(test)]` test in same change — fix the five-test baseline now; (5) no new cross-module cycle edges (today's `tools↔execution` is the warning, not the pattern).

| Phase | Work | Crate action |
|---|---|---|
| **P0** Baseline/contract | Screenshots; freeze commands/journal/IndexedDB | **None — this is the start-of-code gate** |
| **P1** Shell/design | Frontend shell (`src/code/shell/`) | None |
| **P2** Conversation/artifacts | Grouped steps, artifact DTOs in host modules | None; settle backend Plan-mode question (redesign §7) before wire shapes harden |
| **P3** Files/quick-open | Reuse `code-search`; `file_finder`/`files` stay host | None |
| **P4** Verification | Checks/terminal/browser as evidence | None; assess Step-4 trigger only |
| **P5** Task manager/inbox | Persistent tasks; first possible multi-run scheduler | **Re-score C2** — scheduled headless/multi-run consumer may pull Steps 1–2 early |
| **P6** Extraction/tests | Steps 1→4 above, one per change | Extract in order; stop after any step failing exit criteria |
| **P7** Cleanup/docs | Dead code/CSS; record verified outcomes | None new |

**Extraction triggers** (any one suffices; "calendar reached P6" alone does not): T1 second consumer becomes scheduled (headless harness, CLI, P5 scheduler); T2 measured C5 pain in the edit–test loop that a `-p` lane fixes; T3 a candidate module crosses ~1,000 lines or churn couples to unrelated edits (`git` 756, `checks` 736 nearest); T4 audit demanding isolated fuzz/property tests for `paths`/`journal`. Feature pressure in P1–P5 is explicitly **not** a trigger.

Per-step exit criteria, no exceptions: command names/args unchanged (`lib.rs` diff = delegation only); journal `VERSION` and `scope_digest` algorithm unchanged, proven by golden tests carried from host; new crate tests pass headless (`cargo test -p <name>`, no Tauri); `npm run build`, `cargo test`, `tauri build --debug --no-bundle` green (redesign `:115`) — builds not being proof of live behaviour.

## Risks and non-goals

**R1 Contract drift (highest risk).** Rust DTOs have hand-written TS twins (`src/code/types.ts`, hooks). Across a crate boundary drift stops being eyeball-caught and becomes unversioned API breakage. Sharpest edge: journal format + `scope_digest` (account+root → on-disk path) — moving either without golden tests orphans user journals silently. Freeze both before Step 2; review TS twin in every extraction change.

**R2 God-crate.** §5's `code-core` sketch ("budgets, transcript/tool DTOs") invites a dumping ground other modules must depend on. Mitigation: closed charter in §4; anything needing `CodeStore`/`Run`/`Channel` is disqualified by definition.

**R3 Surface leakage.** `pub(crate)`/`pub(super)` becomes `pub` silently on extraction. Mitigation: explicit `pub use` list per new `lib.rs` mirroring today's surface, reviewed in the extraction change.

**R4 Platform shape.** `checks` sandbox/snapshot are Linux/unix-only, `programs.rs` hardcodes `SYSTEM_PATHS`. Extracting before a port is scheduled cements Linux as public API. Mitigation: Step 4 trigger-gated.

**R5 Cycle relocation.** Moving `execution`+`tools`+`state` together publishes the triangle instead of breaking it. Mitigation: §4 rejection + seam rule (5).

**R6 Opportunity cost.** Four refactors compete with P1–P5 for the same hours, at 4,808 lines where real costs (five tests, TS hook-object props) are not crate-shaped. Codex (176-member coordination) and DeepSeek (247-package Cordis patch/bundle bookkeeping) mark the slope's far end. The §5 trigger list is deliberately hard to trip accidentally; "stop after Step 2" is named respectable.

**Non-goals.** *`packages/chat-ui` stays a snapshot copy permanently*: 52,230 lines/395 files copied from `../website/packages/chat-ui`, synced via `npm run ui:sync` (`scripts/sync-chat-ui.mjs`); per repo `AGENTS.md` it is edited in the website repo and re-copied — crate-ifying or forking it here creates the forbidden two versions. *`src/code` React stays TS modules*: redesign §5's `shell/features/state/bridge` folders are discipline inside one Vite build (8,215 lines); per-feature packages would import DeepSeek's plugin-replaceability costs with no plugins to offer — the `bridge/` seam, with stable command shapes, is the contract. *No protocol/app-server crates*: Codex's protocol/client/test-client family answers multiple transports/clients; we have one in-process channel behind a `"main"`-webview guard. *No publishing/versioning/workspace ceremony* beyond what C5 measurement justifies at Step 1. *No extraction of non-Code host modules* (`api`/cookies, `terminal`, `preview`, `browser`) — cookies Rust-only in the host is a security property (reference map 18), not an accident.

## Open questions / unverified claims

1. **C5 timings unmeasured.** No `cargo check/test` timings taken. Before Step 1, record host-suite vs `-p redchats-code-search`/`-p redchats-local-model` cold+incremental times and re-score. "Parallel compile will speed us up" is currently unverified.
2. **Codex counts don't reconcile.** README records ~136 crates/~303K LOC; present checkout lists 176 workspace members (counted 2026-12-06), and LOC methodology (tests in/out) is unrecorded there. Only the qualitative claim (multi-host, far larger) is relied on; verify before citing numbers externally.
3. **DeepSeek count is a local count.** 247 depth-3 `package.json` files (254 raw incl. `typert` fixtures) counted in this checkout; upstream's own package definition (bundles vs plugins vs apps) unverified, and TS package cost ≠ Rust crate cost. Order-of-magnitude evidence only.
4. **`agent-client` unsized.** Account stack (`src-tauri/src/api/proxy.rs`, cookies, TS `src/runtime/`) was not inventoried here. Any future proposal needs its own inventory plus a C2 consumer first.
5. **No second host on record.** C2/T1 assume none (one Tauri host; GPUI out of scope). A scheduled headless runner or P5 scheduler flips Steps 1–2 earlier and reopens `code-runtime` — criteria are built to flip on exactly that fact.
6. **P2 backend may move seams.** Plan mode/artifacts may need server changes (`POST /api/agent/turn` rejects client system prompts, redesign §7); DTOs created in P2 may need reshaping before sinking to `code-core` — another reason core waits until P6.
7. **Non-Linux `checks` schedule unknown.** If Windows/macOS ports become scheduled, Step 4 changes from "extract later" to "design seam first"; unverified here.
8. **Sibling maps absent at writing.** `01-folder-structure-large-projects/` and `02-rust-crates-dependencies/` were empty; if they later recommend a workspace or different granularity, reconcile §4 with them explicitly. The §2 measurements stand regardless.
