# Implementation PLAN — master start-to-finish plan (greenfield, local, docs only)

Status: **planning document. No code in this task; no commit/push.** Date: 2026-12-06.
Companion spec (folder 1, complete): `docs/implementation/rust-platform/spec.md`.
Governing method: `docs/implementation/README.md` (spec before code; one folder
complete or not started; one writer per folder; no stubs for unfinished folders).
Evidence corpus: 66 research maps + `00-web-research.md` + file-size map + rust
audit + P0 + delegation playbook + redesign = **72 files** (§4). Every path
cited as *existing* below was verified on 2026-12-06 (§8); every other path is a
**creation target in a location that is empty at plan date**.

## 0. Greenfield statement (binding)

**All Code-mode code was deleted on user order and is rebuilt from scratch.**
At plan date the following do **not** exist in the tree (verified §8):
`src/code-next/`, `src-tauri/src/code/`, `src-tauri/src/terminal/`,
`src-tauri/src/preview/`, `crates/code-search/`, `crates/local-model/` (the
`crates/` directory is empty), and `src/code/`. Nothing in this plan treats any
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
   Two pins are conditional on recorded decisions: `code_project_matches`
   (P0 marked it WIP-conditional; this plan creates it fresh because the
   search folder requires project-matches semantics — shape additive) and the
   three `code_local_*` commands (exist only if Decision D-LOCAL, §2, chooses
   a local profile; if dropped, the freeze list is amended by that decision).
4. **Multimodal folder.** The 7 multimodal maps (set 4, 01–07) have no folder
   in `docs/implementation/README.md`. This plan adds folder 13 `multimodal/`
   with spec folder `docs/implementation/multimodal/`, **spec'd by a sibling
   agent** (`docs/implementation/multimodal/spec.md`, verified §8: 6-file
   manifest, 20 traced tasks M-01…M-20). Its chosen root is
   `src/code-mode/multimodal/`; the coordinator may harmonise the root with
   the `src/code-next/` tree — file count is unaffected either way. No
   multimodal code starts before its spec (now satisfied) and F2/F4/F6.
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
  † Created only under D-LOCAL option A (§2). Platform commands already
  registered in `src-tauri/src/lib.rs` (7, above) are unchanged; new commands
  register behind the same `"main"`-webview gate.
- **Persistence.** IndexedDB database `redchats-desktop-code`, store
  `histories`, scope prefix `redchats:code-tasks:v1:`; layout key
  `redchats:code-layout:v1:<profile>`; legacy localStorage read-through.
  Any *internal* new record fields are additive behind those keys.
- **Review journal.** `VERSION = 1`; main file named by
  `scope_digest(account + "\0" + root)`; lock `<scope_digest(root)>.lock`;
  `MAX_RECORDS = 120`; version mismatch rejected. No format change without a
  written migration (practices decision note).
- **Limits & tickets.** Editor read/edit ≤64 KiB; path ≤1024 B, depth ≤32,
  relative-only, symlink-component and excluded-name rejection; approval
  tickets single-use prepare→decide→execute; synthetic settle marker string
  used verbatim for interrupted turns.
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
  unbaselined · function cue 40–50, review 80–100).

## 2. Blockers and decisions (separate — never inside tasks)

| ID | Blocker / decision | Blocks | Unblock condition | Fallback meanwhile |
|---|---|---|---|---|
| B0 | P0 exit re-derivation: freeze list (§1) needs user sign-off against the *current* (empty-Code) tree; no Code visual baseline can be captured because no Code surface exists | Declaring Phase 0 complete; starting F1 code | User sign-off (or recorded amendments, incl. D-LOCAL effect on `code_local_*`) | This PLAN + rust spec are complete; other folder specs exist (§8) — no feature code |
| B-PLAN | Backend Plan mode: `POST /api/agent/turn` rejects client-supplied system prompts (redesign §7; ref 12; eng 08) | Server-enforced Plan mode, server plan artifacts/feedback, mid-run instruction refresh on account path, real `todo_write`/`exit_plan_mode` tools | Backend decision/change — **user/backend decision required** | Client-only design: versioned transcript-tail mode guidance, plan as client artifact with marker protocol, refresh-on-touch within account payload limits |
| B-LIVE | Live account turn / OAuth / Work verification needs explicit user authorisation + configured backend (repo agreement; no billable requests) | Any "live-verified" claim (session transport, catalog, Google sign-in) | User authorises a live exercise window | Keyless scripted transports + replay fixtures (d3, F11/F16) verify below the live seam; gates report "implemented-unverified" |
| B-MAC | macOS verification: no Mac hardware/CI evidence here | Seatbelt runner proof (RP-I5), GUI-PATH/PATHEXT assertions, APFS fence proof, off-Linux clipboard proof | macOS machine or CI runners (RP-I13) + per-OS smoke runs | Code written `cfg`-correct, SBPL pure-tested on Linux; enforcement reports `unavailable-by-policy` until verified |
| B-WIN | Windows verification + runner decision | Restricted-token/MXC runner (RP-I7), ConPTY orphan proof, `fs::rename` sharing-violation empirics | Product decision on RP-I7 options (user) + representative Windows machines; possibly signing (B-SIGN) | Fence fixes (RP-I6) land as pure functions; runner reports `unavailable`; terminal never described as confined |
| B-SIGN | Signing/notarisation credentials (Apple Developer paid enrolment; Windows OV/Azure Artifact Signing) | Removing SmartScreen/Gatekeeper first-launch friction; elevated-helper Windows option | User procures credentials; CI secrets in publish jobs only | Unsigned releases with `docs/releases.md` warnings (status quo) |
| B-CAT | Backend catalog must supply modality/limit fields (set-4 map 07 schema: modalities, per-modality caps, token accounting) | Multimodal gating beyond client defaults; exact per-model image/PDF token estimates | Backend supplies fields, or user accepts client-default ceilings | Tri-state unknown handling: absent = unknown/constrained, client transport ceilings as fallback, never invented provider maxima |
| B-UI | Shared `chat-ui` renderer changes are website-first (`packages/chat-ui/` in this repo is a verbatim snapshot; bulk is in `../website/packages/chat-ui`) | Markdown/scroll/copy/attach improvements inside chat-ui components; bundle-download/library surfaces | Website-repo change + `npm run ui:sync` re-copy (its own slice) | Code-local equivalents under `src/code-next/` only; never fork the snapshot |
| B-GOOGLE | Google sign-in for desktop unverified (the `open_google_sign_in` command exists in `src-tauri/src/browser.rs` with strict ticket validation, but end-to-end desktop flow is unproven) | Any OAuth-dependent Code flow claim | Backend/desktop OAuth verification pass (with B-LIVE authorisation) | Account surfaces state honesty (signed-out/error states) without claiming Google works |
| **D-LOCAL** | **Decision: local (Ollama) profile — fresh-design or drop. No former local code is assumed or reused.** | `code_local_*` commands; local transport/catalog UI; local-model crate | User picks an option below (recorded in a practices decision note); amends §1 freeze accordingly | Default until decided: account-only; session/bridge seams designed so local tasks are conditional |

