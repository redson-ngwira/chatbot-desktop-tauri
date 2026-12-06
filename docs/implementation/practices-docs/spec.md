# practices-docs — implementation spec (records last, greenfield)

Status: **spec rewritten greenfield, implementation not started.** Date: 2026-12-06.
Folder order: **split — seam first, records last (S-07).** Every other
folder's "note before merge/code" requirement (errors E1 note, keyboard
K8/K10 note, rust gate notes) is impossible if this folder is simply last,
so: **Folder 16a — practices seam, in Phase 0 before Folder 1:** the
`docs/decisions/` home + `_template.md` + lifecycle/supersede rules (P3),
the D-LOCAL record (**DECIDED B 2026-12-06**: backend provides
inference, account-only; Alternatives A/C rejected), the
complete E1 additive-shape decision note, the complete K8/K10
remapping-and-rejection decision note, the P13 backend-contract proposal,
the P14 worktree-creation contract proposal, the P5 dependency-lane gate
outcome note, the P2b reporting-route request, and the P6 size-ratchet
walk *extension mechanism* — each later folder extends the walk and files
its complete gate notes in the same PR that creates its files; Folder 16b
appends evidence/outcome addenda to those notes, it never finishes a
placeholder. **Folder 16b — practices completion, LAST:** AGENTS.md
growth, SECURITY.md (P2/P12), single-home pass (P8), decision-closures
record (P9), factory rules (P10), pins (P11), and release artifact
verification (P15) — records of what folders actually shipped.
Status vocabulary (undefer revision, replacing BL-11): an internal
dependency is **to-implement, sequenced in a named phase with the
dependency task named** — never a parking status; only a PLAN §2 external
dependency may be **BLOCKED**, and then only with an in-plan
contract/proposal task named (P13, P14, P15's ci-matrix task, P2b's
request task). Bare "blocked" is a spec defect. Status recount and the
undefer closure table are in §Undefer closure below (16 counted units:
15 to-implement, 1 blocked).

## Greenfield mandate (binding)

- All files are **authored fresh from map15 and this spec**. No prior draft —
  committed, uncommitted, or deleted — is a template, and nothing is edited
  line-by-line from discarded text.
- `AGENTS.md`, `SECURITY.md`, and `docs/decisions/` are all planned as
  **creates**. At implementation time the tree is re-verified from HEAD: if a
  prior `AGENTS.md` draft is present there, the create **replaces it
  wholesale**; it is never treated as the file to edit. (`SECURITY.md` and
  `docs/decisions/` verified absent by glob 2026-12-06.)
- Standing principles from the repository working agreement (finish behavior
  end-to-end; free-tier only; cookies in Rust only; `chat-ui` website-first
  sync; implemented ≠ verified ≠ planned; build from committed files) are
  frozen invariants restated in §Boundaries — as principles to re-derive
  text from, not as text to copy.

## Purpose

Close the guidance gaps map15 found: principles right, but "no
commands/layout/subtree rules/decision rule/security path/deprecation
stance… a fresh session must re-derive the rest" (map15:76). Deliverables:
a grown `AGENTS.md` (~120–180 lines), a short `SECURITY.md`, lite decision
notes in `docs/decisions/`, and the executable anchors (dependency lane,
size-ratchet walk) that keep the prose honest — scaled to one developer plus
agents, free-tier constraints intact.

## Sources (read in full before writing this folder)

- `docs/engineering-deep-map/15-best-practices-large-agent/map.md` —
  primary: practice catalog (15–34), protocol-versioning regimes (38–46),
  decision-record deep dive (48–56), AGENTS.md comparison (66–78),
  anti-patterns (80–90), **Recommended set Now/Later/Never (92–120)**.
- `docs/second-agent-map/d2-errors-observability-deep/map.md` — the
  error-code/retry Now-item this folder's Folder 16a decision note must
  record (patterns 1–2, 93–94); diagnostics disclosure sentence pattern (95).
- `docs/engineering-deep-map/10-efficiency-memory/map.md` — budgets this
  folder **states** but does not set (64–75); measurement honesty
  (106–112). Numbers are owned by errors-observability.
- `docs/multimodal-masscode-map/01-input-text-only/map.md` (UX) — docs must
  not claim invisible behavior: any conversion/degradation the product
  performs is documented where users/agents will find it (79–83).
- `docs/multimodal-masscode-map/03-input-pdf-documents/map.md` /
  `04-input-other-files/map.md` — documented states must match pipeline
  states (03:313–317; 04:54, 161–163): a doc that promises more than the
  pipeline delivers is a defect of the same kind.
- `docs/multimodal-masscode-map/x3-mass-coding-big-companies/map.md` —
  evidence tiers and the six-rung ladder (11–16, 96–105); protect the
  oracle from the implementer (62, 131); count retained code, not generated
  code (139).
