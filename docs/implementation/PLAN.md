# Implementation PLAN — master start-to-finish plan (greenfield, local, docs only)

Status: **planning document. No code in this task; no commit/push.** Date: 2026-12-06.
Companion spec (folder 1, complete): `docs/implementation/rust-platform/spec.md`.
Governing method: `docs/implementation/README.md` (spec before code; one folder
complete or not started; one writer per folder; no stubs for unfinished folders).
Evidence corpus: 66 research maps + `00-web-research.md` + file-size map + rust
audit + P0 + delegation playbook + redesign + `research-gaps.md` = **73 files**
(§4 rows 1–73; research-gaps folded in by the 2026-12-06 revision, T-15).
Every path
cited as *existing* below was verified on 2026-12-06 (§8); every other path is a
**creation target in a location that is empty at plan date**.

## 0. Greenfield statement (binding)

**All Code-mode code was deleted on user order and is rebuilt from scratch.**
At plan date the following do **not** exist in the tree (verified §8):
`src/code-mode/`, `src-tauri/src/code/`, `src-tauri/src/terminal/`,
`src-tauri/src/preview/`, `crates/code-search/`, `crates/local-model/` (the
`crates/` directory is empty), and `src/code/`. The former
`src/code-next/` tree is likewise deleted/not-created: an earlier draft of
this PLAN rooted creation paths there, and that root is **retired** — the
binding root is `src/code-mode/` (rec. 4; X-01). Nothing in this plan treats any
former file as a template, source, or thing to port, copy, extract, or reshape.
Git history was not read for old Code code and must not be read for it during
implementation.

- Every crate, module, component, and test in §3/§6 is **written fresh** from
  its folder spec's principles (cited research maps) and acceptance criteria.
- The only carry-overs are **frozen contract pins** — values, not code:
  Tauri command names/shapes (34: 30 `code_*` + 4 `code_*_preview` family,
  §1), IndexedDB database/store/scope keys, layout key shape, review-journal
  format (`VERSION = 1`, `scope_digest` file naming, `MAX_RECORDS = 120`),
  path-fence limits (≤1024 B path, depth ≤32, 64 KiB editor limit), single-use
  prepare→decide→execute ticket semantics, and the synthetic settle marker
  string — as enumerated in `docs/code-rewrite-p0.md` and adapted in §1 for a
  tree that starts empty.
- Where a needed behaviour's only precedent was former behaviour beyond a pin,
  the task is tagged **[PRINCIPLE]** and derived from a named research map.
- Tag legend: **[PIN]** frozen-contract value honoured in fresh code ·
  **[FRESH]** fresh design from spec principles · **[PRINCIPLE]** redesign
  from a named principle · **[BLOCKED]** no code claim until §2 clears ·
  **[DEFERRED]** recorded with unblock condition · **[REJECTED]** explicitly
  not built (rationale stated).
- Status mapping (BL-11): folder-spec `blocked` on an *internal*
  dependency (another folder, a decision note, a seam experiment) is PLAN
  **[DEFERRED]** with that dependency as its unblock condition; folder-spec
  `blocked` on a §2 entry (B-PLAN/B-CAT/B-MAC/B-WIN/B-SIGN/B-LIVE/B-UI/
  B-GOOGLE/D-LOCAL) is PLAN **[BLOCKED]**. Every spec Status section tags
  each blocked task with its §2 ID or its internal dependency — bare
  "blocked" is a spec defect.
- Surviving platform (exists today, verified §8) is the contract surface new
  code builds on and, where a folder task says MODIFY, is changed fresh:
  `src/host/HostApp.tsx`, `src/host/MenuBar.tsx`, `src/host/menuItems.ts`,
  `src/host/editActions.ts`; `src/runtime/{api,request,retry,events,diagnostics,encoding,id,index}.ts`;
  `src-tauri/src/{lib.rs,main.rs,browser.rs,clipboard.rs,folders.rs}`,
  `src-tauri/src/api/{mod,commands,state,headers,events,proxy}.rs`,
  `src-tauri/src/cookies/{mod,model,store,tests}.rs`; root `Cargo.toml`
  (workspace, member `src-tauri` only), `src-tauri/Cargo.toml`, `clippy.toml`,
  `scripts/check-file-sizes.mjs`, `package.json`. `packages/chat-ui/` is a
  website-first snapshot (Blocker B-UI); the GPUI tree is out of scope.

### Reconciliations recorded (not hidden)

1. **Crate order.** `docs/implementation/README.md` lists folder 1 as
   `code-core → code-runtime → code-review → code-vcs → agent-client` "per
   map 16". Map 16 (`docs/engineering-deep-map/16-crate-split-plan-ours/map.md`)
   actually decides: gates C1–C5 + triggers T1–T4; order
   `code-core → code-review → code-vcs` (+ optional `code-checks`);
   `code-runtime` as one crate and `agent-client` **rejected**. Adopted here:
   README folder sequence (Rust first) + map-16 gates/verdicts, with the pure
   parts of the rejected two redesigned as corrected pure cores (policy/preset
   types sink into `code-core`; dispatch stays host; account transport stays
   TS over the existing `src/runtime` + `src-tauri/src/api/` proxy). Rationale
   and closure tasks: rust spec WS-E. Because every former crate is gone, the
   fresh search core (`crates/code-search`, §3.1 WS-S) is created from scratch
   as a leaf consumer of `code-core`'s exclusion predicate — a fresh design,
   not a restoration.
2. **P0 before code.** `docs/code-rewrite-p0.md` exit criteria (re-measure from
   HEAD, user sign-off on the freeze list, visual baseline) were written for a
   tree that has since been deleted. Phase 0 (§3.0) re-derives them against the
   current tree: counts are the §8 counts, there is no running Code surface to
   screenshot (baseline = written contract §1 + platform screenshots if a
   display is used), and sign-off is Blocker B0.
3. **Commands vs deletion.** The 34-name freeze in P0 names commands whose
   registrations no longer exist (`src-tauri/src/lib.rs` today registers only
   the 7 platform commands: `api_request`, `cancel_request`, `save_file`,
   `pick_folder`, `clipboard_files`, `open_app_connection`,
   `open_google_sign_in`). The names/shapes are therefore **creation pins**:
   folder 1 re-registers them fresh with identical names and argument shapes.
   Pins are **decision-parameterised** (G-41): `code_project_matches` exists
   iff its recorded approval gate passes (this plan creates it fresh because
   the search folder requires project-matches semantics — shape additive;
   the approval is this PLAN's recorded decision, ratified in the Phase-0
   pack, not presented as external sign-off of a pre-existing pin — BL-07),
   and the three `code_local_*` commands exist only under D-LOCAL option A
   (if dropped, the freeze list is amended by that decision). Five terminal
   host commands are additive pins beyond the 34 (§1, M-13).
4. **Root harmonisation + multimodal folder.** The 7 multimodal maps
   (set 4, 01–07) have no folder in `docs/implementation/README.md`. This
   plan adds folder 13 `multimodal/` with spec
   `docs/implementation/multimodal/spec.md` (verified §8: 6-file manifest;
   task count per its Status section, §7). **Binding root decision (X-01, recorded
   2026-12-06 revision):** the Code tree root is `src/code-mode/` — the
   folder-spec majority — for **every** folder; this PLAN's earlier
   `src/code-next/` paths are retired (historical mention only, §0/§8/§9),
   and multimodal is no longer singled out as the discrepancy. No
   multimodal code starts before its spec (now satisfied) and F2/F4/F6a.
5. **Local profile is a decision, not an assumption.** No former local-model
   code is reused or presumed. D-LOCAL (§2) presents options; folder tasks for
   the local runtime are conditional on it.

## 1. Frozen contracts (creation pins for fresh code)

Source: `docs/code-rewrite-p0.md` (frozen list) + surviving platform code.

- **Commands (34 pins).** 30 `code_*`: `code_stage_document`, `code_changes`,
  `code_review`, `code_undo`, `code_forget_edit`, `code_project_context`,
  `code_open_folder`, `code_root`, `code_projects`, `code_reopen_project`,
  `code_list_files`, `code_read_file`, `code_read_document`, `code_find_paths`,
  `code_search_files`, `code_project_matches`, `code_git_status`,
  `code_git_action`, `code_pull_request_context`, `code_open_pull_request`,
  `code_worktrees`, `code_switch_worktree`, `code_begin_run`,
  `code_prepare_tool`, `code_execute_tool`, `code_end_run`,
  `code_local_models`†, `code_local_turn`†, `code_cancel_local_turn`†,
  `code_execution_capabilities`. Preview (4): `code_open_preview`,
  `code_control_preview`, `code_inspect_preview`, `code_close_preview`.
  † Created only under D-LOCAL option A (§2). Command count is
  decision-parameterised (§0 rec. 3): 26 or 27 `code_*` without local,
  +3 under A. **Terminal pins (additive, beyond the 34):**
  `terminal_start`, `terminal_write`, `terminal_resize`, `terminal_close`,
  `terminal_list` (RP-F9a shapes; bridge `ports/terminal.ts`). Platform
  commands already registered in `src-tauri/src/lib.rs` (7, above) are
  unchanged (plus the RP-A9 `api_origin_info` exposure); new commands
  register behind the same `"main"`-webview gate and the RP-A11 capability
  ACL (`src-tauri/capabilities/main.json`, explicit list in
  `tauri.conf.json`, `remote` absent).
- **Persistence.** IndexedDB database `redchats-desktop-code`, store
  `histories`, scope prefix `redchats:code-tasks:v1:`; layout key
  `redchats:code-layout:v1:<profile>`; legacy localStorage read-through.
  Any *internal* new record fields are additive behind those keys.
- **Review journal.** `VERSION = 1`; main file named by
  `scope_digest(account + "\0" + root)`; lock `<scope_digest(root)>.lock`;
  `MAX_RECORDS = 120`; **size cap 12 MiB** (oversize rejected loudly,
  never truncated/evicted); version mismatch rejected. No format change
  without a written migration (practices decision note).
- **Coded errors (single source, X-02/X-03).** `ApiEvent` keeps four
  variants (`status|chunk|end|error`); the error variant gains additive
  `{code, phase, status?, retryAfterMs?}` (2 KiB message cap). The code
  union is **owned by errors-observability (F14a/E1)** — `connect |
  timeout | http-status | stream-interrupted | cancelled | auth-denied |
  sandbox | capability-denied | cold-start-html | unknown` (+ conditional
  local codes under D-LOCAL=A); bridge `faults.ts` mirrors it exactly and
  defines no second taxonomy. `willRetry` is a TS-side verdict field,
  never a wire field (X-04).
- **Limits & tickets.** Editor read/edit ≤64 KiB; path ≤1024 B, depth ≤32,
  relative-only, symlink-component and excluded-name rejection; approval
  tickets single-use prepare→decide→execute; synthetic settle marker
  verbatim: `The previous run ended before this tool result was saved.`;
  run caps `MAX_ROUNDS = 24` / `CALL_LIMIT = 320` (reset together only on
  Continue via a new Rust run).
- **Security invariants.** Session cookies only in Rust
  (`src-tauri/src/cookies/**`, injected in `src-tauri/src/api/headers.rs`,
  never in webview JS/logs and never forwarded in response headers);
  only the `"main"` webview may invoke (`src-tauri/src/lib.rs` gate);
  sandbox ≠ approval policy; fail-closed when no sandbox runner exists;
  origin allowlist in `src-tauri/src/api/state.rs`; request-id reservation
  before any await in `src-tauri/src/api/commands.rs`.
- **Toolchain.** `rust-version = "1.92"`, edition 2024, `publish = false`;
  Node ≥24; no paid services; no new dependency without an occasion
  (rust spec WS-K, eng-02); file budgets from
  `docs/file-size-guidelines/map.md` (pure `.ts` ≤300/watch 500 · `.tsx`
  ≤250/watch 400 · hook ≤300 body ≤200 · bridge ≤400 · types ≤400 ·
  CSS/feature ≤400/watch 600 · Rust ≤300/watch 450, >450 forbidden
  unbaselined · function cue 40–50, review 80–100). A folder-spec number
  above its class target is a **watch-zone allowance** needing a dated
  baseline reason in `scripts/check-file-sizes.mjs` before code lands
  (M-11; e.g. session `rounds.ts` ≤350). Function-size cue is enforced
  for Rust by clippy (RP-L1) and for TypeScript by folder-end review
  only — the zero-dep ratchet counts files, not functions; ESLint is
  **[REJECTED]** as a line-counting dependency unless ESLint arrives for
  other reasons (then `max-lines-per-function: 80` lands in the same PR)
  (M-14).

## 2. Blockers and decisions (separate — never inside tasks)

| ID | Blocker / decision | Blocks | Unblock condition | Fallback meanwhile |
|---|---|---|---|---|
| B0 | Freeze sign-off (internal decision, ratified once — BL-07): §1 pins as amended by §0 rec.3 (`code_project_matches` created fresh — search-folder requirement, recorded here as the decision, not external sign-off) + §8 counts. A visual baseline for a surface that does not exist is **retired**, replaced by shell width-matrix screenshots at the post-F11 integration gate | Starting F1 code (no other folder) | User confirms/amends §1 in the F0-T1 pack; recorded in the Phase-0 (16a) decision note | This PLAN + specs are complete — no feature code until F1 starts |
| B-PLAN | Backend Plan mode: `POST /api/agent/turn` rejects client-supplied system prompts (redesign §7; ref 12; eng 08) | Server-enforced Plan mode, server plan artifacts/feedback, mid-run instruction refresh on account path, real `todo_write`/`exit_plan_mode` tools | Backend decision/change — **user/backend decision required** | Client-only design: versioned transcript-tail mode guidance, plan as client artifact with marker protocol, refresh-on-touch within account payload limits |
| B-LIVE | Live account turn / OAuth / Work verification needs explicit user authorisation + configured backend (repo agreement; no billable requests) | Any "live-verified" claim (session transport, catalog, Google sign-in) | User authorises a live exercise window | Keyless scripted transports + replay fixtures (d3, F11/F16) verify below the live seam; gates report "implemented-unverified" |
| B-MAC | macOS verification: no Mac hardware/CI evidence here | Seatbelt runner proof (RP-I5), GUI-PATH/PATHEXT assertions, APFS fence proof, off-Linux clipboard proof | macOS machine or CI runners (RP-I13) + per-OS smoke runs | Code written `cfg`-correct, SBPL pure-tested on Linux; enforcement reports `unavailable-by-policy` until verified |
| B-WIN | Windows verification + runner decision | Restricted-token/MXC runner (RP-I7), ConPTY orphan proof, `fs::rename` sharing-violation empirics | Product decision on RP-I7 options (user) + representative Windows machines; possibly signing (B-SIGN) | Fence fixes (RP-I6) land as pure functions; runner reports `unavailable`; terminal never described as confined |
| B-SIGN | Signing/notarisation credentials (Apple Developer paid enrolment; Windows OV/Azure Artifact Signing) | Removing SmartScreen/Gatekeeper first-launch friction; elevated-helper Windows option | User procures credentials; CI secrets in publish jobs only | Unsigned releases with `docs/releases.md` warnings (status quo) |
| B-CAT | Backend catalog must supply modality/limit fields (set-4 map 07 schema: modalities, per-modality caps, token accounting) | Multimodal gating beyond client defaults; exact per-model image/PDF token estimates | Backend supplies fields, or user accepts client-default ceilings | Tri-state unknown handling: absent = unknown/constrained, client transport ceilings as fallback, never invented provider maxima |
| B-UI | Shared `chat-ui` renderer changes are website-first (`packages/chat-ui/` in this repo is a verbatim snapshot; bulk is in `../website/packages/chat-ui`) | Markdown/scroll/copy/attach improvements inside chat-ui components; bundle-download/library surfaces | Website-repo change + `npm run ui:sync` re-copy (its own slice) | Code-local equivalents under `src/code-mode/` only; never fork the snapshot |
| B-GOOGLE | Google sign-in for desktop unverified (the `open_google_sign_in` command exists in `src-tauri/src/browser.rs` with strict ticket validation, but end-to-end desktop flow is unproven) | Any OAuth-dependent Code flow claim | Backend/desktop OAuth verification pass (with B-LIVE authorisation) | Account surfaces state honesty (signed-out/error states) without claiming Google works |
| **D-LOCAL** | **Decision: local (Ollama) profile — fresh-design or drop. No former local code is assumed or reused.** | `code_local_*` commands; local transport/catalog UI; local-model crate | User picks an option below (recorded in a practices decision note); amends §1 freeze accordingly | Default until decided: account-only; session/bridge seams designed so local tasks are conditional |