**D-LOCAL options (explicit user decision point):**
- **A — Fresh local profile.** Create fresh: `crates/local-model/` (5 files,
  §6 COND) + host adapter `src-tauri/src/code/local_model.rs` (1) +
  `code_local_*` commands + session `transportLocal.ts`/`catalogLocal.ts` +
  bridge `commands-local.ts`. Scope: loopback-only Ollama transport, scripted-
  transport tests, modality capability via `/api/show` (never tags),
  context-window resolution (running > `num_ctx` > 4096 fallback). Cost:
  ~8 conditional paths + ongoing local-model surface.
- **B — Drop local profile.** Ship account-only. Amend §1: the three
  `code_local_*` pins are removed by recorded decision; conditional paths in
  §6 are deleted from the manifest; session has one transport. Cost: users
  without an account/backend lose Code mode entirely.
- **C — Defer with seam.** Design account-only now; keep the conditional
  paths enumerated but uncreated; revisit when a driver exists (local-model
  demand, offline requirement). Risk: seam may drift; mitigated by the
  conditional manifest staying in this PLAN.
Recommendation recorded for the user: **A if a local/offline profile is a
product requirement, else B**; C only with a named revisit trigger. This plan
does not assume A.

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

### 3.0 Phase 0 — governance gate (no code folder; practices-docs owns records)
Burn-in check (verify platform green before touching anything):
`cargo test --manifest-path src-tauri/Cargo.toml`, `npm run build`,
`npm run check:sizes` — record results; they are the baseline fresh code must
not regress.
- F0-T1 Freeze sign-off pack: §1 pins + §8 counts; user sign-off or amendments. [PIN governance]
- F0-T2 D-LOCAL decision recorded (options §2) — gates F1 WS-E8, F2/F4 local tasks.
- F0-T3 B-PLAN backend request recorded (practices note) so DTOs touching Plan shapes are gated.
- F0-T4 C5 timing baseline method adopted (executed as RP-A5 in F1).
- F0-T5 PR template contract checklist adopted (playbook): no command/key/journal drift, chat-ui untouched, evidence columns.
Exit: B0 cleared or waived in writing; D-LOCAL decided or explicitly deferred (option C).

### 3.1 Folder 1 — `rust-platform/` (FIRST code folder; governs `crates/*`, `src-tauri/src/code|terminal|preview/**`, Rust host seam)
Depends on: Phase 0. Blocks: all other folders (they consume its commands/DTOs).
Order (rust spec WS-A…WS-M, **107 tasks** counted §7):
workspace lift + protocol/test homes + C5 timings (WS-A) →
`code-core` fresh (WS-B, gate C1–C5/T1–T4) → `code-search` fresh leaf
(WS-S; after core so the exclusion predicate has one home) →
`code-review` (WS-C) → `code-vcs` (WS-D; fresh `git_summary` ≤100-line rule
lands inside it) → `code-checks` (WS-E, conditional gate) →
`code-runtime`/`agent-client` **rejected as crates** with corrected pure-core
designs (WS-E3/E4: policy presets as pure types in `code-core`; dispatch host;
account client TS) → host seam/loop/approval/sandbox/CAS/deps/clippy/tests
(WS-F…WS-M) written fresh in new host modules. D-LOCAL option A adds WS-E8
fresh local crate+adapter; options B/C record the rejection/deferral instead.
Exit: rust spec §"done definition" (gates passed or deferred-by-note per crate;
commands §1 registered fresh; no pin changed).

### 3.2 Folder 2 — `bridge/` (`src/code-next/bridge/**`, 15 firm + 1 conditional + test pattern)
Depends on: F1 protocol/types (RP-A2) + enforcement payload (RP-I1).
- F2-T1 Typed wrappers per command group (files/git/changes/execution/preview); names/shapes = §1 pins.
- F2-T2 Wire type modules mirroring Rust DTOs exactly (session/catalog/files/git/execution/preview/image); catalog keeps fetched modality/limit fields (tri-state, B-CAT fallback).
- F2-T3 Approval prompt builder (pure) + coded error twins (additive `code`/`phase` from F14 Rust half).
- F2-T4 `commands-local.ts` **only under D-LOCAL A**; else recorded absent.
- F2-T5 No direct `invoke` outside bridge (except recorded platform seams in `src/runtime/api.ts`); barrel-only public surface.

### 3.3 Folder 3 — `state/` (`src/code-next/state/**`, 6 + test pattern)
Depends on: F2. - F3-T1 Fresh store (context+reducer, no new dependency; types in `storeShape.ts`).
- F3-T2 Layout storage (key = PIN) with concession-solver *input* (solver itself F5): derived-closed ≠ stored preference; percent+px persistence, tolerant back-compatible read.
- F3-T3 Selectors per pane; profile-change reset; readiness latch shape consumed by host/session.
- F3-T4 Scoped banner-stack state shape (`{id,scope,message,retry?,dismissible}`) rendered by F5/F14.

