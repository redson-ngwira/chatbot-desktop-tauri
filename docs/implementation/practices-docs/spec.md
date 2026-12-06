# practices-docs — implementation spec (records last, greenfield)

Status: **spec rewritten greenfield, implementation not started.** Date: 2026-12-06.
Folder order: **split — seam first, records last (S-07).** Every other
folder's "note before merge/code" requirement (errors E1 note, keyboard K8
note, rust gate notes) is impossible if this folder is simply last, so:
**Folder 16a — practices seam, in Phase 0 before Folder 1:** the
`docs/decisions/` home + `_template.md` + lifecycle/supersede rules (P3
skeleton), the D-LOCAL record, the E1 additive-shape seed note, the K8
deferral seed note, and the P6 size-ratchet walk *extension mechanism* — each
later folder extends the walk and files its gate notes in the same PR that
creates its files. **Folder 16b — practices completion, LAST:** AGENTS.md
growth, SECURITY.md, CLAUDE.md decision, remaining seed/trigger notes,
single-home pass (P8), Later/Never record (P9), factory rules (P10), pins
(P11), privacy matrix (P12) — records of what folders actually shipped.
Status vocabulary note (BL-11): folder-spec `blocked` on an internal
dependency (another folder, a decision note, a seam experiment) is PLAN
**[DEFERRED]** with that dependency as its unblock condition; only `blocked`
on a PLAN §2 entry is PLAN **[BLOCKED]** — bare "blocked" is a spec defect.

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
  error-code/retry Now-item this folder's seed decision must record
  (patterns 1–2, 93–94); diagnostics disclosure sentence pattern (95).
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
  exists in evidence read for this spec. → conditional create (P5).
- Size ratchet (`scripts/check-file-sizes.mjs`) — its walk must be verified
  at implementation time and extended per P6; until then this spec asserts
  nothing about its current coverage beyond "verify first".
- `README.md` exists as a large sectioned document — the de-facto second
  home for facts also implied by guidance files (duplication risk, map15
  anti-pattern 8). Resolved by single-homing (P8), not by merging files.

## Complete traced task checklist