**D-LOCAL options (explicit user decision point) — these letters are the
single normative set everywhere (session §D7.1/LP-1 aligned, G-05/X-10):**
- **A — Fresh Ollama-native profile, loopback-only.** Create fresh:
  `crates/local-model/` (5 files, §6 COND) + host adapter
  `src-tauri/src/code/local_model.rs` (1) + `code_local_*` commands +
  session `loop/localTurn.ts` (COND) with firm consumer
  `catalog/localCatalog.ts` + bridge `ports/localRuntime.ts` (COND).
  Scope: `/api/chat` NDJSON with adapter-side accumulation
  (content/thinking/tool_calls retained), capability via `/api/show`
  (never tags), endpoints `/api/tags` + `/api/ps`, context resolution
  running > `num_ctx` > **2,048** fallback minus `clamp(window/4, 256,
  8192)` reserve, loopback `127.0.0.1:11434` only, cookies never
  forwarded, **no model pull/create/delete in v1**. llama.cpp-server,
  LM Studio, and embedded in-process inference are **[REJECTED] for v1**
  (revisit only on the map15 second-consumer trigger). Cost: ~8
  conditional paths + ongoing local-model surface.
- **B — Drop local profile.** Ship account-only. Amend §1: the three
  `code_local_*` pins are removed by recorded decision; conditional paths in
  §6 are deleted from the manifest; session has one transport. Cost: users
  without an account/backend lose Code mode entirely.
- **C — Defer with seam.** Design account-only now; keep the conditional
  paths enumerated but uncreated; revisit when a driver exists (local-model
  demand, offline requirement). Risk: seam may drift; mitigated by the
  conditional manifest staying in this PLAN. Under C, F1/F2/F4 "complete"
  means *recorded absence* of the conditional paths — the sole exception
  to README rule 2, accepted here (BL-08).
Recommendation recorded for the user: **A if a local/offline profile is a
product requirement, else B**; C only with a named revisit trigger. This plan
does not assume A.

**Split-half rule (BL-04):** a task with an implementable client half and a
blocked producer/backend half is split into two tasks (one `to-implement`,
one `blocked` tagged with its §2 ID or internal dependency) at spec level;
a single task may not carry `blocked` while its own text says part is
implementable now. Status counts count only the blocked halves.

No other blockers known. No task below requires paid services; crate creation
is gate-scored (C1–C5, rust spec §3), not dependency-blocked.

## 3. Execution sequence (start-to-finish)

Rules (README + playbook): spec before code; one writer per folder; a folder
is complete against its spec or not started; no stubs for unfinished folders
(sequence instead); evidence (build/tests/ratchet/visual where possible) at
folder end; max 3–4 write-agents on disjoint folders; combined-tree gate
before merge. Rust task detail (RP-*) is in the rust spec; other folders'
detail checklists live in their `docs/implementation/<folder>/spec.md`
(all 16 verified to exist §8, incl. sibling-agent `multimodal/`). Task IDs below are plan-grain.

**Process adopted from x1, scaled (T-13):** (1) oracle first — the Phase-0
replay slice (F0-T6) precedes feature folders; (2) this PLAN + the 16 folder
specs are the committed porting guide — seam rules are hard bans (cookies
never in webview JS; deterministic file mapping is the §6 manifest;
reviewers attack the guide first); (3) implementers are banned from
stash/reset/non-file git and from full-suite runs (grouped failures return
as work-queue output); shared-tree apply is serialised (flock-equivalent:
one integrating writer); (4) anti-stubbing review rule: a paragraph
justifying a workaround is a defect; (5) per-slice token/time ledger with a
stop rule, reported in the PR template — import no one's averages;
(6) merge ≠ release: the debug/preview build is the soak, the previous
binary is the rollback. Parser fuzzing (journal/search/path parsers we own)
is **[DEFERRED]** until those parsers land; everything else in x1
§Transferable not named here is **[REJECTED]** as Bun-scale machinery
(64-way fan-out, pre-release models).

### 3.0 Phase 0 — governance gate (no code folder; Folder 16a practices seam owns records, **before Folder 1** — S-07)
Burn-in check (verify platform green before touching anything):
`cargo test --manifest-path src-tauri/Cargo.toml`, `npm run build`,
`npm run check:sizes` — record results; they are the baseline fresh code must
not regress.
- **Folder 16a — practices seam (in Phase 0):** `docs/decisions/` home +
  `_template.md` + lifecycle/supersede rules (P3 skeleton), the size-ratchet
  walk extension mechanism (P6, so each later folder extends the walk in
  the same PR that creates its files), and the seed notes below. Gate
  notes for a crate are filed in its own PR via this home — never held for
  Folder 16b.
- F0-T1 Freeze sign-off pack: §1 pins + §8 counts; user sign-off or amendments. [PIN governance]
- F0-T2 D-LOCAL decision recorded (options §2) — gates F1 WS-E8, F2/F4 local tasks.
- F0-T3 B-PLAN backend request recorded (practices note) so DTOs touching Plan shapes are gated.
- F0-T4 C5 timing baseline method adopted (executed as RP-A5 in F1).
- F0-T5 PR template contract checklist adopted (playbook): no command/key/journal drift, chat-ui untouched, evidence columns.
- F0-T6 **Replay oracle slice (x5 P0 — S-08/T-04), executed against F1 host
  modules before Folder 2:** hand-author the three d3 scenarios —
  `write-apply-undo`, `stale-proposal-conflict`, `escape-and-oversize-rejected`
  — as `src-tauri/tests/fixtures/code-tools/<scenario>/` with `workspace/`
  seeds and hand-authored `workspace.expected/` oracles automation never
  rewrites; driver `src-tauri/tests/code_tools_replay.rs` (counted under
  F1, RP-A3/M9 + RP-A12 redaction gate); normalisation `{{root}}` /
  `{{id1}}`, timestamps dropped, everything else byte-exact; fixture
  guards (orphan dirs, missing seed/oracle, unnormalised absolute paths
  all fail loudly); consumption assertions (every scripted call exactly
  once, in order). Exit: all three green against the F1 host modules.
  Folder 11 extends the harness (fault replay E18) — it does not create it.
- **E1 seed note (16a):** the coded-error additive-shape decision
  (errors E1, §1) recorded before implementation starts; **K8 seed note:**
  keyboard deferrals recorded before merge-gating (Folder 15a).
Exit: B0 cleared or waived in writing; D-LOCAL decided or explicitly deferred
(option C); F0-T6 green (may complete at Folder 1 exit, before Folder 2).