### 3.4 Folder 4 — `session/` (`src/code-next/features/session/**`, 19 firm + 2 conditional + test pattern)
Depends on: F2, F3. Owns task/session truth.
- F4-T1 Storage fresh (IndexedDB keys = PIN; validation/repair separated; coalescing writer; legacy read-through).
- F4-T2 Reconcile + checkpoint projection (compaction = projection, never deletion; producer stamps; synthetic settle of interrupted tails — marker PIN).
- F4-T3 Single `budgetStatus` + group-atomic model window + history limits (ref 05/eng 06; 148K outer bound as client ceiling, per-model fields B-CAT).
- F4-T4 Account transport (NDJSON over `src/runtime/request()`; reserve-before-await; never retry past first byte) + local transport/catalog **only under D-LOCAL A**.
- F4-T5 Run loop (eng-04 rules TS halves: stop reasons, abort-after-every-await, step-boundary steering, settled-before-release).
- F4-T6 Approvals/waiters by callId + recovery re-ask (never auto-approve).
- F4-T7 One pure model resolver (explicit reasons; unknown tools = unknown) + catalog hooks (origin-scoped cache, stale-while-revalidate).
- F4-T8 Instruction fetch/refresh-on-touch + versioned mode-guidance constants (B-PLAN fallback); prefix stability.
- F4-T9 Synthesis triggers at safe boundaries (never consume pending follow-up mid-batch).

### 3.5 Folder 5 — `shell/` (`src/code-next/shell/**` + composition root + styles, 9)
Depends on: F3, F4 (mounts finished features; slots only until then).
- F5-T1 Three-region shell (task rail / conversation / inspector), resizable+collapsible, layout persisted (F3).
- F5-T2 Inspector tabs + concession behaviour from pure `concession.ts` solver (derived-closed ≠ stored).
- F5-T3 Toolbar/profile switch (account/local-if-A; mode frozen per run); design tokens light+dark.
- F5-T4 Account/signed-out/error surfaces with cause class + working alternative.
- F5-T5 Composition root coordinator-owned (playbook), wiring only; `surfaceStack.ts` precedence/Esc declaration for F15.

### 3.6 Folder 6 — `conversation/` (`features/conversation/**` + styles, 17)
Depends on: F4 events, F5 slots.
- F6-T1 Timeline grouped steps (raw calls collapsed, expandable; `steps.ts`/`describers.ts` pure).
- F6-T2 Tool-call rows: six states pending→running→unknown, head/tail caps + omission counts, grouped reads.
- F6-T3 Composer submit plane (send/queue/steer honest to F4 reality; seat swap by draft content; IME/paste handling).
- F6-T4 Approval card at call site (ticket-shaped choices only; decline reason preserved); `@`-mention picker + attached-context tray.
- F6-T5 Streaming text: tail-commit, reader-attributed scroll (single documented threshold), freeze partial output on stop as interrupted turn.
- F6-T6 Queued-follow-up card (honest timing labels, edit-back via restore-draft); message actions copy raw/plain (edit/fork backend-gated — not faked).

### 3.7 Folder 7 — `files/` (`features/files/**` + styles, 11; search pane counted in F9)
Depends on: F2, F4. - F7-T1 Tree + tabs (mounted identity; no state loss on pane switches).
- F7-T2 Viewer (highlight.js pipeline; grammar registration extracted to `languageGrammars.ts`).
- F7-T3 Editor/staging with unsaved-state handling (64 KiB PIN); document open/read incl. derived-text display hooks for F13.
- F7-T4 Quick-open surface (ranking exact>prefix>name>path) + saved-projects + instruction-files view (loaded-count legibility).

### 3.8 Folder 8 — `review/` (`features/review/**` + styles, 15)
Depends on: F1 journal contract (PIN), F2.
- F8-T1 Net-diff hunks from journalled before/after (pure `diffLines.ts`; 3-line context; capped rendering, stored text never truncated).
- F8-T2 Proposed/applied/conflict groups; proposal-vs-git diff separation explicit; `patchLines.ts` for git patches.
- F8-T3 Apply/undo/forget via frozen commands; conflict wording = verify-in-workspace.
- F8-T4 Git status/commit UX; worktrees panel (create-at-creation only, immovable, explicit cleanup); PR handoff (pin branch+commit; no invented PR polling).

### 3.9 Folder 9 — `search/` (`features/search/**` + style, 5)
Depends on: F1 code-search crate + host wrapper (RP-S/F7). - F9-T1 Project search UI: total/omitted/limited footers, proposed badge only with real overlay.
- F9-T2 Literal semantics printed in UI; include filter; scope label.
- F9-T3 Cancellation wired (generation guard; stale results cannot land).
- F9-T4 Regex/semantic/AST modes **deferred** (no server index without recorded decision).

### 3.10 Folder 10 — `tasks/` (`features/tasks/**` + style, 6)
Depends on: F4, F5 rail slot. - F10-T1 Task list/rows with derived status+elapsed (pure `taskBadges.ts`; precedence action-required > running; honest unknown/stale — never "hung").
- F10-T2 Pending-inbox derivation (approvals across tasks; done-unseen state).
- F10-T3 Read-only todo strip data (`todoSnapshot.ts`; counts not %; renders nothing without snapshot — producer blocked B-PLAN).
- F10-T4 Parallel-agent/Mission-Control surfaces **deferred** (needs scheduler + backend metadata).

### 3.11 Folder 11 — `verification/` (`features/verification/**` + styles + Rust replay driver, 13)
Depends on: F1 terminal/preview/checks contracts.
- F11-T1 Terminal pane lifecycle designed-explicit (owner-scoped ids in Rust, hidden-but-live re-fit on show, scope-change confirm-or-preserve; never unmount-to-hide); session model extracted pure.
- F11-T2 Browser preview stays T0/T1-lite (origin lock, no-IPC gate = PINs; pull-based console with honest overflow totals); element pick → pending composer context labelled user-selected.
- F11-T3 Trace pane (filters, durations incl. running, evidence open-action rules) + `evidenceFileTypes.ts` classifier.
- F11-T4 Check results as evidence (command/exit/duration/bounded IO/proposal hash) feeding F12.
- F11-T5 Replay harness (Rust driver + hand-authored scenario fixtures; oracles never auto-rewritten) — feeds F16 records.
- T2 browser actuation gate list recorded (7 prerequisites, eng 12b) — **not built**.

