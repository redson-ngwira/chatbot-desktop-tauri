# practices-docs — implementation spec (records last, greenfield)

Status: **spec rewritten greenfield, implementation not started.** Date: 2026-12-06.
Folder order: **last**, because it records what folders built before it
actually shipped. A practice doc written before the behavior exists is a
claim without evidence (map15 evidence tiers); this folder converts shipped
behavior into durable guidance, staged Now/Later/Never at our scale.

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
| P2 | Create short `SECURITY.md` (<80 lines): private reporting channel, sandbox ≠ approval for Code mode, cookies-Rust-only invariant, supported-versions/pre-1.0 posture. **No invented channel**: the human supplies the real contact before merge; until then the file states the interim local-only route honestly rather than publishing a fake address. | map15 Now (103), catalog (31); d2 privacy (87) | CREATE — verified absent |
| P3 | Create lite decision notes: `docs/decisions/` with `Status:` headers + mandatory `## Alternatives considered`; supersede by new note + link, never rewrite history; five-minute readability target; lifecycle subfolders optional at our scale (do not import the full DeepSeek apparatus). **Triggers** (a note is required in the same PR): journal format, Tauri commands, cookies, chat-ui sync, Code tool semantics, error-contract shape (E1), keyboard deferrals (K8), **local-profile inclusion/drop** (research gap a), **any Tauri capability/permission change** (gap c), **fixture secret policy / redaction ruleset versioning** (gap d), macOS SBPL / Windows token choices when rust-platform lands them. | map15 Now (99), deep dive (48–56), Never (116); gaps (a)(c)(d) | CREATE — verified absent |
| P4 | Deprecation sentence (in AGENTS.md + SECURITY.md): pre-1.0 — breaking changes may land in minors, announced in release notes; journal/IndexedDB migrations explicit, never silent. Declare each surface's regime: external (negotiate, preserve unknowns, deprecate) vs internal diagnostics (reject old formats loudly, bump-and-move) — never mixed. | map15 Now (103), protocol regimes (38–46), catalog (33) | CREATE |
| P5 | One dependency lane as CI gate (`cargo-deny` or `cargo audit` workflow + `deny.toml`), **only after verifying free-tier/GitHub-plan fit**; "inspect before adding" becomes a decision-note checklist item (P3 template). The fixture-secret scanner (gap d) is the lane's second justification, free-tier check applying equally. If the lane cannot run free, record the rejection as a decision note instead — never add a paid gate silently. | map15 Now (104), catalog (29); gap (d) scanner lane | CREATE (conditional on free-tier check) |
| P6 | Extend the size-ratchet walk to `src/runtime/**`, `src/host/**`, `src-tauri/src/api/**`, and the new `src/code-next/**` (tooling edit in-scope here as the docs-gate; baselines dated with reasons). Sequence honestly: the walk extension lands with the folder that creates those files (folder 8 homes), not before — never pre-walk empty directories and call it coverage. | map15 executable anchors (78); errors-spec budget note | CREATE (sequenced) |
| P7 | `CLAUDE.md` decision: symlink → `AGENTS.md` if a tool expects it, never forked content; record as the first seed decision note (P3) either way. | map15 Now (98) | CREATE (decision + link or recorded absence) |
| P8 | Single-home pass: every fact lives in exactly one of AGENTS/README/decisions/P0; the others link. Stale command lists are treated as bugs (map15 anti-pattern 8). The PR template lives in the delegation playbook and is linked, not copied. A stated word/line budget for AGENTS.md (P1) is enforced by review at every edit. | map15 (20, 89); playbook (78–100) | CREATE |
| P9 | Record Later/Never **explicitly** (not silently dropped), each with its trigger: schema-export + drift gate (trigger: second consumer of the Tauri commands), capability negotiation (trigger: a real third-party host↔engine boundary), generated module/doc graphs (trigger: hand layout maps rot), artifact-level release verification (trigger: partitioned platform matrix), per-task cost accounting (trigger: backend usage legitimately available). Never-list recorded as decisions: no 100%-per-file coverage, no Bazel trains, no telemetry endpoints, no second `chat-ui`, no wholesale app-server/ACP adoption. | map15 Later/Never (106–120) | CREATE |
| P10 | Record the factory rules agents actually run under: one coordinator, one slice per worktree/PR, combined-tree re-gate before integration, serial merges, **oracle protection** (whoever writes code never rewrites tests/snapshots/waivers), and retained-code accounting (opened → merged → still present at 30 days → reverted, plus review minutes). AGENTS.md carries the one-line rule + link; the playbook remains the full home (one home per fact). | x4 factory (88–102), bottlenecks (74–84); x3 (62, 131, 139); playbook (104–113) | CREATE |

Out of scope here (owned elsewhere, linked not duplicated): replay-harness
design, prompt/tool pins, and fixture sanitization mechanics (verification
folder; map15 Now 100–101 — this folder records only the decision triggers
P3 and the scanner-lane justification P5); error codes/retry table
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
| `docs/decisions/2026-12-06-api-error-contract.md` (create, seed) | Records the folder-8 E1 additive `ApiEvent::Error` decision + rejected alternatives (message-only; full rename) | <100 lines |
| `docs/decisions/2026-12-06-keyboard-deferrals.md` (create, seed) | Records K8 remap/vim deferral + dead-dispatch removal rule | <100 lines |
| `docs/decisions/2026-12-06-local-profile.md` (create, seed — on user decision) | Records the research-gap-(a) outcome: which local profile(s), if any, are supported; loopback-only rule; rejected alternatives with reasons | <100 lines |
| `.github/workflows/dependency-lane.yml` + `deny.toml` (create iff P5 free-tier check passes) | cargo-deny/audit blocking lane; else a P3 rejection note instead | minimal |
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
   pointer resolves (link check recorded in the PR).
2. `SECURITY.md` merges only with a human-supplied real reporting route;
   sandbox≠approval + cookie invariant present; no invented URL/address.
3. Decision template enforces `## Alternatives considered`; seed notes
   (E1 shape, K8 deferral, local-profile outcome) exist with Status +
   evidence tier; supersede rule stated; trigger list includes gaps
   (a)(c)(d) items from P3.
4. Single-home audit: the frozen-contract list appears only in the P0 doc;
   the shortcut table only in its keyboard-focus home; the retry table
   only in errors-observability — AGENTS/README link, never copy (grep).
5. P5: either a green free dependency lane in CI, or a decision note
   recording why not. P6: the ratchet walks folder-8 homes and passes.
6. Factory rules (P10) present as one-line rule + link; PR template not
   duplicated anywhere in AGENTS.md/README.
7. Build unaffected (docs change); combined-tree gate per delegation
   playbook; remaining limitations stated (e.g. an unfilled security
   contact is a blocker, not a footnote).