### 3.1 Folder 1 — `rust-platform/` (FIRST code folder; governs `crates/*`, `src-tauri/src/code|terminal|preview/**`, Rust host seam)
Depends on: Phase 0 (16a seam + F0-T6 defined). Blocks: all other folders
(they consume its commands/DTOs). Also lands RP-A9 (origin exposure),
RP-A10 (C-OBJECT per trait), RP-A11 (Tauri capability audit —
`capabilities/main.json` + explicit `tauri.conf.json` list), RP-A12
(fixture redaction gate, Rust side).
Order (rust spec WS-A…WS-M, **115 tasks** counted §7):
workspace lift + protocol/test homes + C5 timings (WS-A) →
`code-core` fresh (WS-B, gate C1–C5/T1–T4) → `code-review` (WS-C) →
`code-vcs` (WS-D; fresh `git_summary` ≤100-line rule lands inside it) →
`code-search` crate core (WS-S, walker/filter/literal only; fresh leaf over
`code-core`'s exclusion predicate — recorded reversal, rust §0) → host
wrappers (WS-F, incl. RP-F7 proposed overlay — the WS-S proposed-flag
acceptance is discharged **here**, not at WS-S exit, S-10) → WS-G…WS-M.
`code-checks` (WS-E/RP-E1) is decided by its gate record **before** WS-I
sandbox work that assumes its sink trait; a "no" verdict leaves host
`checks/` modules as the end state and is not a Folder 1 failure.
`code-runtime`/`agent-client` **rejected as crates** with corrected pure-core
designs (WS-E3/E4: policy presets as pure types in `code-core`; dispatch host;
account client TS) → host seam/loop/approval/sandbox/CAS/deps/clippy/tests
(WS-F…WS-M) written fresh in new host modules. D-LOCAL option A adds WS-E8
fresh local crate+adapter; options B/C record the rejection/deferral instead.
Exit: rust spec §"done definition" (gates passed or deferred-by-note per crate;
commands §1 registered fresh; no pin changed).

### 3.2 Folder 2 — `bridge/` (`src/code-mode/bridge/**`, 17 firm files + 1 conditional + test pattern; ports/shapes split per bridge spec manifest)
Depends on: F1 RP-A2 (protocol home) for shapes/ports skeleton + **F14a**
(errors E1 coded-error seam + RP-I1 enforcement payload shape); **F2a**
(ports + session/catalog/files shapes) then **F2b** reopens after RP-I1
(enforcement), RP-F7 (search payload), RP-F8 (preview report) for the
wire types that carry them — F2 is not declared complete at F2a (S-09).
- F2-T1 Typed wrappers per command group (files/git/changes/execution/preview/terminal); names/shapes = §1 pins (34 decision-parameterised + 5 terminal).
- F2-T2 Wire type modules (`shapes/{session,catalog,media,project,proposal,versioning,run,preview}.ts`) mirroring Rust DTOs exactly, incl. enforcement triple, search `proposed`/`omittedCount`, `ReconcileVerdict`, per-field provenance, `pdfHandling`, reasoning levels (bridge B-F6/B-C6/B-C8); catalog keeps fetched modality/limit fields (tri-state, B-CAT fallback).
- F2-T3 Approval prompt builder (pure, B-F3 option table) + `faults.ts` as an exact mirror of the single errors-E1 union (owner F14a; no second taxonomy, X-03) incl. TS-side `willRetry`. The `seenChunk` gate is F14a's (`src/runtime/request.ts`); F2 acceptance cites it by link, never requires F14b evidence (G-07).
- F2-T4 `ports/localRuntime.ts` **only under D-LOCAL A**; else recorded absent (conditional manifest row, BL-08).
- F2-T5 No direct `invoke` outside bridge (except recorded platform seams in `src/runtime/api.ts`); barrel-only public surface.

### 3.3 Folder 3a — `state/` seam (`src/code-mode/store/**`, 8 firm + test pattern; before Folder 4 — S-06)
Depends on: F2a. Folder 3a lands ST-01…ST-09, ST-11…ST-19 minus ST-10's
derivation body; **Folder 4a** (in §3.4) lands ST-10 derivation inputs and
state A-08 is checked at Folder 4 end, not Folder 3.
- F3-T1 Fresh store (context+reducer, no new dependency; 8-file manifest: `index.ts`, `preferences.ts`, `preferenceAdapter.ts` sole storage toucher, `selection.ts`, `readiness.ts`, `summaries.ts`, `provider.tsx` sole React file, `useStore.ts`).
- F3-T2 Layout storage (key = PIN) at the **frozen shape
  `{width, inspector, tasks}`** (width clamped 320–760, default 460):
  stored flags are preferences only; derived-closed visibility and any
  percent value are shell-solver ephemeral state, **never persisted
  here** (G-43/X-07 recorded branch); unknown fields preserved on write;
  tolerant read per the state malformed table. Concrete profile ids:
  account id from construction props; local `redchats:desktop-local:v1`;
  the choice itself is not persisted across restart (ST-21).
- F3-T3 Selectors per pane; profile-change reset owned by `provider.tsx`;
  readiness latch with frozen actions `readiness/ready|failed|reset` —
  **session bootstrap is the only setter** (ST-06/ST-20), store owns state.
- F3-T4 Banner *slices* only: the `Banner` type is owned by errors
  (F14a, X-13 — `{id, scope, message, retryAction?: {label, actionId},
  dismissible}`, data only); the store holds/dispatches slices, errors'
  `BannerStack.tsx` is the single renderer.

### 3.4 Folder 4 — `session/` (`src/code-mode/session/**`, 20 firm files + 1 conditional `loop/localTurn.ts` + test pattern; station subdirs per session spec)
Depends on: F2a, F3a, F14a (E1 codes/`seenChunk`). Owns task/session truth.
Includes **Folder 4a**: ST-10 derivation inputs (`record/schema.ts`
guarantees `TaskSummary` input fields; shape+derivation in store
`summaries.ts`) — state A-08 checked here.
- F4-T1 Storage fresh (IndexedDB keys = PIN; validation/repair separated; coalescing writer with envelope `rev`; legacy read-through, IDB-wins precedence).
- F4-T2 Reconcile + checkpoint projection (compaction = projection, never deletion; producer stamps; synthetic settle with the §D2a marker literals — PIN; approval-recovery allowlist of §D2).
- F4-T3 Single `budgetStatus` + group-atomic model window + history limits with §D3 constants (overhead 3,200 B, 55% promptBytes, 7%/18% sub-caps, 224 KiB/2 MiB local ceilings; 148K outer bound as client ceiling, per-model fields B-CAT). Consumers: shell S-23 slot + conversation C-37 `ContextUsage` renderer (exact-vs-heuristic labelled).
- F4-T3a **Session-seam prerequisites owed to frontend specs** (frontend revision §7): `budgetStatus` exact/heuristic fields; title/archive/favorite write-back (tasks T-13); steering admission states incl. `rejected-to-end-of-turn`; compaction entity emission (conversation C-46 fold at `turn/end`); attachment manifest fields + secrets screen (multimodal M-28); `read_pdf` bbox chunk path or an explicit blocked verdict (multimodal M-16/M-29, files F-21). F4 is declared incomplete until each item is either implemented here or recorded blocked with its backend prerequisite named.
- F4-T4 Account transport (NDJSON over `src/runtime/request()`; reserve-before-await; never retry past first byte; overflow-retry as new logical request, STR-3) + local: firm consumer `catalog/localCatalog.ts`, conditional producer `loop/localTurn.ts` **only under D-LOCAL A**.
- F4-T5 Run loop (eng-04 rules TS halves: stop reasons §D2a, abort re-checked after every enumerated await, step-boundary steering Steer>Mailbox, settled-before-release; job notices/drain S2-9…S2-11).
- F4-T6 Approvals/waiters by callId with full lifecycle (resolve-once, drop-removes, resolved-elsewhere clears, stop resolves `skip`) + recovery re-ask (never auto-approve).
- F4-T7 One pure model resolver `resolveCodingModel(catalog, savedId, {profile, accountDefaultId, locallySelectedId})` (explicit reasons; unknown tools = unknown) + catalog hooks (`(accountHash, origin)` cache via RP-A9, attempt-generation guard, stale-while-revalidate).
- F4-T8 Instruction fetch/refresh-on-touch (SHA-256 chain digest; account replacement snapshot if the backend accepts it, else framed-delta fallback — P8-2 decides by fixture, not assumption, BL-09) + versioned mode-guidance constants (B-PLAN fallback); prefix stability.
- F4-T9 Synthesis triggers at safe boundaries (never consume pending follow-up mid-batch; attempt marked `synthesisAttemptThrough` before the call).

### 3.5 Folder 5 — `shell/` (`src/code-mode/shell/**`, 9 files per shell spec manifest) — **seam folder** (S-05)
Depends on: F3a, F4. **F5 is a seam folder:** it lands the frame, solver,
surface host, and tokens against *fixture panes* (two throwaway panes
exercising mounted-hidden identity and concession); its V1/B1 acceptance
(widths, hide/show identity) is **re-checked at the post-F11 integration
gate** and F5 is not declared complete against V1/B1 until real panes
mount — the greenfield tree has no existing panes to adapt (redesign P1
adapter language does not transfer; "slots only" sequencing deleted).
- F5-T1 Three-region shell (task rail / conversation / inspector), resizable+collapsible, layout persisted at the frozen F3 shape (solver percent/derived state stays ephemeral here, never written by state).
- F5-T2 Inspector tabs (`SurfaceHost.tsx` owns the strip, consuming F15a's roving-tabindex contract — X-06) + concession behaviour from the pure solver in `RegionLayout.ts` (derived-closed ≠ stored preference).
- F5-T3 Toolbar/profile switch (account/local-if-A; mode frozen per run); design tokens light+dark.
- F5-T4 Account/signed-out/error surfaces with cause class + working alternative.
- F5-T5 Composition root (`CodeModeRoot.tsx`) coordinator-owned (playbook), wiring only; mounts the F15a-owned surface-stack provider (one owner, X-05) — shell declares no second precedence list.

**Folders 6-pre / 6a (before Folder 6 — S-03/S-04):** 6-pre = files path
provider slice (F-11 provider + F-02 ranking model) so the conversation `@`
picker has its provider before it consumes it (remaining files tasks stay
in §3.7). 6a = multimodal seam (after Folder 4): the **session-owned**
pure modality decision (`session/catalog/modalityGate.ts`, occasions
attach/retry/switch/heal/profile/resume/send — X-09 single decision) plus
attachment/ref types consumed by the composer tray and F12 media cards;
multimodal presentation (`ModalityGate.ts`) renders that verdict and owns
no second decision.

### 3.6 Folder 6 — `conversation/` (`src/code-mode/conversation/**`, 17 firm + 2 conditional)
Depends on: F4 events, F5 slots, 6-pre provider, 6a attachment types.
- F6-T1 Timeline grouped steps (raw calls collapsed, expandable; `steps.ts`/`describers.ts` pure).
- F6-T2 Tool-call rows: six states pending→running→unknown, head/tail caps + omission counts, grouped reads.
- F6-T3 Composer submit plane (send/queue/steer honest to F4 reality; seat swap by draft content; IME/paste handling).
- F6-T4 Approval card at call site (ticket-shaped choices only; decline reason preserved); `@`-mention picker + attached-context tray.
- F6-T5 Streaming text: tail-commit, reader-attributed scroll (**48 px threshold** adopted — `FOLLOW_THRESHOLD_PX = 48`, V-05; constant owned by conversation spec via sibling revision), freeze partial output on stop as interrupted turn.
- F6-T6 Queued-follow-up card (honest timing labels, edit-back via restore-draft); message actions copy raw/plain (edit/fork backend-gated — not faked).

### 3.7 Folder 7 — `files/` (`src/code-mode/files/**`, 8; search pane counted in F9; path-provider slice landed earlier as 6-pre)
Depends on: F2, F4. - F7-T1 Tree + tabs (mounted identity; no state loss on pane switches).
- F7-T2 Viewer (highlight.js pipeline; grammar registration extracted to `languageGrammars.ts`).
- F7-T3 Editor/staging with unsaved-state handling (64 KiB PIN); document open/read incl. derived-text display hooks for F13.
- F7-T4 Quick-open surface (ranking exact>prefix>name>path; provider already landed as 6-pre) + saved-projects + instruction-files view (loaded-count legibility, priced per source — T-12).

### 3.8 Folder 8 — `review/` (`src/code-mode/review/**`, 7)
Depends on: F1 journal contract (PIN), F2.
- F8-T1 Net-diff hunks from journalled before/after (pure hunk model in `HunkDiff.tsx`, the single derivation exported to artifacts — X-17; 3-line context; capped rendering, stored text never truncated). Git patches are a distinct derivation, never substituted for journalled hunks.
- F8-T2 Proposed/applied/conflict groups; proposal-vs-git diff separation explicit.
- F8-T3 Apply/undo/forget via frozen commands; conflict wording = verify-in-workspace.
- F8-T4 Git status/commit UX; **worktrees panel: list + guarded switch only** (R-09; creation UI stays blocked on R-10's missing create-command shape — creation-at-creation-only is displayed as the rule for future creation, X-15/BL-10). Cleanup regime (chosen, one only): **refuse-removal-while-bound-or-dirty + per-repo cap, surfaced in UI; aged-tree sweeping/keep-forever/count-deletion [REJECTED]**. PR handoff (pin branch+commit; no invented PR polling).

### 3.9 Folder 9 — `search/` (`src/code-mode/search/**`, 4)
Depends on: F1 `code-search` crate (WS-S) + host wrapper **RP-F7** (not Folder 7 — S-04). - F9-T1 Project search UI: total/omitted/limited footers, proposed badge only with real overlay.
- F9-T2 Literal semantics printed in UI; include filter; scope label.
- F9-T3 Cancellation wired (generation guard; stale results cannot land).
- F9-T4 Regex/semantic/AST modes **deferred** (no server index without recorded decision).

### 3.10 Folder 10 — `tasks/` (`src/code-mode/tasks/**`, 5)
Depends on: F4, F5 rail slot. - F10-T1 Task list/rows with derived status+elapsed (pure `taskStatus.ts`; precedence action-required > running; honest unknown/stale — never "hung").
- F10-T2 Pending-inbox derivation (`PendingInbox.tsx`; approvals across tasks; done-unseen state).
- F10-T3 Todo strip: **not in this folder** (S-11/X-08) — component + snapshot type are owned by Folder 12 (artifacts A-06); Folder 10 provides only rail/inbox. Until a backend todo tool exists the strip renders nothing (no faked producer).
- F10-T4 Parallel-agent/Mission-Control surfaces **deferred** (needs scheduler + backend metadata; subagent pattern tasks T-13/T-14 live in tasks/artifacts specs as deferred, §4 row 12).

### 3.11 Folder 11 — `verification/` (`src/code-mode/verification/**`, 7 pane files; replay driver counted under F1)
Depends on: F1 terminal/preview/checks contracts (RP-F9a terminal pins).
- F11-T1 Terminal pane lifecycle designed-explicit (owner-scoped ids in Rust, hidden-but-live re-fit on show, scope-change confirm-or-preserve; never unmount-to-hide); session model extracted pure.
- F11-T2 Browser preview stays T0/T1-lite (origin lock, no-IPC gate = PINs; pull-based console with honest overflow totals); **no element pick in this folder** (frontend revision decision (b), verification V-11/V-22 — element selection is deferred behind the V-12 T2 gate, never faked as pending context).
- F11-T3 Trace pane (filters, durations incl. running, evidence open-action rules); evidence classifier sits **inside** the single `EvidenceRefs` model (command/exit/duration/bounded IO/proposal hash — X-17), not a second evidence type.
- F11-T4 Check results as evidence (single `EvidenceRefs` model) feeding F12.
- F11-T5 Replay harness **extension** (driver + the three Phase-0 scenarios were created in F0-T6/F1; here: fault replay E18 per errors spec, gated on the V-23…V-27 redaction tasks — T-04/T-16) — feeds F16 records. Oracles never auto-rewritten.
- Browser actuation (T2): **blocked behind the enumerated 7-prerequisite gate** now listed in verification V-12 (BL-05 listing branch adopted by sibling revision; no CDP parity claimed for Tauri webviews — a claim without all seven gates is a defect).

### 3.12 Folder 12 — `artifacts/` (`src/code-mode/artifacts/**`, 8 per artifacts spec manifest as-read)
Depends on: F6 (timeline host), F8 (diff bundle), F11 (check evidence).
- F12-T1 Registry + typed card shell (closed union: `diff-bundle | plan | check | browser-inspection | pr-handoff | todo-snapshot | walkthrough | media` — M-06; provenance fields; no job/subagent variants). Note: artifacts spec manifest as-read has no `MediaArtifact.tsx` file for A-08 — sibling-owned gap (count in §6 notes it; +1 when adopted).
- F12-T2 Diff-bundle card (per-file net diffs via F8's single hunk derivation — artifacts derives refs/kinds, never hunks, X-17; bundle apply = review R-03 per-id commands orchestrated serially: preflight each file at click time, apply sorted, exact per-file outcomes, earlier files stay applied on mid-bundle failure, no rollback claimed; preflight-all semantics are deferred R-17, X-18).
- F12-T3 Plan card (review → feedback → approve-to-build; client-side under B-PLAN) + check card (structured fields or labelled interim) + walkthrough/browser-inspection/PR-handoff cards (text-first; screenshots deferred §4) + **todo strip (A-06, artifacts-owned TodoStrip; renders nothing without a snapshot — producer blocked B-PLAN, X-08)**.
- F12-T4 Media cards for tool-returned files via typed refs (F4/F6a — S-03) — no faked cards from text.

### 3.13 Folder 13 — `multimodal/` (spec by sibling agent: `docs/implementation/multimodal/spec.md`; seam landed early as 6a, completion here as 13b)
Depends on: F2 catalog types, F4 attachments, F6a seam types, F6 composer attach points; B-CAT for full gating. Detail tasks M-01…M-20 live in that spec; plan grain:
- F13-T1 Tri-state modality gate at every door + re-gate at send/retry/switch/resume; never silently strip/ignore/substitute (M-01…M-03). **Decision ownership (X-09):** the one pure decision is session's `modalityGate.ts` (6a); multimodal `ModalityGate.ts` is presentation only.
- F13-T2 Clipboard intake (DataTransfer first, host seam only inside the gesture; spoken busy refusal) + two-grammar tray with replace/dedupe (M-04…M-07, M-10, M-17).
- F13-T3 Progress honesty (real percent or explicitly indeterminate; one summary live-region for partial batches) (M-08/M-09).
- F13-T4 Pre-send token estimates with stated basis (conservative when formula unpublished) + PDF/image handling per catalog incl. tri-state `pdfHandling` (M-12…M-14).
- F13-T5 Derived-text provenance cards beside originals (M-15, incl. `vlm-summary` labelling); native-send/backend pipelines **blocked** (M-16, B-CAT) — client sends derived-text/native parts only per catalog; endpoints are a backend proposal recorded in F16. Folder-drop/audio semantics deferred (M-18/M-20); folder-seam cancel/error distinction blocked on host contract (M-19). Image decode/resize execution is backend-owned (session I2-2/G-68) — no client pipeline is faked here.

### 3.14 Folder 14a — errors platform seam (**before Folder 2** — S-01) / 14b presentation (after Folder 11)
Folder 14a depends on: existing platform seams (verified §8) + Phase-0 E1
decision note (16a). It owns the single coded-error contract (§1):
CREATE `src-tauri/src/api/error_classify.rs`, `TransportStrip.tsx`,
`RunActivityLine.tsx`, `BannerStack.tsx` (harmonised roots §6); MODIFY
`events.rs`, `proxy.rs`, `api/mod.rs`, `src/runtime/{events,retry,diagnostics,request}.ts`.
- F14-T1 (14a) `ApiEvent::Error` gains additive `code`+`phase`+`status?`+`retryAfterMs?` classified Rust-side (`error_classify.rs`); user text formatted TS-side from `code`; message capped 2 KiB. Command shapes unchanged. **`willRetry` is TS-side only** (E2 table verdict on `TransportError`, X-04); ring records keyed by `logicalId`+`attemptId` so "recovered" joins attempts.
- F14-T2 (14a) Retry decision table (pure data): never past first byte/chunk (**`seenChunk` gate owned here** in `request.ts`, G-07/X-11), pre-status only, honour `Retry-After` (adopted cap + ring byte cap are errors-spec constants, sibling-owned numbers); full retry apparatus gated (RP-G10) before any expansion. Existing `src/runtime/retry.ts` GraphQL-only cold-start behaviour preserved as one table row.
- F14-T3 (14a) Diagnostics ring actually subscribed (today `subscribeTransportErrors` exists unused); single-notify per logical request; no secrets/cookies/secret-URLs in any log.
- F14-T4 (14b, after F11) Scoped banner rendering — errors owns the `Banner` type + single `BannerStack.tsx` renderer (X-13; store holds slices, shell mounts); trace transport strip consumes ring (F11 surface); RunActivityLine states. Presentation states are built in owning folders' named files (M-09) — this folder owns the state definitions + fixtures.

### 3.15 Folder 15a — keyboard seam (**between Folders 3 and 5** — S-02) / 15b completion (after Folder 6)
15a depends on: F3a, F5 slots (fixture panes suffice). 15b depends on:
F6 real surfaces. Conversation/files/shell acceptance citing keys
(C-15/C-16/F-02/S-08) is re-checked at the 15b integration gate, not
claimed at their own folder ends.
- F15-T1 (15a) Single binding table in `menuItems.ts` (context + stable action ids; **⌘/Ctrl+1…6 binding adopted**, F6 walk unmodified-key alternative — V-03) driving keys/hints/menus; K2 surface stack **owned here** (`keymap.ts` + `SurfaceStack.tsx`, order `composer < mention/search < approval < recovered/plan-approval`, X-05), K9 focus-after-disappearance rule.
- F15-T2 (15b) Approval keys against the real DecisionCard (digits select, never confirm), global chords incl. `CommandPalette.tsx` (M-03, sibling-owned file when adopted), composer keys, generated cheatsheet, K8 deferral note. `InspectorTabs.tsx` is shell-created (F5); keyboard owns only its roving-tabindex behaviour via props/table (X-06).

### 3.16 Folder 16a — practices seam (Phase 0, §3.0) / Folder 16b — `practices-docs/` completion (LAST; records what was built)
Depends on: all above (16b); 16a landed in Phase 0.
- F16-T1 `AGENTS.md` created wholesale (~120–180 lines; layout map, check tiers, evidence definitions; one home per fact — CREATE per practices manifest, M-08). `SECURITY.md` new (sandbox occupancy per OS honestly, incl. B-MAC/B-WIN/B-SIGN; interim local-only route until a human-supplied reporting route exists — Folder 16b stays implemented-unverified for P2 until then). `CLAUDE.md` pointer-or-absent.
- F16-T2 Decision notes completed here (home itself is 16a): crate gates (×3), code-checks gate, runtime/agent-client rejection, enforcement, Windows runner, D-LOCAL (`2026-12-06-local-profile-decision.md` — one name everywhere, M-08), backend Plan/modality request, ApiEvent contract (seeded 16a), keyboard deferrals (seeded 16a). Mandatory Alternatives sections. **Chat-ui drift guard (G-26):** `npm run ui:sync` drift check fails the build on snapshot divergence.
- F16-T3 Size ratchet extended to `src/runtime/**` + `src/host/**` + `src-tauri/src/api/**` + `src/code-mode/**` (mechanism seeded 16a; each folder extends the walk in its own PR — P6 sequencing honest); baselines dated, shrink-only. CI dependency lane (`deny.toml` + workflow): **trigger = ~10 direct deps, already exceeded — evaluated at F1 exit** (RP-K7/G-27); free-tier verification is a separate recorded condition (tool named + licence + evidence date in the P3 note, V-11), not a replacement trigger.
- F16-T4 Prompt/tool-schema **sidecars pinned** (`src-tauri/tests/fixtures/code-tools/pins/{system-prompt,tool-schemas}.expected.*`, practices P11; updated only by reviewed refresh diffs; a change fails only its owning pin — T-04); replay-harness records (harness created F0-T6/F1, extended F11; practices-docs summarises, does not own the harness — M-05) with per-OS evidence columns. Single-home audit scope = `AGENTS.md` + `README.md` only (V-08).

## 4. Traceability — every research file → folder(s) or verdict

Folders: F1 rust-platform · F2 bridge · F3 state · F4 session · F5 shell ·
F6 conversation · F7 files · F8 review · F9 search · F10 tasks ·
F11 verification · F12 artifacts · F13 multimodal · F14 errors-observability ·
F15 keyboard-focus · F16 practices-docs · P0 Phase 0. Paths shortened:
`ref/`=`docs/reference-agent-map/`, `second/`=`docs/second-agent-map/`,
`eng/`=`docs/engineering-deep-map/`, `multi/`=`docs/multimodal-masscode-map/`.
Indexes (`*/README.md` ×4) are navigation for these rows, not corpus rows.

| # | Research file | Transferable items (short) | Implements in | Type / verdict |
|---|---|---|---|---|
| 1 | ref/00-web-research.md | Tavily leads | — | **[REJECTED as source]** evidence input only; claims re-verified/quarantined in their maps |
| 2 | ref/01-agent-loop | Single-flight, step-boundary steering, cancel waits, compaction boundaries | F4-T5, F1 RP-G* | [FRESH]; settle marker [PIN] |
| 3 | ref/02-session-turn-model | Waiters by callId, derived history, delivery phase | F4-T1/T2/T6, F3 | [FRESH]; keys/commands [PIN] |
| 4 | ref/03-tool-execution | prepare/dispatch/finalize stages, output contract, fail-closed classifier | F1 tickets (RP-H/F), F4-T5/T6, F6-T2 | [FRESH]; commands/journal [PIN] |
| 5 | ref/04-approvals-permissions | Sole grant boundary, capability≠consent, recovery re-asks | F1 RP-H*, F6-T4 | [FRESH]; ticket flow [PIN]; audit pair [DEFERRED] RP-H8 |
| 6 | ref/05-context-management | Single budgetStatus, prune-before-summarize, producer stamps | F4-T2/T3, F1 RP-G12 | [FRESH]; test-pinned caps [PIN] |
| 7 | ref/06-diff-review-undo | Net diff from journalled before/after, presentation only | F8-T1/T2, F12-T2 | [FRESH]; journal [PIN] |
| 8 | ref/07-persistence-recovery | Not-started vs outcome-unknown, committed-prefix honesty | F4-T2/T6, F1 RP-C* (fresh code-review) | [PRINCIPLE: state unknown outcomes]; keys/format [PIN] |
| 9 | ref/08-background-work-jobs | Job owner/id/drain rules, completion notices | F4 S2-9…S2-11 (notices drained before `queuedPrompt`, wake budget 3 reset only on user input; bounded drain-before-close, timeout never kills; kill returns `requested`/`already-finished`, stopped claimed only at settlement), F10 indicators | [FRESH] client behaviours firm now; job records inside the run + true registry **[DEFERRED]** (RP-G7 constraint now; tasks T-10) (T-01) |
| 10 | ref/09-terminal-exec | Owner-scoped PTY ids, never model-callable user terminal, hidden lifecycle | F11-T1, F1 RP-F9/I9 | [FRESH]; security rule from principle |
| 11 | ref/10-search-navigation-lsp | Collection vs retention, omitted count, proposed flag | F9, F1 RP-S/F7 | [FRESH]; command names [PIN] |
| 12 | ref/11-subagents-delegation | Capability preflight, reserve-before-create, result contracts | F10 (future; tasks T-13 deferred six bullets) | **[DEFERRED]** with scheduler + backend child-session metadata + workspace-sharing decision: preflight at `code_begin_run`; reserve-before-create with rollback + durable parent link; result-only return (diagnostic ≤4096 B, stop reason); one queue `QueueOnly`/`TriggerTurn`; depth as durable monotone floor; versioned descriptor snapshot (T-02) |
| 13 | ref/12-planning-goals-todos | Plan≠todo≠goal; enforcement out of prompt | F4-T8, F12-T3, F10-T3 | [FRESH]; real Plan **[BLOCKED B-PLAN]** |
| 14 | ref/13-extensions-mcp-skills-hooks | Refresh-on-touch, omission-before-truncation | F4-T8/P8-3a surfacing, F1 RP-G13 producer inversion + RP-G14 framing | [FRESH] refresh + producer tasks now; skills (registry/provider/consumer split, policy-as-data, retire-loudly), MCP (Rust-side, default-off, generation-or-none), hooks (internal typed checkpoints only; project `hooks.json` never executed) each **[DEFERRED]** — unblock: a real consumer exists; no folder owns them today, none built speculatively (T-03) |
| 15 | ref/14-streaming-events-protocol | Reserve-before-await, status-gates-body, never-retry-past-first-byte | F2, F14-T1/T2, F4-T4 | [FRESH]; platform event shapes [PIN additive] |
| 16 | ref/15-ui-shell-interaction | Concession solver, mounted identity, precedence-as-data | F5-T2, F15, F3 | [FRESH]; layout key [PIN] |
| 17 | ref/16-verification-evals | Check-evidence schema, replayable evidence, honesty columns | F11-T4/T5, F12-T3, F16 | [FRESH] |
| 18 | ref/17-security-sandbox | Preset table, key-scoped Always, checkedTarget, enforcement-not-bool, prefix catalog | F1 RP-H1/H3, RP-I1/I8, RP-J2 | [FRESH]; fence semantics [PIN] |
| 19 | ref/18-host-integration | Composition root, initialized latch, `"main"` gate, cookies Rust-only, bounded queues, coalesced shutdown | F1 RP-F2…F6 (verify platform seams), F5, F2 | Gate/cookies **[PIN]** (existing platform); latch [FRESH] |
| 20 | second/p1-claude-code | Single-flight visibility, resume≠rerun, queue take-back, scoped don't-ask-again | F4, F6, F10 | [FRESH]; subagents [DEFERRED] row 12 |
| 21 | second/p2-cursor | Dispatcher-enforced modes, durable plan MD, two-channel steering, context breakdown | F4, F6, F12 | [FRESH]; cloud/parallel agents + server embeddings **[REJECTED]** |
| 22 | second/p3-windsurf-devin | Tool-gated modes, external plan artifact, editable queue, worktree-at-creation | F6, F12, F8-T4 | [FRESH]; ACP mesh/marketplace **[REJECTED]** |
| 23 | second/p4-gemini-cli | Restore re-proposes (never reapplies), upward-only grants, hierarchical memory legibility | F8, F6, F7-T4, F1 RP-H3 | [FRESH] |
| 24 | second/p5-cline-vscode | Plan/Act tool gate, 3-axis restore, per-category auto-approve (deny wins), living checklist | F6, F8, F12, F10-T3 | [FRESH]; Focus Chain deprecated form **[REJECTED]** |
| 25 | second/p6-zed-acp | Thread-kind gating, capability negotiation, availability≠approval≠sandbox, tool-card schema | F6 (via F2 types), F1 RP-H1 | [FRESH] schema; ACP protocol **[DEFERRED]** |
| 26 | second/u1-composer-input | Four-outcome submit plane, IME/paste, busy seat swap | F6-T3, F4-T5 | [FRESH] |
| 27 | second/u2-toolcall-rendering | Collapsed/grouped rows, six states, live caps | F6-T1/T2 | [FRESH] |
| 28 | second/u3-text-rendering | Tail-commit, reader-attributed scroll, effort≠visibility | F6-T5 | [FRESH] Code-local; chat-ui renderer **[BLOCKED B-UI]**; reasoning field backend-gated |
| 29 | second/u4-todo-plan-ui | Agent-owned checklists, no %, plan review loop | F12-T3, F10-T3 | [FRESH]; real todo tool **[BLOCKED B-PLAN]** |
| 30 | second/u5-conversation-steering | Freeze partial on stop, approval at call site, step-boundary steers | F6-T4/T5/T6, F4 | [FRESH] |
| 31 | second/u6-inspector-panels | Concession solver, percent persistence, proposal-vs-git separation | F5-T2, F3-T2, F8-T2 | [FRESH]; layout key [PIN] |
| 32 | second/u7-keyboard-focus | Approval keys, focus restoration, Esc ladder, ⌘P/palette gaps | F15, F5 | [FRESH] |
| 33 | second/u8-background-indicators | Precedence, derived status+elapsed, honest stale language | F10-T1/T2, F6 | [FRESH] |
| 34 | second/u9-states-onboarding | Scoped banner stacks, inert/blocked/ready composer, why+one-action empties | F14-T4, F5-T4, F6 | [FRESH] |
| 35 | second/u10-model-profile-switching | Composer-adjacent switchers, frozen-per-run mode, explicit reasons | F6, F4-T7, F5-T3 | [FRESH]; local profile surfaces **[BLOCKED D-LOCAL]** until chosen |
| 36 | second/d1-config-providers-deep | Origin-stamped catalog, effective-window 3 numbers, tools-unknown | F1 RP-A9 (origin loudness + `{origin,source}`/`accountHash` exposure), F2 B-C13, F4 D1-1/D1-5/D1-7, F1 RP-E8 (cond.) | [FRESH]; internal dependency RP-A9 (not external blocker, BL-02); backend fields **[BLOCKED B-CAT]** partial (T-06) |
| 37 | second/d2-errors-observability-deep | Coded/phased errors, split retry budgets, wired diagnostics | F14 | [FRESH]; command shapes [PIN] |
| 38 | second/d3-testing-infrastructure-deep | Smallest replay harness, scripted fixtures, no live models | F11-T5, F1 RP-M*, F16 | [FRESH] |
| 39 | eng/01-folder-structure | Root workspace lift (done in platform Cargo.toml; complete it F1 RP-A1), protocol home, tests homes | F1 RP-A*; hook split → F4 | [FRESH]; `apps/`/Bazel/Turbo/per-feature packages **[REJECTED]** |
| 40 | eng/02-rust-crates-dependencies | Promote/occasion/never table | F1 RP-K* | [FRESH]; `syntect`/`rayon`/`jsonschema`/direct `walkdir` **[REJECTED]** |
| 41 | eng/03-cross-platform | Enforcement P1, Seatbelt P2, Windows P3, signing, CI matrix, PTY | F1 RP-I* | [FRESH]; verification **[BLOCKED B-MAC/B-WIN/B-SIGN]** |
| 42 | eng/04-agent-loop-deep | Rules 1–10 | F1 RP-G1…G10, F4-T5 | [FRESH]; caps/strings [PIN] |
| 43 | eng/05-code-search-deep | Proposed source decision, retention split, cancel, literal semantics | F9, F1 RP-S/F7 | [FRESH] |
| 44 | eng/06-context-windows-models | Smallest-route rule, usable-token semantics, 148K outer bound phases | F4-T3/T7, F2 | [FRESH]; per-model windows **[BLOCKED B-CAT]**; vendor window figures = evidence, not constants |
| 45 | eng/07-model-selection-places | One resolver, retained catalog fields, enriched picker | F4-T7, F6 | [FRESH] |
| 46 | eng/08-system-prompts-deep | Versioned transcript-tail guidance, refresh-on-touch, prefix stability | F4-T8/T3 | [FRESH]; account system prompt **[BLOCKED B-PLAN]** |
| 47 | eng/09-parallel-file-editing | Parallel reads (gated), CAS-gated write concurrency, worktree agents later | F1 RP-H7 (deferred; overlay reads serialise on journal lock Phase 1 — accepted, RP-F7/T-08), F8, review R-17 bundle preflight-all **[DEFERRED]** | Reads only when scheduled by session-spec amendment; parallel writes/agents **[DEFERRED]** |
| 48 | eng/10-efficiency-memory | Budget sub-caps, prefix freeze, per-result caps, Ollama window fallback | F4 §D3 (anchor ≤7% / checkpoint ≤18% sub-caps, 16 KiB model-facing cap, C6-7 ledger), F1 RP-E8 (cond.; fallback **2048**), RP-C2 (journal eviction **[REJECTED]** v1) | [FRESH]; RSS target **[DEFERRED]** (trigger: first RSS complaint or measured idle baseline, owned by verification); grep-vs-LSP 188k/33k claim **quarantined** — no task (T-09) |
| 49 | eng/11-terminals-deep | Hardened user PTY, shell profiles, bounded agent one-shots | F11-T1, F1 RP-F9/I9 | [FRESH]; agent persistent PTY **[DEFERRED]** until need proven |
| 50 | eng/12a-browser-preview-link | Pull console, honest overflow, size cross-check — inside T0/T1-lite | F11-T2, F1 RP-F8 | [FRESH]; three-rights boundary [PIN] (origin lock/no-IPC) |
| 51 | eng/12b-browser-control-tiers | Stay T0/T1-lite; T3 rejected; no CDP parity on this platform | F11, F1 RP-F8 | T0/T1-lite [FRESH]; T2 actuation **blocked behind the enumerated 7-prerequisite gate** (verification V-12, BL-05 listing branch); T3 **[REJECTED]**; no CDP parity |
| 52 | eng/13-cursor-powerful-features | Local-first search, Rules-not-Memories, confidence-gated suggestions | F9 (index **[DEFERRED]** — native crate now), F16 (Rules), F7 suggestions **[DEFERRED]** | [FRESH] rules; Tab model **[DEFERRED]** |
| 53 | eng/14-windsurf-powerful-features | Retrieval pointers-not-summaries, priced always-on context, reversible checkpoints | F9, F4, F8 | [FRESH]; vendor tok/s claims quarantined — no task |
| 54 | eng/15-best-practices-large-agent | AGENTS.md growth, decision notes, replay harness, prompt pins, SECURITY.md | F16 | [FRESH] |
| 55 | eng/16-crate-split-plan-ours | C1–C5/T1–T4 gates, step order, rejections | F1 WS-B…E (rust spec §0/§3) | [FRESH] crates written from spec; "no crates now" timing superseded by README Rust-first order (§0 rec. 1) |
| 56 | multi/01-input-text-only | Per-route fail-closed modality, re-gate at send, derived-text provenance, never silent strip | F13-T1/T2/T4, F4 modality resolver | [FRESH]; catalog supply **[BLOCKED B-CAT]** |
| 57 | multi/02-input-images-vision | One internal representation, sniff→strip→resize, token budget pre-send | F13-T2/T3, F2 wire-image | [FRESH]; exact formulas **[BLOCKED B-CAT]** |
| 58 | multi/03-input-pdf-documents | Hybrid routing, page citations, never whole-PDF-by-default, PyMuPDF-AGPL no | F13-T4, F7 (pdf.js viewer stays client-side) | [FRESH]; `read_pdf` endpoint **[BLOCKED — backend proposal]** |
| 59 | multi/04-input-other-files | Extraction manifest, preview=model payload, transcript-first media, never dump sheets | F13-T4, F12-T4 | [FRESH]; endpoints **[BLOCKED B-CAT/backend]** |
| 60 | multi/05-agent-output-files-media | Typed media home first, collapsed text/expanded card, website-first library | F12-T4, F6 | [FRESH] Code-local; chat-ui library **[BLOCKED B-UI]** |
| 61 | multi/06-file-attach-ux | Real progress or none, batch summary region, clipboardFiles seam, paste-while-busy | F13-T3 byte-door intake (M-04), F12 path-door drops **[BLOCKED — seam experiment]** (files F-12: prove/refute `webkitGetAsEntry()` path capture), F1 RP-I10 (clipboard off-Linux), F6, F2 | [FRESH] byte doors; path doors blocked on seam experiment; chat-ui attach **[BLOCKED B-UI]** (BL-06) |
| 62 | multi/07-model-modality-capabilities | Tri-state modality schema, per-modality limits nullable-never-invented | F13, F2-T2, F16 (backend request note) | [FRESH] client schema; backend supply **[BLOCKED B-CAT]** |
| 63 | multi/x1-bun-zig-to-rust-port | Oracle first, trial-then-shard, honest budgets | §3 process rules (adopted/rejected list), F0-T6 oracle slice, F16 | [FRESH] process as enumerated in §3; parser fuzzing **[DEFERRED]** until owned parsers land; Bun scale **[REJECTED]** (T-13) |
| 64 | multi/x2-large-rewrites-cases | Strangler over flag-day, secure oracle, keep surface callable | §3 method, F16 | [FRESH] process |
| 65 | multi/x3-mass-coding-big-companies | Protect oracle, chunk to reviewable size, exploration delegated/mutation central, measurement ladder | F16, F10-T4 (deferred delegation), F1 RP-M* | [FRESH] process |
| 66 | multi/x4-parallel-agents-pr-factories | Worktree-per-slice, run registry later, serial integration, no client merge queue | F8-T4 (worktrees list/switch), tasks T-14 **[DEFERRED with scheduler]** (F1 bounded run registry + worktree-per-run; F2 checkpoint-commit/PR-body; F3 serial apply-worktree; cleanup refuse-bound/dirty + cap) | [FRESH] process; client merge queue **[REJECTED]**; parallel write-agents **[DEFERRED]** until scheduler + backend metadata (T-14) |
| 67 | multi/x5-rewrite-playbook-ours | Strangler behind frozen seams, characterisation first, P6 crates, P7 deletion, chat-ui not rewritten | This PLAN (all folders), F16 | [FRESH]; seams [PIN] |
| 68 | docs/file-size-guidelines/map.md | Budgets, ratchet-first, clippy thresholds | All folders (§6), F1 RP-L*, F16-T3 | [FRESH] enforcement; new files enter unbaselined |
| 69 | docs/rust-status-audit.md | Every NOT-DONE row (incl. test gaps, enforcement, canonicalisation, clipboard, PTY hardening) | F1 RP-I/J/L/M (§ rust spec traceability) | [FRESH] fixes written from spec; DONE-row *behaviours* re-proven by fresh tests, pins [PIN] |
| 70 | docs/code-rewrite-p0.md | Frozen contract list, P0 exit, phase gates | Phase 0, §1 pins (all folders) | [PIN] source document; visual baseline **[BLOCKED B0]** (no surface exists) |
| 71 | docs/delegation-playbook.md | Coordinator/worker/verifier roles, ~600-line slice cap, serial merge, combined-tree gate | §3 method, F16-T1 | [FRESH] process |
| 72 | docs/code-agent-redesign.md | Three-region IA, artifacts-over-noise, P1–P7 phases, backend Plan dependency | F5/F6/F12/F10/F11/F7/F8 per §3 | [FRESH]; backend Plan **[BLOCKED B-PLAN]**; Mission Control **[DEFERRED]** post-P5; "extract crates" §5 executed as fresh-write-then-gate (§0) |
| 73 | docs/implementation/research-gaps.md | (a) Ollama-only local profile, accumulation, loopback/no-pull; (b) `willRetry`/`sandbox` codes, capability-gated fields, C-OBJECT/`dyn` seam rules; (c) Tauri capability audit (explicit list, per-window files, itemised permissions, `remote` absent); (d) fixture redaction gate (provenance manifest, OWASP exclusion, synthetic secrets, scanner + planted-secret proof, ruleset stamps) | (a) F1 RP-E8, F2 B-C11/B-E1, F4 LP/D7 (letters §2); (b) F1 RP-A10/RP-A2, F2 B-E1, F14a E1/E2; (c) F1 RP-A11; (d) verification V-23…V-27 (primary, sibling-owned) + F1 RP-A12/F4 GOV-3 twins, F0-T6 fixtures gated | [FRESH] tasks landed in owned specs 2026-12-06 revision; (d) scanner workflow files counted non-code in §6 (T-15/T-16) |

Untraced: **0 of 73**. Indexes (`ref/README`, `second/README`, `eng/README`,
`multi/README`, `docs/implementation/README.md`) are navigation/governance,
not corpus rows.

## 5. Per-folder "done looks like"

- **F1 rust-platform:** Workspace completed (RP-A1); one Rust DTO home
  (`code-core` leaf DTOs + host `protocol.rs`) mirrored by F2; `code-core`,
  fresh `code-search`, `code-review`, `code-vcs` each created fresh with gate
  report + headless tests (or deferred by recorded gate verdict);
  `code-checks` likewise conditional; runtime/agent-client closures recorded
  with pure-core rationale; local crate+adapter exist **only** under D-LOCAL A.
  Loop rules, key-scoped Always, enforcement payload, canonical resolve +
  checkedTarget, Seatbelt code (B-MAC unverified), Windows fence, PTY
  hardening, clippy at 0 warnings, test gaps closed on Linux with per-OS
  status stated. Code pins registered fresh decision-parameterised (31
  without local — 34 iff D-LOCAL=A; if B the freeze is amended and the count
  is 31 thereafter; if C the three `code_local_*` pins are carried as
  unregistered conditional pins and "complete" means recorded absence,
  BL-08) + 5 terminal pins; no pin value changed. Tauri capability ACL
  (`main.json` + explicit list, `remote` absent) landed (RP-A11); F0-T6
  oracle scenarios green.
- **F2 bridge:** Every §1 command (+ preview) reachable through one typed
  wrapper; types mirror Rust exactly incl. enforcement, omitted/proposed,
  preview report, multimodal optionals; drift fails compile/test; local
  wrappers present iff D-LOCAL A.
- **F3 state:** One store owns layout + task-adjacent UI state at the frozen
  `{width, inspector, tasks}` shape; selectors never serve profile A's
  layout/selection under profile B (state A-02 fixture, V-09); readiness
  latch actions named, session bootstrap the only setter; banner slices of
  errors' `Banner` type held, renderer owned by F14b.
- **F4 session:** Tasks persist/recover under PIN keys with validation and
  synthetic settlement; budgetStatus decides before window-building; account
  transport reserves ids, never retries past first byte; run loop names every
  stop reason ( §D2a literals), steering at step boundaries only, approvals
  re-ask on recovery; the resolver returns `{effectiveId, source,
  savedUnavailable}` and shows its notice on replacement (session A-07
  tables, V-09); instructions refresh applies at the next round boundary
  only, framed-delta fallback when the backend ignores replacement (P8-2).
- **F5 shell:** Three regions resizable/collapsible, persisted per profile;
  inspector concedes by solver, never cliff-hides; switchers by the composer,
  mode frozen per run; tokens light+dark; account/error surfaces name cause +
  alternative; composition root thin/coordinator-owned.
- **F6 conversation:** Grouped steps; collapsed honest tool rows with caps;
  composer outcomes legible/editable; approvals at call site with valid
  choices + free-text decline; stop freezes partial as interrupted turn;
  scroll follows the reader within the documented 48 px threshold; beyond
  it the view stays put with jump-to-latest (V-05/V-09).
- **F7 files:** Tree/quick-open/editor survive pane switches; staging guards
  unsaved work; highlighting JS-side; instruction files show loaded counts.
- **F8 review:** Net hunks from journalled before/after (bounded render,
  complete underneath); proposal-vs-git labelled apart; conflicts honest;
  apply/undo are the frozen commands; worktrees list+switch only (creation
  blocked on R-10), cleanup = refuse-while-bound/dirty + per-repo cap; PR
  handoff pins branch+commit.
- **F9 search:** Total/omitted/limited stated honestly; proposed searched only
  with a real overlay; cancel works, stale results cannot land; literal
  semantics printed in UI; no index server without a recorded decision.
- **F10 tasks:** Rail rows derive status+elapsed in one pure place, action-
  required precedence, no "hung"; pending inbox aggregates decisions; todo
  strip owned by F12 (inert without a snapshot); no fake parallel surface.
- **F11 verification:** Owner-scoped terminals re-fit live, never model-
  driveable; preview origin-locked T0/T1-lite with honest overflow; checks
  land in the single `EvidenceRefs` model; replay harness (created F0-T6)
  extended keyless with hand-authored oracles behind the redaction gate.
- **F12 artifacts:** Registry renders diff/plan/check/browser/PR cards from
  typed refs; collapsed = one line; plan loops client-side under B-PLAN;
  media cards only from typed media refs.
- **F13 multimodal:** Gated attach at every door (unknown = constrained,
  never stripped), re-gate at send, pre-send token estimates with basis,
  provenance-labelled derived text beside originals, real-or-indeterminate
  progress with one batch-summary live region, spoken busy refusal;
  backend pipelines requested in writing, not faked. (Done definition:
  sibling spec acceptance V1–V2/B1–B7.)
- **F14 errors-observability:** 14a — coded/phased transport errors (single
  E1 union, `willRetry` TS-side); retry table never crosses first-byte/
  cancel (owned `seenChunk` gate); diagnostics subscriber actually wired.
  14b — `BannerStack` single renderer, scoped banners, no secrets in logs.
- **F15 keyboard-focus:** 15a seam (binding table, surface stack, focus
  rule) before consumers; 15b completion against real surfaces. One
  binding table drives keys/hints/menus; focus returns to openers;
  top-surface-only keys; roving patterns preserved; every u7 gap closed or
  recorded deferred; manual keyboard pass recorded — "not visually
  verified" keeps the folder implemented-unverified, never satisfies the
  criterion (V-03, sibling spec).
- **F16 practices-docs:** 16a seam landed in Phase 0; 16b — `AGENTS.md`
  one-page map (CREATE wholesale); `SECURITY.md` honest per-OS sandbox
  occupancy; decision notes with alternatives for every hard call; ratchet
  extended + shrink-only (+ `ui:sync` drift guard); prompt pins by reviewed
  refresh only.

## 6. File manifest roll-up (every file to CREATE, grouped by folder)

**Rebuilt 2026-12-06 revision (M-01):** paths/names/counts below are
transcribed from each folder spec's manifest section as read that day
(root harmonised to `src/code-mode/` per §0 rec. 4 — the retired
`src/code-next/` root appears in this PLAN only in historical mentions,
§0/§8/§9). Where a §3 bullet names a file by role only, the folder spec's
path governs. Any path in this table that does not appear in its folder
spec's manifest is a PLAN defect to fix here, not a licence to create it.
Sibling revision landed during this pass: frontend manifests were
recounted **after** the sibling agent's fixes (conversation +2 files,
artifacts +2, keyboard palette swap, practices P11/P12 + grouped gate
notes), so §6 reflects the post-sibling manifests. Residual sibling-owned
items are noted per row (`MediaArtifact.tsx` still absent; shell
`StatusStack.tsx` retained).

Classes: **CREATE** = new path written fresh in an empty location ·
**MODIFY** = existing surviving-platform file (§0 list) changed fresh for a
spec task · **COND** = conditional create (gate/decision) ·
**TEST-PATTERN** = one `*.test.ts` beside each module in that folder
(counted as 1 enumerated entry per folder **only where the folder spec
lists it** — bridge/state/session; actual files = per-module on landing,
reported in each folder-end report, M-12). Budgets (§1): pure `.ts` ≤300 ·
`.tsx` ≤250 · hook ≤300/body ≤200 · bridge ≤400 · types ≤400 · CSS/feature
≤400 · Rust ≤300 (watch 450); a spec number above target is a watch-zone
allowance needing a dated baseline (M-11). Shared files have exactly one
owner folder; later folders' edits are tasks against the owner's file
(counted once). **Single-derivation rule (X-17):** hunk computation lives
in review (`HunkDiff.tsx`) exported for artifacts — artifacts derives
refs/kinds, never hunks; evidence has one model (`EvidenceRefs`); the file
classifier sits inside it.

| Folder | CREATE (paths) | n enumerated firm | COND / MODIFY |
|---|---|---|---|
| F1 rust-platform | `crates/code-core/{Cargo.toml,src/lib.rs,src/paths.rs,src/dto.rs,src/excluded.rs,src/policy.rs}` (6) · `crates/code-search/{Cargo.toml,src/lib.rs,src/search.rs,src/filter.rs}` (4) · `crates/code-review/{Cargo.toml,src/lib.rs,src/journal.rs,src/changes.rs,src/proposal.rs}` (5) · `crates/code-vcs/{Cargo.toml,src/lib.rs,src/git.rs,src/github.rs,src/pull_request.rs,src/worktrees.rs}` (6) · `src-tauri/src/code/{mod.rs,protocol.rs,state.rs,projects.rs,files.rs,context.rs,search.rs}` (7) · `src-tauri/src/code/execution/{mod.rs,tools.rs,permissions.rs}` (3) · `src-tauri/src/code/git/{mod.rs,summary.rs,worktrees.rs,pull_request.rs}` (4) · `src-tauri/src/code/checks/{mod.rs,sandbox.rs,snapshot.rs,programs.rs,output.rs,denial.rs,seatbelt.rs}` (7) · `src-tauri/src/terminal/{mod.rs,process.rs,session.rs}` (3) · `src-tauri/src/preview/{mod.rs,webview.rs,inspect.js}` (3) · `src-tauri/tests/{contract.rs,paths_journal.rs,code_tools_replay.rs}` (3) · `crates/code-core/tests/paths.rs`, `crates/code-search/tests/search.rs`, `crates/code-review/tests/journal_replay.rs`, `crates/code-vcs/tests/git_parsing.rs` (4) · `src-tauri/capabilities/main.json` (1) | **56** | COND 14: `crates/code-checks/{Cargo.toml,src/lib.rs,src/sandbox.rs,src/snapshot.rs,src/catalog.rs,src/programs.rs,src/output.rs}` (7, RP-E1 gate; orphan `src/mod.rs` removed G-31) · `src-tauri/src/code/checks/windows_acl.rs` (1, RP-I7) · local fresh (6, D-LOCAL A): `crates/local-model/{Cargo.toml,src/lib.rs,src/ollama.rs,src/transport.rs,src/definitions.rs}` + `src-tauri/src/code/local_model.rs`. MODIFY 6: `Cargo.toml`, `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `src-tauri/src/clipboard.rs`, `src-tauri/tauri.conf.json`, `src-tauri/src/api/state.rs`. DELETE 1: `src-tauri/capabilities/default.json` |
| F2 bridge | `src/code-mode/bridge/{index.ts,ports/{projects,proposals,versioning,runs,preview,terminal}.ts,shapes/{session,catalog,media,project,proposal,versioning,run,preview}.ts,approval.ts,faults.ts}` (17 files) + `*.test.ts` pattern (1 enumerated) | **18** | COND 1: `ports/localRuntime.ts` (D-LOCAL A only) |
| F3 state | `src/code-mode/store/{index.ts,preferences.ts,preferenceAdapter.ts,selection.ts,readiness.ts,summaries.ts,provider.tsx,useStore.ts}` (8) + test pattern (1) | **9** | — |
| F4 session | `src/code-mode/session/{record/{schema,repair}.ts,store/{indexedAdapter,coalescingWriter}.ts,window/{measure,prune,checkpoint,synthesize,project,limits}.ts,catalog/{accountCatalog,localCatalog,resolveModel,modalityGate}.ts,loop/{guidance,accountTurn,toolCalls,rounds,send,useTaskSession}.ts}` (20) + test pattern (1) | **21** | COND 1: `loop/localTurn.ts` (D-LOCAL A producer; `catalog/localCatalog.ts` consumer is firm) |
| F5 shell | `src/code-mode/shell/{CodeModeRoot.tsx,WorkspaceFrame.tsx,RegionLayout.ts,SurfaceHost.tsx,RegionDivider.tsx,ProfileSwitch.tsx,StatusStack.tsx,theme-tokens.css,workspace-frame.css}` (9; `StatusStack.tsx` retained in shell manifest as the slot rendering errors' stack — X-13 single-renderer tension noted in §9) | **9** | — |
| F6 conversation | `src/code-mode/conversation/{Timeline.tsx,StepGroup.tsx,ToolRow.tsx,ProseStream.tsx,ComposeBox.tsx,SubmitPlanner.ts,PendingTray.tsx,DecisionCard.tsx,MentionPicker.tsx,MentionToken.ts,PasteIntake.ts,MessageActions.tsx,ModeModelControls.tsx,ContextUsage.tsx,HistorySearch.tsx,ConversationScroll.ts,conversation.css}` (17, incl. sibling-added `ContextUsage.tsx`/`HistorySearch.tsx`) | **17** | COND 2: `ReasoningRow.tsx` (backend reasoning field, C-30), `SlashMenu.tsx` (registered commands, C-31) |
| F7 files | `src/code-mode/files/{ProjectTree.tsx,QuickOpen.tsx,OpenTabs.tsx,DocumentView.tsx,DocumentEditor.tsx,InstructionFiles.tsx,QuickOpenModel.ts,files.css}` (8) | **8** | — (search pane owned by F9) |
| F8 review | `src/code-mode/review/{ProposalReview.tsx,HunkDiff.tsx,GitChanges.tsx,CommitPanel.tsx,WorktreePanel.tsx,PullRequestPanel.tsx,review.css}` (7) | **7** | — |
| F9 search | `src/code-mode/search/{ProjectSearchPanel.tsx,SearchResults.ts,SearchSession.ts,search.css}` (4) | **4** | — |
| F10 tasks | `src/code-mode/tasks/{TaskRail.tsx,TaskRow.tsx,taskStatus.ts,PendingInbox.tsx,tasks.css}` (5) | **5** | — (`TodoStrip.tsx`/`todoSnapshot.ts` belong to F12, X-08) |
| F11 verification | `src/code-mode/verification/{TerminalSurface.tsx,TerminalLifecycle.ts,BrowserPreview.tsx,PreviewReport.tsx,TraceLedger.tsx,EvidenceRefs.ts,verification.css}` (7) | **7** | Replay driver counted under F1 (M-05); `TransportStrip.tsx` counted under F14 |
| F12 artifacts | `src/code-mode/artifacts/{ArtifactRegistry.ts,ArtifactCard.tsx,DiffBundleArtifact.tsx,PlanArtifact.tsx,CheckArtifact.tsx,TodoStrip.tsx,WalkthroughArtifact.tsx,BrowserInspectionArtifact.tsx,PrHandoffArtifact.tsx,artifacts.css}` (10 incl. sibling-added browser/pr-handoff cards; `MediaArtifact.tsx` for A-08 still missing from the spec manifest — M-06 residual, +1 when adopted) | **10** | — |
| F13 multimodal | `src/code-mode/multimodal/{ModalityGate.ts,ClipboardIntake.ts,AttachTray.tsx,TokenEstimate.ts,DerivedText.tsx,multimodal.css}` (6). Decision function owned by F4 `session/catalog/modalityGate.ts` (X-09); this `ModalityGate.ts` is presentation only | **6** | — (backend pipelines blocked, not files) |
| F14 errors-observability (14a/14b) | CREATE 4: `src-tauri/src/api/error_classify.rs`, `src/code-mode/features/verification/TransportStrip.tsx`, `src/code-mode/features/conversation/RunActivityLine.tsx`, `src/code-mode/shell/BannerStack.tsx` (paths verbatim from errors spec manifest as revised by sibling) | **4** | MODIFY 7: `src-tauri/src/api/{events,proxy,mod}.rs`, `src/runtime/{events,retry,diagnostics,request}.ts`. Presentation states (M-09) are built in owning folders' files — not additional creates here |
| F15 keyboard-focus (15a/15b) | CREATE 3: `src/code-mode/shell/{keymap.ts,SurfaceStack.tsx,CommandPalette.tsx}` (sibling revision: `InspectorTabs.tsx` create removed — shell owns the component, keyboard its behaviour per X-06; `CommandPalette.tsx` added per M-03) | **3** | MODIFY 4: `src/host/{menuItems,MenuBar,editActions}.ts`, `src/host/HostApp.tsx` (integration edit, single mount, counted once here) |
| F16 practices-docs (16a/16b) | Docs CREATE (firm) 16: `AGENTS.md` (wholesale create), `SECURITY.md`, `CLAUDE.md`, `docs/decisions/{README.md,_template.md,2026-12-06-api-error-contract.md,2026-12-06-keyboard-deferrals.md,2026-12-06-code-core-gate.md,2026-12-06-code-review-gate.md,2026-12-06-code-vcs-gate.md,2026-12-06-code-checks-gate.md,2026-12-06-runtime-agent-client-rejections.md,2026-12-06-enforcement-reporting.md,2026-12-06-windows-runner-decision.md,2026-12-06-local-profile-decision.md,2026-12-06-backend-plan-modality-request.md}` (practices manifest as-read enumerates 8 of these; the 9 rust gate/rejection notes are named in rust spec RP-B1/C1/D2/E1/E7 — M-08, sibling adds them to its manifest) | **0 code** (16 docs) | MODIFY existing docs/scripts 2: `README.md`, `scripts/check-file-sizes.mjs`. COND 2: `.github/workflows/dependency-lane.yml`, `deny.toml` |
| **Totals** | Enumerated firm CREATE entries: F1 56 + F2 18 + F3 9 + F4 21 + F5 9 + F6 17 + F7 8 + F8 7 + F9 4 + F10 5 + F11 7 + F12 10 + F13 6 + F14 4 + F15 3 = **184 enumerated entries**, of which test-pattern entries = 3 (F2/F3/F4), so firm code *files* at landing = 181 plus per-module test files (bridge 17 modules, state 8, session 20 firm — actual test paths published only in folder-end reports, M-12) · COND code paths **18** (F1 14 + F2 1 + F4 1 + F6 2) | **184 enumerated firm** | MODIFY existing platform code paths **17** (F1 6 + F14 7 + F15 4); MODIFY existing docs/scripts **2** (F16); CREATE docs **16**; COND docs/CI **2** |

Non-code manifest additions (counted **separately** from the 184, M-10):
golden fixture journals `crates/code-review/tests/fixtures/journals/*.json`
(rust RP-A3 home, G-22); Phase-0/F11 replay fixtures
`src-tauri/tests/fixtures/code-tools/**` (F0-T6; per-scenario
`scenario.json`/`snapshot.yml`/`workspace*/**`/`*.expected.json`, enumerated
in the gate report, each with an RP-A12 provenance entry); prompt-pin
sidecars `src-tauri/tests/fixtures/code-tools/pins/{system-prompt,tool-schemas}.expected.*`
(practices P11); CI matrix `.github/workflows/{ci-matrix,dependency-lane}.yml`
+ `deny.toml` (practices P5/RP-I13 — matrix workflow calls the RP-I2/RP-A3
probes per OS); fixture scanner `.gitleaks.toml` + workflow step
(verification V-26, tool named per V-11 fix). None of these is created by a
folder whose spec manifest does not name it.

Frozen-verify, untouched unless a MODIFY task above names them:
`src-tauri/src/cookies/**`, `src-tauri/src/browser.rs`, `src-tauri/src/folders.rs`,
`src-tauri/src/main.rs`, `src-tauri/src/api/{headers,commands}.rs`
(their noted seams — cookie injection, reserve-before-await — are pins,
rust spec RP-F*; `api/state.rs` origin loudness is RP-A9's named MODIFY),
`clippy.toml` (thresholds; lint *enablement* is an F1 Cargo.toml change),
`packages/chat-ui/**` (B-UI), GPUI out of scope.

## 7. Totals

- **Folders:** 16 implementation folders (+ Phase 0 governance, incl. the
  16a practices seam). Folder specs exist for all 16 (verified §8).
  Outstanding README amendment (coordinator, **before Folder 1 code** —
  X-16): add multimodal as Folder 13; renumber the order table to §3
  (14a/14b, 15a/15b, 16a/16b); replace the crate-order paragraph with §0
  rec. 1's reconciled order; replace §Current status with the §8-verified
  state (16 specs exist, implementation not started). Until it lands,
  cross-references by folder *number* are unreliable — cite folder *names*.
- **Tasks (folder-spec checklists are authoritative; PLAN-grain §3 bullets
  are navigation only and are NOT a completion denominator — V-12):**
  rust-platform 115 (RP-A…RP-M incl. RP-A9…A12, RP-F9a, RP-F10, RP-G13/G14);
  bridge 41; state 21; session 103; shell 26; conversation 53; files 22;
  review 22; search 16; tasks 16; verification 23; artifacts 21;
  multimodal 29; errors-observability 18; keyboard-focus 9; practices-docs
  12 → **547 folder-spec tasks** (counts recounted 2026-12-06 after both
  this revision and the sibling frontend revision landed — each folder
  reports done against its own checklist). PLAN-grain
  navigation: Phase 0 F0-T1…F0-T6 (6), F1 gate = the 115 above.
- **Files:** **184 enumerated CREATE entries** (firm, §6 classes; test-
  pattern folders count 1 entry for `*.test.ts`-beside-module — actual
  test files = per-module on landing, reported per folder; no "184 paths"
  claim is made until F2–F4 tests land, M-12) + 18 conditional + 17
  MODIFY-existing code paths (§6 arithmetic shown there). Docs: 16 CREATE
  (F16) + 2 MODIFY + this PLAN & the four revised specs (rewritten in
  place). Non-code fixture/CI/scanner families counted separately (§6).
- **Traceability:** 73/73 corpus files traced (§4 rows 1–73); 0 untraced.
- **Blockers/decisions:** B0, B-PLAN, B-LIVE, B-MAC, B-WIN, B-SIGN, B-CAT,
  B-UI, B-GOOGLE + decision D-LOCAL (§2) — none hidden inside tasks.

## 8. Verification of this plan (paths, counts, commands)

Run 2026-12-06 against the working tree (all results reproduced by the
commands named; recount at Phase 0). **Counting method (M-01/M-12, stated
so the totals are checkable):** §6 counts are transcribed verbatim from
each folder spec's §File manifest as read 2026-12-06 (manifest rows
beginning `` | ` ``), with three adjustments recorded in §6 itself:
test-pattern rows count as 1 enumerated entry (bridge/state/session
only); CONDITIONAL rows are excluded from firm counts; MODIFY rows are
excluded from CREATE counts. Reproduce with:
`grep -c '^| `' docs/implementation/<folder>/spec.md` per folder and the
rust §15 manifest arithmetic. Counts were recounted **after the sibling
frontend revision landed** (same day); residual sibling-owned deltas are
noted per §6 row. The method, not the snapshot number, is the contract —
recount at Phase 0 and at each folder gate.

- Corpus: `docs/reference-agent-map/` 18 `*/map.md` + `second-agent-map/` 19 +
  `engineering-deep-map/` 17 + `multimodal-masscode-map/` 12 = **66 maps**;
  plus `reference-agent-map/00-web-research.md`, `file-size-guidelines/map.md`,
  `rust-status-audit.md`, `code-rewrite-p0.md`, `delegation-playbook.md`,
  `code-agent-redesign.md`, `docs/implementation/research-gaps.md` — all
  exist; **73 traced** (§4 rows 1–73; research-gaps is one file with four
  gap areas (a)–(d), traced as one row 73 — not four rows).
- Absent (creation locations): `src/code-mode/`, `src/code/`,
  `src-tauri/src/code/`, `src-tauri/src/terminal/`, `src-tauri/src/preview/`,
  `crates/code-search/`, `crates/local-model/` — `crates/` is an empty
  directory; `src/code-next/` is likewise absent (deleted/not-created —
  retired root, §0 rec. 4; verify: `ls src/` shows neither `code-mode` nor
  `code-next`). `docs/implementation/multimodal/spec.md` **does** exist
  (6-file manifest; task count per its Status section, §7).
- Present platform (cited §0/§1): `src/host/{HostApp.tsx,MenuBar.tsx,menuItems.ts,editActions.ts}`,
  `src/runtime/{api,request,retry,events,diagnostics,encoding,id,index}.ts`,
  `src-tauri/src/{lib.rs,main.rs,browser.rs,clipboard.rs,folders.rs}`,
  `src-tauri/src/api/{mod,commands,state,headers,events,proxy}.rs`,
  `src-tauri/src/cookies/{mod,model,store,tests}.rs`, `Cargo.toml`,
  `src-tauri/Cargo.toml`, `clippy.toml`, `scripts/check-file-sizes.mjs`,
  `package.json`, `AGENTS.md`, `README.md`, `src-tauri/tauri.conf.json` and
  `src-tauri/capabilities/default.json` (the pre-audit broad `core:default`
  file RP-A11 replaces) — all exist.
- `src-tauri/src/lib.rs` registers exactly 7 platform commands (listed §0
  rec. 3) behind the `"main"` label gate; root `Cargo.toml` is a workspace
  with the single member `src-tauri`; `src-tauri/Cargo.toml` pins
  edition 2024 / rust-version 1.92 / publish=false.
- Folder specs present: `docs/implementation/{rust-platform,bridge,state,session,shell,conversation,files,review,search,tasks,verification,artifacts,multimodal,errors-observability,keyboard-focus,practices-docs}/spec.md` (16).
- Task counts in §7 were recounted from each spec's Status/task list
  2026-12-06 (rust 115 after +RP-A9…A12/F9a/F10/G13/G14; bridge 41 after
  +B-F6/B-S13; state 21 after +ST-20/ST-21; session 103 after
  +S2-9…S2-11/C6-7/M7-10 and four BL-04 splits); shared files counted once
  under their owner (noted in §6). The earlier draft's claim that the old
  §6 (194 paths, `src/code-next/` invented names) was "summed from each
  folder spec" was false and is withdrawn — §6 was rebuilt per the method
  above.

## 9. Audit closure — gap-by-gap (2026-12-06 revision)

Sources: `audits/gaps-rust-bridge-session.md` (G-01…G-75) and
`audits/gaps-plan-crosscutting.md` (T/S/V/M/BL/X findings touching PLAN
structure or owned folders). "Fixed" = normative text now in the named
section of an owned file (`PLAN`, `rust-platform/spec` = RP, `bridge/spec`
= BR, `state/spec` = ST, `session/spec` = SE). Frontend-spec-internal
fixes are sibling-owned; where PLAN could only record the structural half,
the row says so explicitly.

| Gap | Closure | Where |
|---|---|---|
| G-01 root contradiction | Fixed — `src/code-mode/` binding everywhere; retired `src/code-next/` only historical | PLAN §0 rec.4, §3, §6, §8 |
| G-02 bridge manifest | Fixed — PLAN §6 F2 transcribed (ports/shapes split, 17 files); B-F1 34+5 | PLAN §6 F2; BR §File manifest, §Frozen |
| G-03 state manifest | Fixed — 8 files incl. `preferenceAdapter.ts`, `summaries.ts`, `useStore.ts`, `index.ts` restored | PLAN §6 F3; ST §File manifest |
| G-04 session manifest | Fixed — 21 station files; `prune.ts`/`limits.ts` survive harmonisation | PLAN §6 F4; SE §File manifest |
| G-05 D-LOCAL letters | Fixed — one set (A Ollama/B drop/C defer), embedded rejected | PLAN §2; SE §D7.1, LP-1 |
| G-06 firm-vs-conditional local files | Fixed per file: bridge `localRuntime.ts` + session `localTurn.ts` COND; session `localCatalog.ts` firm consumer | PLAN §6 F2/F4; BR §Frozen; SE LP-5, manifest |
| G-07 seenChunk owner | Fixed — owner errors F14a (`request.ts`); F2 exit no longer requires it | PLAN §3.2, §3.14; BR B-S4; SE STR-3 |
| G-08 Tauri capability audit | Fixed — RP-A11 task (grep table, explicit list, per-window files, `remote` absent) | RP RP-A11, §15; PLAN §1, §6 F1 |
| G-09 C-OBJECT/dyn | Fixed — RP-A10 + §5.6 rule 6 (≥2 named factors, error-enum boundary) | RP RP-A10, §5.6 |
| G-10 capability-gated fields | Fixed — stated once in RP-A2, mirrored BR B-F2 | RP RP-A2; BR B-F2 |
| G-11 journal 12 MiB | Fixed — §1 pin + RP-C2 oversize-reject behaviour + fixture | RP §1, RP-C2; PLAN §1 |
| G-12 CALL_LIMIT=320 | Fixed — pin + reset semantics; literals in SE §D2a (adopted where maps quote none) | RP §1, RP-G1/G4; SE §D2a |
| G-13 bwrap argv detail | Fixed — full argv baseline + never-interpolate rule + argv test | RP §8 baseline, RP-I4 |
| G-14 atomic_write perms | Fixed — preserve vs `0o600` private, test each | RP RP-B2 |
| G-15 portable-pty/tauri-build | Fixed — both in RP-K7 keep-list with roles | RP RP-K7 |
| G-16 version rules | Fixed — `similar` 2.x-first test-pinned, chosen version+reason recorded | RP RP-K5 |
| G-17 exclusion reversal | Fixed — explicit reversal record (predicate in code-core, search consumes) | RP §0 |
| G-18 truncation inversion + framing | Fixed — RP-G13/G14 tasks; session P8-3/P8-4 split halves | RP RP-G13/G14; SE P8-3/P8-4 |
| G-19 origin exposure task | Fixed — RP-A9 (`api_origin_info`, refuse-loudly, accountHash) | RP RP-A9; BR B-C13; SE D1-1/D1-5 |
| G-20 bounded queues numeric | Fixed — caps 128 progress / 1024 required + slow-consumer test, aligned BR B-S9 | RP RP-F5; BR B-S9 |
| G-21 window-close drain | Fixed — RP-F10 (first drains, second forces); HST-3 boundary note | RP RP-F10; SE HST-3 |
| G-22 shared fixture home | Fixed — crate-owned journals, host reads by path; §15 non-code manifest | RP RP-A3, §15 |
| G-23 per-module test minimums | Fixed — enumerated cases per module in RP-M6 | RP RP-M6 |
| G-24 state.rs duty manifest | Fixed — CodeState fields enumerated in RP-F7 + §15 duty note | RP RP-F7, §15 |
| G-25 directoryCreation phantom | Fixed — decision: delete from TS twin, fixture asserts absence | RP RP-I1; BR B-F6 |
| G-26 chat-ui drift guard | Fixed (PLAN half) — named F16-T2 task; practices spec half sibling-owned | PLAN §3.16 F16-T2 |
| G-27 deny.toml trigger | Fixed — ~10-dep trigger evaluated at F1 exit, free-tier separate | RP RP-K7; PLAN §3.16 F16-T3 |
| G-28 Ollama accumulation/endpoints | Fixed — RP-E8 census, accumulation, shim gaps, loopback bind | RP RP-E8, RP-M4 |
| G-29 v1 local rejections | Fixed — llama/LMStudio rejected, no-pull, cookie/non-loopback tests | RP RP-E8, RP-M4; PLAN §2 |
| G-30 fixture sanitisation (Rust) | Fixed — RP-A12 gate (provenance, OWASP exclusion, synthetic secrets, stamp, no-recorded-until-gate) | RP RP-A12, RP-A3; SE GOV-3 |
| G-31 code-checks src/mod.rs orphan | Fixed — removed; COND 8→7 | RP §15 |
| G-32 enforcement fields in bridge | Fixed — B-F6 task + per-branch fixtures | BR B-F6, A-10 |
| G-33 search proposed/omitted fields | Fixed — named in B-F6/`shapes/project.ts` + overlay-off fixture | BR B-F6 |
| G-34 per-field provenance | Fixed — `Partial<Record<ProvenanceField,…>>` with exact field list | BR schema, B-C8 |
| G-35 image accounting completeness | Fixed — baseFee/patch budgets/mediaResolution/resize-cap + 3 numeric fixtures | BR schema, B-C6, A-06 |
| G-36 vlm-summary label | Fixed — method `vlm-summary` + `costClass` | BR §Media wire types |
| G-37 pdfHandling tri-state | Fixed — descriptor + session MC-3 modes consume it | BR schema; SE MC-3 |
| G-38 error taxonomy single-source | Fixed — errors E1 owns union; bridge mirrors; `willRetry`/`sandbox`/`capability-denied` in; uppercase retired | BR B-E1; PLAN §1, §3.14 |
| G-39 delta caps 256KiB/4KiB | Fixed — adopted numbers in session STR-4/limits, referenced by bridge B-S5 | SE STR-4; BR B-S5 |
| G-40 preview teardown | Fixed — B-S13 rule + scripted fixture | BR B-S13, A-07 |
| G-41 A-01 arithmetic | Fixed — decision-parameterised audit (26/27 +3 iff A, +4 preview, +5 terminal) | BR A-01, §Frozen; PLAN §0 rec.3 |
| G-42 A-02 grep precision | Fixed — import/call-site patterns + prose allowlist | BR A-02 |
| G-43 layout shape vs derived/percent | Fixed — frozen `{width,inspector,tasks}` kept; derived/percent shell-ephemeral, unknown fields preserved | ST §Frozen, ST-03; PLAN §3.3 |
| G-44 summary field lists | Fixed — field lists normative; inputs owned by session `record/schema.ts` | ST ST-10; SE manifest note |
| G-45 malformed table + actions + error shape | Fixed — exact per-row outcomes; `readiness/ready\|failed\|reset`; `{code,message,scope}` | ST §Frozen, ST-06, ST-15, A-03/A-04 |
| G-46 latch setter/profile re-read | Fixed — session bootstrap sole setter (ST-20 table); provider owns re-read+reset | ST ST-06/ST-13/ST-20; SE HST-1 refs |
| G-47 profile id values | Fixed — account id from props; local `redchats:desktop-local:v1`; choice not persisted (recorded) | ST ST-21; SE LP-5 |
| G-48 pending-write semantics | Fixed — coalesced-immediate stated once, adapter owns slot | ST ST-09, A-09 |
| G-49 banner stack shape | Fixed — errors owns `Banner` type; state holds slices; single renderer | ST ST-15; PLAN §3.3/§3.14 |
| G-50 canonical strings | Fixed — §D2a table (markers verbatim, other literals adopted-labelled) | SE §D2a |
| G-51 delivery phase enum | Fixed — `currentTurn\|nextTurn`, flip/reopen triggers, Steer>Mailbox, fixture | SE §D5, S2-2 |
| G-52 waiter lifecycle | Fixed — resolve-once/drop-removes/resolved-elsewhere/stop→skip + fixture | SE §D5, A-03 |
| G-53 abort checkpoints | Fixed — five enumerated awaits + test | SE §D5, A-09 |
| G-54 overhead/55%/guard/95-90-80 | Fixed — §D3 arithmetic block + boundary fixtures | SE §D3, A-04 |
| G-55 reserve clamp/ceilings | Fixed — `clamp(window/4,256,8192)`, 224 KiB/2 MiB constants, fallback copy | SE §D3/§D7.3; RP RP-E8 |
| G-56 prune budget/order/spill | Fixed — cap, clip order, in-band marker+locator; spill **[REJECTED]** v1 recorded | SE §D3 phase 2 |
| G-57 checkpoint cap ambiguity | Fixed — total ≤34,000 (≤4×8,500 + 18%), anchor ≤2,000/7%, precedence, entry/batch defs | SE §D3 |
| G-58 attempt mark/evidence/framed | Fixed — `synthesisAttemptThrough` in checkpoint record; evidence cap formula; framed-size def | SE §D4 |
| G-59 reconcile verdict owner | Fixed — RP-A2 payload + BR `ReconcileVerdict` (B-F2); S7-1 unblocked | RP RP-A2; BR B-F2; SE S7-1 |
| G-60 recovery allowlist | Fixed — concrete list + per-field bounds in §D2 | SE §D2, A-03 |
| G-61 strict/legacy/revision rules | Fixed — block-execute, IDB-wins, cleanup trigger, envelope `rev` | SE §D1, A-01 |
| G-62 resolver inputs | Fixed — signature + `accountDefaultId`/`locallySelectedId`; bridge `CodingCatalog.defaultModelId` | SE §D6, M7-2; BR schema |
| G-63 effort fields/purpose tag | Fixed — `reasoningLevels?`/`defaultReasoningLevel?`; tag `code-synthesis`, effort suppressed | BR schema; SE §D4, M7-8 |
| G-64 fetch abort guard + interim key | Fixed — generation guard; cache disabled until RP-A9 | SE §D6, D1-1 |
| G-65 local list rules | Fixed — show-gated, cloud/remote rejected, sorted/deduped/cap-64 | SE §D7.3; RP RP-E8/RP-M4 |
| G-66 instruction chain constants | Fixed — override-first, ≤8 files, 3,072 B/file, digest def, touch mapping, trust gate scoped-accepted | RP RP-G12; SE P8-2/P8-4b |
| G-67 plan marker edges | Fixed — plan-mode trailing-only, multi/surrounding inert, stored-plan schema, deterministic serialisation duty | SE §D5; RP RP-E8 |
| G-68 image pipeline owner | Fixed as deferral — backend owns sniff/strip/resize; client contract in session; local oversize refused (no homeless resize) | SE I2-2, MC-5; PLAN §3.13 |
| G-69 serializer ordering/roles | Fixed — images before text, `Image N:` labels, no assistant-role images | SE §D5, T1-3 |
| G-70 PDF estimator defaults | Fixed — per-mode defaults, `ceil(bytes/4)` flagged estimate, numeric 600-page fixture | SE MC-3, A-08 |
| G-71 NDJSON framing + hard cap | Fixed — split-on-`\n` UTF-8 buffering, malformed-line policy, legacy detection, 4 MiB cap (adopted) | SE STR-2/STR-4, A-10 |
| G-72 overflow-retry eligibility | Fixed — closed list, generation def, new-logical-request, once-per-turn latch, fixture | SE STR-3, A-10 |
| G-73 send failure branches | Fixed — begin-refused + context-fetch-rejection rules | SE §D5, A-09 |
| G-74 tool/live/arg caps | Fixed — 16 KiB result / 32 KiB tail / 8 KiB chunk / 32 KiB args constants | SE §D3 limits; RP output duties via RP-M6 |
| G-75 header snapshot zero-turn | Fixed — snapshot-on-begin adopted; flag-only mismatch; compared-field list | SE §D5, S2-4 |

Cross-cutting (`gaps-plan-crosscutting.md`) — applicable subset closed in
owned files; frontend-spec-internal items remain sibling-owned (noted):

| ID | Closure | Where |
|---|---|---|
| T-01 | Fixed — SE S2-9…S2-11; PLAN §4 row 9 rewritten | PLAN §4; SE S2-9…11 |
| T-02 | Fixed (PLAN half) — §4 row 12 mirrors six bullets; tasks-spec T-13 sibling-owned | PLAN §4 |
| T-03 | Fixed — RP-G13 producer task; PLAN §4 row 14 skills/MCP/hooks deferred wording | RP RP-G13; PLAN §4 |
| T-04 | Fixed (sibling verification V-18… + practices P11 landed) — PLAN records harness ownership (F0-T6/F1 creates, F11 extends) and pin sidecars | PLAN §3.0 F0-T6, §3.11, §6 non-code |
| T-05 | **Still open (sibling-owned)** — verification/artifacts/review schema fields; PLAN §3.11 notes single `EvidenceRefs` model only | PLAN §3.11 |
| T-06 | Fixed — RP-A9; BR B-C13/SE D1-1/D1-5 unblocked | RP RP-A9 |
| T-07 | Fixed (sibling: errors E2 records durable retry events + `FallBackToHttp` **[REJECTED]** v1) | — (errors spec, verified by grep) |
| T-08 | Fixed (Rust half) — RP-F7 overlay-lock sentence; PLAN §3.12 X-18 bundle wording; review R-17 sibling-owned | RP RP-F7; PLAN §3.12 |
| T-09 | Fixed — SE §D3 sub-caps + 16 KiB cap + C6-7; RP-E8 2048; RP-C2 eviction rejected; RSS deferred trigger recorded in §4 row 48 | SE §D3/C6-7; RP RP-E8/RP-C2 |
| T-10 | Fixed (session half M7-10) + PLAN §4; verification V-22/review R-18/file tasks sibling-owned | SE M7-10 |
| T-11 | Fixed (sibling: files F-17, practices P3 Memories trigger, search SE-15 landed) | — (frontend specs, verified by grep) |
| T-12 | Fixed (PLAN half) — instruction-cost legibility noted §3.7; review R-19 sibling-owned | PLAN §3.7, §3.8 |
| T-13 | Fixed — §3 process rules (adopt/reject enumerated) | PLAN §3 |
| T-14 | Fixed (PLAN half) — §4 row 66 deferred F1–F3 summary; tasks T-14 sibling-owned | PLAN §4 |
| T-15 | Fixed — RP-A10/RP-A11; PLAN §4 row 73 research-gaps traced | RP RP-A10/A11; PLAN §4 |
| T-16 | Fixed (owned halves) — RP-A12 + SE GOV-3 gate twins; primary V-23…V-27 verification spec sibling-owned | RP RP-A12; PLAN §6 |
| S-01 | Fixed — 14a before F2, 14b after F11 (PLAN §3.14) | PLAN §3.2/§3.14 |
| S-02 | Fixed — 15a between F3/F5, 15b after F6; key acceptance re-checked at 15b gate | PLAN §3.15 |
| S-03 | Fixed — 6a multimodal seam after F4; F12-T4 dep now F4/F6a | PLAN §3.6-pre, §3.12 |
| S-04 | Fixed — 6-pre files provider slice; F9 dep corrected to RP-F7 | PLAN §3.6-pre, §3.9 |
| S-05 | Fixed — F5 seam folder, fixture panes, V1/B1 re-checked post-F11 | PLAN §3.5 |
| S-06 | Fixed — F3a/F4a split; latch setter named; A-08 at F4 end | PLAN §3.3/§3.4; ST ST-06 |
| S-07 | Fixed — 16a in Phase 0; 16b last; gate notes in own PRs | PLAN §3.0/§3.16 |
| S-08 | Fixed — F0-T6 oracle slice before Folder 2 | PLAN §3.0 |
| S-09 | Fixed — F2a/F2b split on RP-I1/F7/F8 | PLAN §3.2 |
| S-10 | Fixed — order/discharge: proposed acceptance at RP-F7; code-checks gate before WS-I | PLAN §3.1; RP RP-F7 |
| S-11 | Fixed — todo strip removed from F10, owned F12 | PLAN §3.10/§3.12 |
| V-01/V-02 | Fixed (sibling: errors E2 30,000 ms cap, E3 512/256 KiB ring, acceptance incl. E7/E9/E16 fixtures landed) | — (errors spec, verified by grep) |
| V-03 | Fixed (PLAN half) — ⌘1…6 adopted, manual-pass wording in §5 F15; keyboard spec sibling | PLAN §5 |
| V-04 | **Still open (sibling-owned)** — conversation/keyboard gesture matrix | — (frontend specs) |
| V-05 | **Partially open** — 48 px adopted in PLAN §3.6/§5; `FOLLOW_THRESHOLD_PX` constant not yet in conversation spec as landed (sibling-owned) | PLAN §3.6, §5 |
| V-06 | **Still open (sibling-owned)** — multimodal M-11/M-12 ceilings; session I2-2 records HEIC branch duty | SE I2-2 (partial) |
| V-07 | **Still open (sibling-owned)** — shell width matrix (360…1600) | — (shell spec) |
| V-08 | Fixed (PLAN half) — single-home audit scope AGENTS/README in §3.16; practices spec sibling | PLAN §3.16 |
| V-09 | Fixed — §5 F3/F4/F6 phrases replaced with checkable forms | PLAN §5 |
| V-10 | Fixed — SE §D2 allowlist list; BR B-F3 option table + A-09 | SE §D2; BR B-F3/A-09 |
| V-11 | Fixed — RP-A10 carries named-factor counting rule; scanner tool naming is practices P5 (sibling) | RP RP-A10 |
| V-12 | Fixed — §7 folder-spec counts authoritative, PLAN-grain not a denominator | PLAN §7 |
| M-01 | Fixed — §6 rebuilt verbatim + method stated | PLAN §6, §8 |
| M-02 | Fixed — §6 F14 row 4 CREATE + 7 MODIFY (harmonised roots noted) | PLAN §6 F14 |
| M-03 | Fixed (sibling: `CommandPalette.tsx` created, `HostApp.tsx` MODIFY row, InspectorTabs shell-owned) | PLAN §6 F15 |
| M-04 | Fixed — §6 F10 row (PendingInbox in, TodoStrip out) | PLAN §6 F10 |
| M-05 | Fixed — replay driver under F1; F11 pane files only | PLAN §6 F1/F11 |
| M-06 | **Partially open** — union fixed §3.12; `MediaArtifact.tsx` file/count sibling-owned (noted §6) | PLAN §3.12, §6 |
| M-07 | Fixed — COND 18 incl. F6 two conditionals | PLAN §6 |
| M-08 | Fixed — §6 F16 row 16 docs, AGENTS CREATE, local-profile-decision name; practices manifest sibling adds 9 | PLAN §6 F16 |
| M-09 | **Partially open** — PLAN §3.14/§6 record no-file rule; errors/keyboard manifest rows sibling-owned | PLAN §3.14, §6 |
| M-10 | Fixed — non-code additions enumerated separately §6 | PLAN §6 |
| M-11 | Fixed — watch-zone allowance rule §1/§6; session rounds baseline noted | PLAN §1; SE manifest note |
| M-12 | Fixed — "184 enumerated entries" wording, test-pattern caveat | PLAN §6, §7 |
| M-13 | Fixed — terminal pins §1 + RP-F9a + BR `ports/terminal.ts` | PLAN §1; RP RP-F9a; BR B-F1 |
| M-14 | Fixed — function-size enforcement sentence §1 | PLAN §1 |
| BL-01 | Fixed — BR B-S12 to-implement (RP-F2) | BR B-S12 |
| BL-02 | Fixed — BR B-C13/SE D1-1/D1-5 to-implement on RP-A9 | BR B-C13; SE D1-1/D1-5 |
| BL-03 | Fixed — SE S7-1 to-implement; RP-A2 verdict payload | SE S7-1; RP RP-A2 |
| BL-04 | Fixed — split rule PLAN §2; C6-1/M7-3/P8-3/P8-4/B-C11 halves split in owned specs | PLAN §2; SE/BR tasks |
| BL-05 | Fixed — sibling chose listing branch: verification V-12 enumerates all 7 prerequisites as acceptance gates; PLAN §3.11/§4 row 51 aligned | PLAN §3.11, §4 |
| BL-06 | Fixed (PLAN half) — §4 row 61 byte/path door split; files F-12 experiment sibling-owned | PLAN §4 |
| BL-07 | Fixed — B0 row rewritten (internal decision, baseline retired) | PLAN §2 |
| BL-08 | Fixed — §5 F1 pin arithmetic; BR localRuntime COND; SE letters aligned | PLAN §5, §2; BR manifest |
| BL-09 | Fixed (owned halves) — RP-A12 gate clause (errors E18 sibling appends); PLAN §3.4 F4-T8 framed-delta clause | RP RP-A12; PLAN §3.4 |
| BL-10 | Fixed (PLAN half) — §3.8 creation blocked on R-10; practices P3 triggers sibling-owned | PLAN §3.8 |
| BL-11 | Fixed — mapping inserted §0 | PLAN §0 |
| X-01 | Fixed — code-mode root decision (see G-01) | PLAN §0 rec.4 |
| X-02 | Fixed — BR B-S1/A-08/Boundaries additive coded fields, owner E1/F14a | BR B-S1; PLAN §1 |
| X-03 | Fixed — BR B-E1 rewritten to mirror E1 (see G-38) | BR B-E1 |
| X-04 | Fixed (owned halves) — `willRetry` TS-side in BR B-E1 + logical/attempt ids BR B-S2/SE STR-1; errors E1/E3/E4 sibling-owned | BR B-E1/B-S2; PLAN §1 |
| X-05 | **Partially open** — PLAN §3.5/§3.15 single-owner note; shell/keyboard spec texts sibling-owned | PLAN §3.5 |
| X-06 | **Partially open** — PLAN §3.15/§6 note; keyboard/shell manifests sibling-owned | PLAN §6 F15 |
| X-07 | Fixed — core frozen shape kept + preservation + shell-ephemeral percent (G-43 branch recorded) | ST §Frozen; PLAN §3.3 |
| X-08 | Fixed — PLAN §3.10/§3.12 + §6 (see S-11) | PLAN §3.10 |
| X-09 | Fixed — single decision in session; PLAN §3.13/§6 notes; multimodal spec presentation wording sibling-owned | PLAN §3.13; SE §D6 |
| X-10 | Fixed — see G-05 | PLAN §2; SE §D7.1 |
| X-11 | Fixed — SE STR-3 new-logical-request; BR B-S4 owner F14a | SE STR-3; BR B-S4 |
| X-12 | **Still open (sibling-owned)** — conversation/keyboard key semantics | — (frontend specs) |
| X-13 | **Partially open** — ST ST-15 one-type rule + PLAN single-renderer decision landed; shell manifest retains `StatusStack.tsx` slot file (sibling kept it rendering errors' stack) | ST ST-15; PLAN §3.14, §6 F5 |
| X-14 | Fixed — ST-06 actions/setter, ST-07 pulled to 3a; SE HST-1 consumer wording via D1-1 refs | ST ST-06/ST-07 |
| X-15 | Fixed — PLAN §3.8 cleanup regime + creation-blocked wording; review R-09 sibling-owned | PLAN §3.8 |
| X-16 | Fixed — §7 README amendment expanded; cite names not numbers until it lands | PLAN §7 |
| X-17 | Fixed — §6 preamble single-derivation rule; §3.8/§3.11/§5 notes | PLAN §6 |
| X-18 | Fixed — PLAN §3.12 F12-T2 bundle wording (preflight-all deferred R-17) | PLAN §3.12 |

**Explicitly still-open summary:** every G-01…G-75 item is closed in owned
files above. The sibling frontend revision landed during this pass and
closed T-04/T-11/M-03 and the V-01/V-02/B-09 errors halves (30,000 ms /
256 KiB constants verified by grep); rows above were updated to the
post-sibling state. Remaining open: T-05 (review-pass schema fields — no
`severity`/`confidence` in verification/artifacts as landed), V-04/X-12
(steer chord still unnamed in conversation C-09), V-06 (multimodal
client-ceiling numbers), V-07 (shell width matrix), M-06 residual
(`MediaArtifact.tsx` file), X-13 residual (shell `StatusStack.tsx`
retained) — all sibling-owned frontend-spec items, recorded here so the
coordinator does not mistake PLAN's structural half for closure.
