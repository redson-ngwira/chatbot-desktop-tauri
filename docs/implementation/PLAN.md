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
  Tauri command names/shapes (§1: 27 firm `code_*` + 4 preview = 31 firm
  pins, + the conditional `code_worktree_create` on P14 ratification,
  flow-fix F-04; former `code_local_*` removed under D-LOCAL=B, §2),
  IndexedDB database/store/scope keys, layout key shape, review-journal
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
  **[REJECTED]** explicitly not built (rationale + implemented alternative
  stated). **There is no parking tag** (2026-12-06 undefer revision, §9
  closure table): work that depends on later work is sequenced —
  `[FRESH]`/`[PIN]` with its concrete folder/phase named in §3 (new late
  folders F17–F22 execute before F16b) — and a task whose source map or a
  security invariant forbids its original form is `[REJECTED]` with the
  alternative implemented. "No proven need / no consumer yet" is not a
  status and not a rejection rationale.
- Status mapping (undefer revision, replacing BL-11): folder-spec work on
  an *internal* dependency (another folder, a decision note, a seam
  experiment) is **to-implement, sequenced in the named later folder**
  with the dependency task named; folder-spec work on a §2 entry
  (B-PLAN/B-CAT/B-MAC/B-WIN/B-SIGN/B-LIVE/B-UI/B-GOOGLE) is
  **[BLOCKED]** and must point at its in-plan proposal/contract/
  experiment task (§2 row). D-LOCAL is **DECIDED (B, 2026-12-06, §2)**
  and is no longer an open blocker (BL-11 mapping, updated): its local
  tasks are rejected/absent, account transport only. Every spec Status
  section tags each blocked task with its §2 ID — bare "blocked" is a
  spec defect.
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
   and the three former `code_local_*` commands are **removed under
   D-LOCAL=B (decided 2026-12-06, §2)** — the freeze list is amended by
   that decision and they are not pins. Five terminal
   host commands are additive pins beyond the firm pins (§1, M-13; the
   conditional `code_worktree_create` pin is flow-fix F-04).
4. **Root harmonisation + multimodal folder.** The 7 multimodal maps
   (set 4, 01–07) have no folder in `docs/implementation/README.md`. This
   plan adds folder 13 `multimodal/` with spec
   `docs/implementation/multimodal/spec.md` (verified §8: 7-file manifest;
   task count per its Status section, §7). **Binding root decision (X-01, recorded
   2026-12-06 revision):** the Code tree root is `src/code-mode/` — the
   folder-spec majority — for **every** folder; this PLAN's earlier
   `src/code-next/` paths are retired (historical mention only, §0/§8/§9),
   and multimodal is no longer singled out as the discrepancy. No
   multimodal code starts before its spec (now satisfied) and F2/F4/F6a.
5. **Local profile dropped — D-LOCAL=B (decided 2026-12-06, §2).** User
   decision: "drop it" — backend provides inference, account transport
   only. No former local-model code is reused or presumed, and no fresh
   local/Ollama profile is built. Options A/C in §2 are historical
   not-chosen alternatives; folder local tasks are rejected/absent
   (§3/§6).

## 1. Frozen contracts (creation pins for fresh code)

Source: `docs/code-rewrite-p0.md` (frozen list) + surviving platform code.