### 3.12 Folder 12 — `artifacts/` (`features/artifacts/**` + style, 10)
Depends on: F6 (timeline host), F8 (diff bundle), F11 (check evidence).
- F12-T1 Registry + typed card shell (closed union: diff-bundle/plan/check/browser-inspection/pr-handoff; provenance fields; no job/subagent variants).
- F12-T2 Diff-bundle card (per-file net diffs via F8 renderer; serial apply orchestration; exact per-file outcomes).
- F12-T3 Plan card (review → feedback → approve-to-build; client-side under B-PLAN) + check card (structured fields or labelled interim) + walkthrough/browser-inspection/PR-handoff cards (text-first; screenshots deferred §4).
- F12-T4 Media cards for tool-returned files via typed refs (F4/F13) — no faked cards from text.

### 3.13 Folder 13 — `multimodal/` (spec by sibling agent: `docs/implementation/multimodal/spec.md`)
Depends on: F2 catalog types, F4 attachments, F6 composer attach points; B-CAT for full gating. Detail tasks M-01…M-20 live in that spec; plan grain:
- F13-T1 Tri-state modality gate at every door + re-gate at send/retry/switch/resume; never silently strip/ignore/substitute (M-01…M-03).
- F13-T2 Clipboard intake (DataTransfer first, host seam only inside the gesture; spoken busy refusal) + two-grammar tray with replace/dedupe (M-04…M-07, M-10, M-17).
- F13-T3 Progress honesty (real percent or explicitly indeterminate; one summary live-region for partial batches) (M-08/M-09).
- F13-T4 Pre-send token estimates with stated basis (conservative when formula unpublished) + PDF/image handling per catalog (M-12…M-14).
- F13-T5 Derived-text provenance cards beside originals (M-15); native-send/backend pipelines **blocked** (M-16, B-CAT) — client sends derived-text/native parts only per catalog; endpoints are a backend proposal recorded in F16. Folder-drop/audio semantics deferred (M-18/M-20); folder-seam cancel/error distinction blocked on host contract (M-19).

### 3.14 Folder 14 — `errors-observability/` (MODIFY `src/runtime/**` + `src-tauri/src/api/{events,proxy}.rs`; CREATE 1 + test pattern)
Depends on: existing platform seams (verified §8), F2/F4. - F14-T1 `ApiEvent::Error` gains additive `code`+`phase`(+status) classified Rust-side; user text formatted TS-side; message capped. Command shapes unchanged.
- F14-T2 Retry decision table (pure data): never past first byte/chunk, pre-status only, honour `Retry-After` cap; full retry apparatus gated (RP-G10) before any expansion. Existing `src/runtime/retry.ts` GraphQL-only cold-start behaviour preserved as one table row.
- F14-T3 Diagnostics ring actually subscribed (today `subscribeTransportErrors` exists unused); single-notify per requestId; no secrets/cookies/secret-URLs in any log.
- F14-T4 Scoped banner stack rendering states (F3 shape; pane-local stays local); trace transport strip consumes ring (F11 surface).

### 3.15 Folder 15 — `keyboard-focus/` (MODIFY `src/host/**`; CREATE `shell/keymap.ts` + `shell/SurfaceStack.tsx` + test pattern)
Depends on: F5 shell, F6 surfaces (real APIs to bind). - F15-T1 Single binding table in `menuItems.ts` (context + stable action ids) driving keys, hints, menus (palette, quick-open, panels, approvals 1–4/Enter/Esc-skip, Esc ladder, history recall).
- F15-T2 Surface stack: top-surface-only keys, Esc ladder as data, focus restore to opener (successor on removal); roving-tabindex/aria preserved (terminal tabs, divider, search results).

