# Implementation PLAN — master start-to-finish plan (local, docs only)

Status: **planning document. No code in this task; no commit/push.** Date: 2026-12-06.
Companion spec (complete): `docs/implementation/rust-platform/spec.md` (folder 1).
Governing method: `docs/implementation/README.md`. Evidence corpus: 66 research
maps + `00-web-research.md` + file-size map + rust audit + P0 + delegation
playbook + redesign (72 files, §4). Every path cited below was verified with
`ls`/`find`/`wc`/`grep` against the tree at `bd82ead` (+ untracked
`docs/implementation/`) on 2026-12-06 — see §9.

## 1. Greenfield rule (binding, coordinator order)

**Every crate and file in this plan is written fresh from its folder spec's
principles and acceptance criteria. Nothing is ported.**

- Old code (`src-tauri/src/code/**`, `src/code-next/**`, git history) may be
  read **only** for frozen contracts: Tauri command names/shapes, IndexedDB
  keys, journal format (`VERSION=1` + `scope_digest` naming), error strings
  and limits pinned by tests — the list in `docs/code-rewrite-p0.md` (§1 of
  the rust spec). Those values are *contract pins*, not code to copy.
- Explicitly forbidden: porting/copying old files, their internal structure,
  module shapes, or behaviour beyond a frozen contract. "Extraction" in map 16
  is therefore executed here as: **write the new crate fresh to the spec;
  delete/replace the old host module when the crate's gate passes** — never
  move files. A host command adapter that delegates to a crate is itself
  written fresh as part of the frozen command surface.
- Where a spec item's only source is old behaviour beyond a frozen contract,
  it is marked **"redesign from principle X"** (the principle cites a research
  map), never "port from file Y".
- The existing `src/code-next/**` tree (91 files, verified §9) is **replaced
  folder-by-folder** as each new folder completes: the folder's files are
  written fresh at the target paths, gate-checked, and only then is the old
  content at those paths superseded. There is no copy step and no mixed
  old/new folder state presented as progress (README rule 2).
- Host services outside the Code workspace (`src-tauri/src/api/**` transport,
  `cookies/**`, `browser.rs`, `folders.rs`, `main.rs`) are the frozen
  platform (P0: "Rust kept"): untouched parts stay; any *change* to them is
  written fresh against a spec task (e.g. enforcement payload, clipboard),
  not ported.
- Traceability (§4) tags every row: **[PIN]** = implements a frozen contract
  pin · **[FRESH]** = fresh design from spec principles · **[PRINCIPLE]** =
  redesign from principle X (old behaviour explicitly not copied) ·
  **[BLOCKED]/[DEFERRED]/[REJECTED]** = no code until the stated condition.

### Reconciliations recorded (not hidden)

1. **Crate order.** README folder order (rust-platform first;
   `code-core → code-runtime → code-review → code-vcs → agent-client` "per
   map 16") vs map 16's actual verdicts (code-core → code-review → code-vcs →
   optional code-checks; code-runtime/agent-client rejected; all
   trigger-gated). Adopted: README sequence + map-16 gates/verdicts. Full
   reasoning: rust spec §0. `code-runtime`/`agent-client` appear in §3 as
   closure tasks, not code tasks.
2. **P0 vs "Rust first".** Map 16/P0 require the P0 baseline gate before
   feature code; README requires Rust first. Adopted: Phase 0 (§3.0) is
   governance-only (re-measure, freeze sign-off, C5 timings, visual baseline
   if a display is available — Blocker B0) and writes no feature code; folder
   1 then executes WS-A…WS-M (rust spec) before any frontend folder.
3. **Old tree existence.** P0 (written earlier) assumed `src/code/**` present;
   verified 2026-12-06: `src/code/**` does **not** exist; committed tree is
   `src/code-next/**` (91 files) as the default Code surface
   (`src/host/HostApp.tsx` lazy-loads `CodeWorkspaceNext`). Counts in P0/maps
   citing `src/code/**` line totals are historical; this plan re-measures
   (§9) and never cites them as current.
4. **Multimodal folder.** The 7 multimodal maps (set 4, 01–07) have no folder
   in README's list. This plan adds folder 13 `multimodal/` (README amendment
   recorded here; its spec must be written before its code, per README rule 1).

## 2. Blockers (item (e) — separate, never inside tasks)

| ID | Blocker | Blocks | Unblock condition | Fallback meanwhile |
|---|---|---|---|---|
| B0 | P0 exit incomplete: visual baseline screenshots not captured (needs launching built app on a display); freeze list needs user sign-off; counts must be re-measured from HEAD | Declaring Phase 0 complete; starting folder 1 code | User sign-off on freeze list in `docs/code-rewrite-p0.md`; screenshots captured or explicitly waived by user | Specs (this PLAN + rust spec) are already written; session/bridge specs can be drafted (docs) — no feature code |
| B-PLAN | Backend Plan mode: `POST /api/agent/turn` rejects client-supplied system prompts (redesign §7; ref 12; eng 08) | Real server-enforced Plan mode, server plan artifacts/feedback, mid-run instruction refresh on account path, real `todo_write`/`exit_plan_mode` tools | Backend decision/change (accept system prompt or projectContext replacement, or server-side plan tool) — **user/backend decision required** | Client-only fallback, already the design: transcript-tail mode guidance (versioned constant), plan as client artifact with marker protocol, instruction refresh on tool touch via existing `code_project_context` where the account payload allows |
| B-LIVE | Live account turn / OAuth / Work verification requires explicit user authorisation + configured backend (repo agreement; no billable requests) | Any "live-verified" claim for session/transport/catalog work | User authorises a live exercise window | Keyless replay fixtures + scripted transports (d3) verify everything below the live seam; gate reports state "implemented-unverified" |
| B-MAC | macOS verification: no Mac hardware/CI evidence here | Seatbelt runner (RP-I5), GUI-PATH/PATHEXT assertions, APFS fence proof, clipboard off-Linux proof, signing | macOS machine or macOS CI runners (RP-I13) + per-OS smoke runs | Code written `cfg`-correct, SBPL pure-tested on Linux; enforcement honestly reports `unavailable-by-policy` until verified |
| B-WIN | Windows verification + runner decision | Restricted-token/MXC runner (RP-I7), ConPTY orphan proof, `fs::rename` sharing-violation empirics, MXC availability | Product decision on RP-I7 options (user) + representative Windows machines; possibly signing (B-SIGN) | Fence fixes (RP-I6) land now as pure functions; runner reports `unavailable`; terminal never described as confined |
| B-SIGN | Signing/notarisation credentials (Apple Developer paid enrolment; Windows OV/Azure Artifact Signing) | Removing SmartScreen/Gatekeeper first-launch friction; elevated-helper Windows option | User procures credentials; CI secrets in publish jobs only | Unsigned releases with `docs/releases.md` warnings (status quo) |
| B-CAT | Backend catalog must supply modality/limit fields (`inputModalities`, `maxImagesPerRequest`, token accounting…) — set-4 map 07 schema | Multimodal gating beyond client defaults; per-model image/PDF token estimates | Backend supplies fields (or user accepts client-default ceilings forever) | Tri-state unknown handling: absent = unknown, client transport ceilings (148K/224K B) as fallback, never invented provider maxima |
| B-UI | Shared `chat-ui` renderer changes are website-first (`packages/chat-ui/**` here is a verbatim snapshot) | Markdown/scroll/copy improvements inside chat-ui components; bundle-download/library surfaces | Website-repo change + `npm run ui:sync` re-copy (its own slice) | Code-local equivalents in `src/code-next/**` only (e.g. local copy action); never fork the snapshot |
| B-GOOGLE | Google sign-in for desktop unverified (playbook, README) | Any OAuth-dependent Code flow claim | Backend/desktop OAuth verification pass (with B-LIVE authorisation) | Account screen honesty states (folder 5/14) without claiming Google works |