- **Commands (31 firm pins; +1 P14-conditional pin).** 27 firm `code_*`
  (30 formerly listed − 3 removed `code_local_*` under D-LOCAL=B; +
  conditional `code_worktree_create`‡ = 28 names when P14 ratifies):
  `code_stage_document`, `code_changes`,
  `code_review`, `code_undo`, `code_forget_edit`, `code_project_context`,
  `code_open_folder`, `code_root`, `code_projects`, `code_reopen_project`,
  `code_list_files`, `code_read_file`, `code_read_document`, `code_find_paths`,
  `code_search_files`, `code_project_matches`, `code_git_status`,
  `code_git_action`, `code_pull_request_context`, `code_open_pull_request`,
  `code_worktrees`, `code_switch_worktree`, `code_worktree_create`‡,
  `code_begin_run`,
  `code_prepare_tool`, `code_execute_tool`, `code_end_run`,
  `code_execution_capabilities`. Preview (4 firm): `code_open_preview`,
  `code_control_preview`, `code_inspect_preview`, `code_close_preview`.
  27 + 4 = **31 firm pins**. ‡ Created only on
  practices P14 ratification in 16a, before F8 (rust RP-D7; refused ⇒
  absent, switch-only permanent). Command count is
  decision-parameterised only for `code_worktree_create` (and the
  recorded `code_project_matches` gate, §0 rec. 3): 28 `code_*` names
  when P14 ratifies (27 when refused; −1 more if the project-matches gate
  is declined) — no local addition under any live option, D-LOCAL=B
  decided (§2). **Terminal pins (additive, beyond the firm pins):**
  `terminal_start`, `terminal_write`, `terminal_resize`, `terminal_close`,
  `terminal_list` (RP-F9a shapes; bridge `ports/terminal.ts`).
  **Spill pin (additive, F22):** `code_read_spill` (rust RP-U18;
  bridge `ports/spill.ts` only). **External-editor pin (additive,
  F21):** `code_open_external_editor` (rust RP-U23; bridge
  `ports/hostSeams.ts` only); all other flow-fix host seams
  (RP-U22/U24/U25/U26/U27/U28) are IPC-only with no new command
  string. Extensions/delegation/parallel/actuation ride the existing
  commands with additive fields. Platform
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
  sandbox | capability-denied | cold-start-html | unknown` (local codes
  rejected/absent under D-LOCAL=B, decided 2026-12-06); bridge `faults.ts` mirrors it exactly and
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
  before any await in `src-tauri/src/api/commands.rs`; project
  `hooks.json` never executed (internal typed checkpoints only, ref-13
  pattern 6); MCP secrets/cookies only in Rust, never webview JS; spill
  store private (`0700`, app-data, never inside a project tree); browser
  actuation only via the closed action enum + per-origin policy
  (eng-12b), never model-supplied JS by default.
- **Toolchain.** `rust-version = "1.92"`, edition 2024, `publish = false`;
  Node ≥24; no paid services; no new dependency without its sequenced
  folder occasion (rust spec RP-K5 folder map, eng-02); file budgets from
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
| B-PLAN | Backend Plan mode: `POST /api/agent/turn` rejects client-supplied system prompts (redesign §7; ref 12; eng 08) | Server-enforced Plan mode, server plan artifacts/feedback, mid-run instruction refresh on account path, real `todo_write`/`exit_plan_mode` tools | Backend decision/change — **user/backend decision required** | Client-only design: versioned transcript-tail mode guidance, plan as client artifact with marker protocol, refresh-on-touch within account payload limits. In-plan tasks: Phase-0/F16 backend-request note (F16-T2), F18 child-contract experiment (RP-U6/S2-12), F12-T3 client plan card |
| B-LIVE | Live account turn / OAuth / Work verification needs explicit user authorisation + configured backend (repo agreement; no billable requests) | Any "live-verified" claim (session transport, catalog, Google sign-in) | User authorises a live exercise window | Keyless scripted transports + replay fixtures (d3, F11/F16) verify below the live seam; gates report "implemented-unverified". In-plan experiments: F0-T6 replay oracle, F18 RP-U6 scripted child, F20 RP-U10 probes, F21 Google/OAuth verification leg under the authorised window |
| B-MAC | macOS verification: no Mac hardware/CI evidence here | Seatbelt runner proof (RP-I5), GUI-PATH/PATHEXT assertions, APFS fence proof, off-Linux clipboard proof | macOS machine or CI runners (RP-I13) + per-OS smoke runs | Code written `cfg`-correct, SBPL pure-tested on Linux; enforcement reports `unavailable-by-policy` until verified. In-plan tasks: RP-I13 CI legs, RP-U14 F_FULLFSYNC probe, RP-U10/U11 screenshot/actuation probes |
| B-WIN | Windows verification + runner decision | Restricted-token/MXC runner (RP-I7), ConPTY orphan proof, `fs::rename` sharing-violation empirics | Product decision on RP-I7 options (user) + representative Windows machines; possibly signing (B-SIGN) | Fence fixes (RP-I6) land as pure functions; runner reports `unavailable`; terminal never described as confined. In-plan tasks: RP-I7 decision, RP-I13 legs, RP-U14 windows-sys probe, RP-U12 ConPTY leg |
| B-SIGN | Signing/notarisation credentials (Apple Developer paid enrolment; Windows OV/Azure Artifact Signing) | Removing SmartScreen/Gatekeeper first-launch friction; elevated-helper Windows option | User procures credentials; CI secrets in publish jobs only | Unsigned releases with `docs/releases.md` warnings (status quo). In-plan tasks: RP-I12 enumerated steps, F16 SECURITY.md occupancy record |
| B-CAT | Backend catalog must supply modality/limit fields (set-4 map 07 schema: modalities, per-modality caps, token accounting) | Multimodal gating beyond client defaults; exact per-model image/PDF token estimates | Backend supplies fields, or user accepts client-default ceilings | Tri-state unknown handling: absent = unknown/constrained, client transport ceilings as fallback, never invented provider maxima. In-plan tasks: bridge B-C12, F16 backend-request note, F22 client resize (removes the resize leg of this dependency) |
| B-UI | Shared `chat-ui` renderer changes are website-first (`packages/chat-ui/` in this repo is a verbatim snapshot; bulk is in `../website/packages/chat-ui`) | Markdown/scroll/copy/attach improvements inside chat-ui components; bundle-download/library surfaces | Website-repo change + `npm run ui:sync` re-copy (its own slice) | Code-local equivalents under `src/code-mode/` only; never fork the snapshot. In-plan tasks: F22 website-first slice (session I2-4a…c + ui:sync drift guard F16-T2) |
| B-GOOGLE | Google sign-in for desktop unverified (the `open_google_sign_in` command exists in `src-tauri/src/browser.rs` with strict ticket validation, but end-to-end desktop flow is unproven) | Any OAuth-dependent Code flow claim | Backend/desktop OAuth verification pass (with B-LIVE authorisation) | Account surfaces state honesty (signed-out/error states) without claiming Google works. In-plan task: F21 verification leg (ticket-validation fixtures now, live leg inside the B-LIVE authorised window) |
| B-REPORT | No human-supplied security reporting route exists yet (practices P2/P2b) | SECURITY.md P2 completion claim | User supplies the reporting route (address/portal) | Interim route in SECURITY.md (16b); P2 stays implemented-unverified for the route leg until supplied. In-plan task: P2b request filed in 16a Phase-0 pack |
| **D-LOCAL** | **DECIDED (B — drop)** recorded **2026-12-06**: user decision "drop it" — backend provides inference, account transport only. Local/Ollama profile dropped entirely; no former local code assumed or reused, no fresh local profile built | Nothing open. Former `code_local_*` commands, local transport/catalog UI, and local-model crate tasks are rejected/absent (§3, §6) | Recorded: this row + practices decision note `2026-12-06-local-profile-decision.md` in Folder 16a (Alternatives A/C rejected); §1 freeze amended accordingly (3 `code_local_*` pins removed) | None — account-only is the shipped shape; no fallback local path |

**D-LOCAL options — DECISION RECORDED: B (2026-12-06).** These letters
are the single normative set everywhere (session §D7.1/LP-1 aligned,
G-05/X-10); A and C below are **historical not-chosen alternatives**,
retained only as the rejected record — do not build them:
- **A — Fresh Ollama-native profile, loopback-only [HISTORICAL, NOT
  CHOSEN — rejected 2026-12-06].** Would have created fresh:
  `crates/local-model/` (5 files, §6 COND) + host adapter
  `src-tauri/src/code/local_model.rs` (1) + `code_local_*` commands +
  session `loop/localTurn.ts` (COND) with consumer
  `catalog/localCatalog.ts` (COND, A/C only — flow-fix F-09; absent
  under B) + bridge `ports/localRuntime.ts` (COND).
  Scope: `/api/chat` NDJSON with adapter-side accumulation
  (content/thinking/tool_calls retained), capability via `/api/show`
  (never tags), endpoints `/api/tags` + `/api/ps`, context resolution
  running > `num_ctx` > **2,048** fallback minus `clamp(window/4, 256,
  8192)` reserve, loopback `127.0.0.1:11434` only, cookies never
  forwarded, **no model pull/create/delete in v1**. llama.cpp-server,
  LM Studio, and embedded in-process inference are **[REJECTED] for v1**
  (revisit only on the map15 second-consumer trigger). Cost: ~8
  conditional paths + ongoing local-model surface.
- **B — Drop local profile [CHOSEN — DECIDED 2026-12-06].** Ship
  account-only: backend provides inference, account transport only.
  Amend §1: the three `code_local_*` pins are removed by recorded
  decision; conditional paths in §6 are deleted from the manifest;
  session has one transport. Cost (accepted): users without an
  account/backend lose Code mode entirely.
- **C — Defer with seam [HISTORICAL, NOT CHOSEN — rejected
  2026-12-06].** Would have designed account-only now; kept the
  conditional paths enumerated but uncreated; revisited when a driver
  exists (local-model demand, offline requirement). Risk: seam may
  drift; mitigated by the conditional manifest staying in this PLAN.
  Under C, F1/F2/F4 "complete" meant *recorded absence* of the
  conditional paths — the sole exception
  to README rule 2, accepted here (BL-08) [historical only].
Decision taken 2026-12-06: **B**. This plan builds account-only; A/C
are not assumed, sequenced, or available as fallbacks.

**Split-half rule (BL-04):** a task with an implementable client half and a
blocked producer/backend half is split into two tasks (one `to-implement`,
one sequenced-later or §2-`blocked` task) at spec level;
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
is sequenced in PLAN F21 (rust RP-U13 fuzz targets for the journal/
search/path parsers F1 creates, with RP-A12-gated seeds); everything
else in x1 §Transferable not named here is **[REJECTED]** as Bun-scale machinery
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
- F0-T2 D-LOCAL decision **recorded B (2026-12-06, §2)** — **sole
  recording owner: Folder 16a practices seam** (decision note
  `2026-12-06-local-profile-decision.md`, Alternatives A/C rejected);
  this line and rust RP-E7 are pointers to that record (RP-E7 records
  final **B** in F1). F1 WS-E8/E9 and F2/F4 local tasks are
  rejected/absent under B — no longer gated, closed by the record.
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
  keyboard remapping decision recorded before merge-gating (Folder
  15a; remapping implementation sequenced in PLAN F21).
Exit: B0 cleared or waived in writing; **D-LOCAL decided (B recorded)**
— 16a is the sole recording owner, F0-T2/RP-E7 are pointers, RP-E7
records final **B** in F1, WS-E8/E9 local parts rejected/absent
(flow-fix F-09 as superseded by the 2026-12-06 B decision; no
temporary-C fallback); F0-T6 green (may
complete at Folder 1 exit, before Folder 2).

### 3.1 Folder 1 — `rust-platform/` (FIRST code folder; governs `crates/*`, `src-tauri/src/code|terminal|preview/**`, Rust host seam)
Depends on: Phase 0 (16a seam + F0-T6 defined). Blocks: all other folders
(they consume its commands/DTOs). Also lands RP-A9 (origin exposure),
RP-A10 (C-OBJECT per trait), RP-A11 (Tauri capability audit —
`capabilities/main.json` + explicit `tauri.conf.json` list), RP-A12
(fixture redaction gate, Rust side).
Order (rust spec WS-A…WS-M, **115 tasks** at F1 proper — §7 rust total
147 incl. RP-D7 + WS-U/flow-fix tasks):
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
(WS-F…WS-M) written fresh in new host modules. WS-E8/E9 local parts are
**rejected by the recorded D-LOCAL=B decision (§2, 2026-12-06)** — no
fresh local crate or adapter is created; RP-E7 records B.
RP-D7 (worktree-create, WS-D reopen-before-F8 slot) lands before F8
only on P14 ratification in 16a (§3.8); refused ⇒ no pin (flow-fix
F-04).
Exit: rust spec §"done definition" (gates passed or rejected-by-note per
crate with the host alternative standing; commands §1 registered fresh;
no pin changed).

### 3.2 Folder 2 — `bridge/` (`src/code-mode/bridge/**`, 17 firm files + test pattern; ports/shapes split per bridge spec manifest; `ports/localRuntime.ts` rejected/absent under D-LOCAL=B)
Depends on: F1 RP-A2 (protocol home) for shapes/ports skeleton + **F14a**
(errors E1 coded-error seam + RP-I1 enforcement payload shape); **F2a**
(ports + session/catalog/files shapes) then **F2b** reopens after RP-I1
(enforcement), RP-F7 (search payload), RP-F8 (preview report) for the
wire types that carry them — F2 is not declared complete at F2a (S-09).
**F2b completes immediately after F2a, before F3a** (all payload deps
are F1 tasks, already complete); **F4's "F2a" dependency includes the
B-F6 enforcement/search shapes** (flow-fix F-13).
- F2-T1 Typed wrappers per command group (files/git/changes/execution/preview/terminal); names/shapes = §1 pins (27 firm `code_*` + 4 preview = 31 firm, + P14-conditional `code_worktree_create`, + 5 terminal; `code_worktree_create` wrapper is B-U5 leg A, P14-conditional; no local wrappers under D-LOCAL=B).
- F2-T2 Wire type modules (`shapes/{session,catalog,media,project,proposal,versioning,run,preview}.ts`) mirroring Rust DTOs exactly, incl. enforcement triple, search `proposed`/`omittedCount`, `ReconcileVerdict`, per-field provenance, `pdfHandling`, reasoning levels (bridge B-F6/B-C6/B-C8); catalog keeps fetched modality/limit fields (tri-state, B-CAT fallback).
- F2-T3 Approval prompt builder (pure, B-F3 option table) + `faults.ts` as an exact mirror of the single errors-E1 union (owner F14a; no second taxonomy, X-03) incl. TS-side `willRetry`. The `seenChunk` gate is F14a's (`src/runtime/request.ts`); F2 acceptance cites it by link, never requires F14b evidence (G-07).
- F2-T4 `ports/localRuntime.ts` — **REJECTED/absent under D-LOCAL=B**
  (decided 2026-12-06, §2): no port file, no conditional manifest row;
  former `code_local_*` wrappers are not built (BL-08 as superseded).
- F2-T5 No direct `invoke` outside bridge (except recorded platform seams in `src/runtime/api.ts`); barrel-only public surface.

### 3.3 Folder 3a — `state/` seam (`src/code-mode/store/**`, 8 firm + test pattern; before Folder 4 — S-06)
Depends on: F2a. Folder 3a lands ST-01…ST-09, ST-11…ST-19 minus ST-10's
derivation body; **Folder 4a** (in §3.4) lands ST-10 derivation inputs and
state A-08 is checked at Folder 4 end, not Folder 3. **ST-10
structural-inputs rule (flow-fix F-12):** F3a `summaries.ts` defines its
input structurally from ST-10's field list and imports nothing from
`session/`; F4a `record/schema.ts` must satisfy that shape (A-08).
- F3-T1 Fresh store (context+reducer, no new dependency; 8-file manifest: `index.ts`, `preferences.ts`, `preferenceAdapter.ts` sole storage toucher, `selection.ts`, `readiness.ts`, `summaries.ts`, `provider.tsx` sole React file, `useStore.ts`).
- F3-T2 Layout storage (key = PIN) at the **frozen shape
  `{width, inspector, tasks}`** (width clamped 320–760, default 460):
  stored flags are preferences only; derived-closed visibility and any
  percent value are shell-solver ephemeral state, **never persisted
  here** (G-43/X-07 recorded branch); unknown fields preserved on write;
  tolerant read per the state malformed table. Concrete profile ids:
  account id from construction props (sole live profile under
  D-LOCAL=B); former local `redchats:desktop-local:v1` is
  rejected/historical, never created (ST-21 retagged);
  no profile choice is persisted across restart (ST-21).
- F3-T3 Selectors per pane; profile-change reset owned by `provider.tsx`;
  readiness latch with frozen actions `readiness/ready|failed|reset` —
  **session bootstrap is the only setter** (ST-06/ST-20), store owns state.
- F3-T4 Banner *slices* only: the `Banner` type is owned by errors
  (F14a, X-13 — `{id, scope, message, retryAction?: {label, actionId},
  dismissible}`, data only); the store holds/dispatches slices, errors'
  `BannerStack.tsx` is the single renderer.

### 3.4 Folder 4 — `session/` (`src/code-mode/session/**`, 20 firm files incl. new `store/draftAdapter.ts` + test pattern; station subdirs per session spec; `loop/localTurn.ts` and `catalog/localCatalog.ts` rejected/absent under D-LOCAL=B — account transport only)
Depends on: F2a (incl. B-F6 enforcement/search shapes, flow-fix F-13), F3a, F14a (E1 codes/`seenChunk`). Owns task/session truth.
Includes **Folder 4a**: ST-10 derivation inputs (`record/schema.ts`
guarantees `TaskSummary` input fields; shape+derivation in store
`summaries.ts`) — state A-08 checked here.
- F4-T1 Storage fresh (IndexedDB keys = PIN; validation/repair separated; coalescing writer with envelope `rev`; legacy read-through, IDB-wins precedence).
- F4-T2 Reconcile + checkpoint projection (compaction = projection, never deletion; producer stamps; synthetic settle with the §D2a marker literals — PIN; approval-recovery allowlist of §D2).
- F4-T3 Single `budgetStatus` + group-atomic model window + history limits with §D3 constants (overhead 3,200 B, 55% promptBytes, 7%/18% sub-caps; 224 KiB/2 MiB local ceilings are local-only, rejected with B — historical session §D3 accounting, not built; 148K outer bound as client ceiling, per-model fields B-CAT). Consumers: shell S-23 slot + conversation C-37 `ContextUsage` renderer (exact-vs-heuristic labelled).
- F4-T3a **Session-seam prerequisites owed to frontend specs** (frontend revision §7; flow-fix F-07 — owned tasks now in session spec): `budgetStatus` exact/heuristic fields; title/archive/favorite write-back (session S2-20; tasks T-13); task-content query seam (S2-21; tasks T-11); goal record (S2-22; tasks T-16); draft-survival storage (S2-23; conversation C-42); steering admission facts (S2-2 delivery phase — **`rejected-to-end-of-turn` is conversation-derived presentation, not session state**); compaction entity emission (conversation C-46 fold at `turn/end`, existing S5 duties); attachment manifest fields + secrets screen (multimodal M-28, existing T1/MC duties); `read_pdf` bbox chunk path or an explicit blocked verdict (multimodal M-16/M-29, files F-21). Summary **creation** (conversation C-46 new-from-summary) is session S2-24 sequenced in **F18 with the S2-8 fork** — not an F4 completion item. F4 is declared incomplete until each F4-owned item above is either implemented here or recorded blocked with its backend prerequisite named.
- F4-T4 Account transport only (NDJSON over `src/runtime/request()`; reserve-before-await; never retry past first byte; overflow-retry as new logical request, STR-3). Local consumer/producer (`catalog/localCatalog.ts`, `loop/localTurn.ts`) **rejected/absent under D-LOCAL=B** — no local transport.
- F4-T5 Run loop (eng-04 rules TS halves: stop reasons §D2a, abort re-checked after every enumerated await, step-boundary steering Steer>Mailbox, settled-before-release; job notices/drain S2-9…S2-11).
- F4-T6 Approvals/waiters by callId with full lifecycle (resolve-once, drop-removes, resolved-elsewhere clears, stop resolves `skip`) + recovery re-ask (never auto-approve).
- F4-T7 One pure model resolver `resolveCodingModel(catalog, savedId, {profile, accountDefaultId, locallySelectedId})` (explicit reasons; unknown tools = unknown) + catalog hooks (`(accountHash, origin)` cache via RP-A9, attempt-generation guard, stale-while-revalidate).
- F4-T8 Instruction fetch/refresh-on-touch (SHA-256 chain digest; account replacement snapshot if the backend accepts it, else framed-delta fallback — P8-2 decides by fixture, not assumption, BL-09) + versioned mode-guidance constants (B-PLAN fallback); prefix stability.
- F4-T9 Synthesis triggers at safe boundaries (never consume pending follow-up mid-batch; attempt marked `synthesisAttemptThrough` before the call).

### 3.5 Folder 5 — `shell/` (`src/code-mode/shell/**`, 11 files per shell spec manifest as revised) — **seam folder** (S-05)
Depends on: F3a, F4. **F5 is a seam folder:** it lands the frame, solver,
surface host, and tokens against *fixture panes* (two throwaway panes
exercising mounted-hidden identity and concession); its V1/B1 acceptance
(widths, hide/show identity) is **re-checked at the post-F11 integration
gate** and F5 is not declared complete against V1/B1 until real panes
mount — the greenfield tree has no existing panes to adapt (redesign P1
adapter language does not transfer; "slots only" sequencing deleted).
- F5-T1 Three-region shell (task rail / conversation / inspector), resizable+collapsible, layout persisted at the frozen F3 shape (solver percent/derived state stays ephemeral here, never written by state).
- F5-T2 Inspector tabs (`SurfaceHost.tsx` owns the strip, consuming F15a's roving-tabindex contract — X-06) + concession behaviour from the pure solver in `RegionLayout.ts` (derived-closed ≠ stored preference).
- F5-T3 Toolbar/profile switch (account only — local switch rejected under D-LOCAL=B; mode frozen per run); design tokens light+dark.
- F5-T4 Account/signed-out/error surfaces with cause class + working alternative.
- F5-T5 Composition root (`CodeModeRoot.tsx`) coordinator-owned (playbook), wiring only; mounts the F15a-owned surface-stack provider (one owner, X-05) — shell declares no second precedence list.

**Folders 6-pre / 6a (before Folder 6 — S-03/S-04):** 6-pre = files path
provider slice (F-11 provider + F-02 ranking model) so the conversation `@`
picker has its provider before it consumes it (remaining files tasks stay
in §3.7). **6a (no separate pass or files, flow-fix F-13)** = F4
`session/catalog/modalityGate.ts` (created in F4) + bridge
`shapes/media.ts` attachment types (created in F2). The **session-owned**
pure modality decision in `modalityGate.ts` (occasions
attach/retry/switch/heal/profile/resume/send — X-09 single decision)
plus those attachment/ref types serve the composer tray and F12 media
cards; multimodal presentation (`ModalityGate.ts`) renders that verdict
and owns no second decision.

### 3.6 Folder 6 — `conversation/` (`src/code-mode/conversation/**`, 20 firm as revised)
Depends on: F4 events, F5 slots, 6-pre provider, 6a attachment types.
- F6-T1 Timeline grouped steps (raw calls collapsed, expandable; `steps.ts`/`describers.ts` pure).
- F6-T2 Tool-call rows: six states pending→running→unknown, head/tail caps + omission counts, grouped reads.
- F6-T3 Composer submit plane (send/queue/steer honest to F4 reality; seat swap by draft content; IME/paste handling).
- F6-T4 Approval card at call site (ticket-shaped choices only; decline reason preserved); `@`-mention picker + attached-context tray.
- F6-T5 Streaming text: tail-commit, reader-attributed scroll (**48 px threshold** adopted — `FOLLOW_THRESHOLD_PX = 48`, V-05; constant owned by conversation spec via sibling revision), freeze partial output on stop as interrupted turn.
- F6-T6 Queued-follow-up card (honest timing labels, edit-back via restore-draft); message actions copy raw/plain (edit/fork backend-gated — not faked).

### 3.7 Folder 7 — `files/` (`src/code-mode/files/**`, 10 as revised; search pane counted in F9; path-provider slice landed earlier as 6-pre)
Depends on: F2, F4. - F7-T1 Tree + tabs (mounted identity; no state loss on pane switches).
- F7-T2 Viewer (highlight.js pipeline; grammar registration extracted to `languageGrammars.ts`).
- F7-T3 Editor/staging with unsaved-state handling (64 KiB PIN); document open/read incl. derived-text display hooks for F13.
- F7-T4 Quick-open surface (ranking exact>prefix>name>path; provider already landed as 6-pre) + saved-projects + instruction-files view (loaded-count legibility, priced per source — T-12).

### 3.8 Folder 8 — `review/` (`src/code-mode/review/**`, 8 as revised)
Depends on: F1 journal contract (PIN), F2.
- F8-T1 Net-diff hunks from journalled before/after (pure hunk model in `HunkDiff.tsx`, the single derivation exported to artifacts — X-17; 3-line context; capped rendering, stored text never truncated). Git patches are a distinct derivation, never substituted for journalled hunks.
- F8-T2 Proposed/applied/conflict groups; proposal-vs-git diff separation explicit.
- F8-T3 Apply/undo/forget via frozen commands; conflict wording = verify-in-workspace.
- F8-T4 Git status/commit UX; **worktrees panel: list + guarded switch only** (R-09; worktree creation follows the practices P14 ratify/refuse gate recorded in 16a on proposed `code_worktree_create {root, name, branch, baseRef}` — ratified in 16a ⇒ one added rust task in F1 WS-D (reopen-before-F8 slot, RP-D7) + one bridge wrapper task in `ports/versioning.ts` (B-U5 leg A) + §1 pin `code_worktree_create` added (35th code pin) + bridge A-01 count amended, creation UI ships here; refused ⇒ switch-only is the permanent end state. Until P14 ratifies, R-10 creation stays **blocked-on-P14**, not to-implement-in-F8. Either verdict completes P14, X-15/BL-10/R-10, flow-fix F-04). Cleanup regime (chosen, one only): **refuse-removal-while-bound-or-dirty + per-repo cap, surfaced in UI; aged-tree sweeping/keep-forever/count-deletion [REJECTED]**. PR handoff (pin branch+commit; no invented PR polling).

### 3.9 Folder 9 — `search/` (`src/code-mode/search/**`, 6 as revised)
Depends on: F1 `code-search` crate (WS-S) + host wrapper **RP-F7** (not Folder 7 — S-04). - F9-T1 Project search UI: total/omitted/limited footers, proposed badge only with real overlay.
- F9-T2 Literal semantics printed in UI; include filter; scope label.
- F9-T3 Cancellation wired (generation guard; stale results cannot land).
- F9-T4 Regex/semantic/AST modes sequenced in PLAN F22 (rust RP-U19 index/BM25 experiment, RP-U20 regex, RP-U21 one pinned grammar; local-only, no server index — the recorded F22 decision). F9 itself ships literal-only with the semantics printed.

### 3.10 Folder 10 — `tasks/` (`src/code-mode/tasks/**`, 7 as revised)
Depends on: F4, F5 rail slot. - F10-T1 Task list/rows with derived status+elapsed (pure `taskStatus.ts`; precedence action-required > running; honest unknown/stale — never "hung").
- F10-T2 Pending-inbox derivation (`PendingInbox.tsx`; approvals across tasks; done-unseen state).
- F10-T3 Todo strip: **not in this folder** (S-11/X-08) — component + snapshot type are owned by Folder 12 (artifacts A-06); Folder 10 provides only rail/inbox. Until a backend todo tool exists the strip renders nothing (no faked producer).
- F10-T4 Parallel-agent/Mission-Control surfaces sequenced in PLAN F18 (rust RP-U5/U6 scheduler + subagents, session S2-12/S2-13, tasks T-09 MissionControl rendering only scheduler-supplied records; §4 row 12).

### 3.11 Folder 11 — `verification/` (`src/code-mode/verification/**`, 9 pane files as revised; replay driver counted under F1)
Depends on: F1 terminal/preview/checks contracts (RP-F9a terminal pins).
- F11-T1 Terminal pane lifecycle designed-explicit (owner-scoped ids in Rust, hidden-but-live re-fit on show, scope-change confirm-or-preserve; never unmount-to-hide); session model extracted pure.
- F11-T2 Browser preview stays T0/T1-lite (origin lock, no-IPC gate = PINs; pull-based console with honest overflow totals); **user-driven element pick ships here** (user gesture only, origin-locked, bounded Rust-validated payload, tray chip labelled user-selected — verification V-22 as revised; host injection half = rust RP-U27 reopening `preview/webview.rs` in F11, no new file/command, flow-fix F-03); **agent-harvested picks/actuation stay behind the V-12 seven-gate checklist in PLAN F20**, never faked as pending context.
- F11-T3 Trace pane (filters, durations incl. running, evidence open-action rules); evidence classifier sits **inside** the single `EvidenceRefs` model (command/exit/duration/bounded IO/proposal hash — X-17), not a second evidence type.
- F11-T4 Check results as evidence (single `EvidenceRefs` model) feeding F12.
- F11-T5 Replay harness **extension** (driver + the three Phase-0 scenarios were created in F0-T6/F1; here: fault replay E18 per errors spec, gated on the V-24…V-27 redaction tasks — T-04/T-16) — feeds F16 records. Oracles never auto-rewritten. **Also owns (flow-fix F-06/F-16):** the F5 post-F11 V1/B1 recheck against real panes (reported in the F11 gate; closes F5's folder-end denominator per §5) and the RP-A12 planted-secret proof leg (V-26, re-gated at 14b with E21).
- Browser actuation (T2): sequenced in PLAN F20 (rust RP-U10 experiment→implementation behind the enumerated 7-prerequisite gates listed in verification V-12; no CDP parity claimed for Tauri webviews — a claim without all seven gates is a defect, and a failed experiment leg reports `unavailable-by-platform` as a finding).

### 3.12 Folder 12 — `artifacts/` (`src/code-mode/artifacts/**`, 12 per artifacts spec manifest as revised)
Depends on: F6 (timeline host), F8 (diff bundle), F11 (check evidence).
- F12-T1 Registry + typed card shell (closed union: `diff-bundle | plan | check | browser-inspection | pr-handoff | todo-snapshot | walkthrough | media` — M-06; provenance fields; no job/subagent variants). Artifacts manifest as revised includes `MediaArtifact.tsx` (A-08) and `EvidenceMediaArtifact.tsx` (A-10 screenshot card, F20 capture half).
- F12-T2 Diff-bundle card (per-file net diffs via F8's single hunk derivation — artifacts derives refs/kinds, never hunks, X-17; bundle apply = review R-03 per-id commands orchestrated serially: preflight each file at click time, apply sorted, exact per-file outcomes, earlier files stay applied on mid-bundle failure, no rollback claimed; preflight-all semantics are sequenced in PLAN F19 (rust RP-U9 host half + review R-17 UI half, X-18).
- F12-T3 Plan card (review → feedback → approve-to-build; client-side under B-PLAN) + check card (structured fields or labelled interim) + walkthrough/browser-inspection/PR-handoff cards (text-first; screenshots sequenced in PLAN F20 via RP-U11 capture + verification/artifacts storage rules) + **todo strip (A-06, artifacts-owned TodoStrip; renders nothing without a snapshot — producer blocked B-PLAN, X-08)**.
- F12-T4 Media cards for tool-returned files via typed refs (F4/F6a — S-03) — no faked cards from text.

### 3.13 Folder 13 — `multimodal/` (spec by sibling agent: `docs/implementation/multimodal/spec.md`; seam landed early as 6a, completion here as 13b)
Depends on: F2 catalog types, F4 attachments, F6a seam types, F6 composer attach points; B-CAT for full gating. Detail tasks M-01…M-20 live in that spec; plan grain:
- F13-T1 Tri-state modality gate at every door + re-gate at send/retry/switch/resume; never silently strip/ignore/substitute (M-01…M-03). **Decision ownership (X-09):** the one pure decision is session's `modalityGate.ts` (6a); multimodal `ModalityGate.ts` is presentation only.
- F13-T2 Clipboard intake (DataTransfer first, host seam only inside the gesture; spoken busy refusal) + two-grammar tray with replace/dedupe (M-04…M-07, M-10, M-17).
- F13-T3 Progress honesty (real percent or explicitly indeterminate; one summary live-region for partial batches) (M-08/M-09).
- F13-T4 Pre-send token estimates with stated basis (conservative when formula unpublished) + PDF/image handling per catalog incl. tri-state `pdfHandling` (M-12…M-14).
- F13-T5 Derived-text provenance cards beside originals (M-15, incl. `vlm-summary` labelling); native-send/backend pipelines **blocked** (M-16, B-CAT) — client sends derived-text/native parts only per catalog; endpoints are a backend proposal recorded in F16 (in-plan task). Folder-drop/audio semantics sequenced in PLAN F22 (M-18/M-20 halves + files F-12 seam experiment); folder-seam cancel/error distinction blocked on host contract (M-19, in-plan host task RP-U24 typed `FolderResult` seam in F22, flow-fix F-03). Client image decode/resize is sequenced in PLAN F22 (session I2-2 client pipeline) — no client pipeline is faked here in F13.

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
15a depends on: F3a and the shell spec's `SurfaceHost` mount contract
(spec text only). 15a builds the K1/K2/K9 provider standalone against a
keyboard-owned fixture harness manifested in this folder; F5 later
mounts that provider — F5 code is not a 15a prerequisite (flow-fix
F-01). 15b depends on: F6 real surfaces. C-15/C-16/S-08 re-checked at
the 15b gate; F-02 re-checked at F7 end against the 15a/15b binding
table (earlier owner) (flow-fix F-11).
- F15-T1 (15a) Single binding table in `menuItems.ts` (context + stable action ids; **⌘/Ctrl+1…6 binding adopted**, F6 walk unmodified-key alternative — V-03) driving keys/hints/menus; K2 surface stack **owned here** (`keymap.ts` + `SurfaceStack.tsx`, order `composer < mention/search < approval < recovered/plan-approval`, X-05), K9 focus-after-disappearance rule.
- F15-T2 (15b) Approval keys against the real DecisionCard (digits select, never confirm), global chords incl. `CommandPalette.tsx` (M-03, sibling-owned file when adopted), composer keys, generated cheatsheet, K8 remapping decision note (remapping UI sequenced in PLAN F21). InspectorTabs behaviour is provided through shell's `SurfaceHost` strip — no separate `InspectorTabs.tsx` file (X-06); keyboard owns only its roving-tabindex behaviour via props/table.

### 3.16 Folder 17 — `extensions/` (skills / MCP / internal hooks / ACP; executes after F15, before F16b)

Depends on: F1 ticket path + `code_project_context` producer (RP-G12/G13),
F2 bridge types (extended by B-U1 here), F4 session consumer. Host halves
are rust RP-U1…U4 (`src-tauri/src/code/extensions/**`, 5 files); bridge
B-U1 (+2 files); session P8-7/P8-8/D1-8 (+3 files).
- F17-T1 Skills split (ref-13 pattern 3): Rust discovery
  `{name, description, path}` over project/user/bundled roots; one capped
  model-facing rendering (session `skillsCatalog.ts`); bodies re-read per
  load; policy-as-data (`allowImplicitInvocation`, model/user-invocable —
  listed ≠ loadable).
- F17-T2 Retire-loudly (pattern 4): removed/non-invocable skills appear as
  explicit `retiredSkills[]` entries in the next run snapshot (bridge
  B-U1 type), folded into the existing snapshot — no new store.
- F17-T3 MCP (pattern 5): Rust-side supervised client, default-off,
  opt-in per server, `schemars` tool schemas (RP-K5), server-qualified
  names `mcp__<server>__<tool>`, generation-or-none swaps at step
  boundaries, tools-only v1 with per-call timeout; secrets/env/OAuth only
  in Rust. Experiment: scripted fake server first (RP-U2).
- F17-T4 Hooks (pattern 6): internal typed checkpoints only
  (`continue|block(reason)|addContext`) inside the ticketed path
  (RP-U3 + session P8-8). Project `hooks.json` execution is **[REJECTED]**
  (source-fac: cloned repos must not auto-run code, ref-13 pattern 6;
  implemented alternative = the internal checkpoints).
- F17-T5 ACP (p6 patterns 1/2/5): thread-kind `native|external-acp|
  terminal-pty` (session D1-8), capability negotiation both ways
  (omitted = unsupported, unknown updates preserved generically), host
  adapter RP-U4 behind scripted fake-agent fixtures; registry/marketplace
  formats **[REJECTED]** (p6 pattern 13). Execpolicy engine + grant
  intersection (RP-H8c/H8d) land here as pure policy in `code-core`.
Exit: fake skill/MCP/ACP suites green; `hooks.json` fixture proves zero
effect; no new command strings (B-U1 rides existing commands).

### 3.17 Folder 18 — `delegation/` (run registry, subagents, Mission Control, worktree factory; after F17)

Depends on: F4 (fork S2-8, jobs S2-9…S2-13), F1 host, F8/F10/F12 surfaces.
Rust RP-U5…U8 (4 files); bridge B-U2 (+2); session S2-12/S2-13 (+2).
- F18-T1 Bounded run registry (RP-U5): registry replaces single
  `active_run` (cap 8 adopted), job records inside runs (cap 10/run,
  ref-08 patterns 1–6); metadata-store experiment decides rusqlite-first
  vs record-folds (sqlx **[REJECTED]** on MSRV, RP-K5).
- F18-T2 Subagents (ref-11, in leverage order): capability preflight at
  begin; reserve-before-create with rollback + durable parent link;
  result-only return (diagnostic ≤4096 B, stop reason, partial ≠
  success); one inbox `QueueOnly`/`TriggerTurn` on §D5 delivery phase;
  depth as persisted monotone floor; versioned descriptor snapshot.
  Child = ordinary forked task (S2-8/S2-12) — the F18 experiment (RP-U6)
  proves no backend child-session metadata is needed for v1; the live
  metadata contract is the recorded B-PLAN proposal, not a park.
- F18-T3 Mission Control UI (sibling tasks T-09/T-10 (Mission Control;
  T-14 stopping posture rides the same records) as revised, flow-fix
  F-15): roster renders only scheduler-supplied records (named empty
  state before F18-T1 runs); per-agent stop routed through the registry.
- F18-T4 Worktree factory (x4 F1–F3): worktree-per-run allocate/setup
  (named-file copy only), checkpoint→commit→publish with PR-body data
  beside the compare handoff, serial apply-worktree refusing
  auto-resolution, cleanup refuse-bound/dirty + per-repo cap. Client
  merge queue **[REJECTED]** (x4 non-goal; integration stays serial).
Exit: two concurrent runs in two worktrees finish independently with
separate journals; conflicting second apply fails closed, zero partial
writes; roster empty-state honest pre-registry.

### 3.18 Folder 19 — `parallel-editing/` (parallel reads, CAS writes, bundle preflight; after F18)

Depends on: F1 execution/journal, F4 scheduler (S2-14 the scheduling
amendment RP-H7 required), F8 review.
Rust RP-H7 (revised) + RP-U9 (1 file); bridge B-S14 types; session
S2-14 (+1 file); sibling review R-17 UI half cross-requested.
- F19-T1 Parallel reads (eng-09 Phase 1): experiment measures overlay
  lock contention; then bounded ticket-keyed admission (cap 4, Read-kind
  only, Edit/Check barriers, checks exclusive), ticket-order settle,
  synthetic settle for cancelled-unstarted. No staging/journal/UX change.
- F19-T2 CAS disjoint staging (eng-09 Phase 2): overlapping *computation*
  only; application serial under the journal lock; admission test =
  disjoint non-prefixing resolved targets; stage `before==disk`, apply
  `snapshot==before` + current revision under lock; mtime never used.
- F19-T3 Bundle preflight-all (eng-09 Phase 2 / review R-17): preflight
  every file before touching any (stale ⇒ touch nothing), then per-file
  apply in sorted order with exact outcomes; earlier files stay applied
  on mid-bundle failure; the promise is stale-case only, never
  all-or-nothing across a crash. `similar` 2.x for in-memory diffs here.
Exit: barrier + CAS + preflight fixtures green; F4 single-flight behaviour
byte-identical when no batch is scheduled.

### 3.19 Folder 20 — `actuation/` (browser T2, screenshots, agent PTY; after F19)

Depends on: F1 preview/terminal hosts, F11 verification surfaces, F4
ticket path. Rust RP-U10…U12 (3 files); bridge B-U3 (+2); session STR-7
(+2); sibling verification V-12 fixture suite + V-22 pick (already
user-driven in F11) as the UI half.
- F20-T1 Element pick is F11 (user-driven, V-22); F20 adds only the
  agent tier — no second picker is built here.
- F20-T2 Browser T2 experiment→implementation (eng-12b): E1 per-platform
  Wry probes (screenshot/console/a11y/CDP), E2 sidecar prototype behind
  a flag measuring tokens/page; implementation RP-U10 with the closed
  action enum and all 7 prerequisites as acceptance gates (see rust
  RP-U10 verbatim list). Failed legs report `unavailable-by-platform`
  as recorded findings. T3 **[REJECTED]** (free-tier browser-hour cost,
  eng-12b decisive constraint; user-supplied endpoint is the only T3
  shape, out of this folder).
- F20-T3 Screenshots (RP-U11): CSS-scale capture, typed refs, honest
  caps/redaction — feeds artifacts A-10 storage rules (sibling) and
  session I2-6 evidence.
- F20-T4 Agent persistent PTY (eng-11 pattern 4): RP-U12 separate
  `AgentPty` store, fixed 120×40, readiness reasons, model-via-ticket
  only (`terminal_write` stays user-only); dev-server job scenario is
  the acceptance walkthrough.
Exit: 7-gate checklist each with a named test (or a recorded
platform finding per leg); injection fixtures (hidden-text, evil
redirect, fake login) pass in CI before any T2 claim.

### 3.20 Folder 21 — `hardening/` + frontend completion slice (after F20)

Depends on: F1 parsers/host, F11 replay harness, F15 keyboard seam.
Rust RP-U13…U17 (8 files incl. fuzz crate) + flow-fix host seams
RP-U22/RP-U23/RP-U26 (3 files, prerequisites below; RP-U27 landed in
F11, RP-U24/RP-U25/RP-U28 in F22); sibling frontend slices
cross-requested below.
- F21-T1 Parser fuzzing (x1 scaled): fuzz targets for journal/search/
  path parsers we own (`fuzz/fuzz_targets/*`), RP-A12-gated seeds from
  golden journals/replay fixtures, bounded CI runs; crashes reproduce
  as unit tests (RP-U13).
- F21-T2 Platform probes: `F_FULLFSYNC` macOS experiment + `cfg(macos)`
  impl; `windows-sys` Job Objects probe for RP-I7 (RP-U14) — each leg
  recorded per-OS, B-MAC/B-WIN columns honest until run there.
- F21-T3 Content-hash CAS upgrade (RP-J3 revised): additive optional
  `beforeDigest` (SHA-256), `VERSION = 1` unchanged, legacy fallback to
  snapshot equality, digest checked under lock on new records.
- F21-T4 Tracing (RP-U15): `tracing` + bounded redacting subscriber,
  no otel/network export; audit-pair log (RP-H8a) shares the sink caps.
- F21-T5 RSS + queue volume (RP-U16): repeatable harness over replay
  scenarios (idle/work-delta vs eng-10 targets), queue-depth evidence
  before any cap raise; remediation scoped by findings in-folder.
- F21-T6 Protocol crate extraction (RP-U17): F17–F20 created the second
  consumers eng-01 trigger 1 requires; extract `code-protocol`, host
  `protocol.rs` becomes a shim, bridge twins untouched.
- F21-T7 Frontend completion slice (sibling specs as revised):
  keyboard remapping UI on stable ids (K8; vim textarea stays out —
  input-layer decision recorded there), shell host-mount + pop-out
  second-window experiment (S-16/S-17), conversation queue/history/
  reasoning/slash/ghost items on their session seams (C-13 via session
  S2-15 here, C-21/C-30/C-31/C-32/C-52 sibling tasks; **C-36 mounts in
  F22 after `ui:sync`, §3.21 — no F21 mount**, flow-fix F-05), tasks
  rail filter already built in F10 (T-11). Prerequisite seams sequenced
  at F21 start, before the slice consumes them (owned tasks, flow-fix
  F-02/F-03): session pooled-history index (S2-16, C-21), command
  registry (S2-17, C-31), suggestion provider (S2-18, C-52),
  read-only spawn + model-call policy seam (S2-19, R-13/R-22, also the
  T-05 billable leg under B-LIVE), instruction-enable record (P8-9,
  F-17), backend `reasoning?` field contract via bridge (B-C15, C-30);
  state `keymapOverrides` preference via preferenceAdapter (ST-22, K8,
  frozen layout shape untouched); rust/host speech seam (RP-U22,
  IPC-only) + external-editor seam (RP-U23, additive pin) (C-32),
  second-window host seam (RP-U26, S-16). Typed `FolderResult` seam
  (RP-U24, M-19) and LSP host (RP-U25, SE-13) are F22 (§3.21).
  (`code_worktree_create` is **not** an F21 prerequisite — it is
  RP-D7 before F8 on P14 ratification, §3.8, flow-fix F-04.)
  Google desktop verification leg
  (B-GOOGLE/B-LIVE) runs in this folder's window.
Exit: fuzz CI green (or toolchain finding recorded); per-OS probe table
published; RSS/queue numbers replace every target claim; crate
extraction with zero shape diff.

### 3.21 Folder 22 — `media-and-search/` (spill, client resize, local index; after F21)

Depends on: F4 prune/pipeline contracts, F1 search/host seams, F9 literal
search. Rust RP-U18…U21 (3 files) + flow-fix RP-U24 `FolderResult`
(0 new files, `protocol.rs`) / RP-U25 LSP host (1 file) / RP-U28
drag-drop fallback (1 file); bridge B-U4 (+1) + B-U5 leg B `hostSeams.ts`
(counted F21 row); session C6-8, I2-2 execution, S7-5 (+1 file);
sibling multimodal/files/search halves.
- F22-T1 Spill store (ref-05 spill-local; eng-10 disk): private
  `0700` app-data store, 30-day sweep, preview priced inside 16 KiB,
  retrieval via the `code_read_spill` pin with re-spill exemption;
  search-result spill rides the same store (eng-05 pattern 6).
  Session C6-8 counts spilled bytes in the C6-7 ledger.
- F22-T2 Client image pipeline (set4-02 stages 1–4): experiment
  (decode/orient/strip matrix incl. HEIC/GIF verdicts recorded as
  findings), then `imagePipeline.ts` resize-once-to-budget,
  encode-once; local oversize is resized, refusal only post-resize or
  undecodable (MC-5 revised). Website-first chat slice (I2-4a…c):
  instant thumbnail/lightbox/estimate rendering lands via website repo
  + `ui:sync`; Code-local equivalents ship in this folder regardless.
  **After `ui:sync`, mount the synced mermaid renderer (conversation
  C-36)** — wholly in F22, no F21 mount (flow-fix F-05).
- F22-T3 Folder-drop + audio (sibling M-18/M-20 + files F-12):
  `webkitGetAsEntry` seam experiment first, then recurse-under-caps
  or a recorded refusal finding; audio = transcript-first contract
  (M-27 sibling) with capability-gated refusal until the pipeline leg
  runs.
- F22-T4 Local search completion: BM25 index experiment→impl
  (RP-U19, eng-13 local-first + eng-05 pattern 6/2), regex mode
  (RP-U20), one pinned tree-sitter grammar (RP-U21); session S7-5
  quarantine-and-rebuild is the corruption path. Semantic/vector
  modes stay local-experiment-only: server embeddings **[REJECTED]**
  on free-tier/privacy (eng-05 pattern 7 decision recorded in RP-U19).
Exit: spill round-trip + sweep fixtures; resize matrix green with
EXIF-absent output; index experiment table published either way;
chat slice landed or its website-repo state named in the gate report.

### 3.22 Folder 16a — practices seam (Phase 0, §3.0) / Folder 16b — `practices-docs/` completion (LAST; records what was built)
Depends on: all above (16b); 16a landed in Phase 0.
- F16-T1 `AGENTS.md` created wholesale (~120–180 lines; layout map, check tiers, evidence definitions; one home per fact — CREATE per practices manifest, M-08). `SECURITY.md` new (sandbox occupancy per OS honestly, incl. B-MAC/B-WIN/B-SIGN; interim local-only route until a human-supplied reporting route exists — Folder 16b stays implemented-unverified for P2 until then). `CLAUDE.md` pointer-or-absent.
- F16-T2 Decision notes completed here (home itself is 16a): crate gates (×3), code-checks gate, runtime/agent-client rejection, enforcement, Windows runner, D-LOCAL **B decided 2026-12-06 — backend inference, account-only** (`2026-12-06-local-profile-decision.md` — one name everywhere, M-08; Alternatives A/C rejected), backend Plan/modality request, ApiEvent contract (seeded 16a), keyboard remapping decision (seeded 16a). Mandatory Alternatives sections. **Chat-ui drift guard (G-26):** `npm run ui:sync` drift check fails the build on snapshot divergence.
- F16-T3 Size ratchet extended to `src/runtime/**` + `src/host/**` + `src-tauri/src/api/**` + `src/code-mode/**` (mechanism seeded 16a; each folder extends the walk in its own PR — P6 sequencing honest); baselines dated, shrink-only. CI dependency lane (`deny.toml` + workflow): **trigger = ~10 direct deps, already exceeded — evaluated at F1 exit** (RP-K7/G-27); free-tier verification is a separate recorded condition (tool named + licence + evidence date in the P3 note, V-11), not a replacement trigger.
- F16-T4 Prompt/tool-schema **sidecars pinned** (`src-tauri/tests/fixtures/code-tools/pins/{system-prompt,tool-schemas}.expected.*`, practices P11; updated only by reviewed refresh diffs; a change fails only its owning pin — T-04); replay-harness records (harness created F0-T6/F1, extended F11; practices-docs summarises, does not own the harness — M-05) with per-OS evidence columns. Single-home audit scope = `AGENTS.md` + `README.md` only (V-08).

## 4. Traceability — every research file → folder(s) or verdict

Folders: F1 rust-platform · F2 bridge · F3 state · F4 session · F5 shell ·
F6 conversation · F7 files · F8 review · F9 search · F10 tasks ·
F11 verification · F12 artifacts · F13 multimodal · F14 errors-observability ·
F15 keyboard-focus · F16 practices-docs · P0 Phase 0. Late undefer
folders (execute after F15, before F16b): F17 extensions · F18
delegation · F19 parallel-editing · F20 actuation · F21 hardening ·
F22 media-and-search. Paths shortened:
`ref/`=`docs/reference-agent-map/`, `second/`=`docs/second-agent-map/`,
`eng/`=`docs/engineering-deep-map/`, `multi/`=`docs/multimodal-masscode-map/`.
Indexes (`*/README.md` ×4) are navigation for these rows, not corpus rows.

| # | Research file | Transferable items (short) | Implements in | Type / verdict |
|---|---|---|---|---|
| 1 | ref/00-web-research.md | Tavily leads | — | **[REJECTED as source]** evidence input only; claims re-verified/quarantined in their maps |
| 2 | ref/01-agent-loop | Single-flight, step-boundary steering, cancel waits, compaction boundaries | F4-T5, F1 RP-G* | [FRESH]; settle marker [PIN] |
| 3 | ref/02-session-turn-model | Waiters by callId, derived history, delivery phase | F4-T1/T2/T6, F3 | [FRESH]; keys/commands [PIN] |
| 4 | ref/03-tool-execution | prepare/dispatch/finalize stages, output contract, fail-closed classifier | F1 tickets (RP-H/F), F4-T5/T6, F6-T2 | [FRESH]; commands/journal [PIN] |
| 5 | ref/04-approvals-permissions | Sole grant boundary, capability≠consent, recovery re-asks | F1 RP-H*, F6-T4 | [FRESH]; ticket flow [PIN]; audit pair RP-H8a (F21) + network approvals RP-H8b (F20) + execpolicy/intersection RP-H8c/d (F17) |
| 6 | ref/05-context-management | Single budgetStatus, prune-before-summarize, producer stamps | F4-T2/T3, F1 RP-G12 | [FRESH]; test-pinned caps [PIN] |
| 7 | ref/06-diff-review-undo | Net diff from journalled before/after, presentation only | F8-T1/T2, F12-T2 | [FRESH]; journal [PIN] |
| 8 | ref/07-persistence-recovery | Not-started vs outcome-unknown, committed-prefix honesty | F4-T2/T6, F1 RP-C* (fresh code-review) | [PRINCIPLE: state unknown outcomes]; keys/format [PIN] |
| 9 | ref/08-background-work-jobs | Job owner/id/drain rules, completion notices | F4 S2-9…S2-11 (notices drained before `queuedPrompt`, wake budget 3 reset only on user input; bounded drain-before-close, timeout never kills; kill returns `requested`/`already-finished`, stopped claimed only at settlement), F10 indicators | [FRESH] client behaviours firm now; job records inside the run + true registry sequenced in F18 (RP-U5 + session S2-13; RP-G7 constraint now; sibling tasks T-09/T-10) (T-01) |
| 10 | ref/09-terminal-exec | Owner-scoped PTY ids, never model-callable user terminal, hidden lifecycle | F11-T1, F1 RP-F9/I9 | [FRESH]; security rule from principle |
| 11 | ref/10-search-navigation-lsp | Collection vs retention, omitted count, proposed flag | F9, F1 RP-S/F7 | [FRESH]; command names [PIN] |
| 12 | ref/11-subagents-delegation | Capability preflight, reserve-before-create, result contracts | F18 (RP-U6 host + session S2-12 + sibling tasks T-09 MissionControl roster) | [FRESH] sequenced in F18 — preflight at `code_begin_run`; reserve-before-create with rollback + durable parent link; result-only return (diagnostic ≤4096 B, stop reason); one queue `QueueOnly`/`TriggerTurn`; depth as durable monotone floor; versioned descriptor snapshot; child-as-task experiment (RP-U6) covers backend metadata, workspace-sharing = worktree-per-run (RP-U7) (T-02) |
| 13 | ref/12-planning-goals-todos | Plan≠todo≠goal; enforcement out of prompt | F4-T8, F12-T3, F10-T3 | [FRESH]; real Plan **[BLOCKED B-PLAN]** |
| 14 | ref/13-extensions-mcp-skills-hooks | Refresh-on-touch, omission-before-truncation | F4-T8/P8-3a surfacing, F1 RP-G13 producer inversion + RP-G14 framing | [FRESH] refresh + producer tasks now; skills (registry/provider/consumer split, policy-as-data, retire-loudly), MCP (Rust-side, default-off, generation-or-none), hooks (internal typed checkpoints only; project `hooks.json` never executed — that execution form **[REJECTED]**, ref-13 pattern 6) sequenced in F17 (RP-U1…U3, bridge B-U1, session P8-7/P8-8) (T-03) |
| 15 | ref/14-streaming-events-protocol | Reserve-before-await, status-gates-body, never-retry-past-first-byte | F2, F14-T1/T2, F4-T4 | [FRESH]; platform event shapes [PIN additive] |
| 16 | ref/15-ui-shell-interaction | Concession solver, mounted identity, precedence-as-data | F5-T2, F15, F3 | [FRESH]; layout key [PIN] |
| 17 | ref/16-verification-evals | Check-evidence schema, replayable evidence, honesty columns | F11-T4/T5, F12-T3, F16 | [FRESH] |
| 18 | ref/17-security-sandbox | Preset table, key-scoped Always, checkedTarget, enforcement-not-bool, prefix catalog | F1 RP-H1/H3, RP-I1/I8, RP-J2 | [FRESH]; fence semantics [PIN] |
| 19 | ref/18-host-integration | Composition root, initialized latch, `"main"` gate, cookies Rust-only, bounded queues, coalesced shutdown | F1 RP-F2…F6 (verify platform seams), F5, F2 | Gate/cookies **[PIN]** (existing platform); latch [FRESH] |
| 20 | second/p1-claude-code | Single-flight visibility, resume≠rerun, queue take-back, scoped don't-ask-again | F4, F6, F10 | [FRESH]; subagents F18 row 12 |
| 21 | second/p2-cursor | Dispatcher-enforced modes, durable plan MD, two-channel steering, context breakdown | F4, F6, F12 | [FRESH]; cloud/parallel agents + server embeddings **[REJECTED]** |
| 22 | second/p3-windsurf-devin | Tool-gated modes, external plan artifact, editable queue, worktree-at-creation | F6, F12, F8-T4 | [FRESH]; ACP mesh/marketplace **[REJECTED]** |
| 23 | second/p4-gemini-cli | Restore re-proposes (never reapplies), upward-only grants, hierarchical memory legibility | F8, F6, F7-T4, F1 RP-H3 | [FRESH] |
| 24 | second/p5-cline-vscode | Plan/Act tool gate, 3-axis restore, per-category auto-approve (deny wins), living checklist | F6, F8, F12, F10-T3 | [FRESH]; Focus Chain deprecated form **[REJECTED]** |
| 25 | second/p6-zed-acp | Thread-kind gating, capability negotiation, availability≠approval≠sandbox, tool-card schema | F6 (via F2 types), F1 RP-H1 | [FRESH] schema; ACP protocol sequenced F17 (RP-U4 negotiation + D1-8 thread-kind; registry/marketplace **[REJECTED]** p6-13) |
| 26 | second/u1-composer-input | Four-outcome submit plane, IME/paste, busy seat swap | F6-T3, F4-T5 | [FRESH] |
| 27 | second/u2-toolcall-rendering | Collapsed/grouped rows, six states, live caps | F6-T1/T2 | [FRESH] |
| 28 | second/u3-text-rendering | Tail-commit, reader-attributed scroll, effort≠visibility | F6-T5 | [FRESH] Code-local; chat-ui renderer **[BLOCKED B-UI]**; reasoning field backend-gated |
| 29 | second/u4-todo-plan-ui | Agent-owned checklists, no %, plan review loop | F12-T3, F10-T3 | [FRESH]; real todo tool **[BLOCKED B-PLAN]** |
| 30 | second/u5-conversation-steering | Freeze partial on stop, approval at call site, step-boundary steers | F6-T4/T5/T6, F4 | [FRESH] |
| 31 | second/u6-inspector-panels | Concession solver, percent persistence, proposal-vs-git separation | F5-T2, F3-T2, F8-T2 | [FRESH]; layout key [PIN] |
| 32 | second/u7-keyboard-focus | Approval keys, focus restoration, Esc ladder, ⌘P/palette gaps | F15, F5 | [FRESH] |
| 33 | second/u8-background-indicators | Precedence, derived status+elapsed, honest stale language | F10-T1/T2, F6 | [FRESH] |
| 34 | second/u9-states-onboarding | Scoped banner stacks, inert/blocked/ready composer, why+one-action empties | F14-T4, F5-T4, F6 | [FRESH] |
| 35 | second/u10-model-profile-switching | Composer-adjacent switchers, frozen-per-run mode, explicit reasons | F6, F4-T7, F5-T3 | [FRESH]; local profile surfaces **[REJECTED — D-LOCAL=B decided 2026-12-06]** (account-only switching) |
| 36 | second/d1-config-providers-deep | Origin-stamped catalog, effective-window 3 numbers, tools-unknown | F1 RP-A9 (origin loudness + `{origin,source}`/`accountHash` exposure), F2 B-C13, F4 D1-1/D1-5/D1-7, F1 RP-E8 (local part **[REJECTED]** under D-LOCAL=B) | [FRESH]; internal dependency RP-A9 (not external blocker, BL-02); backend fields **[BLOCKED B-CAT]** partial (T-06) |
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
| 47 | eng/09-parallel-file-editing | Parallel reads, CAS-gated write concurrency, worktree agents | F19: F1 RP-H7 (overlay reads serialise on journal lock Phase 1 — accepted, RP-F7/T-08) + session S2-14 scheduling amendment, RP-U9 CAS staging, sibling review R-17 bundle preflight-all; F18 worktree agents | [FRESH] sequenced F19/F18; application stays serial (eng-09 Phase 2) |
| 48 | eng/10-efficiency-memory | Budget sub-caps, prefix freeze, per-result caps, Ollama window fallback | F4 §D3 (anchor ≤7% / checkpoint ≤18% sub-caps, 16 KiB model-facing cap, C6-7 ledger), F1 RP-E8 **[REJECTED]** under D-LOCAL=B (Ollama fallback **2048** is local-only historical accounting in session §D3, not built), RP-C2 (journal eviction **[REJECTED]** v1) | [FRESH] account legs; local/Ollama leg **[REJECTED — D-LOCAL=B]**; RSS target sequenced in F21 (RP-U16 harness; targets idle <500 MB / work delta <300 MB, eng-10) + sibling verification lane; grep-vs-LSP 188k/33k claim **quarantined** — no task (T-09) |
| 49 | eng/11-terminals-deep | Hardened user PTY, shell profiles, bounded agent one-shots | F11-T1, F1 RP-F9/I9 | [FRESH]; agent persistent PTY sequenced in F20 (RP-U12) |
| 50 | eng/12a-browser-preview-link | Pull console, honest overflow, size cross-check — inside T0/T1-lite | F11-T2, F1 RP-F8 | [FRESH]; three-rights boundary [PIN] (origin lock/no-IPC) |
| 51 | eng/12b-browser-control-tiers | Stay T0/T1-lite; T3 rejected; no CDP parity on this platform | F11, F1 RP-F8 | T0/T1-lite [FRESH]; T2 actuation sequenced in F20 (RP-U10 experiment→impl, 7 prerequisites as gates — verification V-12); T3 **[REJECTED]** (free-tier); no CDP parity |
| 52 | eng/13-cursor-powerful-features | Local-first search, Rules-not-Memories, confidence-gated suggestions | F22 (RP-U19 local index; native crate in F9-now), F16 (Rules), F7/F21 suggestions slice | [FRESH] rules + local index; Tab/next-edit = F21 experiment (local word/line + linter floor first, eng-13 lesson 1) |
| 53 | eng/14-windsurf-powerful-features | Retrieval pointers-not-summaries, priced always-on context, reversible checkpoints | F9, F4, F8 | [FRESH]; vendor tok/s claims quarantined — no task |
| 54 | eng/15-best-practices-large-agent | AGENTS.md growth, decision notes, replay harness, prompt pins, SECURITY.md | F16 | [FRESH] |
| 55 | eng/16-crate-split-plan-ours | C1–C5/T1–T4 gates, step order, rejections | F1 WS-B…E (rust spec §0/§3) | [FRESH] crates written from spec; "no crates now" timing superseded by README Rust-first order (§0 rec. 1) |
| 56 | multi/01-input-text-only | Per-route fail-closed modality, re-gate at send, derived-text provenance, never silent strip | F13-T1/T2/T4, F4 modality resolver | [FRESH]; catalog supply **[BLOCKED B-CAT]** |
| 57 | multi/02-input-images-vision | One internal representation, sniff→strip→resize, token budget pre-send | F13-T2/T3, F2 wire-image | [FRESH]; exact formulas **[BLOCKED B-CAT]** |
| 58 | multi/03-input-pdf-documents | Hybrid routing, page citations, never whole-PDF-by-default, PyMuPDF-AGPL no | F13-T4, F7 (pdf.js viewer stays client-side) | [FRESH]; `read_pdf` endpoint **[BLOCKED — backend proposal]** |
| 59 | multi/04-input-other-files | Extraction manifest, preview=model payload, transcript-first media, never dump sheets | F13-T4, F12-T4 | [FRESH]; endpoints **[BLOCKED B-CAT/backend]** |
| 60 | multi/05-agent-output-files-media | Typed media home first, collapsed text/expanded card, website-first library | F12-T4, F6 | [FRESH] Code-local; chat-ui library **[BLOCKED B-UI]** |
| 61 | multi/06-file-attach-ux | Real progress or none, batch summary region, clipboardFiles seam, paste-while-busy | F13-T3 byte-door intake (M-04), F12 path-door drops sequenced in F22 (seam experiment first; files F-12: prove/refute `webkitGetAsEntry()` path capture), F1 RP-I10 (clipboard off-Linux), F6, F2 | [FRESH] byte doors; path doors sequenced F22 on the F-12 experiment; chat-ui attach **[BLOCKED B-UI]** (BL-06; in-plan slice F22 I2-4) |
| 62 | multi/07-model-modality-capabilities | Tri-state modality schema, per-modality limits nullable-never-invented | F13, F2-T2, F16 (backend request note) | [FRESH] client schema; backend supply **[BLOCKED B-CAT]** |
| 63 | multi/x1-bun-zig-to-rust-port | Oracle first, trial-then-shard, honest budgets | §3 process rules (adopted/rejected list), F0-T6 oracle slice, F16 | [FRESH] process as enumerated in §3; parser fuzzing sequenced in F21 (RP-U13 targets on F1 parsers); Bun scale **[REJECTED]** (T-13) |
| 64 | multi/x2-large-rewrites-cases | Strangler over flag-day, secure oracle, keep surface callable | §3 method, F16 | [FRESH] process |
| 65 | multi/x3-mass-coding-big-companies | Protect oracle, chunk to reviewable size, exploration delegated/mutation central, measurement ladder | F16, F18 delegation, F1 RP-M* | [FRESH] process |
| 66 | multi/x4-parallel-agents-pr-factories | Worktree-per-slice, run registry later, serial integration, no client merge queue | F8-T4 (worktrees list/switch), sibling tasks T-09/T-14 halves; F18 RP-U5…U8 (F1 bounded run registry + worktree-per-run; F2 checkpoint-commit/PR-body; F3 serial apply-worktree; cleanup refuse-bound/dirty + cap) | [FRESH] process + factory; client merge queue **[REJECTED]** (x4 non-goal); parallel write-agents sequenced in F18 (T-14) |
| 67 | multi/x5-rewrite-playbook-ours | Strangler behind frozen seams, characterisation first, P6 crates, P7 deletion, chat-ui not rewritten | This PLAN (all folders), F16 | [FRESH]; seams [PIN] |
| 68 | docs/file-size-guidelines/map.md | Budgets, ratchet-first, clippy thresholds | All folders (§6), F1 RP-L*, F16-T3 | [FRESH] enforcement; new files enter unbaselined |
| 69 | docs/rust-status-audit.md | Every NOT-DONE row (incl. test gaps, enforcement, canonicalisation, clipboard, PTY hardening) | F1 RP-I/J/L/M (§ rust spec traceability) | [FRESH] fixes written from spec; DONE-row *behaviours* re-proven by fresh tests, pins [PIN] |
| 70 | docs/code-rewrite-p0.md | Frozen contract list, P0 exit, phase gates | Phase 0, §1 pins (all folders) | [PIN] source document; visual baseline **[BLOCKED B0]** (no surface exists) |
| 71 | docs/delegation-playbook.md | Coordinator/worker/verifier roles, ~600-line slice cap, serial merge, combined-tree gate | §3 method, F16-T1 | [FRESH] process |
| 72 | docs/code-agent-redesign.md | Three-region IA, artifacts-over-noise, P1–P7 phases, backend Plan dependency | F5/F6/F12/F10/F11/F7/F8 per §3 | [FRESH]; backend Plan **[BLOCKED B-PLAN]**; Mission Control sequenced in F18 (sibling T-09); "extract crates" §5 executed as fresh-write-then-gate (§0) |
| 73 | docs/implementation/research-gaps.md | (a) Ollama-only local profile, accumulation, loopback/no-pull; (b) `willRetry`/`sandbox` codes, capability-gated fields, C-OBJECT/`dyn` seam rules; (c) Tauri capability audit (explicit list, per-window files, itemised permissions, `remote` absent); (d) fixture redaction gate (provenance manifest, OWASP exclusion, synthetic secrets, scanner + planted-secret proof, ruleset stamps) | (a) F1 RP-E8/E9, F2 B-C11/B-E1 local parts, F4 LP/D7 — all **[REJECTED]** under **D-LOCAL=B (decided 2026-12-06, §2)**: dropped B wording, account-only; (b) F1 RP-A10/RP-A2, F2 B-E1, F14a E1/E2; (c) F1 RP-A11; (d) verification V-24…V-27 (primary, sibling-owned) + F1 RP-A12/F4 GOV-3 twins, F0-T6 fixtures gated | [FRESH] tasks landed in owned specs 2026-12-06 revision; (a) rejected by B decision above; (d) scanner workflow files counted non-code in §6 (T-15/T-16) |

Untraced: **0 of 73**. Indexes (`ref/README`, `second/README`, `eng/README`,
`multi/README`, `docs/implementation/README.md`) are navigation/governance,
not corpus rows.

## 5. Per-folder "done looks like"

**Folder-end denominator (flow-fix F-06):** each folder reports done
against its folder-end denominator below — core tasks checked at folder
end; named later-folder halves checked at their named recheck gates,
owned and reported by the later folder's writer. A folder is not
incomplete for a halved task whose later half is sequenced later, and
the later folder may not claim the core half.

- **F1 rust-platform:** Workspace completed (RP-A1); one Rust DTO home
  (`code-core` leaf DTOs + host `protocol.rs`) mirrored by F2; `code-core`,
  fresh `code-search`, `code-review`, `code-vcs` each created fresh with gate
  report + headless tests (or rejected by recorded gate verdict with
  the host alternative standing);
  `code-checks` likewise conditional; runtime/agent-client closures recorded
  with pure-core rationale; local crate+adapter **absent — rejected
  under D-LOCAL=B** (RP-E8/E9 rejected, RP-E7 records B).
  Loop rules, key-scoped Always, enforcement payload, canonical resolve +
  checkedTarget, Seatbelt code (B-MAC unverified), Windows fence, PTY
  hardening, clippy at 0 warnings, test gaps closed on Linux with per-OS
  status stated. Code pins registered fresh (27 firm `code_*` + 4 preview
  = 31 firm pins; + conditional `code_worktree_create` iff P14 ratifies
  (RP-D7, before F8) — 28 `code_*`/32 firm-counted-with-preview when
  ratified, 27 firm `code_*` when refused and the pin is absent by
  recorded decision; no local pins under D-LOCAL=B) + 5 terminal pins + F21
  external-editor pin + F22 spill pin (§1 wordings unchanged); no other
  pin value changed. Tauri capability ACL
  (`main.json` + explicit list, `remote` absent) landed (RP-A11); F0-T6
  oracle scenarios green.
- **F2 bridge:** Every §1 command (+ preview) reachable through one typed
  wrapper; types mirror Rust exactly incl. enforcement, omitted/proposed,
  preview report, multimodal optionals; drift fails compile/test; local
  wrappers **absent — rejected under D-LOCAL=B** (`ports/localRuntime.ts`
  not created, 27 firm `code_*` + 4 preview wrappers only).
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
  *Folder-end denominator:* seam tasks at F5 end; V1/B1 re-checked
  post-F11 under F11-T5 (owner F11); S-16 pop-out + S-17b live host
  mount checked in F21 (owner F21).
- **F6 conversation:** Grouped steps; collapsed honest tool rows with caps;
  composer outcomes legible/editable; approvals at call site with valid
  choices + free-text decline; stop freezes partial as interrupted turn;
  scroll follows the reader within the documented 48 px threshold; beyond
  it the view stays put with jump-to-latest (V-05/V-09).
  *Folder-end denominator:* core timeline/composer at F6 end;
  C-13/C-21/C-30/C-31/C-32/C-52 checked in F21, C-36 in F22 after sync
  (owners F21/F22).
- **F7 files:** Tree/quick-open/editor survive pane switches; staging guards
  unsaved work; highlighting JS-side; instruction files show loaded counts.
  *Folder-end denominator:* tree/viewer/quick-open (6-pre slice
  included) at F7 end; F-12 in F22, F-17 toggles in F21 (owner P8-9
  seam F21), F-21 with M-16 at its blocked gate; F-02 rechecked here
  for 15a/15b (F-11).
- **F8 review:** Net hunks from journalled before/after (bounded render,
  complete underneath); proposal-vs-git labelled apart; conflicts honest;
  apply/undo are the frozen commands; worktrees per the P14 gate verdict
(ratified: list+switch+create; refused: list+switch only, permanent), cleanup = refuse-while-bound/dirty + per-repo cap; PR
  handoff pins branch+commit.
  *Folder-end denominator:* hunks/groups/apply + worktree list/switch
  (create iff P14 ratified via RP-D7) at F8 end; R-13/R-22 in F21,
  R-23b in F19.
- **F9 search:** Total/omitted/limited stated honestly; proposed searched only
  with a real overlay; cancel works, stale results cannot land; literal
  semantics printed in UI; index/regex/AST sequenced in F22 (local-only
  decision recorded in RP-U19 — no server index).
  *Folder-end denominator:* literal core at F9 end;
  SE-10/SE-11/SE-13/SE-17 in F22 (SE-13 on RP-U25 host).
- **F10 tasks:** Rail rows derive status+elapsed in one pure place, action-
  required precedence, no "hung"; pending inbox aggregates decisions; todo
  strip owned by F12 (inert without a snapshot); no fake parallel
  surface in F10 (Mission Control renders F18 registry records only).
  *Folder-end denominator:* rail/inbox at F10 end; T-09/T-10 in F18,
  T-11 fuzzy against session S2-21 and T-16 goal against S2-22 (both
  F4 seams) checked at F10 end.
- **F11 verification:** Owner-scoped terminals re-fit live, never model-
  driveable; preview origin-locked T0/T1-lite with honest overflow; checks
  land in the single `EvidenceRefs` model; replay harness (created F0-T6)
  extended keyless with hand-authored oracles behind the redaction gate;
  user-driven element pick (V-22, host RP-U27) here, agent
  actuation/screenshots in F20.
  *Folder-end denominator:* panes + harness extension at F11 end;
  V-06/V-12 in F20, V-20 in F18; F5 V1/B1 recheck owned here (F11-T5).
- **F12 artifacts:** Registry renders diff/plan/check/browser/PR cards from
  typed refs; collapsed = one line; plan loops client-side under B-PLAN;
  media cards only from typed media refs; bundle preflight-all in F19,
  screenshot storage rules with the F20 capture half.
  *Folder-end denominator:* registry/cards at F12 end; A-21c website
  parts in F22, screenshot capture half in F20.
- **F13 multimodal:** Gated attach at every door (unknown = constrained,
  never stripped), re-gate at send, pre-send token estimates with basis,
  provenance-labelled derived text beside originals, real-or-indeterminate
  progress with one batch-summary live region, spoken busy refusal;
  backend pipelines requested in writing (F16 note), not faked; client
  resize + folder/audio sequenced in F22. (Done definition:
  sibling spec acceptance V1–V2/B1–B7.)
  *Folder-end denominator:* core tasks at F13 end; M-18/M-20 in F22,
  M-19 on RP-U24 in F22; B-CAT-blocked halves at their §2 gate.
- **F14 errors-observability:** 14a — coded/phased transport errors (single
  E1 union, `willRetry` TS-side); retry table never crosses first-byte/
  cancel (owned `seenChunk` gate); diagnostics subscriber actually wired.
  14b — `BannerStack` single renderer, scoped banners, no secrets in logs.
- **F15 keyboard-focus:** 15a seam (binding table, surface stack, focus
  rule) before consumers; 15b completion against real surfaces. One
  binding table drives keys/hints/menus; focus returns to openers;
  top-surface-only keys; roving patterns preserved; every u7 gap closed
  or sequenced in F21 (K8 remapping on stable ids); manual keyboard
  pass recorded — "not visually
  verified" keeps the folder implemented-unverified, never satisfies the
  criterion (V-03, sibling spec).
  *Folder-end denominator:* 15a seam between F3/F5, 15b completion
  after F6; C-15/C-16/S-08 at the 15b gate, F-02 at F7 end (owner F7);
  K8 remapping UI in F21 on ST-22.
- **F16 practices-docs:** 16a seam landed in Phase 0; 16b — `AGENTS.md`
  one-page map (CREATE wholesale); `SECURITY.md` honest per-OS sandbox
  occupancy; decision notes with alternatives for every hard call; ratchet
  extended + shrink-only (+ `ui:sync` drift guard); prompt pins by reviewed
  refresh only.
- **F17 extensions:** skills split + retire-loudly entries; MCP
  default-off supervised with generation swaps; internal checkpoints
  only (`hooks.json` inert by fixture); ACP negotiation omitted =
  unsupported; execpolicy/intersection pure policy landed.
- **F18 delegation:** bounded registry + job records settled honestly;
  subagent six patterns with the child-as-task experiment recorded;
  worktree factory F1–F3 with serial integration; Mission Control
  renders registry records only.
- **F19 parallel-editing:** read batches barrier-safe and ticket-ordered;
  CAS disjoint staging with serial apply; bundle preflight-all with the
  stale-case promise only.
- **F20 actuation:** all 7 eng-12b gates tested or a per-leg platform
  finding recorded; closed action enum (no model JS); agent PTY
  ticket-only with readiness reasons; screenshots CSS-scale typed refs.
- **F21 hardening:** fuzz CI green on owned parsers (or toolchain
  finding); per-OS probe table (FULLFSYNC/windows-sys); digest-CAS
  legacy-compatible; tracing sink redaction-proof; RSS/queue numbers
  published replacing targets; protocol extraction with zero shape
  diff; frontend completion slice (K8 remapping, host mount, Google leg).
- **F22 media-and-search:** spill round-trip + 30-day sweep; resize
  matrix with EXIF-absent output and recorded HEIC/GIF verdicts; local
  index experiment table published either way; regex/one-grammar modes
  honest per finding; website chat slice landed or named in gate report.

## 6. File manifest roll-up (every file to CREATE, grouped by folder)

**Rebuilt 2026-12-06 revision (M-01):** paths/names/counts below are
transcribed from each folder spec's manifest section as read that day
(root harmonised to `src/code-mode/` per §0 rec. 4 — the retired
`src/code-next/` root appears in this PLAN only in historical mentions,
§0/§8/§9). Where a §3 bullet names a file by role only, the folder spec's
path governs. Any path in this table that does not appear in its folder
spec's manifest is a PLAN defect to fix here, not a licence to create it.
Sibling undefer revisions landed during this pass: frontend manifests
were recounted **after** the sibling fixes (shell +2, conversation +3
firm, files +2, review +1, search +2, tasks +2, verification +2,
artifacts +2, multimodal +1, keyboard +1 cheatsheet, practices +2
decision notes + verifier script), so §6 reflects the post-sibling
manifests. Residual sibling-owned item noted per row (shell
`StatusStack.tsx` retained as the slot file).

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
| F1 rust-platform | `crates/code-core/{Cargo.toml,src/lib.rs,src/paths.rs,src/dto.rs,src/excluded.rs,src/policy.rs}` (6) · `crates/code-search/{Cargo.toml,src/lib.rs,src/search.rs,src/filter.rs}` (4) · `crates/code-review/{Cargo.toml,src/lib.rs,src/journal.rs,src/changes.rs,src/proposal.rs}` (5) · `crates/code-vcs/{Cargo.toml,src/lib.rs,src/git.rs,src/github.rs,src/pull_request.rs,src/worktrees.rs}` (6) · `src-tauri/src/code/{mod.rs,protocol.rs,state.rs,projects.rs,files.rs,context.rs,search.rs}` (7) · `src-tauri/src/code/execution/{mod.rs,tools.rs,permissions.rs}` (3) · `src-tauri/src/code/git/{mod.rs,summary.rs,worktrees.rs,pull_request.rs}` (4) · `src-tauri/src/code/checks/{mod.rs,sandbox.rs,snapshot.rs,programs.rs,output.rs,denial.rs,seatbelt.rs}` (7) · `src-tauri/src/terminal/{mod.rs,process.rs,session.rs}` (3) · `src-tauri/src/preview/{mod.rs,webview.rs,inspect.js}` (3) · `src-tauri/tests/{contract.rs,paths_journal.rs,code_tools_replay.rs}` (3) · `crates/code-core/tests/paths.rs`, `crates/code-search/tests/search.rs`, `crates/code-review/tests/journal_replay.rs`, `crates/code-vcs/tests/git_parsing.rs` (4) · `src-tauri/capabilities/main.json` (1) | **56** | COND 8: `crates/code-checks/{Cargo.toml,src/lib.rs,src/sandbox.rs,src/snapshot.rs,src/catalog.rs,src/programs.rs,src/output.rs}` (7, RP-E1 gate; orphan `src/mod.rs` removed G-31) · `src-tauri/src/code/checks/windows_acl.rs` (1, RP-I7). Local fresh paths **rejected/absent under D-LOCAL=B** (former local crate + `local_model.rs` are not COND rows, not created). MODIFY 6: `Cargo.toml`, `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `src-tauri/src/clipboard.rs`, `src-tauri/tauri.conf.json`, `src-tauri/src/api/state.rs`. RP-D7 extends the firm `crates/code-vcs/src/worktrees.rs` + `src-tauri/src/code/git/worktrees.rs` (reopen-before-F8, no new file). DELETE 1: `src-tauri/capabilities/default.json` |
| F2 bridge | `src/code-mode/bridge/{index.ts,ports/{projects,proposals,versioning,runs,preview,terminal}.ts,shapes/{session,catalog,media,project,proposal,versioning,run,preview}.ts,approval.ts,faults.ts}` (17 files) + `*.test.ts` pattern (1 enumerated) | **18** | COND 0: `ports/localRuntime.ts` **rejected/absent under D-LOCAL=B** (no conditional create). B-C15 `reasoning?` lives in `shapes/session.ts` (no new file); `code_worktree_create` wrapper in `ports/versioning.ts` (B-U5 leg A, P14-conditional) |
| F3 state | `src/code-mode/store/{index.ts,preferences.ts,preferenceAdapter.ts,selection.ts,readiness.ts,summaries.ts,provider.tsx,useStore.ts}` (8) + test pattern (1) | **9** | ST-22 `keymapOverrides` via `preferenceAdapter.ts` (no new file, F21) |
| F4 session | `src/code-mode/session/{record/{schema,repair}.ts,store/{indexedAdapter,coalescingWriter,draftAdapter}.ts,window/{measure,prune,checkpoint,synthesize,project,limits}.ts,catalog/{accountCatalog,resolveModel,modalityGate}.ts,loop/{guidance,accountTurn,toolCalls,rounds,send,useTaskSession}.ts}` (20 firm incl. flow-fix `store/draftAdapter.ts` S2-23) + test pattern (1) | **21** | COND 0: `loop/localTurn.ts` and `catalog/localCatalog.ts` **rejected/absent under D-LOCAL=B** (former COND rows deleted, not created) |
| F5 shell | `src/code-mode/shell/{CodeModeRoot.tsx,WorkspaceFrame.tsx,RegionLayout.ts,SurfaceHost.tsx,RegionDivider.tsx,ProfileSwitch.tsx,StatusStack.tsx,theme-tokens.css,workspace-frame.css,ReviewPopout.tsx,CommandPaletteHost.tsx}` (11 incl. sibling-added S-16 pop-out + S-22 palette host; `StatusStack.tsx` retained as the slot rendering errors' stack — X-13 tension noted in §9) | **11** | — |
| F6 conversation | `src/code-mode/conversation/{Timeline.tsx,StepGroup.tsx,ToolRow.tsx,ProseStream.tsx,ComposeBox.tsx,SubmitPlanner.ts,PendingTray.tsx,DecisionCard.tsx,MentionPicker.tsx,MentionToken.ts,PasteIntake.ts,MessageActions.tsx,ModeModelControls.tsx,ContextUsage.tsx,HistorySearch.tsx,ReasoningRow.tsx,SlashMenu.tsx,DictationStrip.tsx,ConversationScroll.ts,conversation.css}` (20 firm incl. sibling-added context/history + C-30/C-31/C-32 files made firm, seam-sequenced) | **20** | — (no COND rows; prerequisites named per task) |
| F7 files | `src/code-mode/files/{ProjectTree.tsx,QuickOpen.tsx,OpenTabs.tsx,DocumentView.tsx,DocumentEditor.tsx,InstructionFiles.tsx,QuickOpenModel.ts,TreeFolding.ts,CompareView.tsx,files.css}` (10) | **10** | — (search pane owned by F9) |
| F8 review | `src/code-mode/review/{ProposalReview.tsx,HunkDiff.tsx,GitChanges.tsx,CommitPanel.tsx,AiReview.tsx,WorktreePanel.tsx,PullRequestPanel.tsx,review.css}` (8) | **8** | — |
| F9 search | `src/code-mode/search/{ProjectSearchPanel.tsx,SearchModes.ts,LspNavigation.ts,SearchResults.ts,SearchSession.ts,search.css}` (6) | **6** | — |
| F10 tasks | `src/code-mode/tasks/{TaskRail.tsx,MissionControl.tsx,GoalChip.tsx,TaskRow.tsx,taskStatus.ts,PendingInbox.tsx,tasks.css}` (7) | **7** | — (`TodoStrip.tsx`/`todoSnapshot.ts` belong to F12, X-08) |
| F11 verification | `src/code-mode/verification/{TerminalSurface.tsx,TerminalLifecycle.ts,BrowserPreview.tsx,PreviewReport.tsx,ElementPicker.ts,BrowserGate.ts,TraceLedger.tsx,EvidenceRefs.ts,verification.css}` (9) | **9** | Replay driver counted under F1 (M-05); `TransportStrip.tsx` counted under F14. RP-U27 picker injection extends firm `src-tauri/src/preview/webview.rs` (F11 reopen, no new file) |
| F12 artifacts | `src/code-mode/artifacts/{ArtifactRegistry.ts,ArtifactCard.tsx,DiffBundleArtifact.tsx,PlanArtifact.tsx,CheckArtifact.tsx,TodoStrip.tsx,WalkthroughArtifact.tsx,BrowserInspectionArtifact.tsx,MediaArtifact.tsx,EvidenceMediaArtifact.tsx,PrHandoffArtifact.tsx,artifacts.css}` (12 incl. sibling-added media + screenshot-evidence cards) | **12** | — |
| F13 multimodal | `src/code-mode/multimodal/{ModalityGate.ts,ClipboardIntake.ts,AttachTray.tsx,TokenEstimate.ts,DerivedText.tsx,MediaIntake.ts,multimodal.css}` (7). Decision function owned by F4 `session/catalog/modalityGate.ts` (X-09); this `ModalityGate.ts` is presentation only | **7** | — (backend pipelines blocked, not files) |
| F14 errors-observability (14a/14b) | CREATE 4: `src-tauri/src/api/error_classify.rs`, `src/code-mode/verification/TransportStrip.tsx`, `src/code-mode/conversation/RunActivityLine.tsx`, `src/code-mode/shell/BannerStack.tsx` (paths verbatim from errors spec manifest as revised by sibling) | **4** | MODIFY 7: `src-tauri/src/api/{events,proxy,mod}.rs`, `src/runtime/{events,retry,diagnostics,request}.ts`. Presentation states (M-09) are built in owning folders' files — not additional creates here |
| F15 keyboard-focus (15a/15b) | CREATE 5: `src/code-mode/shell/{keymap.ts,SurfaceStack.tsx,CommandPalette.tsx,KeyboardCheatsheet.tsx,KeyboardFixtureHarness.tsx}` (sibling revision: `InspectorTabs.tsx` create removed — shell owns the component, keyboard its behaviour per X-06; palette + cheatsheet added per M-03/K7) | **5** | MODIFY 4: `src/host/{menuItems,MenuBar,editActions}.ts`, `src/host/HostApp.tsx` (integration edit, single mount, counted once here). **HostApp.tsx ownership transfer (flow-fix F-10):** 15a integration mount (keyboard) → F21 live mount (shell/coordinator) → F22 `FolderResult` migration (RP-U24 host seam owner) |
| F16 practices-docs (16a/16b) | Docs CREATE (firm) 16: `AGENTS.md` (wholesale create), `SECURITY.md`, `CLAUDE.md`, `docs/decisions/{README.md,_template.md,2026-12-06-api-error-contract.md,2026-12-06-keyboard-remapping-decision.md,2026-12-06-code-core-gate.md,2026-12-06-code-review-gate.md,2026-12-06-code-vcs-gate.md,2026-12-06-code-checks-gate.md,2026-12-06-runtime-agent-client-rejections.md,2026-12-06-enforcement-reporting.md,2026-12-06-windows-runner-decision.md,2026-12-06-local-profile-decision.md,2026-12-06-backend-plan-modality-request.md,2026-12-06-worktree-creation-contract.md,2026-12-06-dependency-lane-gate.md}` (18 docs incl. sibling-added worktree-contract + dependency-lane notes; keyboard note renamed remapping) + CREATE script `scripts/verify-release-artifact.mjs` (P15, 16b) | **1 script** (18 docs) | MODIFY existing docs/scripts 2: `README.md`, `scripts/check-file-sizes.mjs`. COND 2 files: `.github/workflows/dependency-lane.yml`, `deny.toml` (P5 binary gate, Folder 16a) |
| F17 extensions (late) | `src-tauri/src/code/extensions/{mod.rs,skills.rs,mcp.rs,hooks.rs,acp.rs}` (5) · `src/code-mode/bridge/{ports/extensions.ts,shapes/extensions.ts}` (2) · `src/code-mode/session/{catalog/skillsCatalog.ts,loop/checkpoints.ts,loop/acpTurn.ts}` (3) | **10** | RP-U1…U4, B-U1, P8-7/P8-8/D1-8 |
| F18 delegation (late) | `src-tauri/src/code/execution/{registry.rs,subagents.rs}` + `src-tauri/src/code/git/checkpoint.rs` + `crates/code-vcs/src/worktree_runs.rs` (4) · `src/code-mode/bridge/{ports/delegation.ts,shapes/delegation.ts}` (2) · `src/code-mode/session/{record/fork.ts,loop/subagents.ts}` (2) | **8** | RP-U5…U8, B-U2, S2-8/S2-12/S2-13 |
| F19 parallel-editing (late) | `src-tauri/src/code/execution/parallel.rs` (1) · `src/code-mode/session/loop/toolScheduler.ts` (1) | **2** | RP-H7, RP-U9, B-S14, S2-14 |
| F20 actuation (late) | `src-tauri/src/code/actuation/{mod.rs,gate.rs,policy.rs,browser.rs,screenshot.rs,agent_pty.rs}` + `agent_pty/{backend,readiness,tests}.rs` + `policy/tests.rs` (landed layout; PLAN §6 originally pinned preview/terminal homes — corrected to landed `code/actuation/**` 2026-12-07, count unchanged in substance) · `src/code-mode/bridge/{ports/actuation.ts,shapes/actuation.ts}` (2) · `src/code-mode/session/loop/actuationTurn.ts` (1; STR-7 duties combined per spec-file ruling) | **7** | RP-U10…U12, B-U3, STR-7 |
| F21 hardening (late) | `crates/code-protocol/{Cargo.toml,src/lib.rs}` (2) · `src-tauri/src/code/observability.rs` (1) · `crates/code-review/src/digest.rs` (1) · `fuzz/{Cargo.toml,fuzz_targets/journal_parser.rs,fuzz_targets/search_parser.rs,fuzz_targets/path_parser.rs}` (4) · flow-fix host seams `src-tauri/src/code/host/{speech.rs,editor.rs,window.rs}` (3, RP-U22/U23/U26) · `src/code-mode/bridge/ports/hostSeams.ts` (1, B-U5 leg B) · flow-fix session seams `src/code-mode/session/{record/promptIndex.ts,loop/commandRegistry.ts,loop/spawnPolicy.ts,catalog/suggestionProvider.ts}` (4, S2-16…S2-19) | **16** | RP-U13…U17, RP-J3, RP-H8a + RP-U22/U23/U26, B-U5, S2-16…S2-19 (ST-22/P8-9: no new file) |
| F22 media-and-search (late) | `src-tauri/src/code/spill.rs` + `crates/code-search/src/{index.rs,bm25.rs}` (3) · `src/code-mode/bridge/ports/spill.ts` (1) · `src/code-mode/session/catalog/imagePipeline.ts` (1) · flow-fix `src-tauri/src/code/host/{lsp.rs,dragdrop.rs}` (2, RP-U25/U28) | **7** | RP-U18…U21, B-U4, C6-8, I2-2 + RP-U24 (0 new files, `protocol.rs`), RP-U25, RP-U28 |
| **Totals** | Enumerated firm CREATE entries (COND excluded): F1 56 + F2 18 + F3 9 + F4 21 + F5 11 + F6 20 + F7 10 + F8 8 + F9 6 + F10 7 + F11 9 + F12 12 + F13 7 + F14 4 + F15 5 + F17 10 + F18 8 + F19 2 + F20 7 + F21 16 + F22 7 = **253 enumerated firm**, of which test-pattern entries = 3 (F2/F3/F4), so firm code *files* at landing = 250 plus per-module test files (bridge 25 modules, state 8, session 33 firm modules — actual test paths published only in folder-end reports, M-12) · Arithmetic vs the 242 base: −1 (`catalog/localCatalog.ts` firm→COND, flow-fix F-09) +12 new firm files (session `draftAdapter.ts` F4 + session 4 F21 + bridge `hostSeams.ts` F21 + rust 5 F21/F22 + keyboard `KeyboardFixtureHarness.tsx`) = **253 firm unconditional; created paths = 253 flat under D-LOCAL=B** (the COND `localCatalog.ts` is simply not created — no A/C variant, no dual count) · COND code paths **8** (F1 8 + F2 0 + F4 0 = 8; was 17 = F1 14 + F2 1 + F4 2, minus 9 rejected local paths: F1 local fresh 6 + F2 `localRuntime.ts` 1 + F4 `localTurn.ts`/`localCatalog.ts` 2; 17 − 9 = 8) | **253 enumerated firm** | MODIFY existing platform code paths **17** (F1 6 + F14 7 + F15 4); MODIFY existing docs/scripts **2** (F16); CREATE docs **18** + 1 script (F16); COND docs/CI **2 files** (16a gate) |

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
(verification V-26, tool named per V-11 fix); fuzz corpus seeds
`fuzz/corpus/*` (RP-U13, F21 — hand-authored + RP-A12-gated, bodies
enumerated in the F21 gate report); RSS/queue harness
`scripts/rss-probe.mjs` (RP-U16, F21). None of these is created by a
folder whose spec manifest does not name it.

Frozen-verify, untouched unless a MODIFY task above names them:
`src-tauri/src/cookies/**`, `src-tauri/src/browser.rs`, `src-tauri/src/folders.rs`,
`src-tauri/src/main.rs`, `src-tauri/src/api/{headers,commands}.rs`
(their noted seams — cookie injection, reserve-before-await — are pins,
rust spec RP-F*; `api/state.rs` origin loudness is RP-A9's named MODIFY),
`clippy.toml` (thresholds; lint *enablement* is an F1 Cargo.toml change),
`packages/chat-ui/**` (B-UI), GPUI out of scope.

## 7. Totals

- **Folders:** 16 implementation folders + 6 late undefer folders
  F17–F22 (execute after F15, before F16b; tasks live in the owned
  rust/bridge/session specs WS-U/B-U/S2-12… plus sibling halves) (+ Phase
  0 governance, incl. the 16a practices seam). Folder specs exist for all
  16 base folders (verified §8).
  Outstanding README amendment (coordinator, **before Folder 1 code** —
  X-16): add multimodal as Folder 13; renumber the order table to §3
  (14a/14b, 15a/15b, 16a/16b); replace the crate-order paragraph with §0
  rec. 1's reconciled order; replace §Current status with the §8-verified
  state (16 specs exist, implementation not started). Until it lands,
  cross-references by folder *number* are unreliable — cite folder *names*.
- **Tasks (folder-spec checklists are authoritative; PLAN-grain §3 bullets
  are navigation only and are NOT a completion denominator — V-12):**
  rust-platform 147 (115 + WS-U RP-U1…U21 + RP-H8 split a–d + flow-fix
  RP-D7/RP-U22…U28); bridge 48 (41 + B-S14/B-U1…B-U4, B-S9 firm +
  flow-fix B-C15/B-U5); state 22 (21 + flow-fix ST-22);
  session 122 (103 + S2-12…S2-15/C6-8/D1-8/P8-7/P8-8/STR-7, 6 resequenced,
  2 rejected records + flow-fix S2-16…S2-24/P8-9); shell 26;
  conversation 54; files 24; review 23;
  search 17; tasks 16; verification 27; artifacts 21; multimodal 29;
  errors-observability 21; keyboard-focus 10; practices-docs 16 →
  **623 folder-spec tasks** (602 base + 21 flow-fix owned tasks:
  session +10, rust +8, bridge +2, state +1 — recounted 2026-12-06
  after the undefer + flow-fix revisions in owned + sibling specs —
  owned counts by checklist-header script, sibling counts from their
  revised Status sections; each folder reports done against its
  folder-end denominator in §5; later-folder halves are reported by
  their sequenced folder). PLAN-grain navigation:
  Phase 0 F0-T1…F0-T6 (6), F1 gate = the rust-platform set above.
- **Files:** **253 enumerated firm CREATE entries** (COND excluded;
  242 base −1 `localCatalog.ts`→COND (F-09) +12 flow-fix files = 253;
  created paths = **253 flat under D-LOCAL=B** — the COND
  `localCatalog.ts` is simply not created, no A/C variant (§6 arithmetic shown
  there, §6 classes; test-pattern folders count 1 entry for
  `*.test.ts`-beside-module — actual test files = per-module on
  landing, reported per folder; no "253 paths" claim is made until
  per-module tests land, M-12) + 8 conditional code paths (F1 8 + F2 0 +
  F4 0; was 17, minus 9 rejected local paths, §6) + 17
  MODIFY-existing code paths (§6 arithmetic shown there). Docs: 18 CREATE
  + 1 script (F16) + 2 MODIFY + this PLAN & the four revised specs (rewritten in
  place). Non-code fixture/CI/scanner families counted separately (§6).
- **Traceability:** 73/73 corpus files traced (§4 rows 1–73); 0 untraced.
- **Blockers/decisions:** B0, B-PLAN, B-LIVE, B-MAC, B-WIN, B-SIGN, B-CAT,
  B-UI, B-GOOGLE (open, §2) + **D-LOCAL DECIDED B (2026-12-06, §2 closed
  row — no longer a blocker)** — none hidden inside tasks; each open
  §2 row names its in-plan proposal/contract/experiment tasks (undefer
  revision).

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
  (7-file manifest; task count per its Status section, §7).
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
  2026-12-06 undefer revision + flow-fix revision (owned specs by
  checklist-header script: rust 147, bridge 48, state 22, session 122
  — 602 base +21 flow-fix owned tasks = 623 total; headers `- [ ] **RP-` /
  `**B-` / `**ST-` / session task IDs; sibling folders from their revised
  Status sections: shell 26, conversation 54, files 24, review 23,
  search 17, tasks 16, verification 27, artifacts 21, multimodal 29,
  errors-observability 21, keyboard-focus 10, practices-docs 16);
  shared files counted once under their owner (noted in §6). The earlier draft's claim that the old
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
| G-06 firm-vs-conditional local files | Fixed per file: bridge `localRuntime.ts` + session `localTurn.ts` COND; session `localCatalog.ts` firm consumer — **superseded by flow-fix F-09:** `localCatalog.ts` is now COND (A/C only) in §6 (firm 254 paths under A/C, 253 under B) — **further superseded by D-LOCAL=B (2026-12-06 row below): all three files rejected/absent, created paths 253 flat** | PLAN §6 F2/F4; BR §Frozen; SE LP-5, manifest |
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
| G-26 chat-ui drift guard | Fixed (PLAN half) — named F16-T2 task; practices spec half sibling-owned | PLAN §3.22 F16-T2 |
| G-27 deny.toml trigger | Fixed — ~10-dep trigger evaluated at F1 exit, free-tier separate | RP RP-K7; PLAN §3.22 F16-T3 |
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
| G-68 image pipeline owner | Superseded by undefer revision — client pipeline sequenced F22 (I2-2/MC-5 revised); backend-only ownership rejected as sole path, client contract in session stands | SE I2-2, MC-5; PLAN §3.21, §9 closure #16 |
| G-69 serializer ordering/roles | Fixed — images before text, `Image N:` labels, no assistant-role images | SE §D5, T1-3 |
| G-70 PDF estimator defaults | Fixed — per-mode defaults, `ceil(bytes/4)` flagged estimate, numeric 600-page fixture | SE MC-3, A-08 |
| G-71 NDJSON framing + hard cap | Fixed — split-on-`\n` UTF-8 buffering, malformed-line policy, legacy detection, 4 MiB cap (adopted) | SE STR-2/STR-4, A-10 |
| G-72 overflow-retry eligibility | Fixed — closed list, generation def, new-logical-request, once-per-turn latch, fixture | SE STR-3, A-10 |
| G-73 send failure branches | Fixed — begin-refused + context-fetch-rejection rules | SE §D5, A-09 |
| G-74 tool/live/arg caps | Fixed — 16 KiB result / 32 KiB tail / 8 KiB chunk / 32 KiB args constants | SE §D3 limits; RP output duties via RP-M6 |
| G-75 header snapshot zero-turn | Fixed — snapshot-on-begin adopted; flag-only mismatch; compared-field list | SE §D5, S2-4 |
| D-LOCAL decided B (2026-12-06) | **DECIDED B — drop local/Ollama profile entirely** (user: backend provides inference, account transport only): A/C historical not-chosen; `code_local_*` pins removed (27 firm `code_*` + 4 preview = 31 firm pins), RP-E8/E9/RP-M4, B-C11, LP-1…LP-6 rejected/absent, COND code paths 17→8, created paths 253 flat | PLAN §0 rec.3/5, §1, §2 D-LOCAL, §3.0–§3.4, §5 F1/F2, §6, §7; RP RP-E7/E8/E9 §9/§15; BR §Frozen/B-C11; SE §D7/LP; errors E1; practices P3 note in 16a |

Cross-cutting (`gaps-plan-crosscutting.md`) — applicable subset closed in
owned files; frontend-spec-internal items remain sibling-owned (noted):

| ID | Closure | Where |
|---|---|---|
| T-01 | Fixed — SE S2-9…S2-11; PLAN §4 row 9 rewritten | PLAN §4; SE S2-9…11 |
| T-02 | Fixed (PLAN half) — §4 row 12 mirrors six bullets; tasks-spec T-13 sibling-owned | PLAN §4 |
| T-03 | Fixed + sequenced — RP-G13 producer task; PLAN §4 row 14 skills/MCP/hooks now F17 (§9 closure #2) | RP RP-G13; PLAN §3.16 |
| T-04 | Fixed (sibling verification V-18… + practices P11 landed) — PLAN records harness ownership (F0-T6/F1 creates, F11 extends) and pin sidecars | PLAN §3.0 F0-T6, §3.11, §6 non-code |
| T-05 | Closed (verifier pass) — R-13 binding schema `findings[]{severity,confidence,priority,path,line}` + `overallVerdict`/`overallExplanation`, mirrored V-17/A-05 with fixtures; billable leg sequenced F21-T7 under B-LIVE | review R-13, verification V-17, artifacts A-05 |
| T-06 | Fixed — RP-A9; BR B-C13/SE D1-1/D1-5 unblocked | RP RP-A9 |
| T-07 | Fixed (sibling: errors E2 records durable retry events + `FallBackToHttp` **[REJECTED]** v1) | — (errors spec, verified by grep) |
| T-08 | Fixed (Rust half) — RP-F7 overlay-lock sentence; PLAN §3.12 X-18 bundle wording; review R-17 sibling-owned | RP RP-F7; PLAN §3.12 |
| T-09 | Fixed — SE §D3 sub-caps + 16 KiB cap + C6-7; RP-E8 2048; RP-C2 eviction rejected; RSS sequenced F21 (RP-U16) in §4 row 48 | SE §D3/C6-7; RP RP-E8/RP-C2 |
| T-10 | Fixed (session half M7-10) + PLAN §4; verification V-22/review R-18/file tasks sibling-owned | SE M7-10 |
| T-11 | Fixed (sibling: files F-17, practices P3 Memories trigger, search SE-15 landed) | — (frontend specs, verified by grep) |
| T-12 | Fixed (PLAN half) — instruction-cost legibility noted §3.7; review R-19 sibling-owned | PLAN §3.7, §3.8 |
| T-13 | Fixed — §3 process rules (adopt/reject enumerated) | PLAN §3 |
| T-14 | Fixed (PLAN half) — §4 row 66 F1–F3 summary now sequenced F18; tasks T-09/T-14 sibling halves | PLAN §3.17 |
| T-15 | Fixed — RP-A10/RP-A11; PLAN §4 row 73 research-gaps traced | RP RP-A10/A11; PLAN §4 |
| T-16 | Fixed (owned halves) — RP-A12 + SE GOV-3 gate twins; primary V-24…V-27 verification spec sibling-owned | RP RP-A12; PLAN §6 |
| S-01 | Fixed — 14a before F2, 14b after F11 (PLAN §3.14) | PLAN §3.2/§3.14 |
| S-02 | Fixed — 15a between F3/F5, 15b after F6; key acceptance re-checked at 15b gate (**flow-fix F-01/F-11:** 15a depends on the `SurfaceHost` mount *contract* only, provider built standalone vs fixture harness, F5 mounts later; F-02 rechecked at F7 end, not 15b) | PLAN §3.15 |
| S-03 | Fixed — 6a multimodal seam after F4; F12-T4 dep now F4/F6a | PLAN §3.6-pre, §3.12 |
| S-04 | Fixed — 6-pre files provider slice; F9 dep corrected to RP-F7 | PLAN §3.6-pre, §3.9 |
| S-05 | Fixed — F5 seam folder, fixture panes, V1/B1 re-checked post-F11 | PLAN §3.5 |
| S-06 | Fixed — F3a/F4a split; latch setter named; A-08 at F4 end | PLAN §3.3/§3.4; ST ST-06 |
| S-07 | Fixed — 16a in Phase 0; 16b last; gate notes in own PRs | PLAN §3.0/§3.22 |
| S-08 | Fixed — F0-T6 oracle slice before Folder 2 | PLAN §3.0 |
| S-09 | Fixed — F2a/F2b split on RP-I1/F7/F8 | PLAN §3.2 |
| S-10 | Fixed — order/discharge: proposed acceptance at RP-F7; code-checks gate before WS-I | PLAN §3.1; RP RP-F7 |
| S-11 | Fixed — todo strip removed from F10, owned F12 | PLAN §3.10/§3.12 |
| V-01/V-02 | Fixed (sibling: errors E2 30,000 ms cap, E3 512/256 KiB ring, acceptance incl. E7/E9/E16 fixtures landed) | — (errors spec, verified by grep) |
| V-03 | Fixed (PLAN half) — ⌘1…6 adopted, manual-pass wording in §5 F15; keyboard spec sibling | PLAN §5 |
| V-04 | **Still open (sibling-owned)** — conversation/keyboard gesture matrix | — (frontend specs) |
| V-05 | **Partially open** — 48 px adopted in PLAN §3.6/§5; `FOLLOW_THRESHOLD_PX` constant not yet in conversation spec as landed (sibling-owned) | PLAN §3.6, §5 |
| V-06 | **Still open (sibling-owned)** — multimodal M-11/M-12 ceilings; session I2-2 records HEIC branch duty | SE I2-2 (partial) |
| V-07 | Closed (verifier pass) — shell V1 matrix rows 360/768/1024/1280/1600 with per-row derived-state assertions + screenshots light+dark | shell spec V1 |
| V-08 | Fixed (PLAN half) — single-home audit scope AGENTS/README in §3.22; practices spec sibling | PLAN §3.22 |
| V-09 | Fixed — §5 F3/F4/F6 phrases replaced with checkable forms | PLAN §5 |
| V-10 | Fixed — SE §D2 allowlist list; BR B-F3 option table + A-09 | SE §D2; BR B-F3/A-09 |
| V-11 | Fixed — RP-A10 carries named-factor counting rule; scanner tool naming is practices P5 (sibling) | RP RP-A10 |
| V-12 | Fixed — §7 folder-spec counts authoritative, PLAN-grain not a denominator | PLAN §7 |
| M-01 | Fixed — §6 rebuilt verbatim + method stated | PLAN §6, §8 |
| M-02 | Fixed — §6 F14 row 4 CREATE + 7 MODIFY (harmonised roots noted) | PLAN §6 F14 |
| M-03 | Fixed (sibling: `CommandPalette.tsx` created, `HostApp.tsx` MODIFY row, InspectorTabs shell-owned) | PLAN §6 F15 |
| M-04 | Fixed — §6 F10 row (PendingInbox in, TodoStrip out) | PLAN §6 F10 |
| M-05 | Fixed — replay driver under F1; F11 pane files only | PLAN §6 F1/F11 |
| M-06 | Fixed (sibling revision adopted `MediaArtifact.tsx` + `EvidenceMediaArtifact.tsx`; §6 F12 recounted to 12) | PLAN §3.12, §6 |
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
| BL-11 | Superseded — mapping replaced by undefer status mapping (§0): internal dependency = sequenced-later folder (to-implement); §2 = BLOCKED with in-plan tasks | PLAN §0, §9 closure |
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
| X-13 | Closed (verifier pass) — `StatusStack.tsx` specified slot/mount only, mounts errors-owned `BannerStack.tsx` single renderer, defines no Banner type/markup (B13 grep-proof) | ST ST-15; errors E15/F14b; PLAN §3.14, §6 F5 |
| X-14 | Fixed — ST-06 actions/setter, ST-07 pulled to 3a; SE HST-1 consumer wording via D1-1 refs | ST ST-06/ST-07 |
| X-15 | Fixed — PLAN §3.8 cleanup regime + creation-blocked wording; review R-09 sibling-owned | PLAN §3.8 |
| X-16 | Fixed — §7 README amendment expanded; cite names not numbers until it lands | PLAN §7 |
| X-17 | Fixed — §6 preamble single-derivation rule; §3.8/§3.11/§5 notes | PLAN §6 |
| X-18 | Fixed — PLAN §3.12 F12-T2 bundle wording (preflight-all sequenced F19/R-17) | PLAN §3.12, §3.18 |

**Undefer closure (2026-12-06 revision).** The former `[DEFERRED]`
parking tag is removed as a status everywhere in owned files (PLAN,
rust-platform, bridge, state, session); the mentions in this table are
the only historical uses. Every formerly parked item below is now
either sequenced to-implement in a named folder with an
experiment→implementation order, or `[REJECTED]` in its original form
where a source map or security invariant forbids that form, with the
safe alternative named and itself to-implement. D-LOCAL was unchanged
by this revision (its option-C wording in §2/§D7.1 was the decision's
own text, not a parking status) — **superseded 2026-12-06: D-LOCAL
DECIDED B (§2/§9 D-LOCAL row above); option-A/C wording historical**.

| # | Formerly parked item (source) | New home / rejection + alternative |
|---|---|---|
| 1 | Subagents + Mission Control (ref-11; §4 rows 12/20/65/66/72; tasks T-09/T-13/T-14) | F18: RP-U5 registry + RP-U6 spawn/result, session S2-12/S2-13, sibling T-09 roster; child-as-task experiment covers backend metadata |
| 2 | Skills / MCP / hooks (ref-13; §4 row 14) | F17: RP-U1/U2/U3, B-U1, P8-7/P8-8. Project `hooks.json` execution **[REJECTED]** (ref-13 pattern 6: cloned repos must not auto-run code); alternative = internal typed checkpoints |
| 3 | ACP protocol (p6; §4 row 25) | F17: RP-U4 negotiation + D1-8 thread-kind. Registry/marketplace formats **[REJECTED]** (p6 pattern 13); alternative = negotiation + tool-card schema only |
| 4 | Parallel reads gated RP-H7 (eng-09) | F19: RP-H7 revised (contention experiment inside) + session S2-14 scheduling + B-S14 types |
| 5 | CAS parallel writes + bundle preflight-all (eng-09 Phase 2; review R-17) | F19: RP-U9 (disjoint staging, serial apply, preflight-all host half; sibling R-17 UI) |
| 6 | Doom-loop guard (eng-04 rule 4/RP-G4) | F1 WS-G revised: repeated name+args-hash count at prepare, adopted literal, fixtures; no new command |
| 7 | RP-H8 bundle: audit pair + network approvals + execpolicy + intersection (ref-04 #6, ref-17 #6/#7) | Split sequenced: H8a audit pair F21 (private log, turn-enclosed), H8b per-host network F20, H8c execpolicy + H8d intersection F17 |
| 8 | Agent persistent PTY (eng-11 pattern 4) | F20: RP-U12 AgentPty store + session STR-7; model via ticket only |
| 9 | Parser fuzzing (x1; §4 row 63) | F21: RP-U13 targets on owned journal/search/path parsers, gated seeds, toolchain finding fallback recorded |
| 10 | F_FULLFSYNC (eng-03 open Q3) | F21: RP-U14 macOS-leg experiment + `cfg(macos)` impl in code-core atomic write |
| 11 | Content-hash upgrade (RP-J3) | F21: RP-J3 revised — additive `beforeDigest`, VERSION=1 unchanged, legacy snapshot fallback |
| 12 | Tracing occasion (eng-02/RP-K5) | F21: RP-U15 bounded redacting subscriber, no otel/network export |
| 13 | RSS target (eng-10; §4 row 48) | F21: RP-U16 measurement harness (idle/delta targets) + in-folder remediation scoped by findings |
| 14 | Fork lineage S2-8 (ref-02 Transferable 8) | F18: S2-8 revised + `record/fork.ts`; inclusive-boundary copy, keys unchanged |
| 15 | Spill store (session §D3/C6 economics; ref-05 spill; eng-10 disk) | F22: C6-8 + RP-U18 private store + B-U4 `code_read_spill` pin; preview priced inside 16 KiB, ledger-counted |
| 16 | Client image resize I2-2/MC-5 (set4-02 rule 2) | F22: I2-2/MC-5 revised + `catalog/imagePipeline.ts` (experiment matrix first; undecodable formats = recorded finding + named refusal) |
| 17 | Website-first chat items in session (I2-4a/b/c; T1-5 execution) | F22: website-repo slice + `ui:sync`; Code-local equivalents ship in-folder regardless; session data duties stay in F4 |
| 18 | Bounded queues B-S9 (bridge; RP-F5 trigger) | F2 firm at adopted caps 128/1024; volume measurement sequenced F21 (RP-U16) |
| 19 | Browser T2 actuation + element pick + screenshots (eng-12b; V-12; A-10) | Pick shipped F11 (V-22 user-driven); T2 + screenshots F20 (RP-U10/U11, 7 gates). T3 hosted **[REJECTED]** (eng-12b free-tier cost); alternative = local sidecar |
| 20 | Protocol crate extraction (eng-01 trigger 1; RP-A2) | F21: RP-U17 after F17–F20 create second consumers; shapes unchanged |
| 21 | Occasion-gated crates RP-K5 (eng-02 table ×10) | Folder map in revised RP-K5: similar→F19, notify/regex/tree-sitter→F22, schemars→F17, tracing→F21, rusqlite→F18; `sqlx` **[REJECTED]** (MSRV 1.94 > pin 1.92, eng-02), alternative rusqlite-first |
| 22 | Crate gates with no-create outcome (code-vcs RP-D5, code-checks RP-E1) | **[REJECTED]** crate form on gate failure (map-16 C1–C5/T1–T4); alternative = fresh host modules, implemented in F1 — decided, not parked |
| 23 | Journal eviction / pointer-slice compaction / encrypted checkpoints / cap-raising / per-provider tokenizers (RP-C2, S5-6, C6-NP, MC-NP) | Forms **[REJECTED]** (12 MiB/120-record pin §1; set1-05 #6; eng-06 + set4-07 closing lists); alternatives implemented: hard-fail honesty, projection-as-view, smallest-route guard, MC-3 media term |
| 24 | Silent request retry (RP-G10) | Silent form **[REJECTED]** (eng-04 rule 10); alternative = F14a apparatus (closed eligibility, caps, cancellation-wins) |
| 25 | Search index / regex / AST / semantic modes (eng-05/13; SE-10/11/13) | F22: RP-U19 BM25 local index (experiment-gated), RP-U20 regex, RP-U21 one pinned grammar. Server embeddings/index **[REJECTED]** (eng-05 #7 + free-tier/privacy); alternative = local index |
| 26 | Derived-rebuild rule S7-5 (set1-07 #5) | F22: S7-5 revised on the RP-U19 index (quarantine + rebuild from canonical sources) |
| 27 | Frontend completion bundle in sibling specs (C-13 queue, C-21 history, C-30 reasoning, C-31 slash, C-32 voice, C-36 mermaid, C-52 ghost/`!`/`/btw`; K8 remapping; S-16 pop-out, S-17 host mount; F-17 portal; R-13 review pass, R-22 commit message; A-21 zip/website sync) | F21 frontend slice + F22 website slice on named session seams (S2-15 multi-item queue here); billable/live halves stay under B-LIVE/B-CAT §2 with scripted experiments in-folder, never faked |
| 28 | `code-runtime`/`agent-client` crates + eng-02 never-list (RP-E3/E4/K6) | **[REJECTED]** forms retained as decided (map-16 cycle/C2 gates; eng-02 never rows); alternatives implemented: pure core in code-core, dispatch host, account TS |
| 29 | §2 BLOCKED entries (B-PLAN/B-LIVE/B-MAC/B-WIN/B-SIGN/B-CAT/B-UI/B-GOOGLE) | Stay BLOCKED (external) but each §2 row now names its in-plan proposal/contract/experiment tasks; D-LOCAL since **DECIDED B (2026-12-06)** — no longer blocked, local tasks rejected/absent |

**Flow-fix closure (2026-12-06, `audits/flow-audit.md` F-01…F-16 — owned
files only: PLAN, rust-platform, bridge, state, session).** Sibling-spec
halves are listed in the flow-fix report to the coordinator, not closed
here.

| Finding | Closure (owned half) | Where |
|---|---|---|
| F-01 | Fixed (PLAN half) — §3.15 dependency line replaced per audit wording (contract text only; provider standalone vs keyboard fixture harness; F5 mounts later) | PLAN §3.15 |
| F-02 | Fixed — session S2-16/S2-17/S2-18/S2-19/P8-9 + bridge B-C15 + state ST-22 added, files in §6 F21, counts restated (623/253) | SE §U; BR B-C15; ST ST-22; PLAN §3.20, §6, §7 |
| F-03 | Fixed — rust RP-U22…U28 added (command pin for RP-U23 `code_open_external_editor`; IPC-only justified for the rest), sequenced F11/F21/F22, bridge B-U5 leg B wrappers, §1/§6 amended | RP §14A, §15; BR B-U5, A-01; PLAN §1, §3.20, §3.21, §6 |
| F-04 | Fixed — RP-D7 reopen-before-F8 in WS-D + B-U5 leg A in `ports/versioning.ts` + §1 35th pin + A-01 amended; F21-T7 item deleted; R-10 blocked-on-P14 until ratified | RP RP-D7; BR B-U5/A-01; PLAN §1, §3.8, §3.20 |
| F-05 | Fixed (PLAN half) — C-36 deleted from F21-T7, mounted in F22-T2 after `ui:sync` | PLAN §3.20, §3.21 |
| F-06 | Fixed (PLAN half) — §5 folder-end denominators added; §7 sentence amended; F5 V1/B1 recheck owned by F11-T5 | PLAN §5, §7, §3.11 |
| F-07 | Fixed — session S2-20…S2-24 added (summary creation sequenced F18 with S2-8); `rejected-to-end-of-turn` stated conversation-derived; PLAN F4-T3a amended to match | SE S2-2/S2-20…24; PLAN §3.4 |
| F-08 | Fixed — RP-M9 + RP-A4 driver ownership: F1 owns, F11 extends | RP RP-M9, RP-A4 |
| F-09 | Fixed (owned half) — §3.0 Exit temporary-C wording, 16a sole recording owner (F0-T2/RP-E7 pointers); `localCatalog.ts` §6 firm→COND (A/C only); firm restated 254 created (A/C) / 253 (B) — **superseded by D-LOCAL=B (2026-12-06): Exit is "D-LOCAL decided (B recorded)", no temporary-C fallback, created paths 253 flat** | PLAN §3.0, §6, §7; RP RP-E7 |
| F-10 | Fixed (PLAN/rust half) — `HostApp.tsx` ownership-transfer line in §6 F15; RP-L4 attribution fixed to practices P6 | PLAN §6 F15; RP RP-L4 |
| F-11 | Fixed (PLAN half) — §3.15 recheck wording: F-02 at F7 end | PLAN §3.15, §5 |
| F-12 | Fixed (state half) — ST-10 structural-inputs sentence (`summaries.ts` imports nothing from `session/`; F4a schema must satisfy it, A-08) + PLAN §3.3 | ST ST-10; PLAN §3.3 |
| F-13 | Fixed (PLAN half) — F2b completes after F2a before F3a, F4's F2a includes B-F6; 6a replaced by its file list, no separate pass | PLAN §3.2, §3.4, §3.6-pre |
| F-14 | Fixed (owned rows) — bridge B-C12, session C6-1b/M7-3b/M7-7/MC-4 + LP-1…LP-4, rust RP-I7/RP-E1/RP-E2 retagged per audit examples | BR B-C12; SE rows; RP rows |
| F-15 | Fixed (owned mentions) — PLAN §0 rec.4 + §8 multimodal 7-file; RP-A2 → RP-U17; §3.17 F18-T3 T-09/T-10 wording | PLAN §0, §3.17, §8; RP RP-A2 |
| F-16 | Fixed (rust half) — RP-A12 planted-secret proof leg sequenced F11 (V-26), re-gated 14b with E21; F1 fixtures synthetic until then (+ F11-T5 owner line) | RP RP-A12; PLAN §3.11 |

**Explicitly still-open summary:** every G-01…G-75 item is closed or
superseded in owned files above (undefer closure table included). The
sibling undefer revisions landed during this pass closed M-06
(MediaArtifact adopted), V-04/X-12 (busy-steer chord bound), V-01/V-02
(errors constants) and resequenced every sibling parked item into its
own spec (counts §7/§8). Remaining cross-folder requests (sibling-owned,
not PLAN closures): T-05 review-pass schema (closed by verifier in R-13/V-17/A-05), V-07 explicit shell width matrix (closed by verifier in shell V1), X-13 (closed by verifier: slot-only `StatusStack.tsx`) — recorded here so the
coordinator does not mistake PLAN's structural half for closure.