| # | Task (fresh authoring) | Source trace | Status today |
|---|---|---|---|
| P1 | Create `AGENTS.md` at ~120–180 lines, working-agreement core intact as principles: layout map (Vite host / `src-tauri` bridge / synced `chat-ui` copy / crates), exact check commands + tiers (build, size ratchet, cargo test/check/clippy — with the standing caveat that builds are not proof of live behavior), evidence-tier definitions (implemented ≠ verified ≠ live-proven), pointers to SECURITY/decisions/releases homes. Executable anchors over prose-only rules wherever a script or gate can carry the rule. | map15 Now (98), catalog (34), comparison (76–78); x3 tiers (11–16) | CREATE (greenfield) |
| P2 | Create short `SECURITY.md` (<80 lines): private reporting channel, sandbox ≠ approval for Code mode, cookies-Rust-only invariant, supported-versions/pre-1.0 posture. **No invented channel**: the human supplies the real contact before merge; until then the file states the interim local-only route honestly rather than publishing a fake address. The per-feature privacy matrix is P12 (below), stated in this file. | map15 Now (103), catalog (31); d2 privacy (87); T-10/P12 | CREATE — verified absent |
| P3 | Create lite decision notes: `docs/decisions/` with `Status:` headers + mandatory `## Alternatives considered`; supersede by new note + link, never rewrite history; **≤1,200 words per note** (the enforceable form of the five-minute target; counted at review — V-08); lifecycle subfolders optional at our scale (do not import the full DeepSeek apparatus). The home itself lands in **Folder 16a (Phase 0, before Folder 1)**; each later folder files its notes in its own PR via that home — gate notes are never held for 16b (S-07). **Triggers** (a note is required in the same PR): journal format, Tauri commands, cookies, chat-ui sync, Code tool semantics, error-contract shape (E1), keyboard deferrals (K8), **local-profile inclusion/drop** (research gap a), **any Tauri capability/permission change** (gap c), **fixture secret policy / redaction ruleset versioning** (gap d), macOS SBPL / Windows token choices when rust-platform lands them, **C-OBJECT choice per seam trait** (research gap b/T-15), **adopting a wholesale app-server/ACP protocol** (research gap b — superseding note required; P9 Never-list), **semantic/server search index** (SE-12: local-model choice, chunk-cache placement, sync necessity, privacy statement — BL-10 internal decision, unowned until triggered), **any new Tauri command shape including worktree creation** (R-10 — BL-10), and **any auto-capture/Memories proposal** (T-11: requires per-item approval, per-project scoping, visible list/edit/delete, one-click export into a rule file; absent that note auto-extracted memory is **[REJECTED]**). | map15 Now (99), deep dive (48–56), Never (116); gaps (a)(c)(d) | CREATE — verified absent |
| P4 | Deprecation sentence (in AGENTS.md + SECURITY.md): pre-1.0 — breaking changes may land in minors, announced in release notes; journal/IndexedDB migrations explicit, never silent. Declare each surface's regime: external (negotiate, preserve unknowns, deprecate) vs internal diagnostics (reject old formats loudly, bump-and-move) — never mixed. | map15 Now (103), protocol regimes (38–46), catalog (33) | CREATE |
| P5 | One dependency lane as CI gate (`cargo-deny` or `cargo audit` workflow + `deny.toml`), **only after verifying free-tier/GitHub-plan fit**; "inspect before adding" becomes a decision-note checklist item (P3 template). The fixture-secret scanner (gap d) is the lane's second justification, free-tier check applying equally: the scanner tool is **chosen and recorded in the P3 note (name + licence + free-tier evidence on the date checked) before the workflow is created**; an unnamed "equivalent" does not satisfy P5 (V-11). If the lane cannot run free, record the rejection as a decision note instead — never add a paid gate silently. | map15 Now (104), catalog (29); gap (d) scanner lane | CREATE (conditional on free-tier check) |
| P6 | Extend the size-ratchet walk to `src/runtime/**`, `src/host/**`, `src-tauri/src/api/**`, and the new `src/code-mode/**` (tooling edit in-scope here as the docs-gate; baselines dated with reasons). Sequence honestly (S-07/X-16): the walk **extension mechanism lands in Folder 16a (Phase 0)**; each folder then extends the walk *in the same PR that creates its files* (errors/keyboard homes = PLAN Folders 14–15, cited by name, never by stale folder number) — never pre-walk empty directories and call it coverage. A manifest budget above its file-class target (`.tsx` ≤250, pure `.ts` ≤300, Rust ≤300 — file-size map) is a watch-zone allowance and must carry a dated baseline reason in the ratchet script before code lands (M-11). | map15 executable anchors (78); errors-spec budget note | CREATE (sequenced) |
| P7 | `CLAUDE.md` decision: symlink → `AGENTS.md` if a tool expects it, never forked content; record as the first seed decision note (P3) either way. | map15 Now (98) | CREATE (decision + link or recorded absence) |
| P8 | Single-home pass: every fact lives in exactly one of AGENTS/README/decisions/P0; the others link. Stale command lists are treated as bugs (map15 anti-pattern 8). The PR template lives in the delegation playbook and is linked, not copied. A stated word/line budget for AGENTS.md (P1) is enforced by review at every edit. | map15 (20, 89); playbook (78–100) | CREATE |
| P9 | Record Later/Never **explicitly** (not silently dropped), each with its trigger: schema-export + drift gate (trigger: second consumer of the Tauri commands), capability negotiation (trigger: a real third-party host↔engine boundary), generated module/doc graphs (trigger: hand layout maps rot), artifact-level release verification (trigger: partitioned platform matrix), per-task cost accounting (trigger: backend usage legitimately available). Never-list recorded as decisions: no 100%-per-file coverage, no Bazel trains, no telemetry endpoints, no second `chat-ui`, no wholesale app-server/ACP adoption. | map15 Later/Never (106–120) | CREATE |
| P10 | Record the factory rules agents actually run under: one coordinator, one slice per worktree/PR, combined-tree re-gate before integration, serial merges, **oracle protection** (whoever writes code never rewrites tests/snapshots/waivers), and retained-code accounting (opened → merged → still present at 30 days → reverted, plus review minutes). AGENTS.md carries the one-line rule + link; the playbook remains the full home (one home per fact). | x4 factory (88–102), bottlenecks (74–84); x3 (62, 131, 139); playbook (104–113) | CREATE |
| P11 | Pin prompt/tool-schema sidecars (owned here; the replay *harness* is verification's — T-04): one `system-prompt.expected.md` and one `tool-schemas.expected.md` **per header class** under `src-tauri/tests/fixtures/code-tools/pins/`, updated only by reviewed refresh diffs; a prompt/schema change fails only its owning pin. Sidecars land with the folders that create the prompts/schemas (16a mechanism: pins are created in the owning PR, listed here as the single home). | map15 Now (101); d3 pin discipline; T-04 | CREATE (sequenced per owning folder) |
| P12 | Privacy feature matrix in SECURITY.md (T-10): per feature (local search, remote inference, storage/upload features) state what leaves the device, what is retained, and which mode refuses it — matched to the pipeline states the product actually implements, no promise beyond them. | Cursor lesson 10 via eng-13 (129); set4-01 visibility (79–83) | CREATE (in P2's file) |

Out of scope here (owned elsewhere, linked not duplicated): replay-harness
design and fixture sanitization mechanics (verification folder V-18…V-27
per T-04/T-16; map15 Now 100 — this folder records only the decision
triggers P3 and the scanner-lane justification P5); prompt/tool-schema pin
*sidecars* are **owned here** (P11, map15 Now 101) — this folder owns the
pins, verification owns the harness that consumes them; error codes/retry table
themselves (errors-observability); the shortcut table (keyboard-focus —
AGENTS.md states the rule "help renders from the table", the table lives
there); Tauri capability files themselves (rust-platform — this folder
records the permission-change trigger).

## File manifest (fresh creates unless stated)

| File | Responsibility | Budget |
|---|---|---|
| `AGENTS.md` (create fresh; wholesale replacement of any prior draft) | P1 grown guidance; working-agreement principles re-derived as fresh text | 120–180 lines |
| `SECURITY.md` (create) | P2 reporting route + invariants + deprecation pointer | <80 lines |
| `CLAUDE.md` (create, per P7) | Symlink to AGENTS.md, or recorded absence — never content fork | 1 line / symlink |
| `docs/decisions/README.md` (create) | P3 home rules: triggers, Status lifecycle, supersede-don't-rewrite, link conventions | <100 lines |
| `docs/decisions/_template.md` (create) | Note skeleton: Status/Context/Decision/Alternatives considered/Consequences/Evidence tier + inspect-before-adding checklist | <40 lines |
| `docs/decisions/2026-12-06-api-error-contract.md` (create, seed) | Records the errors-folder E1 additive `ApiEvent::Error` decision + rejected alternatives (message-only; full rename) | <100 lines |
| `docs/decisions/2026-12-06-keyboard-deferrals.md` (create, seed) | Records K8 remap/vim deferral + dead-dispatch removal rule | <100 lines |
| `docs/decisions/2026-12-06-{code-core-gate,code-review-gate,code-vcs-gate,code-checks-gate,runtime-agent-client-rejections,enforcement-reporting,windows-runner-decision,backend-plan-modality-request}.md` (create, seed — filed by owning folders via 16a) | The nine rust gate/rejection notes named in rust RP-B1/C1/D2/E1/E7 (M-08): crate gates ×4, runtime/agent-client rejections, enforcement reporting, Windows runner decision, backend Plan/modality request. Listed here as the single home; each is authored in its owning folder's PR, never held for 16b | <100 lines each (≤1,200 words) |
| `docs/decisions/2026-12-06-local-profile-decision.md` (create, seed — on user decision) | Records the research-gap-(a) outcome: which local profile(s), if any, are supported; loopback-only rule; rejected alternatives with reasons | <100 lines |
| `.github/workflows/dependency-lane.yml` + `deny.toml` (create iff P5 free-tier check passes) | cargo-deny/audit blocking lane; else a P3 rejection note instead | minimal |
| `.github/workflows/ci-matrix.yml` (create) | CI matrix workflow calling the per-OS probes rust supplies (RP-I2/RP-A3 class); listed here per M-10 as the non-code manifest home for workflows | minimal |
| `src-tauri/tests/fixtures/code-tools/pins/{system-prompt,tool-schemas}.expected.*` (create per header class, P11) | Prompt/tool-schema pin sidecars; updated only by reviewed refresh diffs | per header class |
| Fixture scanner config `.gitleaks.toml` + workflow step (created by verification V-26; tool named per P5) | Scanner lane over fixtures with narrowest-first allowlist + planted-secret proof; listed here for count completeness (M-10) — **not** a practices-owned create | minimal |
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
- Docs-only plus the two named tooling edits (P5 workflow, P6 script). No
  product code, no `chat-ui` edits, no GPUI edits.
- This folder does not retroactively claim earlier folders done: it records
  their evidence tiers as reported at their gates.

## Acceptance criteria (checkable; folder end)

1. `AGENTS.md` within 120–180 lines; every command it names exists in
   `package.json`/`Cargo.toml`/scripts (grep-checked at PR time); every
   pointer resolves (link check: `scripts/check-md-links.mjs` if present,
   else the grep recorded in the PR — **the command used is named in the
   PR**, V-08).
2. `SECURITY.md` merges only with a human-supplied real reporting route;
   sandbox≠approval + cookie invariant present; no invented URL/address.
   Until a human-supplied route exists, SECURITY.md states the interim
   local-only route and Folder 16b stays **implemented-unverified for P2**
   — it is not "done" (V-08). The P12 privacy matrix rows are present with
   the same tier.
3. Decision template enforces `## Alternatives considered`; seed notes
   (E1 shape, K8 deferral, local-profile outcome) exist with Status +
   evidence tier; supersede rule stated; trigger list includes gaps
   (a)(c)(d) items from P3 **plus** C-OBJECT choice, wholesale
   app-server/ACP adoption, semantic-search index (SE-12), any new Tauri
   command shape incl. worktree creation (R-10), and auto-capture/Memories
   proposals (T-11/T-15/BL-10).
4. Single-home audit (**scope: `AGENTS.md` + `README.md` only**, V-08):
   neither file restates the frozen-contract list, the shortcut table, or
   the retry table — each appears at most as a one-line link to its home
   (P0 doc / keyboard-focus spec / errors spec). Check: grep for the three
   homes' command/table strings in AGENTS/README returns only link lines.
   Folder specs restating contracts for implementers are exempt and must
   link the home. (The unscoped audit as previously written would fail the
   entire existing spec corpus by design.)
5. P5: either a green free dependency lane in CI (scanner tool named with
   licence + free-tier evidence date in its P3 note, V-11), or a decision
   note recording why not. P6: the ratchet walks the errors/keyboard homes
   (PLAN Folders 14–15, by name) and passes, with dated watch-zone baselines
   for any above-target manifest file (M-11).
6. Factory rules (P10) present as one-line rule + link; PR template not
   duplicated anywhere in AGENTS.md/README.
7. Build unaffected (docs change); combined-tree gate per delegation
   playbook; remaining limitations stated (e.g. an unfilled security
   contact is a blocker, not a footnote).
8. Sequencing + word-count proof (S-07/V-08): Folder 16a artifacts
   (`docs/decisions/README.md` + `_template.md` + lifecycle rules) existed
   **before Folder 1 code started** (PR order in the folder-end report);
   every decision note ≤1,200 words (count recorded); seed notes present
   for E1 shape, K8 deferral, local-profile decision
   (`2026-12-06-local-profile-decision.md`, one name everywhere) and the
   nine rust gate notes (M-08); P11 pin sidecars exist per header class
   under `src-tauri/tests/fixtures/code-tools/pins/`; P12 privacy matrix
   rows present in SECURITY.md.