No other blockers are known. In particular: no task in §3 requires paid
services, and every crate decision is gated by recorded criteria (§3.1, F1),
not by an external dependency.

## 3. Execution sequence (item (b)) — folder by folder with dependencies

Rules: one writer per folder; spec before code; a folder is complete against
its spec or not started; stubs for unfinished folders forbidden (sequence
instead); evidence (build/tests/ratchet/visual) at folder end; max 3–4
write-agents in flight on disjoint folders (playbook). Task IDs below are
counted in §8. Rust task detail (RP-*) lives in the rust spec; this section
sequences folders and names each folder's tasks at plan grain.

### 3.0 Phase 0 — governance gate (no code folder; practices-docs owns records)

Dependencies: none (start here). Exit: B0 cleared or waived in writing.
- F0-T1 Re-measure tree from HEAD (file/line/test counts); amend P0 doc.
- F0-T2 User sign-off (or recorded amendments) on the frozen contract list.
- F0-T3 Visual baseline screenshots (desktop/narrow/account/running/review/
  terminal/browser) or recorded waiver — needs a display (B0).
- F0-T4 C5 timing measurements (rust spec RP-A6) recorded.
- F0-T5 Freeze enforcement: PR template contract checklist adopted
  (playbook) in practices folder.

### 3.1 Folder 1 — `rust-platform/` (FIRST code folder; governs `crates/*` + Rust host seam)

Depends on: Phase 0. Blocks: folders 2–16 (all consume its APIs/DTOs).
Order inside (rust spec WS-A…WS-M, 91 tasks RP-A…RP-M):
workspace lift + protocol home + test homes (WS-A, unconditional) →
host seam discipline + loop/approval/sandbox/platform/test workstreams
(WS-F…WS-M, unconditional, written fresh in host modules) →
`code-core` (WS-B, gate RP-B1) → `code-review` (WS-C, gate RP-C1) →
`code-vcs` (WS-D, gate RP-D2; `git_summary` fresh-split RP-D1 lands early as
clippy gate) → `code-checks` (WS-E Step 4, gate RP-E1, conditional) →
closures: code-runtime/agent-client rejected (RP-E3/E4).
Within-folder parallelism: WS-I (sandbox) and WS-M (tests) can proceed
against host modules before/without extractions. Exit: rust spec §16.

### 3.2 Folder 2 — `bridge/` (`src/code-next/bridge/**`, 11 files fresh)