- `docs/multimodal-masscode-map/x4-parallel-agents-pr-factories/map.md` —
  minimum viable factory: task cards with ownership, combined-tree gates,
  serial landing, caps sized to review capacity (88–102); bottlenecks and
  flaky-gate policy (74–84).
- `docs/delegation-playbook.md` — PR template (78–100) referenced, not
  duplicated; merging rules (104–113); "a green build is never
  live-verified behavior" (153).
- `docs/code-rewrite-p0.md` — the frozen-contract list is the single home
  for frozen names/shapes (22–53); this folder links to it, never re-states.
- Indexes: `docs/engineering-deep-map/README.md:15,44`;
  `docs/second-agent-map/README.md:43`;
  `docs/multimodal-masscode-map/README.md:28,29`.

## Current state verified (existence only — nothing here is a template)

Verified by glob/read 2026-12-06, for planning creates:

- `SECURITY.md` — **absent**. No reporting channel, no sandbox≠approval
  statement. → create (P2).
- `docs/decisions/` — **absent**. No decision-note home, template, or
  lifecycle rule; decisions live in chat/PR prose only. → create (P3).
- `AGENTS.md` — planned as a **create** per the greenfield mandate above
  (re-verify from HEAD at implementation start; any prior draft found there
  is replaced wholesale, never edited as a template). → create (P1).
- `CLAUDE.md` — no symlink/fork decision recorded. → decide + record (P7).
- `.github/workflows/` dependency lane / `deny.toml` — no dependency gate
  exists in evidence read for this spec. → P5 gate task in Folder 16a
  (dependency-lane creation or rejection note + local lane, binary outcome;
  fixture-scanner `.gitleaks.toml` first created by verification V-26 in
  Folder 11, planted-secret proof re-gated at 14b with E21).
- Size ratchet (`scripts/check-file-sizes.mjs`) — its walk is verified as
  the first step of P6 in Folder 16a and extended per P6 sequencing; this
  spec asserts nothing about its current coverage beyond "verify first".
- `README.md` exists as a large sectioned document — the de-facto second
  home for facts also implied by guidance files (duplication risk, map15
  anti-pattern 8). Resolved by single-homing (P8), not by merging files.

## Complete traced task checklist