### 3.16 Folder 16 — `practices-docs/` (LAST; records what was built)
Depends on: all above. - F16-T1 `AGENTS.md` grown to ~120–180 lines (layout map, check tiers, evidence definitions; one home per fact). `SECURITY.md` new (sandbox occupancy per OS honestly, incl. B-MAC/B-WIN/B-SIGN). `CLAUDE.md` pointer-or-absent.
- F16-T2 `docs/decisions/` home + template + notes: crate gates (×3), code-checks gate, runtime/agent-client rejection, enforcement, Windows runner, D-LOCAL, backend Plan/modality request, ApiEvent contract, keyboard deferrals. Mandatory Alternatives sections.
- F16-T3 Size ratchet extended to `src/runtime/**` + `src-tauri/src/api/**` + new trees; baselines dated, shrink-only. CI dependency lane (`deny.toml`) — conditional on free-tier check.
- F16-T4 Prompt/tool-schema sidecars pinned, updated only by reviewed refresh; replay-harness records (harness itself F11) summarised with per-OS evidence columns.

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
| 9 | ref/08-background-work-jobs | Job owner/id/drain rules, completion notices | F4 notices, F10 indicators | [FRESH] partial; true registry **[DEFERRED]** (RP-G7 constraint now) |
| 10 | ref/09-terminal-exec | Owner-scoped PTY ids, never model-callable user terminal, hidden lifecycle | F11-T1, F1 RP-F9/I9 | [FRESH]; security rule from principle |
| 11 | ref/10-search-navigation-lsp | Collection vs retention, omitted count, proposed flag | F9, F1 RP-S/F7 | [FRESH]; command names [PIN] |
| 12 | ref/11-subagents-delegation | Capability preflight, reserve-before-create, result contracts | F10 (future) | **[DEFERRED]** needs scheduler + B-PLAN metadata |
| 13 | ref/12-planning-goals-todos | Plan≠todo≠goal; enforcement out of prompt | F4-T8, F12-T3, F10-T3 | [FRESH]; real Plan **[BLOCKED B-PLAN]** |
| 14 | ref/13-extensions-mcp-skills-hooks | Refresh-on-touch, omission-before-truncation | F4-T8; extensions surface | [FRESH] refresh; MCP/skills/hooks **[DEFERRED]** (Rust-side default-off if ever; never workspace shell hooks) |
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
| 36 | second/d1-config-providers-deep | Origin-stamped catalog, effective-window 3 numbers, tools-unknown | F2-T2, F4-T7, F1 RP-E8 (cond.) | [FRESH]; backend fields **[BLOCKED B-CAT]** partial |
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
| 47 | eng/09-parallel-file-editing | Parallel reads (gated), CAS-gated write concurrency, worktree agents later | F1 RP-H7 (gated), F8 | Reads [FRESH] only when scheduled; parallel writes/agents **[DEFERRED]** |
| 48 | eng/10-efficiency-memory | Budget sub-caps, prefix freeze, per-result caps, Ollama window fallback | F4-T3, F11 caps, F1 RP-E8 (cond.) | [FRESH]; grep-vs-LSP 188k/33k claim **quarantined** — no task |
| 49 | eng/11-terminals-deep | Hardened user PTY, shell profiles, bounded agent one-shots | F11-T1, F1 RP-F9/I9 | [FRESH]; agent persistent PTY **[DEFERRED]** until need proven |
| 50 | eng/12a-browser-preview-link | Pull console, honest overflow, size cross-check — inside T0/T1-lite | F11-T2, F1 RP-F8 | [FRESH]; three-rights boundary [PIN] (origin lock/no-IPC) |
| 51 | eng/12b-browser-control-tiers | Stay T0/T1-lite; 7 prerequisites before T2; T3 rejected | F11 | T2 **[DEFERRED behind gate list]**; T3 **[REJECTED]**; no CDP parity in Tauri webviews |
| 52 | eng/13-cursor-powerful-features | Local-first search, Rules-not-Memories, confidence-gated suggestions | F9 (index **[DEFERRED]** — native crate now), F16 (Rules), F7 suggestions **[DEFERRED]** | [FRESH] rules; Tab model **[DEFERRED]** |
| 53 | eng/14-windsurf-powerful-features | Retrieval pointers-not-summaries, priced always-on context, reversible checkpoints | F9, F4, F8 | [FRESH]; vendor tok/s claims quarantined — no task |
| 54 | eng/15-best-practices-large-agent | AGENTS.md growth, decision notes, replay harness, prompt pins, SECURITY.md | F16 | [FRESH] |
| 55 | eng/16-crate-split-plan-ours | C1–C5/T1–T4 gates, step order, rejections | F1 WS-B…E (rust spec §0/§3) | [FRESH] crates written from spec; "no crates now" timing superseded by README Rust-first order (§0 rec. 1) |
| 56 | multi/01-input-text-only | Per-route fail-closed modality, re-gate at send, derived-text provenance, never silent strip | F13-T1/T2/T4, F4 modality resolver | [FRESH]; catalog supply **[BLOCKED B-CAT]** |
| 57 | multi/02-input-images-vision | One internal representation, sniff→strip→resize, token budget pre-send | F13-T2/T3, F2 wire-image | [FRESH]; exact formulas **[BLOCKED B-CAT]** |
| 58 | multi/03-input-pdf-documents | Hybrid routing, page citations, never whole-PDF-by-default, PyMuPDF-AGPL no | F13-T4, F7 (pdf.js viewer stays client-side) | [FRESH]; `read_pdf` endpoint **[BLOCKED — backend proposal]** |
| 59 | multi/04-input-other-files | Extraction manifest, preview=model payload, transcript-first media, never dump sheets | F13-T4, F12-T4 | [FRESH]; endpoints **[BLOCKED B-CAT/backend]** |
| 60 | multi/05-agent-output-files-media | Typed media home first, collapsed text/expanded card, website-first library | F12-T4, F6 | [FRESH] Code-local; chat-ui library **[BLOCKED B-UI]** |
| 61 | multi/06-file-attach-ux | Real progress or none, batch summary region, clipboardFiles seam, paste-while-busy | F13-T3, F6, F2, F1 RP-I10 (clipboard off-Linux) | [FRESH]; chat-ui attach **[BLOCKED B-UI]** |
| 62 | multi/07-model-modality-capabilities | Tri-state modality schema, per-modality limits nullable-never-invented | F13, F2-T2, F16 (backend request note) | [FRESH] client schema; backend supply **[BLOCKED B-CAT]** |
| 63 | multi/x1-bun-zig-to-rust-port | Oracle first, trial-then-shard, honest budgets | F16, F11-T5, §3 method | [FRESH] process; Bun scale/preconditions **not** transferred |
| 64 | multi/x2-large-rewrites-cases | Strangler over flag-day, secure oracle, keep surface callable | §3 method, F16 | [FRESH] process |
| 65 | multi/x3-mass-coding-big-companies | Protect oracle, chunk to reviewable size, exploration delegated/mutation central, measurement ladder | F16, F10-T4 (deferred delegation), F1 RP-M* | [FRESH] process |
| 66 | multi/x4-parallel-agents-pr-factories | Worktree-per-slice, run registry later, serial integration, no client merge queue | F8-T4 (worktrees), §3 rules | [FRESH] process; client merge queue **[REJECTED]**; parallel write-agents **[DEFERRED]** |
| 67 | multi/x5-rewrite-playbook-ours | Strangler behind frozen seams, characterisation first, P6 crates, P7 deletion, chat-ui not rewritten | This PLAN (all folders), F16 | [FRESH]; seams [PIN] |
| 68 | docs/file-size-guidelines/map.md | Budgets, ratchet-first, clippy thresholds | All folders (§6), F1 RP-L*, F16-T3 | [FRESH] enforcement; new files enter unbaselined |
| 69 | docs/rust-status-audit.md | Every NOT-DONE row (incl. test gaps, enforcement, canonicalisation, clipboard, PTY hardening) | F1 RP-I/J/L/M (§ rust spec traceability) | [FRESH] fixes written from spec; DONE-row *behaviours* re-proven by fresh tests, pins [PIN] |
| 70 | docs/code-rewrite-p0.md | Frozen contract list, P0 exit, phase gates | Phase 0, §1 pins (all folders) | [PIN] source document; visual baseline **[BLOCKED B0]** (no surface exists) |
| 71 | docs/delegation-playbook.md | Coordinator/worker/verifier roles, ~600-line slice cap, serial merge, combined-tree gate | §3 method, F16-T1 | [FRESH] process |
| 72 | docs/code-agent-redesign.md | Three-region IA, artifacts-over-noise, P1–P7 phases, backend Plan dependency | F5/F6/F12/F10/F11/F7/F8 per §3 | [FRESH]; backend Plan **[BLOCKED B-PLAN]**; Mission Control **[DEFERRED]** post-P5; "extract crates" §5 executed as fresh-write-then-gate (§0) |