Depends on: F1 DTO/protocol home (RP-A2) + enforcement payload (RP-I1) +
ApiEvent code/phase (F14 Rust half — sequence note: F14's Rust enums land in
F1's WS timeline as host `api/` work; bridge consumes them here).
Tasks: F2-T1 fresh typed wrappers mirroring Rust surface exactly (command
names/shapes = PIN); F2-T2 execution types incl. enforcement fields;
F2-T3 search payloads incl. additive `omittedCount`/`proposed`;
F2-T4 session/files/git/preview type twins, no shape drift (check vs
`protocol.rs`); F2-T5 preview types (origin-locked report, validated fields);
F2-T6 no direct `invoke` outside bridge except recorded seam exceptions
(terminal/preview host-invoked today — either routed through bridge here or
recorded as exceptions with reasons).

### 3.3 Folder 3 — `state/` (`src/code-next/state/**`, 3 files fresh)

Depends on: F2. Tasks: F3-T1 fresh store (context+reducer, no new dependency);
F3-T2 layout storage incl. concession-solver pure function (u6: derived
closed ≠ stored preference; percent+px persistence, back-compatible read);
F3-T3 selectors per pane; F3-T4 banner-stack state shape consumed by F14
(`{id,scope,message,retry?,dismissible}` — u9) defined here, rendered F5/F6.

### 3.4 Folder 4 — `session/` (`src/code-next/features/session/**`, 15 files fresh)

Depends on: F2, F3. Owns task/session truth. Tasks: F4-T1 storage fresh
(IndexedDB keys = PIN; validation/repair separated for testability);
F4-T2 history reconcile + checkpoint projection (compaction = projection,
never deletion; producer stamps); F4-T3 model-history window + budgetStatus
single function (ref 05/eng 06); F4-T4 transport (account NDJSON + local
profiles; reserve-before-await; never retry past first byte);
F4-T5 run loop implementing eng-04 rules 1–10 TS halves (stop reasons,
abort-after-every-await, step-boundary steering, settled-before-release,
synthetic settle marker = PIN string); F4-T6 approvals/waiters by callId +
recovery re-ask (PIN validation rules); F4-T7 model resolver (one pure
resolver, explicit reasons, unknown-tools = unknown; catalog fields per
B-CAT fallback); F4-T8 instruction fetch/refresh-on-touch + versioned mode
guidance constants (B-PLAN fallback); F4-T9 synthesis/checkpoint triggers at
safe boundaries (never consume pending follow-up).

### 3.5 Folder 5 — `shell/` (`src/code-next/shell/**` + composition root + tokens, 9 files fresh)

Depends on: F3, F4 (mounts finished features; slots only until then).
Tasks: F5-T1 three-region shell (task rail / conversation / inspector),
resizable+collapsible, layout persisted (key = PIN); F5-T2 inspector tabs +
concession behaviour from F3 solver; F5-T3 toolbar/profile switch
(account/local, mode frozen per run = u10 invariant); F5-T4 design tokens
light+dark (redesign P1; dark-first vs both = recorded decision at spec
time); F5-T5 account/signed-out/error surfaces with cause class + retry
(u9); F5-T6 initialized latch (session-needing commands await it; prefetch
swallow-and-continue, ref 18) — Rust gate already exists (RP-F2);
F5-T7 composition root is coordinator-owned (playbook): no feature logic.

### 3.6 Folder 6 — `conversation/` (`features/conversation/**` + its styles, 16 files + 1 new)

Depends on: F4 events, F5 slots. Tasks: F6-T1 timeline grouped steps (raw
calls collapsed, expandable); F6-T2 tool-call rendering states
(pending→running→unknown, head/tail truncation + omission count, grouped
reads); F6-T3 composer submit plane (send/queue/steer semantics honest to
F4's single-slot-then-list reality; seat swap Queue/Stop by draft content);
F6-T4 approval card anchored at its call site, ticket-shaped choices only,
decline-reason preserved; F6-T5 streaming text: tail-commit, reader-
attributed scroll (single documented threshold), freeze partial output on
stop as interrupted turn (u5); F6-T6 queued-follow-up card (honest timing
labels, edit-back via restore-draft); F6-T7 message actions (copy raw/plain;
edit/fork NOT faked — backend-gated, B-PLAN-adjacent, recorded);
F6-T8 NEW `MessageActions.tsx` (fresh) for T7; F6-T9 (conditional) ordered
queue list UI only if F4 record gains stable-id list (else deferred, §4).

### 3.7 Folder 7 — `files/` (`features/files/**` + styles, 10 files fresh)

Depends on: F2, F4. Tasks: F7-T1 tree + quick-open (ranking preserved:
exact>prefix>name>path); F7-T2 viewer (highlight.js via existing pipeline —
syntect rejected, RP-K6); F7-T3 editor/staging with unsaved-state handling
(64 KiB = PIN); F7-T4 document open/read incl. derived-text display hooks
for F13; F7-T5 instruction files view (loaded-count legibility, eng-08/p4);
F7-T6 no state loss on pane switches (mounted-identity rule).

### 3.8 Folder 8 — `review/` (`features/review/**` + styles, 14 files fresh)

Depends on: F1 journal contract (PIN), F2. Tasks: F8-T1 net-diff hunks from
`ChangeView.before/after` (3-line context, capped rendering — stored text
never truncated); F8-T2 proposed/applied/conflict groups, proposal-vs-git
diff separation made explicit (u6); F8-T3 apply/undo/forget via frozen
commands; F8-T4 git status/commit UX; F8-T5 worktrees panel (create at
creation only, immovable, cleanup regime explicit — p3/x4); F8-T6 PR
context/publish (pin branch+commit, no PR API polling invented).

### 3.9 Folder 9 — `search/` (`features/search/**`, 1 file + 1 new)

Depends on: F1 RP-F7 payloads. Tasks: F9-T1 project search UI with
retention page + omitted count; F9-T2 literal semantics published in UI;
F9-T3 cancellation wired (stale generation cannot overwrite); F9-T4 NEW
`projectMatches.ts` (structured-result types/helpers fresh);
F9-T5 regex/semantic/A·AST search modes **deferred** (native crate kept,
eng 05/13 — no server index without recorded decision).

### 3.10 Folder 10 — `tasks/` (`features/tasks/**` + styles, 3 files + 2 new)

Depends on: F4, F5 rail slot. Tasks: F10-T1 task list/rows with derived
status text incl. elapsed (u8 precedence: action-required > running);
F10-T2 NEW `taskStatus.ts` (pure derivation, honest unknown/stale wording —
nothing labelled "hung"); F10-T3 NEW `PendingInbox.tsx` (pending decisions
across tasks); F10-T4 background indicators (motion only for running, with
reduced-motion fallback — u8); F10-T5 parallel-agent/Mission-Control
surfaces **deferred** (ref 11/x4: needs scheduler + B-PLAN; read-only
exploration delegation may precede any write delegation).

### 3.11 Folder 11 — `verification/` (`features/verification/**` + preview Rust + styles, 15 files + 2 new)

Depends on: F1 checks/preview/terminal contracts. Tasks: F11-T1 terminal
pane lifecycle made designed-explicit (owner-scoped ids in Rust, hidden-but-
live re-fit on show, scope-change confirm-or-preserve; never unmount-to-hide);
F11-T2 browser preview staying T0/T1-lite (origin lock, no-IPC gate = PINs;
console ring-buffer by pull, honest overflow totals — eng 12a);
F11-T3 element/area pick → pending composer context, labelled user-selected
(eng 12b T1-lite #1); F11-T4 trace pane (filters, durations incl. running);
F11-T5 check results as evidence (schema: command/exit/duration/bounded IO/
proposal hash — ref 16) via NEW `evidence.ts`; F11-T6 NEW
`previewPicks.ts`; T2 browser actuation gate list recorded (7 prerequisites,
eng 12b) — **not built**.

### 3.12 Folder 12 — `artifacts/` (NEW `features/artifacts/**`, 7 new files)

Depends on: F6 (timeline hosts cards), F8 (diff bundle), F11 (check evidence).
Tasks: F12-T1 artifact registry + typed card shell (collapsed row text,
expanded evidence); F12-T2 diff-bundle artifact; F12-T3 check-result
artifact; F12-T4 plan artifact (review → feedback → approve-to-build;
client-side under B-PLAN); F12-T5 todo strip above composer (agent-owned
snapshot, counts not %, read-only until backend tool exists — u4);
F12-T6 walkthrough artifact (text-first; screenshots deferred §4);
F12-T7 media cards for tool-returned files (typed media ref from F4/F13 —
no faked image cards from text, multi-05).

### 3.13 Folder 13 — `multimodal/` (NEW `features/multimodal/**` + bridge types, 4 new)

Depends on: F2 (catalog types), F4 (task record attachments), F6 (composer
attach points), B-CAT for full gating. Tasks: F13-T1 modality gating
(tri-state unknown; gate at attach + re-gate at send/retry/switch/resume;
never silently strip/ignore — set4-01); F13-T2 NEW `modality.ts` (capability
resolution + effective-model-per-turn record); F13-T3 NEW
`tokenEstimate.ts` (per-modality estimates shown pre-send; conservative
when formula unknown); F13-T4 NEW `bridge/types-multimodal.ts` (catalog
schema FRESH fields per map-07 recommendation, all optional);
F13-T5 attach UX wiring with F6/F14 (progress honesty: real or explicitly
indeterminate; one summary live-region for partial batches; paste-while-busy
must not silently drop — set4-06 in Code scope; chat-ui side is B-UI);
F13-T6 NEW `DerivedTextCard.tsx` (provenance-labelled derived text:
filename/method/range/truncation; original kept separate — set4-01/03/04);
F13-T7 backend-dependent pipelines (native PDF, ASR, doc extraction
endpoints) — **blocked/proposed**: client sends derived-text/native parts
only per catalog (B-CAT); extraction endpoints are a backend proposal
recorded in practices, not built client-side.

### 3.14 Folder 14 — `errors-observability/` (`src/runtime/**` + Rust api events + state/errors, 10 files + 2 new)

Depends on: F1 RP-F4/F5 seams, F2. Tasks: F14-T1 `ApiEvent` gains
`code`+`phase` (additive, command shapes = PIN) classified Rust-side, user
text formatted TS-side, message capped; F14-T2 retry policy: never past
first byte (seen-chunk gate), pre-status only, honour `Retry-After` cap —
full apparatus gate per RP-G10 before any expansion; F14-T3 NEW
`errorCodes.ts` (TS twin union); F14-T4 NEW `state/errors.ts` (banner stack
by scope; pane-local stays local; global only cross-cutting — u9/d2);
F14-T5 diagnostics subscriber actually wired (today unused — d2/audit);
F14-T6 `tracing` adoption only via RP-K5 occasion (bounded redacting sink,
no otel) — else deferred; logs never contain URLs-with-secrets/cookies.

### 3.15 Folder 15 — `keyboard-focus/` (host menu files + 2 new shell files, 3 + 2)

Depends on: F5 shell, F6 surfaces (real APIs to bind against).
Tasks: F15-T1 NEW `shell/keyboardBindings.ts` (single binding table: palette,
quick-open, panel switch, approval keys 1–4/Enter/Esc-skip, Esc ladder,
history recall — u7 gaps); F15-T2 NEW `shell/focusRestore.ts` (opener refocus
after dialogs/finder; top-surface-only keys, precedence as data — ref 15);
F15-T3 host menu table extended (no ⌘P today — add chord or record defer);
F15-T4 shortcut hints rendered from the same table that handles keys;
F15-T5 roving-tabindex/aria patterns preserved (terminal tabs, divider).

### 3.16 Folder 16 — `practices-docs/` (LAST; records what was built)

Depends on: all above (records reality, written last per README).
Tasks: F16-T1 `AGENTS.md` grown to ~120–180 lines (layout map, check tiers,
evidence definitions; one home per fact — eng 15); F16-T2 short `SECURITY.md`
NEW (sandbox occupancy honestly, incl. B-MAC/B-WIN/B-SIGN state);
F16-T3 `docs/decisions/` lite notes (crate rejections, B-PLAN dependency,
enforcement, modality catalog request, Windows decision — mandatory
Alternatives sections) NEW ×5; F16-T4 replay harness NEW
(`scripts/replay.mjs` + 3 fixtures: write-apply-undo, stale-conflict,
escape-oversize; oracles never auto-rewritten) feeding RP-M7;
F16-T5 `scripts/check-file-sizes.mjs` baselines maintained (modify);
F16-T6 prompt/tool-schema pins as owned sidecars, updated only by reviewed
refresh (eng 15/d3).

## 4. Traceability (item (a)) — every research file → folder(s) or verdict

Type tags per §1. "Folder(s)" are implementation folders (§3); per README rule 1 each folder's
spec must exist before its code — at final verification 14 folder specs
(F2–F12, F14–F16) exist under `docs/implementation/*/spec.md` from parallel
spec work, while the proposed `multimodal/` spec (F13) is still outstanding
(this PLAN §1 reconciliation 4); this table remains the traceability input
those specs must satisfy. File paths are
shortened: `ref/`=`docs/reference-agent-map/`, `second/`=`docs/second-agent-map/`,
`eng/`=`docs/engineering-deep-map/`, `multi/`=`docs/multimodal-masscode-map/`.

| # | Research file | Transferable items (short) | Implements in | Type / verdict |
|---|---|---|---|---|
| 1 | ref/00-web-research.md | Tavily leads (Claude/OpenCode/Cursor buffers, tools) | — | **[REJECTED as source]** evidence input only; every claim re-verified or quarantined in its map; nothing built from it directly |
| 2 | ref/01-agent-loop | Delivery phase, step-boundary priority, cancellation waits, compaction boundaries, synthetic aborts | session (F4-T5), rust-platform (RP-G*) | [FRESH] + marker string [PIN] |
| 3 | ref/02-session-turn-model | Waiter registry by callId, delivery phase on task record, derived history | session, state | [FRESH]; IndexedDB keys/commands [PIN] |
| 4 | ref/03-tool-execution | Named prepare/dispatch/finalize stages, output contract, fail-closed parallel classifier | rust-platform (tickets), session (settle), conversation (render) | [FRESH]; commands/journal [PIN] |
| 5 | ref/04-approvals-permissions | Sole grant boundary, ticket-shaped UI choices, capability≠consent, recovery re-asks, turn-enclosed audit pair | rust-platform RP-H*, conversation F6-T4; audit pair deferred RP-H8 | [FRESH]; ticket flow [PIN] |
| 6 | ref/05-context-management | Single budgetStatus, prune-before-summarize phases, producer stamps | session F4-T3/T9, rust context (RP-G12) | [FRESH]; caps are existing values re-derived (constants [PIN] where test-pinned) |
| 7 | ref/06-diff-review-undo | Net diff from journalled before/after, hunk rendering, presentation only | review F8-T1/T2, artifacts F12-T2 | [FRESH]; journal format [PIN] |
| 8 | ref/07-persistence-recovery | Not-started vs outcome-unknown via journal, committed-prefix honesty, reconcile verdict into recovery | session F4-T6, rust RP-C2 (fresh crate) | [PRINCIPLE: state unknown outcomes, never hide]; keys/format [PIN] |
| 9 | ref/08-background-work-jobs | Job records in Run, completion notices via steering drain, owner/id/drain rules | session (notices), tasks (indicators); true registry **deferred** | [FRESH] partial; full job registry [DEFERRED] until multi-run need (RP-G7 constraint now) |
| 10 | ref/09-terminal-exec | Owner-scoped PTY ids, never model-callable user terminal, designed hidden lifecycle | verification F11-T1, rust RP-I9 | [FRESH]; "`terminal_write` never model-visible" is a security rule from principle |
| 11 | ref/10-search-navigation-lsp | Collection vs retention, omitted count, proposed flag end-to-end | search F9-T*, rust RP-F7 | [FRESH] (fix verified WIP bug by redesign, not port); command names [PIN] |
| 12 | ref/11-subagents-delegation | Capability preflight, reserve-before-create, result contracts | tasks (future) | **[DEFERRED P5+]** needs native scheduler + B-PLAN backend task metadata; nothing built now |
| 13 | ref/12-planning-goals-todos | Plan≠todo≠goal separation; read-only Ask/Plan enforcement out of prompt | session F4-T8, artifacts F12-T4/T5, conversation | [FRESH]; real Plan **[BLOCKED B-PLAN]** |
| 14 | ref/13-extensions-mcp-skills-hooks | Instruction refresh on touch, omission-before-truncation; any extension surface Rust-side default-off | files/session (refresh), extensions surface **[DEFERRED]** | [FRESH] refresh; MCP/skills/hooks [DEFERRED] — no consumer, never workspace shell hooks |
| 15 | ref/14-streaming-events-protocol | Reserve-before-await, status-gates-body, never-retry-past-first-byte, binary-safe chunks | bridge F2, errors-observability F14, session transport | [FRESH]; command/event shapes [PIN] (additive codes) |
| 16 | ref/15-ui-shell-interaction | Concession width solver, mounted identity, precedence-as-data, keyboard approvals | shell F5-T2, keyboard-focus F15 | [FRESH]; layout key [PIN] |
| 17 | ref/16-verification-evals | Check-result artifact schema, replayable evidence, honesty paragraphs | verification F11-T5, artifacts F12-T3, practices F16-T4 | [FRESH] |
| 18 | ref/17-security-sandbox | Preset table, key-scoped Always, checkedTarget, enforcement-not-bool, prefix catalog | rust-platform RP-H1/H3, RP-I1/I8, RP-J2 | [FRESH]; path fence semantics [PIN] |
| 19 | ref/18-host-integration | Composition root, initialized latch, main-webview gate, cookies Rust-only, bounded queues, coalesced shutdown | rust RP-F2…F6 (host stays), shell F5-T6, bridge | [PIN] gate/cookies; latch [FRESH] |
| 20 | second/p1-claude-code | Single-flight visibility, resume≠rerun, queue take-back, scoped don't-ask-again | session, conversation, tasks | [FRESH] behaviours; subagent items [DEFERRED] (row 12) |
| 21 | second/p2-cursor | Dispatcher-enforced modes, durable plan Markdown, two-channel steering, context breakdown | session, conversation, artifacts | [FRESH]; cloud/parallel agents + server embeddings **[REJECTED]** (Cursor itself removed them) |
| 22 | second/p3-windsurf-devin | Tool-gated modes, external plan artifact, editable queue, worktree-at-creation | conversation, artifacts, review F8-T5 | [FRESH]; ACP mesh/marketplace [REJECTED] |
| 23 | second/p4-gemini-cli | Restore re-proposes (never reapplies), upward-only grants, editable plan doc, hierarchical memory legibility | review, conversation, files F7-T5, rust RP-H3 | [FRESH] |
| 24 | second/p5-cline-vscode | Plan/Act tool gate, 3-axis restore, per-category auto-approve (deny wins), living checklist | conversation, review, artifacts F12-T5 | [FRESH]; Focus Chain deprecated form [REJECTED] (single-store checklist instead) |
| 25 | second/p6-zed-acp | Thread-kind gating, capability negotiation, availability≠approval≠sandbox, tool-card schema | conversation (tool-card via bridge types), rust RP-H1 | [FRESH] schema; ACP protocol itself **[DEFERRED]** unless third-party agents become a goal |
| 26 | second/u1-composer-input | Four-outcome submit plane, IME/paste handling, busy seat swap | conversation F6-T3, session F4-T5 | [FRESH] |
| 27 | second/u2-toolcall-rendering | Collapsed/grouped rows, six render states, live output caps | conversation F6-T1/T2 | [FRESH] |
| 28 | second/u3-text-rendering | Tail-commit gating, reader-attributed scroll, effort≠visibility | conversation F6-T5; chat-ui renderer **[BLOCKED B-UI]** | [FRESH] Code-local; shared renderer website-first |
| 29 | second/u4-todo-plan-ui | Agent-owned checklist snapshots, no completion %, plan review loop | artifacts F12-T4/T5, tasks | [FRESH]; real todo tool **[BLOCKED B-PLAN]** |
| 30 | second/u5-conversation-steering | Freeze partial on stop, approval at call site, step-boundary steers | conversation F6-T4/T5, session | [FRESH] |
| 31 | second/u6-inspector-panels | Concession solver, percent persistence, proposal-vs-git separation | shell F5-T2, state F3-T2, review F8-T2 | [FRESH]; layout key [PIN] |
| 32 | second/u7-keyboard-focus | Approval keys, focus restoration, Esc ladder, ⌘P gap | keyboard-focus F15-*, shell | [FRESH] |
| 33 | second/u8-background-indicators | Precedence rules, derived status+elapsed, honest stale language | tasks F10-T1/T2/T4, conversation | [FRESH] |
| 34 | second/u9-states-onboarding | Scoped banner stacks, inert/blocked/ready composer, why+one-action empties | errors-observability F14-T4, shell F5-T5, conversation | [FRESH] |
| 35 | second/u10-model-profile-switching | Composer-adjacent switchers, frozen-per-run mode, explicit reasons | conversation, session F4-T7 | [FRESH] |
| 36 | second/d1-config-providers-deep | Advisory origin-stamped catalog, effective-window 3 numbers, tools-unknown handling | bridge, session F4-T7, rust local-model RP-M3 | [FRESH]; backend fields **[BLOCKED B-CAT]** partial |
| 37 | second/d2-errors-observability-deep | Coded/phased ApiEvent errors, split retry budgets, wired diagnostics | errors-observability F14-* | [FRESH]; command shapes [PIN] |
| 38 | second/d3-testing-infrastructure-deep | Smallest replay harness, scripted fixtures, no live models | practices F16-T4, rust RP-M* | [FRESH] |
| 39 | eng/01-folder-structure | Root workspace lift, protocol home, tests homes, no monorepo/Bazel | rust RP-A1…A4; hook split → session | [FRESH]; `apps/`/Bazel/Turbo/per-feature packages **[REJECTED]** |
| 40 | eng/02-rust-crates-dependencies | Promote/occasion/never dependency table (§11 rust spec WS-K) | rust-platform RP-K* | [FRESH]; `syntect`/`rayon`/`jsonschema`/direct `walkdir` **[REJECTED]** |
| 41 | eng/03-cross-platform | Enforcement Phase 1, Seatbelt Phase 2, Windows Phase 3, signing, CI matrix, PTY | rust RP-I* | [FRESH]; verification **[BLOCKED B-MAC/B-WIN/B-SIGN]** |
| 42 | eng/04-agent-loop-deep | Rules 1–10 | rust RP-G1…G10 + session F4-T5 | [FRESH]; caps/strings [PIN] |
| 43 | eng/05-code-search-deep | Proposed flag source decision, retention split, UI cancellation, literal semantics | search F9-*, rust RP-F7 | [FRESH] |
| 44 | eng/06-context-windows-models | Smallest-route rule made explicit, usable-token semantics, 148K outer bound phases | session F4-T3/T7, bridge | [FRESH]; per-model window fields **[BLOCKED B-CAT]** |
| 45 | eng/07-model-selection-places | One resolver, retained catalog fields, enriched picker | session F4-T7, conversation | [FRESH] |
| 46 | eng/08-system-prompts-deep | Versioned transcript-tail guidance, refresh-on-touch, prefix stability | session F4-T8/T3 | [FRESH]; account system prompt **[BLOCKED B-PLAN]** |
| 47 | eng/09-parallel-file-editing | Parallel reads (gated), CAS-gated write concurrency, worktree agents later | rust RP-H7 (gated), review | [FRESH] reads-only when scheduled; parallel writes **[DEFERRED]** (needs byte-exact CAS + disjoint proof); agents [DEFERRED] |
| 48 | eng/10-efficiency-memory | Budget sub-caps, prefix freeze, per-result model caps, Ollama 4096-fallback fix | session F4-T3, verification (output caps), rust RP-M3 | [FRESH]; grep-vs-LSP 188k/33k claim **quarantined unverified** — no task |
| 49 | eng/11-terminals-deep | Hardened user PTY, shell profiles, bounded agent one-shots, agent PTY only-if-proven | verification F11-T1, rust RP-I9 | [FRESH]; agent persistent PTY **[DEFERRED]** until REPL need proven |
| 50 | eng/12a-browser-preview-link | Pull console capture, honest overflow, size cross-check — inside T0/T1-lite | verification F11-T2/T3, preview Rust | [FRESH]; three-rights boundary [PIN] (origin lock/no-IPC) |
| 51 | eng/12b-browser-control-tiers | Stay T0/T1-lite; 7 prerequisites before T2; T3 rejected on free tier | verification | T2 **[DEFERRED behind gate list]**; T3 **[REJECTED]**; Tauri webviews have no CDP parity |
| 52 | eng/13-cursor-powerful-features | Local-first search, Rules-not-Memories, confidence-gated suggestions | search (local index **[DEFERRED]** — no measured need yet; native crate now), practices (Rules), files (suggestions **[DEFERRED]** — no affordable model) | [FRESH] rules; Tab-model **[DEFERRED]** |
| 53 | eng/14-windsurf-powerful-features | Retrieval pointers-not-summaries, priced always-on context, reversible checkpoints | search, session, review | [FRESH]; vendor tok/s claims quarantined, no task |
| 54 | eng/15-best-practices-large-agent | AGENTS.md growth, decision notes, replay harness, prompt pins, SECURITY.md | practices-docs F16-* | [FRESH] |
| 55 | eng/16-crate-split-plan-ours | C1–C5/T1–T4 gates, step order, rejections (rust spec §0/§3/§17) | rust-platform WS-B…E + closures | [FRESH] crates written from spec; host modules retired only at gates. Timing ("no crates now") **superseded by README folder order** — see §1 reconciliation 1 |
| 56 | multi/01-input-text-only | Per-route modality fail-closed, re-gate at send, derived-text provenance, never silent strip | multimodal F13-T1/T2/T6 | [FRESH]; catalog supply **[BLOCKED B-CAT]** |
| 57 | multi/02-input-images-vision | One internal representation, sniff→strip→resize at upload, token budget shown pre-send | multimodal F13-T3/T5, bridge types | [FRESH]; upload pipeline is backend-side — client estimates+gates **[BLOCKED B-CAT]** for exact formulas |
| 58 | multi/03-input-pdf-documents | Hybrid routing, page citations, never whole-PDF-by-default, PyMuPDF-AGPL no | multimodal, files (viewer stays pdf.js client-side) | [FRESH] citations/routing labels; `read_pdf` endpoint **[BLOCKED — backend proposal]** |
| 59 | multi/04-input-other-files | Extraction manifest, preview=model payload, transcript-first media, never dump sheets | multimodal F13-T6, artifacts | [FRESH]; endpoint work **[BLOCKED B-CAT/backend]** |
| 60 | multi/05-agent-output-files-media | Typed media home first, collapsed text/expanded card, website-first library | artifacts F12-T7, conversation | [FRESH] Code-local; chat-ui library **[BLOCKED B-UI]** |
| 61 | multi/06-file-attach-ux | Real progress or none, batch summary region, clipboardFiles seam, paste-while-busy fix | multimodal F13-T5, conversation, bridge (seam), rust RP-I10 | [FRESH]; chat-ui attach **[BLOCKED B-UI]** |
| 62 | multi/07-model-modality-capabilities | Tri-state modality schema, per-modality limits nullable-never-invented | multimodal F13-T4, bridge, practices (backend request doc) | [FRESH] client schema; backend supply **[BLOCKED B-CAT]** |
| 63 | multi/x1-bun-zig-to-rust-port | Oracle first, committed porting guide, trial-then-shard, honest budgets | practices F16-T4/T3, this PLAN §3 method | [FRESH] process; Bun scale/preconditions explicitly **not** transferred |
| 64 | multi/x2-large-rewrites-cases | Strangler over flag-day, secure oracle, keep old surface callable during ramp | PLAN method (folder replacement §1), practices | [FRESH] process |
| 65 | multi/x3-mass-coding-big-companies | Protect oracle, chunk to reviewable size, exploration delegated / mutation central, measurement ladder | practices, tasks F10-T5 (deferred delegation) | [FRESH] process; ladder reporting in gate reports (RP-M8) |
| 66 | multi/x4-parallel-agents-pr-factories | Worktree-per-slice, run registry later, serial integration, no client merge queue | tasks (future registry), review F8-T5, PLAN §3 rules | [FRESH] process; client-side merge queue **[REJECTED]**; parallel write-agents **[DEFERRED]** |
| 67 | multi/x5-rewrite-playbook-ours | Strangler behind frozen seams, characterisation first, P6 crates, P7 deletion, chat-ui not rewritten | this PLAN (all folders), practices | [FRESH]; seams [PIN] |
| 68 | docs/file-size-guidelines/map.md | Budgets per file type, ratchet-first, clippy thresholds | all folders (manifest §6), rust RP-L*, practices F16-T5 | [FRESH] enforcement; existing breaches baselined no-growth |
| 69 | docs/rust-status-audit.md | Every NOT-DONE row (rust spec §13/§17) | rust-platform RP-I…M | [FRESH] fixes; DONE items pinned by tests, not copied |
| 70 | docs/code-rewrite-p0.md | Frozen contract list, P0 exit criteria, phase gates | Phase 0 (§3.0), all folders [PIN] use | [PIN] source document; visual baseline **[BLOCKED B0]** |
| 71 | docs/delegation-playbook.md | Coordinator/worker/verifier roles, ~600-line slice cap, serial merge, combined-tree gate | practices F16-T1 (recorded), §3 method | [FRESH] process |
| 72 | docs/code-agent-redesign.md | Three-region IA, artifacts-over-noise, P1–P7 phases, backend Plan dependency | shell/conversation/artifacts/tasks/verification/files/review per §3 | [FRESH]; Plan-mode backend **[BLOCKED B-PLAN]**; Mission Control view **[DEFERRED]** post-P5 |

Indexes (not counted in the 72): `ref/README`, `second/README`, `eng/README`,
`multi/README` are navigation for rows above; `docs/implementation/README.md`
is the governing method (§1). Other docs in tree (`library-status.md`,
`releases.md`, `styles-class-inventory.md`) are source material cited inside
maps, not corpus rows — no folder implements them directly; `releases.md`
warnings are owned by B-SIGN fallback.

## 5. Per-folder "done looks like" (item (c))

- **F1 rust-platform:** Workspace lifted (RP-A1); protocol types have one Rust
  home mirrored in bridge; `code-core`/`code-review`/`code-vcs` each either
  extracted fresh with gate report + headless tests or deferred by recorded
  decision; `code-checks` likewise; code-runtime/agent-client closures
  recorded. Loop rules 1–10 Rust halves, key-scoped Always, enforcement
  payload, canonical resolve + checkedTarget, Seatbelt code (unverified
  macOS), Windows fence, PTY hardening, clippy enabled at 0 warnings, Rust
  test gaps closed on Linux with per-OS status stated. No command/journal/
  key changed. (91 tasks, rust spec.)
- **F2 bridge:** Every Code command reachable through one typed wrapper;
  types mirror `protocol.rs` exactly (enforcement, omittedCount/proposed,
  preview report, multimodal optionals); no shape drift possible without a
  compile/test failure; the one documented seam exceptions list is empty or
  justified per call site.
- **F3 state:** One store owns layout+task-adjacent UI state; concession
  solver is pure/tested (derived-closed ≠ stored preference); selectors stop
  stale persistence; banner-stack shape exists for F14/F5 to render.
- **F4 session:** Tasks persist/recover under PIN keys with validation and
  synthetic settlement of interrupted tails; budgetStatus decides before
  window-building; transport reserves ids, never retries past first byte or
  after cancel; run loop names every stop reason, steering lands only at
  step boundaries, approvals recover by re-asking, resolver explains itself;
  instructions refresh on touch within backend limits (B-PLAN fallback).
- **F5 shell:** Three regions, resizable/collapsible, persisted per profile;
  inspector tabs concede by solver, never cliff-hide; account/local/mode
  switchers sit with the composer, mode frozen per run; design tokens cover
  light+dark; account/error surfaces name cause + working alternative;
  initialized latch gates session-needing commands; composition root stays
  thin and coordinator-owned.
- **F6 conversation:** Timeline reads as grouped steps, tools collapsed with
  honest states and capped output; composer makes send/queue/stop/steer
  outcomes legible and editable; approvals sit at their call site with only
  valid choices and free-text decline; stopping freezes partial text as an
  interrupted turn; scroll follows the reader, not the stream.
- **F7 files:** Tree/quick-open/editor survive pane switches with no silent
  state loss; staging guards unsaved work; highlighting stays JS-side;
  instruction files show what was loaded; document views host derived-text
  parts from F13 without duplicating previewers.
- **F8 review:** Net hunks render from journalled before/after (bounded,
  complete underneath); proposal-vs-git diffs are labelled apart; conflicts
  surface with verify-in-workspace wording; apply/undo are the frozen
  commands; worktrees are chosen at creation and managed explicitly; PR
  handoff pins branch+commit.
- **F9 search:** Results state total/omitted/limited honestly; proposed
  proposals are searched only when the overlay is really passed; cancel
  works and stale results cannot land; literal semantics are printed in the
  UI; no index server exists without a recorded decision.
- **F10 tasks:** Rail rows derive status+elapsed in one pure place, with
  action-required precedence and no "hung" language; pending-decision inbox
  aggregates approvals across tasks; background motion respects reduced
  motion; no parallel-agent surface pretends to exist.
- **F11 verification:** Terminals are owner-scoped, re-fit live on show, and
  never model-driveable; preview stays origin-locked T0/T1-lite with honest
  overflow counts and user-picked element context; checks land as evidence
  artifacts with proposal hashes; trace shows running durations.
- **F12 artifacts:** Registry renders plan/todo/diff/check/walkthrough/media
  cards from typed refs; collapsed rows stay one line; plan review loops
  (feedback → approve-to-build) client-side under B-PLAN; todo strip shows
  counts never percentages and is read-only until a backend tool exists.
- **F13 multimodal:** Attach is gated per route (unknown = constrained,
  never stripped silently), re-gated at send; token estimates precede send;
  derived text carries provenance and sits beside its original; upload
  progress is real or labelled indeterminate; backend-dependent pipelines
  are requested in writing (practices doc) not faked.
- **F14 errors-observability:** ApiEvent errors carry stable codes+phases;
  retry never crosses first-byte/cancel and needs the RP-G10 apparatus to
  grow; diagnostics subscriber is actually called; banners are scoped stacks
  a dismissal cannot masquerade as a guard passing; no secret-bearing URLs
  or cookies in any log/error text.
- **F15 keyboard-focus:** One binding table drives keys, hints, and menus
  (palette, quick-open, panels, approvals, Esc ladder, history); focus
  returns to openers; only the top surface receives keys; separators/tabs
  keep roving patterns. Every u7-listed gap is closed or recorded deferred.
- **F16 practices-docs:** AGENTS.md is the one-page map a fresh session needs;
  SECURITY.md states sandbox occupancy per OS honestly (incl. blockers);
  five decision notes record the hard calls with alternatives; replay
  harness runs keyless with hand-authored oracles; size ratchet baselines
  only shrink; prompt pins change only by reviewed refresh.

## 6. File manifest roll-up (item (d))

Classes (§1): **CREATE** = new path written fresh · **REPLACE** = existing
path rewritten fresh when its folder completes (old content superseded, never
copied) · **MODIFY** = frozen-platform host file changed fresh for a spec task
· **COND** = conditional create (gate/blocker). Budgets (file-size map):
pure `.ts` ≤300 (watch 500) · `.tsx` ≤250 (watch 400) · hooks ≤300/body ≤200 ·
bridge ≤400 · types ≤400 · CSS/feature ≤400 (watch 600) · Rust ≤300 (watch
450, >450 forbidden unbaselined). Existing over-budget paths keep dated
ratchet baselines (§9) and may not grow.

| Folder | REPLACE/MODIFY (existing paths) | CREATE (new paths) | COND | Firm paths |
|---|---|---|---|---|
| F1 rust-platform | 50 — root+`src-tauri` Cargo.toml, `lib.rs`, crates code-search(3)+local-model(6), `src-tauri/src/code/**`(30), `terminal/**`(3), `api/{mod,commands,state,headers}`(4), `clipboard.rs` | 21 — code-core(4), code-review(5), code-vcs(6), `code/protocol.rs`, `git/summary.rs`, `checks/denial.rs`, `checks/seatbelt.rs`, `src-tauri/tests/{contract,paths_journal}.rs` | 9 — code-checks(8), `checks/windows_acl.rs` | 71 |
| F2 bridge | 11 — `bridge/{api,api-execution,api-files,api-git,api-preview,types,types-execution,types-files,types-git,types-preview,types-session}.ts` | 0 | 0 | 11 |
| F3 state | 3 — `state/{store.tsx,types.ts,layoutStorage.ts}` | 0 | 0 | 3 |
| F4 session | 15 — `features/session/{checkpoint,contextBudget,executeSend,historyReconcile,modelHistory,runModelLoop,sessionTypes,storage,storageValidation,synthesis,textLimits,transport,useCodeAccountNext,useCodeSessionNext,useLocalCodeProfileNext}` | 0 | 0 | 15 |
| F5 shell | 9 — `CodeWorkspaceNext.tsx`, `shell/{CodeShell,InspectorDivider,InspectorTabs,WorkspaceToolbar}.tsx`, `shell-bridge.css`, `styles/{tokens,index,features}.css` | 0 | 0 | 9 |
| F6 conversation | 16 — `features/conversation/**`(13), `styles/features/{composer,approval,timeline}.css` | 1 — `MessageActions.tsx` | 1 — `QueuedList.tsx` | 17 |
| F7 files | 10 — `features/files/**`(8), `styles/features/{files,viewer}.css` | 0 | 0 | 10 |
| F8 review | 14 — `features/review/**`(11), `styles/features/{review,pr,worktrees}.css` | 0 | 0 | 14 |
| F9 search | 1 — `features/search/ProjectSearchNext.tsx` | 1 — `projectMatches.ts` | 0 | 2 |
| F10 tasks | 3 — `features/tasks/{ActivityRail,TaskRow}.tsx`, `styles/features/tasks.css` | 2 — `taskStatus.ts`, `PendingInbox.tsx` | 0 | 5 |
| F11 verification | 15 — `features/verification/**`(8), `styles/features/verification.css`, `src-tauri/src/preview/**`(6 incl. `inspect.js`) | 2 — `evidence.ts`, `previewPicks.ts` | 0 | 17 |
| F12 artifacts | 0 | 7 — `artifactTypes.ts`, `ArtifactCard.tsx`, `DiffBundleArtifact.tsx`, `CheckResultArtifact.tsx`, `PlanArtifact.tsx`, `TodoStrip.tsx`, `WalkthroughArtifact.tsx` | 0 | 7 |
| F13 multimodal | 0 | 4 — `features/multimodal/{modality,tokenEstimate}.ts`, `DerivedTextCard.tsx`, `bridge/types-multimodal.ts` | 0 | 4 |
| F14 errors-observability | 10 — `src/runtime/**`(8), `src-tauri/src/api/{events,proxy}.rs` | 2 — `state/errors.ts`, `src/runtime/errorCodes.ts` | 0 | 12 |
| F15 keyboard-focus | 3 — `src/host/{MenuBar.tsx,menuItems.ts,editActions.ts}` | 2 — `shell/keyboardBindings.ts`, `shell/focusRestore.ts` | 0 | 5 |
| F16 practices-docs | 1 — `scripts/check-file-sizes.mjs` (+ `AGENTS.md` doc) | 4 — `scripts/replay.mjs` + 3 fixtures (code-classified) | 0 | 5 |
| **Totals** | **161 existing paths touched** | **46 creates** | **10 conditional** | **207 firm; 217 max** |

Docs (not in code totals): folder specs F2–F16 (`multimodal/` spec +
README amendment outstanding, §1.4), `SECURITY.md`, 5 decision notes
(crate-rejections, B-PLAN, enforcement, modality-catalog request, Windows
decision), this PLAN, rewritten rust spec. Frozen-verify, untouched:
`src-tauri/src/cookies/**`(4), `browser.rs`, `folders.rs`, `main.rs`,
`clippy.toml`, `packages/chat-ui/**` (snapshot; B-UI), GPUI `desktop/`
(out of scope per AGENTS.md).

## 7. Folder order summary (dependencies at a glance)

Phase 0 → F1 rust-platform → F2 bridge → F3 state → F4 session → F5 shell →
F6 conversation → {F7 files, F8 review, F9 search, F10 tasks, F11
verification} (disjoint, may run ≤3–4 writers in parallel) → F12 artifacts
(needs F8+F11) → F13 multimodal (needs F2+F4+F6; B-CAT parts stay gated) →
F14 errors-observability + F15 keyboard-focus (bind to real surfaces) →
F16 practices-docs (last). Within F1: WS-A/host workstreams first, crates
B→C→D→E gate-by-gate. No folder code starts before its spec exists; no
folder consumes an unfinished folder (sequence, don't stub).

## 8. Totals (verified by count at writing; recount in gate reports)

- **Folders:** 16 implementation folders (+ Phase 0 governance).
- **Specs:** this PLAN + rust-platform spec (this task); at final
  verification 14 further folder specs exist from parallel work; outstanding:
  `multimodal/` spec + README folder-list amendment (coordinator decision).
- **Tasks:** Phase 0: 5 · F1: 91 (RP-A…RP-M, rust spec) · F2: 6 · F3: 4 ·
  F4: 9 · F5: 7 · F6: 9 · F7: 6 · F8: 6 · F9: 5 · F10: 5 · F11: 6 ·
  F12: 7 · F13: 7 · F14: 6 · F15: 5 · F16: 6 → **190 tasks** (of which
  4 are condition-gated: RP-E1/RP-E2 code-checks gate+crate, RP-H7
  parallel-reads gate, F6-T9 ordered-queue UI; deferred-scope items inside
  tasks are labelled in §3/§4).
- **Files:** 207 firm code paths (161 existing replaced/modified + 46
  created) + 10 conditional = 217 max (§6). Docs: folder specs (multimodal outstanding) + SECURITY.md +
  5 decision notes + 2 this-task files.
- **Traceability:** 72/72 corpus files traced (§4); 0 untraced.
- **Blockers:** 9 (§2), none hidden inside tasks.

## 9. Verification of this plan (paths, counts, commands)

Run 2026-12-06 on the working tree (`bd82ead` + untracked
`docs/implementation/`), git status shows only `?? docs/implementation/`:

- Corpus: 66 `map.md` files under the four set dirs (glob-verified:
  reference 18 + second 19 + engineering 17 + multimodal 12) plus
  `00-web-research.md` — §4 rows 1–67 — plus file-size/audit/p0/playbook/
  redesign = 72 traced, each path checked to exist. (Parallel spec work
  under `docs/implementation/` by other agents may add files to a raw
  `find docs` count; corpus counts above are per-set globs, unaffected.)
- `src/code-next` = 91 files (bridge 11, shell 4, state 3, styles 13,
  features: conversation 13, files 8, review 11, search 1, tasks 2,
  verification 8, session 15, root 2) — matches §6 REPLACE counts.
- `src-tauri/src/code` = 30 files; `crates/code-search` 3 + `local-model` 6;
  root `Cargo.toml` members = src-tauri + both crates (no
  `[workspace.package]` yet — RP-A1 is real work); `clippy.toml` at root.
- Commands: 30 `code_*` + 4 `preview::*` in `src-tauri/src/lib.rs` (grep).
- `git_summary` at `src-tauri/src/code/git.rs:157` (RP-D1 sole clippy
  warning per audit). Ratchet baselines in `scripts/check-file-sizes.mjs`
  (e.g. `CodeWorkspaceNext.tsx` 437 dated 2026-12-06 — file now 426 lines,
  baseline may shrink, stated in F16-T5).
- No `src/code/**`, no `tests/` at root or in `src-tauri/`, no
  `SECURITY.md`, no `crates/code-core|code-review|code-vcs|code-runtime|
  agent-client` — every CREATE in §6 is genuinely absent; every REPLACE path
  exists.
- Mandated maps read in full for this plan + rust spec: eng 16/01/02/03/04,
  ref 01/04/17/18, audit, file-size, P0; all other maps read at large
  (indexes + full transferable sections extracted per file).

## 10. What this plan does not claim

No code was written, built, or tested by this task. "207 files / 190 tasks"
is a plan, recountable in gate reports. Live behaviour, macOS/Windows
behaviour, and backend cooperation remain exactly as (un)verified as §2
states. When a folder completes, its gate report replaces the relevant
"done looks like" prose with executed evidence — until then every code folder is
`not started` (F1/traceability specs complete; other folder specs as
verified in §9).