| # | Task (fresh authoring) | Source trace | Status today |
|---|---|---|---|
| P1 | Create `AGENTS.md` at ~120–180 lines, working-agreement core intact as principles: layout map (Vite host / `src-tauri` bridge / synced `chat-ui` copy / crates), exact check commands + tiers (build, size ratchet, cargo test/check/clippy — with the standing caveat that builds are not proof of live behavior), evidence-tier definitions (implemented ≠ verified ≠ live-proven), pointers to SECURITY/decisions/releases homes. Executable anchors over prose-only rules wherever a script or gate can carry the rule. | map15 Now (98), catalog (34), comparison (76–78); x3 tiers (11–16) | CREATE (greenfield) |
| P2 | Create short `SECURITY.md` (<80 lines) in Folder 16b: reporting route (P2b), sandbox ≠ approval for Code mode, cookies-Rust-only invariant, supported-versions/pre-1.0 posture. **No invented channel**: the file publishes only the human-supplied route from P2b, or — with P2b still blocked at merge — states the interim local-only route honestly and Folder 16b reports P2 as implemented-unverified (acceptance 2). The per-feature privacy matrix is P12 (below), stated in this file. | map15 Now (103), catalog (31); d2 privacy (87); T-10/P12 | CREATE — verified absent (Folder 16b) |
| P2b | **Human-supplied security reporting route — BLOCKED on PLAN §2 B-REPORT (request: this task, 16a)** (split half of P2). In-plan request task named: in **Folder 16a (Phase 0)** the coordinator files the route request in the Phase-0 pack (exact ask: a private contact/channel the human controls, recorded verbatim) and records the human's answer or non-answer in the P2 decision outcome; Folder 16b merges P2 with the real route if supplied. This task blocks no other folder and no claim beyond P2's reporting-route line. | map15 Now (103); no-fabrication rule (§Boundaries) | BLOCKED on PLAN §2 B-REPORT (request: this task, 16a) |
| P3 | Create lite decision notes: `docs/decisions/` with `Status:` headers + mandatory `## Alternatives considered`; supersede by new note + link, never rewrite history; **≤1,200 words per note** (the enforceable form of the five-minute target; counted at review — V-08); lifecycle subfolders optional at our scale (do not import the full DeepSeek apparatus). The home itself lands in **Folder 16a (Phase 0, before Folder 1)**; each later folder files its **complete** notes in its own PR via that home — gate notes are never held for 16b, and 16b appends evidence/outcome addenda rather than completing placeholders (S-07). **Same-PR change-control rule** (process for implementers changing a contract, not a parking state for any feature): a PR that changes journal format, Tauri commands, cookies, chat-ui sync, Code tool semantics, the error-contract shape (E1), the keymap override format or reserved strokes (keyboard K8), any Tauri capability/permission (gap c), or the fixture-secret policy / redaction ruleset version (gap d) must include or update its decision note in the same PR; the C-OBJECT choice (gap b/T-15) is filed in the Folder 1 PR that chooses it, SBPL/token choices in the rust PR that lands them, and the local-profile record (gap a, **D-LOCAL=B decided 2026-12-06 — backend provides inference, account-only; Alternatives A/C rejected**) in Phase 0 (Folder 16a, task remains to-implement there). Feature dispositions that formerly sat in this row as occasion-based listings are closed in P9 (semantic/server index **[REJECTED]**, auto-capture/Memories **[REJECTED]**, wholesale app-server/ACP **[REJECTED]**), P13 (backend fields proposal) and P14 (worktree-creation contract proposal) — see §Undefer closure. Complete notes filed in Folder 16a itself: E1 shape, K8/K10 remapping-and-rejection, P5 lane-gate outcome, P13, P14, and the P9 rejection notes. | map15 Now (99), deep dive (48–56), Never (116); gaps (a)(c)(d) | CREATE — verified absent (Folder 16a) |
| P4 | Deprecation sentence (in AGENTS.md + SECURITY.md): pre-1.0 — breaking changes may land in minors, announced in release notes; journal/IndexedDB migrations explicit, never silent. Declare each surface's regime: external (negotiate, preserve unknowns, deprecate) vs internal diagnostics (reject old formats loudly, bump-and-move) — never mixed. | map15 Now (103), protocol regimes (38–46), catalog (33) | CREATE |
| P5 | **Dependency-lane gate task — TO-IMPLEMENT in Folder 16a (Phase 0), binary outcome recorded the same phase.** Step 1 (16a): verify free-tier/GitHub-plan fit for `cargo-deny`/`cargo audit` + `deny.toml` and for the fixture-secret scanner (gap d, second justification), and choose the scanner tool by name with licence + free-tier evidence date recorded in the lane decision note — an unnamed "equivalent" does not satisfy P5 (V-11). Step 2 (same phase, on the Step-1 evidence): if the lane runs free, create `.github/workflows/dependency-lane.yml` + `deny.toml` in Folder 16a and record the scanner-tool decision there — the fixture-scanner lane itself (`.gitleaks.toml` + fixture workflow step + planted-secret proof) is **first created in Folder 11 by verification V-26 (V-26/F11 is the single creation home; 16a records the decision only and does not create the scanner config/step)**, and its planted-secret proof leg is **re-gated at 14b with errors E21**; if it does not, the gate outcome is a **[REJECTED]** paid/CI lane recorded in that note, and the shipped safe alternative is the local lane: `cargo audit` (or the named scanner's local mode) runnable from the AGENTS.md check list (P1) plus the inspect-before-adding checklist item in the P3 template, evidenced at folder gates by the recorded command output. Either outcome completes P5 in Folder 16a — no paid gate is ever added, and no lane item waits on an occasion. | map15 Now (104), catalog (29); gap (d) scanner lane | CREATE (gate + lane or rejection note + local lane, Folder 16a) |
| P6 | Extend the size-ratchet walk to `src/runtime/**`, `src/host/**`, `src-tauri/src/api/**`, and the new `src/code-mode/**` (tooling edit in-scope here as the docs-gate; baselines dated with reasons). Sequence honestly (S-07/X-16): the walk **extension mechanism lands in Folder 16a (Phase 0)**; each folder then extends the walk *in the same PR that creates its files* (errors/keyboard homes = PLAN Folders 14–15, cited by name, never by stale folder number) — never pre-walk empty directories and call it coverage. A manifest budget above its file-class target (`.tsx` ≤250, pure `.ts` ≤300, Rust ≤300 — file-size map) is a watch-zone allowance and must carry a dated baseline reason in the ratchet script before code lands (M-11). | map15 executable anchors (78); errors-spec budget note | CREATE (sequenced) |
| P7 | `CLAUDE.md` decision — **TO-IMPLEMENT in Folder 16a (Phase 0) as a binary check**: grep the repo's tool configurations for a consumer that expects `CLAUDE.md` (the check command is named in the note); if one exists, create the symlink → `AGENTS.md` (never forked content); if none exists, record the absence. Either outcome is recorded in a complete P3 decision note filed in Folder 16a. | map15 Now (98) | CREATE (check + symlink or recorded absence, Folder 16a) |
| P8 | Single-home pass: every fact lives in exactly one of AGENTS/README/decisions/P0; the others link. Stale command lists are treated as bugs (map15 anti-pattern 8). The PR template lives in the delegation playbook and is linked, not copied. A stated word/line budget for AGENTS.md (P1) is enforced by review at every edit. | map15 (20, 89); playbook (78–100) | CREATE |
| P9 | **Decision-closures record — TO-IMPLEMENT:** file complete closure notes in Folder 16a and consolidate the record in Folder 16b. Every map15 Later item and every formerly occasion-listed feature is closed in §Undefer closure's 15-row table (each row: disposition, rationale, shipped alternative, owning task): rejected generated schema-export, capability negotiation, generated doc graphs, semantic/server search index, auto-capture/Memories, wholesale app-server/ACP, 100% coverage, Bazel/136-crate machinery, routine live-transcript CI, default model-turn review, telemetry endpoints, second `chat-ui`, paid gates (13 rejected sub-decisions); artifact-level release verification to-implement as P15; per-task cost accounting to-implement as the P10 factory ledger (user-facing backend cost remains errors E7/E20 via P13). A closure row is complete only with its alternative task ID named — "recorded as rejected" with no shipped alternative does not satisfy P9. | map15 Later/Never (106–120) | CREATE (notes Folder 16a; record Folder 16b) |
| P10 | Record the factory rules agents actually run under: one coordinator, one slice per worktree/PR, combined-tree re-gate before integration, serial merges, **oracle protection** (whoever writes code never rewrites tests/snapshots/waivers), retained-code accounting (opened → merged → still present at 30 days → reverted, plus review minutes), and the **per-task cost-accounting ledger** (the shipped form of map15's per-task cost item): the P3/PR-template ledger fields filed in Folder 16a — per slice: model tokens, wall-clock, attempts/reverts — reviewed in Folder 16b against date-stamped rates named at review, never imported averages asserted as fact; this is internal factory accounting, distinct from user-facing backend cost (errors E7/E20). AGENTS.md carries the one-line rule + link; the playbook remains the full home (one home per fact). | x4 factory (88–102), bottlenecks (74–84); x3 (62, 131, 139); playbook (104–113); map15 Later cost (112) | CREATE (template Folder 16a; summary Folder 16b) |
| P11 | Pin prompt/tool-schema sidecars (owned here; the replay *harness* is verification's — T-04): one `system-prompt.expected.md` and one `tool-schemas.expected.md` **per header class** under `src-tauri/tests/fixtures/code-tools/pins/`, updated only by reviewed refresh diffs; a prompt/schema change fails only its owning pin. Sidecars land with the folders that create the prompts/schemas (16a mechanism: pins are created in the owning PR, listed here as the single home). | map15 Now (101); d3 pin discipline; T-04 | CREATE (sequenced per owning folder) |
| P12 | Privacy feature matrix in SECURITY.md (T-10): per feature (local search, remote inference, storage/upload features) state what leaves the device, what is retained, and which mode refuses it — matched to the pipeline states the product actually implements, no promise beyond them. | Cursor lesson 10 via eng-13 (129); set4-01 visibility (79–83) | CREATE (in P2's file) |
| P13 | **Backend contract proposals — TO-IMPLEMENT (proposal filing, Folder 16a; outcome addendum, Folder 16b).** Filed complete in Phase 0 as `2026-12-06-backend-plan-modality-request.md`, requesting with exact field names: (a) for errors E20/B-CAT — per-model modality + limit fields, usage/cache-read splits, exact cost reporting, and whether `Retry-After` is guaranteed; (b) for PLAN B-PLAN — the Plan-mode shapes blocked on the backend's system-prompt rejection (plan artifacts/feedback, mid-run instruction refresh). Each requested field states the client handling while it is absent (tri-state `unknown` per errors E7 / multimodal B-CAT fallback). The 16b addendum records per field: supplied / refused / still absent, with the consuming task IDs. This is the in-plan proposal task that keeps E20 (and the B-PLAN/B-CAT halves in sibling specs) legitimately BLOCKED. | PLAN §2 B-CAT/B-PLAN; errors E7/E20; map15 honesty (x3 ladder) | CREATE (Folder 16a proposal; Folder 16b addendum) |
| P14 | **Worktree-creation contract proposal — TO-IMPLEMENT (Folder 16a, gate before Folder 8).** Filed complete in Phase 0 as `2026-12-06-worktree-creation-contract.md`, proposing the exact shape the frozen command list lacks (R-10): recommended `code_worktree_create` with args `{root, name, branch, baseRef}` → result `{path, branch}`, coded errors via errors E1, under existing invariants (path fence ≤1024 B / depth ≤32, branch-name validation, creation from a clean named base, setup copies only an explicit named-file allowlist with a secret-sprawl warning, no arbitrary setup-command execution). Alternatives considered with reasons: switch-only panel (permanent end state if this proposal is refused) and external `git worktree add` outside the app. Gate: the coordinator ratifies or refuses the proposal **in the note, before Folder 8 starts**; if ratified, implementation is a named downstream sequence (rust-platform command task in its reopen-before-F8 slot, then review-folder creation UI consuming it — cross-folder requests in the folder report); if refused, switch-only is the permanent recorded end state. Either gate outcome completes P14 in Folder 16a. | P0 command absence; review R-10/R-09/R-20; PLAN §3.8 | CREATE (proposal + gate, Folder 16a) |
| P15 | **Release artifact verification — TO-IMPLEMENT in Folder 16b** (the implementable half of map15's artifact-level verification item). Create zero-dependency `scripts/verify-release-artifact.mjs` (third named tooling edit, §Boundaries): given a built artifact path it records sha256 + size, checks the artifact against the committed-files build record, and writes the per-version verification record (`docs/releases/<version>-verification.md`) with honest per-OS columns — a column is `verified` only where the script/run actually executed there. Partitioned multi-OS runner lanes are the **BLOCKED B-MAC/B-WIN halves** (§2), with the in-plan task named: the 16b `ci-matrix.yml` workflow (file manifest) calling the per-OS probes rust-platform supplies; until runners exist those columns read unverified-by-policy, never green. Acceptance: script runs on a locally built fixture artifact and the record's tier column matches where it ran. | map15 Later (111); PLAN §2 B-MAC/B-WIN/B-SIGN; delegation playbook release honesty | CREATE (Folder 16b) |

## Undefer closure (2026-12-06 revision) and status recount

Every formerly parked item in this spec is closed below as to-implement in a
named phase (with its dependency task named) or rejected permanently with
rationale and a shipped alternative. The P9 table (15 rows) is the single
home for the map15 Later/Never and formerly occasion-listed features;
rejected sub-decisions are counted there and in the recount.

| # | Formerly parked item (map15 source) | Closure | Rationale | Shipped alternative (owning task) |
|---|---|---|---|---|
| 1 | Schema-export + drift gate (Later, 108) | **[REJECTED]** generated export | One consumer (this app's bridge); a serde-DTO codegen pipeline costs more than the manual mirror it would replace at one-developer scale | Manual shape mirror + fixture-checked drift tests (bridge/errors, Folders 1–2) + P8 audit (Folder 16b) |
| 2 | Capability negotiation (Later, 109) | **[REJECTED]** negotiation layer | Internal IPC needs no handshake; a negotiation protocol is ceremony before any third-party boundary exists | Typed Tauri IPC + bridge ports (Folder 2) |
| 3 | Generated module/doc graphs (Later, 110) | **[REJECTED]** generator | New graph tooling (dependency, free-tier check) to regenerate what the PLAN manifest + P1 layout map already state once | P1 layout map + P8 grep audit against the manifest (Folder 16b) |
| 4 | Artifact-level release verification (Later, 111) | **TO-IMPLEMENT P15** (Folder 16b); partitioned runners BLOCKED B-MAC/B-WIN (§2) with in-plan ci-matrix task (16b) | Packed-artifact evidence is cheap and local; multi-OS lanes need runners this plan does not operate | `verify-release-artifact.mjs` + per-OS honesty columns (P15) |
| 5 | Per-task cost accounting (Later, 112) | **TO-IMPLEMENT** factory ledger (P10 template Folder 16a, summary Folder 16b); user-facing backend cost figure split as errors E7 (client `unknown`) / E20 BLOCKED B-CAT via P13 | Our own tokens/time are measurable now; backend exact cost is an external field (P13) and imported rate averages are unverified (map15 open questions) | P10 ledger fields + E7 tri-state rendering |
| 6 | Semantic/server search index (formerly P3 listing; search SE-12) | **[REJECTED]** (server/semantic index, this plan) | Privacy (code must leave the device or a local model + chunk cache must be operated), sync necessity unproven, no evidence literal search is insufficient | Literal search + include filter + spill locator (search folder SE-01…SE-09, Folder 9) + local-only BM25 candidate ranking SE-17 on rust RP-U19 (PLAN F22, on-device derived/deletable cache) — server embeddings stay rejected (eng-05 pattern 7) |
| 7 | Auto-capture/Memories (formerly P3 listing; T-11) | **[REJECTED]** auto-extraction permanently | Opaque auto-memory is the documented failure mode (Cursor removal, Windsurf retrieval opacity); per-item-approval machinery for an unshipped capture feature is cost without a user | Explicit user-authored instruction/rule files (files folder) + P1 pointer to them |
| 8 | Wholesale app-server/ACP adoption (Never, 118) | **[REJECTED]** confirmed | Borrowed machinery at 136-crate/Bazel scale for a single-client app; expands the trust surface to a third-party boundary that does not exist | Existing typed IPC + internal checkpoints (Folders 1–2) |
| 9 | 100%-per-file coverage (Never, 116) | **[REJECTED]** confirmed | Solves a 100+-package problem this tree does not have (map15:116) | Replay harness + folder acceptance suites (verification, Folder 11) |
| 10 | Bazel trains / 136-crate machinery (Never, 117) | **[REJECTED]** confirmed | Build system requiring dedicated infrastructure at one-developer scale | Single workspace + size ratchet (P6) |
| 11 | Recorded live-model transcripts as routine CI (Never, 118) | **[REJECTED]** confirmed | Billable, nondeterministic fixtures are evidence theater (map15:118) | Hand-authored synthetic replay oracles (verification/errors E18) |
| 12 | Model-turn prompt/code review by default (Never, 119) | **[REJECTED]** confirmed | A billable grading generation per PR tree-wide has no authorisation and no oracle | Human/agent checklist review; combined-tree gates (playbook/P10) |
| 13 | Telemetry endpoints (Never, 120) | **[REJECTED]** confirmed | Free-tier + privacy; diagnostics stay on-device (errors E6) | E3 in-memory ring + E19 local export (Folder 14) |
| 14 | Second diverging `chat-ui` copy (Never, 120) | **[REJECTED]** confirmed | Website-first snapshot is the standing invariant | `ui:sync` re-copy rule (P1 pointers; PLAN B-UI) |
| 15 | Paid services / paid gates (Never, 120) | **[REJECTED]** confirmed | Free-tier rule; a paid lane silently added is a defect (P5) | Free-tier check + local lane alternative (P5, Folder 16a) |

Other formerly parked items in this spec, closed outside the P9 table:
status vocabulary that mapped internal dependencies to a parking status →
rewritten in the header (internal = sequenced to-implement; §2 = BLOCKED
only with P13/P14/P15/P2b proposal tasks named); placeholder-style
"seed" note filings → complete-note filing tasks sequenced in Folder 16a,
each owning folder's PR, or Folder 16b addenda (P3, acceptance 8); P5's
conditional lane → Folder 16a gate task with binary recorded outcome
(lane, or rejection note + local lane); P7's conditional symlink → Folder
16a binary check; P2's human reporting route → split P2 (to-implement
file, Folder 16b) / P2b BLOCKED on PLAN §2 B-REPORT (request: this task, 16a);
worktree creation (formerly a P3 listing) → P14 proposal task with a
ratify/refuse gate before Folder 8. D-LOCAL was unchanged in the
undefer pass; **superseded 2026-12-06 by DECIDED B** (user decision:
backend provides inference, account-only; Alternatives A/C rejected,
recorded in the 16a note below) and is not recounted as parked — the
recording task remains **to-implement in Folder 16a**.

**Status recount (counted units = P1–P15 plus split task P2b = 16):
15 to-implement (P1, P2, P3, P4, P5, P6, P7, P8, P9, P10, P11, P12, P13,
P14, P15), 1 blocked (P2b — BLOCKED on PLAN §2 B-REPORT, request: this task, 16a), 0
rejected top-level tasks.** Rejected sub-decisions inside
to-implement tasks (the P9 table above): rows 1, 2, 3, 6–15 = 13.
Blocked halves referenced but counted in PLAN §2, not here: B-CAT
(errors E20, via P13), B-PLAN (via P13), B-MAC/B-WIN (via P15's ci-matrix
task).

Out of scope here (owned elsewhere, linked not duplicated): replay-harness
design and fixture sanitization mechanics (verification folder V-24…V-27
fixture-sanitisation gate per T-04/T-16/research-gaps §d — existing
verification V-18…V-23 are pane tasks, not this gate; map15 Now 100 — this folder records only the P3
change-control rule and the scanner-lane justification P5); prompt/tool-schema pin
*sidecars* are **owned here** (P11, map15 Now 101) — this folder owns the
pins, verification owns the harness that consumes them; error codes/retry table
themselves (errors-observability); the shortcut table (keyboard-focus —
AGENTS.md states the rule "help renders from the table", the table lives
there); Tauri capability files themselves (rust-platform — this folder
records the permission-change change-control rule, P3).

## File manifest (fresh creates unless stated)

| File | Responsibility | Budget |
|---|---|---|
| `AGENTS.md` (create fresh; wholesale replacement of any prior draft) | P1 grown guidance; working-agreement principles re-derived as fresh text | 120–180 lines |
| `SECURITY.md` (create) | P2 reporting route + invariants + deprecation pointer | <80 lines |
| `CLAUDE.md` (create, per P7) | Symlink to AGENTS.md, or recorded absence — never content fork | 1 line / symlink |
| `docs/decisions/README.md` (create) | P3 home rules: change-control rule, Status lifecycle, supersede-don't-rewrite, link conventions | <100 lines |
| `docs/decisions/_template.md` (create) | Note skeleton: Status/Context/Decision/Alternatives considered/Consequences/Evidence tier + inspect-before-adding checklist | <40 lines |
| `docs/decisions/2026-12-06-api-error-contract.md` (create, Folder 16a complete note) | Records the errors-folder E1 additive `ApiEvent::Error` decision + rejected alternatives (message-only; full rename) | <100 lines |
| `docs/decisions/2026-12-06-keyboard-remapping-decision.md` (create, Folder 16a complete note; evidence addendum in the 15b PR) | Records the K8 single-chord remapping MVP design (storage, validation, reserved strokes), the K10 vim/emacs-mode rejection, and the dead-dispatch removal rule | <100 lines |
| `docs/decisions/2026-12-06-{code-core-gate,code-review-gate,code-vcs-gate,code-checks-gate,runtime-agent-client-rejections,enforcement-reporting,windows-runner-decision}.md` (create — complete notes filed by owning folders via the 16a home in their own PRs) | The seven rust gate/rejection notes named in rust RP-B1/C1/D2/E1 (M-08): crate gates ×4, runtime/agent-client rejections, enforcement reporting, Windows runner decision. Listed here as the single home; each is authored complete in its owning folder's PR (16b appends outcome addenda), never held for 16b | <100 lines each (≤1,200 words) |
| `docs/decisions/2026-12-06-backend-plan-modality-request.md` (create, Folder 16a complete proposal — P13) | The backend Plan/modality/fields proposal (B-PLAN + B-CAT fields for errors E20), owned by P13; outcome addendum in Folder 16b | <100 lines |
| `docs/decisions/2026-12-06-worktree-creation-contract.md` (create, Folder 16a complete proposal — P14) | Proposed `code_worktree_create` shape + security constraints + alternatives, with ratify/refuse gate recorded before Folder 8 | <100 lines |
| `docs/decisions/2026-12-06-dependency-lane-gate.md` (create, Folder 16a gate outcome — P5) | P5 gate evidence (free-tier check, scanner name/licence/date) and the binary outcome: lane created, or lane **[REJECTED]** with the local-lane alternative named | <100 lines |
| `docs/decisions/2026-12-06-local-profile-decision.md` (create, Folder 16a — records **D-LOCAL=B decided 2026-12-06**; to-implement in 16a) | Records the research-gap-(a) outcome: **B chosen — backend provides inference, account-only; no local profile supported** (former loopback-only rule moot); Alternatives **A** (fresh Ollama-native profile) and **C** (defer-with-seam) rejected with reasons, in mandatory `## Alternatives considered` | <100 lines |
| `.github/workflows/dependency-lane.yml` + `deny.toml` (create in Folder 16a iff the P5 gate passes) | cargo-deny/audit blocking lane (fixture-scanner config/step NOT created here — first created by verification V-26 in Folder 11, planted-secret proof re-gated at 14b with E21); if the gate refuses, the dependency-lane note above + the AGENTS.md local check are the shipped alternative | minimal |
| `scripts/verify-release-artifact.mjs` (create, Folder 16b — P15) | Zero-dependency artifact verifier: sha256/size, committed-build check, writes the per-OS verification record | minimal |
| `.github/workflows/ci-matrix.yml` (create) | CI matrix workflow calling the per-OS probes rust supplies (RP-I2/RP-A3 class); listed here per M-10 as the non-code manifest home for workflows | minimal |
| `src-tauri/tests/fixtures/code-tools/pins/{system-prompt,tool-schemas}.expected.*` (create per header class, P11) | Prompt/tool-schema pin sidecars; updated only by reviewed refresh diffs | per header class |
| Fixture scanner config `.gitleaks.toml` + workflow step (created by verification V-26; tool named per P5) | Scanner lane over fixtures with narrowest-first allowlist + planted-secret proof (**single first-creation home: verification V-26 in Folder 11**; P5/16a records only the tool decision; planted-secret proof re-gated at 14b with errors E21); listed here for count completeness (M-10) — **not** a practices-owned create | minimal |
| `scripts/check-file-sizes.mjs` (edit, sequenced per P6) | Walk extension + dated baselines; ratchet semantics unchanged | — |
| `README.md` (edit, single-home pass only) | P8: link AGENTS/decisions/P0; remove duplicated facts; evidence-tier note | no new claims without tier |

## Boundaries

- **Frozen invariants restated, not renegotiated:** cookies in Rust only;
  `packages/chat-ui` website-first (`../website` then `ui:sync`); GPUI
  `desktop/` out of scope; free-tier only, no billable calls without
  authorization; build from committed files; the P0 contract list
  (`docs/code-rewrite-p0.md`) is the single home for frozen names/shapes.
- No fabricated facts: no invented security contact, no claimed verification
  tier without its check named (x3 honesty), no backend behavior asserted
  beyond what earlier folders verified.
- Docs-only plus the three named tooling edits (P5 dependency-lane workflow — fixture-scanner step first created by verification V-26/F11, re-gated at 14b with E21 —,
  P6 ratchet script, P15 artifact-verification script). No product code, no
  `chat-ui` edits, no GPUI edits. Decision notes are filed complete in
  their phase (Folder 16a, the owning folder's PR, or Folder 16b); no note
  is filed as a placeholder to be finished by a later folder.
- This folder does not retroactively claim earlier folders done: it records
  their evidence tiers as reported at their gates.

## Acceptance criteria (checkable; folder end)

1. `AGENTS.md` within 120–180 lines; every command it names exists in
   `package.json`/`Cargo.toml`/scripts (grep-checked at PR time); every
   pointer resolves (link check: `scripts/check-md-links.mjs` if present,
   else the grep recorded in the PR — **the command used is named in the
   PR**, V-08).
2. P2/P2b split check: `SECURITY.md` contains sandbox≠approval + cookie
   invariant and no invented URL/address; its reporting-route line is either
   the human-supplied route recorded under P2b (BLOCKED on PLAN §2 B-REPORT; request: this task, filed in Folder 16a,
   answer recorded verbatim) or the interim local-only route with Folder
   16b reported **implemented-unverified for P2** — never "done" (V-08). The
   P12 privacy matrix rows are present with the same tier.
3. Decision template enforces `## Alternatives considered`; complete notes
   (E1 shape, K8/K10 remapping-and-rejection, local-profile **B outcome (backend inference; A/C rejected)**, P13
   backend proposal, P14 worktree proposal, P5 lane-gate outcome) exist with
   Status + evidence tier in their named phases; supersede rule stated;
   P3's same-PR change-control list (gaps (a)(c)(d) contract items +
   C-OBJECT) is present, and the P9 closure table exists with all 15 rows
   dispositioned (13 rejected with alternatives, P15/P10 to-implement) —
   including wholesale app-server/ACP, semantic-search index (SE-12),
   worktree creation (R-10, via P14's gate), and auto-capture/Memories
   (T-11/T-15/BL-10) as closed decisions, not listings awaiting an occasion.
4. Single-home audit (**scope: `AGENTS.md` + `README.md` only**, V-08):
   neither file restates the frozen-contract list, the shortcut table, or
   the retry table — each appears at most as a one-line link to its home
   (P0 doc / keyboard-focus spec / errors spec). Check: grep for the three
   homes' command/table strings in AGENTS/README returns only link lines.
   Folder specs restating contracts for implementers are exempt and must
   link the home. (The unscoped audit as previously written would fail the
   entire existing spec corpus by design.)
5. P5 gate outcome recorded in Folder 16a either way: a green free
   dependency lane in CI (scanner tool named with licence + free-tier
   evidence date in the lane note, V-11; fixture-scanner lane first created by verification V-26 in Folder 11 — this 16a gate records the decision only — and its planted-secret proof re-gated at 14b with errors E21), or the lane **[REJECTED]** in that
   note with the local-lane alternative (named command in AGENTS.md +
   inspect-before-adding checklist) evidenced at folder gates. P6: the
   ratchet walks the errors/keyboard homes (PLAN Folders 14–15, by name)
   and passes, with dated watch-zone baselines for any above-target manifest
   file (M-11). P15: `verify-release-artifact.mjs` runs on a locally built
   fixture artifact and its record's per-OS tiers match where it executed.
6. Factory rules (P10) present as one-line rule + link; PR template not
   duplicated anywhere in AGENTS.md/README.
7. Build unaffected (docs change); combined-tree gate per delegation
   playbook; remaining limitations stated (e.g. an unfilled security
   contact is a blocker, not a footnote).
8. Sequencing + word-count proof (S-07/V-08): Folder 16a artifacts
   (`docs/decisions/README.md` + `_template.md` + lifecycle rules) existed
   **before Folder 1 code started** (PR order in the folder-end report);
   every decision note ≤1,200 words (count recorded); complete notes present
   in their named phases for E1 shape, K8/K10 remapping-and-rejection,
   local-profile decision recording **D-LOCAL=B** (`2026-12-06-local-profile-decision.md`, one name
   everywhere; Alternatives A/C rejected), P13 backend proposal, P14 worktree proposal (gate recorded
   before Folder 8), P5 lane-gate outcome, and the rust gate notes listed in
   the manifest (M-08, each filed in its owning PR); P11 pin sidecars exist
   per header class under `src-tauri/tests/fixtures/code-tools/pins/`; P12
   privacy matrix rows present in SECURITY.md. A folder-end report citing
   any note as awaiting completion by a later folder fails this criterion.