Untraced: **0 of 72**. Indexes (`ref/README`, `second/README`, `eng/README`,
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
  status stated. 34 pins registered fresh; no pin value changed.
- **F2 bridge:** Every §1 command (+ preview) reachable through one typed
  wrapper; types mirror Rust exactly incl. enforcement, omitted/proposed,
  preview report, multimodal optionals; drift fails compile/test; local
  wrappers present iff D-LOCAL A.
- **F3 state:** One store owns layout + task-adjacent UI state; concession
  inputs pure/tested (derived-closed ≠ stored); selectors stop stale
  persistence; banner-stack shape exists for F14/F5.
- **F4 session:** Tasks persist/recover under PIN keys with validation and
  synthetic settlement; budgetStatus decides before window-building; account
  transport reserves ids, never retries past first byte; run loop names every
  stop reason, steering at step boundaries only, approvals re-ask on recovery,
  resolver explains itself; instructions refresh on touch within B-PLAN limits.
- **F5 shell:** Three regions resizable/collapsible, persisted per profile;
  inspector concedes by solver, never cliff-hides; switchers by the composer,
  mode frozen per run; tokens light+dark; account/error surfaces name cause +
  alternative; composition root thin/coordinator-owned.
- **F6 conversation:** Grouped steps; collapsed honest tool rows with caps;
  composer outcomes legible/editable; approvals at call site with valid
  choices + free-text decline; stop freezes partial as interrupted turn;
  scroll follows reader.
- **F7 files:** Tree/quick-open/editor survive pane switches; staging guards
  unsaved work; highlighting JS-side; instruction files show loaded counts.
- **F8 review:** Net hunks from journalled before/after (bounded render,
  complete underneath); proposal-vs-git labelled apart; conflicts honest;
  apply/undo are the frozen commands; worktrees creation-time only; PR handoff
  pins branch+commit.
- **F9 search:** Total/omitted/limited stated honestly; proposed searched only
  with a real overlay; cancel works, stale results cannot land; literal
  semantics printed in UI; no index server without a recorded decision.
- **F10 tasks:** Rail rows derive status+elapsed in one pure place, action-
  required precedence, no "hung"; pending inbox aggregates decisions; todo
  strip counts-only and inert without a snapshot; no fake parallel surface.
- **F11 verification:** Owner-scoped terminals re-fit live, never model-
  driveable; preview origin-locked T0/T1-lite with honest overflow; checks
  land as evidence with proposal hashes; replay harness keyless with
  hand-authored oracles.
- **F12 artifacts:** Registry renders diff/plan/check/browser/PR cards from
  typed refs; collapsed = one line; plan loops client-side under B-PLAN;
  media cards only from typed media refs.
- **F13 multimodal:** Gated attach at every door (unknown = constrained,
  never stripped), re-gate at send, pre-send token estimates with basis,
  provenance-labelled derived text beside originals, real-or-indeterminate
  progress with one batch-summary live region, spoken busy refusal;
  backend pipelines requested in writing, not faked. (Done definition:
  sibling spec acceptance V1–V2/B1–B7.)
- **F14 errors-observability:** Coded/phased transport errors; retry table
  never crosses first-byte/cancel; diagnostics subscriber actually wired;
  scoped banners; no secrets in logs.
- **F15 keyboard-focus:** One binding table drives keys/hints/menus; focus
  returns to openers; top-surface-only keys; roving patterns preserved; every
  u7 gap closed or recorded deferred.
- **F16 practices-docs:** `AGENTS.md` one-page map; `SECURITY.md` honest per-OS
  sandbox occupancy; decision notes with alternatives for every hard call;
  ratchet extended + shrink-only; prompt pins by reviewed refresh only.

## 6. File manifest roll-up (every file to CREATE, grouped by folder)

Classes: **CREATE** = new path written fresh in an empty location ·
**MODIFY** = existing surviving-platform file (§0 list) changed fresh for a
spec task · **COND** = conditional create (gate/decision) · **TEST-PATTERN** =
one `*.test.ts` beside each module in that folder (counted as 1 enumerated
entry per folder; actual files = per-module, per folder spec).
Budgets (§1): pure `.ts` ≤300 · `.tsx` ≤250 · hook ≤300/body ≤200 · bridge
≤400 · types ≤400 · CSS/feature ≤400 · Rust ≤300 (watch 450). Shared files
have exactly one owner folder; later folders' edits are tasks against the
owner's file (counted once).

| Folder | CREATE (paths; `{…}` = same directory) | n firm | COND / MODIFY |
|---|---|---|---|
| F1 rust-platform | `crates/code-core/{Cargo.toml,src/lib.rs,src/paths.rs,src/dto.rs,src/excluded.rs,src/policy.rs}` (6) · `crates/code-search/{Cargo.toml,src/lib.rs,src/search.rs,src/filter.rs}` (4) · `crates/code-review/{Cargo.toml,src/lib.rs,src/journal.rs,src/changes.rs,src/proposal.rs}` (5) · `crates/code-vcs/{Cargo.toml,src/lib.rs,src/git.rs,src/github.rs,src/pull_request.rs,src/worktrees.rs}` (6) · `src-tauri/src/code/{mod.rs,protocol.rs,state.rs,projects.rs,files.rs,context.rs,search.rs}` (7) · `src-tauri/src/code/execution/{mod.rs,tools.rs,permissions.rs}` (3) · `src-tauri/src/code/git/{mod.rs,summary.rs,worktrees.rs,pull_request.rs}` (4) · `src-tauri/src/code/checks/{mod.rs,sandbox.rs,snapshot.rs,programs.rs,output.rs,denial.rs,seatbelt.rs}` (7) · `src-tauri/src/terminal/{mod.rs,process.rs,session.rs}` (3) · `src-tauri/src/preview/{mod.rs,webview.rs,inspect.js}` (3) · tests: `src-tauri/tests/{contract.rs,paths_journal.rs}`, `crates/code-core/tests/paths.rs`, `crates/code-search/tests/search.rs`, `crates/code-review/tests/journal_replay.rs`, `crates/code-vcs/tests/git_parsing.rs` (6) | **54** | COND 15: `crates/code-checks/{Cargo.toml,src/lib.rs,src/mod.rs,src/sandbox.rs,src/snapshot.rs,src/catalog.rs,src/programs.rs,src/output.rs}` (8, gate) · `src-tauri/src/code/checks/windows_acl.rs` (1, RP-I7 build verdict) · local fresh (6, D-LOCAL A only): `crates/local-model/{Cargo.toml,src/lib.rs,src/ollama.rs,src/transport.rs,src/definitions.rs}` + `src-tauri/src/code/local_model.rs`. MODIFY 4: `Cargo.toml`, `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `src-tauri/src/clipboard.rs` |
| F2 bridge | `src/code-next/bridge/{index.ts,commands-files.ts,commands-git.ts,commands-changes.ts,commands-execution.ts,commands-preview.ts,wire-session.ts,wire-catalog.ts,wire-files.ts,wire-git.ts,wire-execution.ts,wire-preview.ts,wire-image.ts,approvalPrompt.ts,errors.ts}` (15) + `*.test.ts` pattern (1) | **16** | COND 1: `commands-local.ts` (D-LOCAL A) |
| F3 state | `src/code-next/state/{storeShape.ts,layout.ts,reducer.ts,provider.tsx,selectors.ts,readiness.ts}` (6) + test pattern (1) | **7** | — |
| F4 session | `src/code-next/features/session/{taskRecord.ts,storage.ts,reconcile.ts,byteBudget.ts,checkpoint.ts,modelWindow.ts,historyLimits.ts,budgetStatus.ts,synthesis.ts,modelResolver.ts,modality.ts,promptGuidance.ts,transportAccount.ts,toolExecution.ts,sendLifecycle.ts,runLoop.ts,catalogAccount.ts,useSession.ts,sessionTypes.ts}` (19) + test pattern (1) | **20** | COND 2: `transportLocal.ts`, `catalogLocal.ts` (D-LOCAL A) |
| F5 shell | `src/code-next/{CodeWorkspaceNext.tsx,shell/CodeShell.tsx,shell/WorkspaceToolbar.tsx,shell/InspectorTabs.tsx,shell/InspectorDivider.tsx,shell/concession.ts,shell/surfaceStack.ts,styles/index.css,styles/tokens.css}` | **9** | — (temporary bridge-stylesheet concept from earlier specs is **not created**) |
| F6 conversation | `src/code-next/features/conversation/{ComposerNext.tsx,composerTypes.ts,useComposerStateNext.ts,ComposerControlsNext.tsx,useMentionPickerNext.ts,MentionPickerNext.tsx,mentionToken.ts,ContextTray.tsx,Timeline.tsx,stepsTypes.ts,steps.ts,describers.ts,StepRow.tsx,ApprovalCardNext.tsx}` (14) + `src/code-next/styles/features/{composer.css,timeline.css,approval.css}` (3) | **17** | — |
| F7 files | `src/code-next/features/files/{FilesPaneNext.tsx,FileTreeNext.tsx,CodeViewerNext.tsx,languageGrammars.ts,DocumentEditorNext.tsx,useCodeFilesNext.ts,useCodeDocumentsNext.ts,useSavedProjectsNext.ts,useProjectInstructionsNext.ts}` (9) + `src/code-next/styles/features/{files.css,viewer.css}` (2) | **11** | — (`ProjectSearchNext.tsx` owned by F9) |
| F8 review | `src/code-next/features/review/{ReviewPaneNext.tsx,ProposedChangesNext.tsx,DiffView.tsx,diffLines.ts,patchLines.ts,GitChangesNext.tsx,useCodeChangesNext.ts,useCodeGitNext.ts,WorktreePanelNext.tsx,useWorktreesNext.ts,PullRequestPanelNext.tsx,usePullRequestNext.ts}` (12) + `src/code-next/styles/features/{review.css,pr.css,worktrees.css}` (3) | **15** | — |
| F9 search | `src/code-next/features/search/{ProjectSearchNext.tsx,useProjectSearchNext.ts,searchDisplay.ts,searchTypes.ts}` (4) + `src/code-next/styles/features/search.css` (1) | **5** | — |
| F10 tasks | `src/code-next/features/tasks/{ActivityRail.tsx,TaskRow.tsx,taskBadges.ts,TodoStrip.tsx,todoSnapshot.ts}` (5) + `src/code-next/styles/features/tasks.css` (1) | **6** | — |
| F11 verification | `src/code-next/features/verification/{TracePaneNext.tsx,TraceRowNext.tsx,traceActions.ts,evidenceFileTypes.ts,TerminalPaneNext.tsx,TerminalSessionNext.tsx,terminalSessionModel.ts,useProjectPreviewNext.ts,BrowserPaneNext.tsx,PageInspectionNext.tsx}` (10) + `src/code-next/styles/features/{verification.css,browser.css}` (2) + `src-tauri/tests/code_tools_replay.rs` (1) | **13** | Fixture data sets under `src-tauri/tests/fixtures/code-tools/<scenario>/…` — per-scenario `scenario.json`/`snapshot.yml`/`workspace*/**`/`*.expected.json`, enumerated by F11 spec at build time, not counted as code paths |
| F12 artifacts | `src/code-next/features/artifacts/{artifactTypes.ts,artifactDerivation.ts,ArtifactCardNext.tsx,DiffBundleCardNext.tsx,PlanArtifactCardNext.tsx,CheckArtifactCardNext.tsx,BrowserInspectionCardNext.tsx,PrHandoffCardNext.tsx,useArtifactsNext.ts}` (9) + `src/code-next/styles/features/artifacts.css` (1) | **10** | — |
| F13 multimodal | Per sibling spec (`docs/implementation/multimodal/spec.md`): `src/code-mode/multimodal/{ModalityGate.ts,ClipboardIntake.ts,AttachTray.tsx,TokenEstimate.ts,DerivedText.tsx,multimodal.css}` (6). Root is the sibling spec's choice; harmonisation with `src/code-next/` is a coordinator decision (count unchanged). F2 `wire-catalog`/`wire-image` carry catalog/media shapes; F4 owns `modality.ts` resolver | **6** | — (backend pipelines blocked, not files) |
| F14 errors-observability | `src/code-next/features/conversation/RunActivityLine.tsx` (1) + test pattern (1) | **2** | MODIFY 6 existing platform files: `src-tauri/src/api/events.rs`, `src-tauri/src/api/proxy.rs`, `src/runtime/events.ts`, `src/runtime/retry.ts`, `src/runtime/diagnostics.ts`, `src/runtime/request.ts`. Edits to F4/F6/F10/F11/F5 files counted under owners |
| F15 keyboard-focus | `src/code-next/shell/{keymap.ts,SurfaceStack.tsx}` (2) + test pattern (1) | **3** | MODIFY 3 existing: `src/host/menuItems.ts`, `src/host/MenuBar.tsx`, `src/host/editActions.ts`. `SurfaceStack.tsx` (provider) vs F5 `surfaceStack.ts` (pure decl.) — distinct paths; merge only by recorded decision |
| F16 practices-docs | Docs CREATE 14: `SECURITY.md`, `CLAUDE.md`, `docs/decisions/{README.md,_template.md,2026-12-06-api-error-contract.md,2026-12-06-keyboard-deferrals.md,2026-12-06-code-core-gate.md,2026-12-06-code-review-gate.md,2026-12-06-code-vcs-gate.md,2026-12-06-code-checks-gate.md,2026-12-06-runtime-agent-client-rejections.md,2026-12-06-enforcement-reporting.md,2026-12-06-windows-runner-decision.md,2026-12-06-local-profile-decision.md,2026-12-06-backend-plan-modality-request.md}` | **0 code** (14 docs) | MODIFY existing: `AGENTS.md`, `README.md`, `scripts/check-file-sizes.mjs`. COND 2: `.github/workflows/dependency-lane.yml`, `deny.toml` |
| **Totals** | Firm CREATE code paths: F1 54 + F2 16 + F3 7 + F4 20 + F5 9 + F6 17 + F7 11 + F8 15 + F9 5 + F10 6 + F11 13 + F12 10 + F13 6 + F14 2 + F15 3 = **194** · COND code paths **18** (F1 15 + F2 1 + F4 2) | **194 firm** | MODIFY existing platform code paths **13** (F1 4 + F14 6 + F15 3); MODIFY existing docs/scripts **3** (F16); CREATE docs **14**; COND docs/CI **2** |

Frozen-verify, untouched unless a MODIFY task above names them:
`src-tauri/src/cookies/**`, `src-tauri/src/browser.rs`, `src-tauri/src/folders.rs`,
`src-tauri/src/main.rs`, `src-tauri/src/api/{state,headers,commands,mod}.rs`
(their noted seams — origin check, cookie injection, reserve-before-await —
are pins, rust spec RP-F*), `clippy.toml` (thresholds; lint *enablement* is an
F1 Cargo.toml change), `packages/chat-ui/**` (B-UI), GPUI out of scope.

## 7. Totals

- **Folders:** 16 implementation folders (+ Phase 0 governance). Folder specs
  exist for all 16 (F13 spec'd by sibling agent; verified §8); outstanding
  only: README folder-list amendment recording F13 (coordinator/F16).
- **Tasks (plan grain):** Phase 0: 5 · F1: **107** (RP-A…RP-M, rust spec) ·
  F2: 5 · F3: 4 · F4: 9 · F5: 5 · F6: 6 · F7: 4 · F8: 4 · F9: 4 · F10: 4 ·
  F11: 5 · F12: 4 · F13: 20 (M-01…M-20, sibling spec) · F14: 4 · F15: 2 ·
  F16: 4 → **196 tasks** (107 in F1 at full detail; folder-spec checklists are
  the authoritative detail for F2–F16 and may subdivide these).
- **Files:** 194 firm CREATE code paths + 18 conditional + 13 MODIFY-existing
  code paths (§6 arithmetic shown there). Docs: 14 CREATE (F16) + 3 MODIFY +
  this PLAN & rust spec (rewritten in place) + F13 spec when delivered.
  Fixture data files (F11) enumerated by that folder's spec at build time.
- **Traceability:** 72/72 corpus files traced (§4); 0 untraced.
- **Blockers/decisions:** B0, B-PLAN, B-LIVE, B-MAC, B-WIN, B-SIGN, B-CAT,
  B-UI, B-GOOGLE + decision D-LOCAL (§2) — none hidden inside tasks.

## 8. Verification of this plan (paths, counts, commands)

Run 2026-12-06 against the working tree (all results reproduced by the
commands named; recount at Phase 0):

- Corpus: `docs/reference-agent-map/` 18 `*/map.md` + `second-agent-map/` 19 +
  `engineering-deep-map/` 17 + `multimodal-masscode-map/` 12 = **66 maps**;
  plus `reference-agent-map/00-web-research.md`, `file-size-guidelines/map.md`,
  `rust-status-audit.md`, `code-rewrite-p0.md`, `delegation-playbook.md`,
  `code-agent-redesign.md` — all exist; **72 traced** (§4).
- Absent (creation locations): `src/code-next/`, `src/code/`,
  `src-tauri/src/code/`, `src-tauri/src/terminal/`, `src-tauri/src/preview/`,
  `crates/code-search/`, `crates/local-model/` — `crates/` is an empty
  directory. `docs/implementation/multimodal/spec.md` **does** exist (sibling
  agent, 105 lines: 6-file manifest, tasks M-01…M-20).
- Present platform (cited §0/§1): `src/host/{HostApp.tsx,MenuBar.tsx,menuItems.ts,editActions.ts}`,
  `src/runtime/{api,request,retry,events,diagnostics,encoding,id,index}.ts`,
  `src-tauri/src/{lib.rs,main.rs,browser.rs,clipboard.rs,folders.rs}`,
  `src-tauri/src/api/{mod,commands,state,headers,events,proxy}.rs`,
  `src-tauri/src/cookies/{mod,model,store,tests}.rs`, `Cargo.toml`,
  `src-tauri/Cargo.toml`, `clippy.toml`, `scripts/check-file-sizes.mjs`,
  `package.json`, `AGENTS.md`, `README.md` — all exist.
- `src-tauri/src/lib.rs` registers exactly 7 platform commands (listed §0
  rec. 3) behind the `"main"` label gate; root `Cargo.toml` is a workspace
  with the single member `src-tauri`; `src-tauri/Cargo.toml` pins
  edition 2024 / rust-version 1.92 / publish=false.
- Folder specs present: `docs/implementation/{rust-platform,bridge,state,session,shell,conversation,files,review,search,tasks,verification,artifacts,multimodal,errors-observability,keyboard-focus,practices-docs}/spec.md` (16).
- Manifest counts in §6 were summed folder-by-folder from each folder spec's
  manifest section (F2–F16) and the rust spec manifest (F1); shared files
  counted once under their owner (noted in §6).
