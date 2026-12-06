# practices-docs — implementation spec (folder 9, records last)

Status: **spec complete, implementation not started.** Date: 2026-12-06.
Folder order per `docs/implementation/README.md` step 9: **last**, because
it records what was actually built by folders 1–8. A practice doc written
before the behavior exists is a claim without evidence (map15 evidence
tiers); this folder converts shipped behavior into durable guidance.

## Greenfield mandate (binding)

All files are **authored fresh from set-three map15 and this spec**.
Nothing is restored from the discarded agent drafts thrown away on
2026-12-06 (impl README "Current status": empty folder shells and
discarded work were deleted; only committed tree at `bd82ead` remains).
The currently committed 36-line `AGENTS.md` is treated as the old tree:
its *principles* (finish behavior end-to-end, free-tier only, cookies in
Rust only, `chat-ui` website-first sync, implemented≠verified≠planned,
build from committed files) are frozen invariants restated in §Boundaries
and must survive — but the new text is written fresh to the map15
structure, not edited line-by-line from the old file. Same for README
sections: facts are re-derived from shipped folders, not paraphrased.

## Purpose

Close the guidance gaps map15 found in ours — "no commands/layout/subtree
rules/decision rule/security path/deprecation stance. Principles right; a
fresh session must re-derive the rest" (map15 line 76) — with the staged
Now/Later/Never set scaled to ~49k LOC, one developer plus agents, and
free-tier constraints intact. Three deliverables: a grown `AGENTS.md`, a
short `SECURITY.md`, and lite decision notes in `docs/decisions/`.

## Sources (read in full before writing this folder)

- `docs/engineering-deep-map/15-best-practices-large-agent/map.md` —
  primary: practice catalog (15–34), AGENTS comparison (66–78),
  anti-patterns (80–90), **Recommended set Now/Later/Never (92–120)**.
- `docs/second-agent-map/d2-errors-observability-deep/map.md` — the
  error-code/retry Now-item this folder's decision notes must record
  (patterns 1–2, lines 93–94); diagnostics disclosure sentence (95).
- `docs/engineering-deep-map/10-efficiency-memory/map.md` — doc-relevant
  budgets only: retention numbers that must appear in AGENTS/README
  truthfully (62–75), measurement honesty (106–112). This folder states
  budgets; it does not set them (errors-observability owns the numbers).
- `docs/multimodal-masscode-map/01-input-text-only/map.md` UX parts —
  the standing rule that docs must not claim invisible behavior: any
  conversion/degradation the product performs must be documented where
  users/agents will find it (79–83).
- `docs/multimodal-masscode-map/x3-mass-coding-big-companies/map.md`
  measurement honesty (94–105) — docs record people/counts honestly:
  implemented ≠ verified ≠ live-proven, with judge + window named. Every
  "done" claim in these files carries its evidence tier or is removed.
- `docs/delegation-playbook.md` — PR template (78–100) is referenced from
  AGENTS.md, not duplicated (one home per fact).
- Indexes: `docs/engineering-deep-map/README.md:15,44` (map15 headline +
  Now-list summary).

## Current code verified — existing tree (to be replaced folder-by-folder, NOT copied)

Verified by `ls`/read 2026-12-06:

- `AGENTS.md` — **present**, 36 lines, working agreement only (§Finish
  behavior / Respect resources / Follow product / Delivery). No commands,
  no layout map, no check tiers, no evidence-tier definitions, no pointers
  to security/decisions homes, no deprecation stance. (Matches map15's
  audit, which itself counted 36 lines.)
- `SECURITY.md` — **ABSENT** (root `ls` verified). No reporting channel,
  no sandbox≠approval statement for a desktop client.
- `CLAUDE.md` — **ABSENT**. No symlink/fork decision recorded.
- `docs/decisions/` — **ABSENT**. No decision-note home, template, or
  lifecycle rule. Decisions currently live in chat/PR prose only.
- `deny.toml` / cargo-audit lane — **ABSENT**: `.github/workflows/` holds
  only `release.yml` + `windows-preview.yml`; no dependency gate exists.
- `README.md` — present, 308 lines, sectioned (Layout/Run/Bridge/Scope/
  Local Code/Git/Terminal/Browser/Verification). It is the de-facto
  second home for facts also implied by AGENTS.md — duplication risk
  (map15 anti-pattern 8) to be resolved by single-homing, not by merging
  files blindly.
- `clippy.toml` — present (root, thresholds only, deliberately not
  enabling lints). `scripts/check-file-sizes.mjs` — present ratchet, but
  its walk covers `src/code-next/**`, `src-tauri/src/code/**`,
  `crates/*/src/**` only — **not** `src/runtime/**`, `src/host/**`,
  `src-tauri/src/api/**` (the folder-8 homes). The ratchet's own header
  is the convention to extend.
- `docs/code-rewrite-p0.md` — frozen-contract list exists (34 Code
  commands, persistence, invariants). Practices docs point to it; they do
  not re-state the list (one home per fact).

## Complete traced task checklist

| # | Task (fresh authoring) | Source trace | Status today |
|---|---|---|---|
| P1 | Grow `AGENTS.md` 36 → ~120–180 lines, working-agreement core intact as principles: add layout map (Vite host / `src-tauri` bridge / synced `chat-ui` copy / crates), exact check commands + tiers (`npm run build`, `check:sizes`, `cargo test/check/clippy` with tautological-gate warnings), evidence-tier definitions, pointers to SECURITY/decisions/releases homes. Executable anchors over prose-only rules where possible. | map15 Now (98), comparison (76–78, line 98); x3 tiers (94–105) | ABSENT — 36 lines verified |
| P2 | Short `SECURITY.md`: private reporting channel, sandbox≠approval for Code mode, cookies-Rust-only invariant, supported-versions/pre-1.0 posture. **No invented channel**: the human supplies the real contact before merge; until then the file states the interim local-only route honestly rather than publishing a fake address (Codex uses Bugcrowd — we do not copy what we don't operate). | map15 Now (103), catalog (31); d2 privacy (87) | ABSENT — verified |
| P3 | Lite decision notes: `docs/decisions/` with `Status:` headers + mandatory `## Alternatives considered`; trigger = journal format, Tauri commands, cookies, chat-ui sync, Code tool semantics, error-contract shape (E1), keyboard deferrals (K8). Supersede by new note + link, never rewrite history. Five-minute readability target; lifecycle subfolders optional at our scale (do not import DeepSeek's full apparatus). | map15 Now (99), deep dive (48–56); Never-list (116) | ABSENT — no home |
| P4 | Deprecation sentence (in AGENTS.md + SECURITY.md): pre-1.0 — breaking changes may land in minors, announced in release notes; journal/IndexedDB migrations explicit, never silent. External-vs-internal regime declared (Tauri surface = internal contract to our own webview; diagnostics formats = reject-old-loudly). | map15 Now (103), protocol regimes (38–46) | ABSENT |
| P5 | One dependency lane as CI gate: `cargo-deny` or `cargo audit` workflow + `deny.toml`, **only after verifying free-tier/GitHub-plan fit**; "inspect before adding" becomes a decision-note checklist item (P3 template). If the lane can't run free, record the rejection as a decision note instead — never add a paid gate silently. | map15 Now (104), catalog (29) | ABSENT — verified no lane |
| P6 | Extend `check:sizes` walk to `src/runtime/**`, `src/host/**`, `src-tauri/src/api/**` (tooling edit in-scope here as the docs-gate; baselines dated). Until folders 8 land, walk-extension ships with the folder that creates the files — sequence note, don't pre-walk empty dirs. | map15 executable anchors (78); errors spec gap note | ABSENT — walk verified narrower |
| P7 | `CLAUDE.md` decision: symlink → `AGENTS.md` if a tool expects it, never forked content; record as first decision note (P3) either way. | map15 (98) | ABSENT — undecided |
| P8 | Single-home pass: every fact in exactly one of AGENTS/README/decisions/P0; the others link. Word budget for AGENTS.md enforced by eye + stated ceiling; stale command lists are treated as bugs (map15 anti-pattern 8). | map15 (20,89) | ABSENT — duplication risk verified above |
| P9 | Later/Never recorded explicitly (not silently dropped): schema-export+drift gate, capability negotiation, generated doc graphs, artifact-level release verification, per-task cost accounting — each with its trigger (second consumer / ~150k LOC / backend usage available). Never-list copied as *decisions*: no 100%-per-file coverage, no Bazel trains, no telemetry endpoints, no second `chat-ui`. | map15 Later/Never (106–120) | ABSENT |

Out of scope here (owned elsewhere, linked not duplicated): replay-harness
design + prompt pins (verification folder; map15 Now line 100–101);
error codes/retry table themselves (errors-observability folder);
shortcut table (keyboard-focus folder — AGENTS.md states the rule
"help renders from the table", the table lives there).

## File manifest (fresh files)

| File | Responsibility | Budget |
|---|---|---|
| `AGENTS.md` (rewrite) | P1 grown guidance; working-agreement principles restated fresh | 120–180 lines |
| `SECURITY.md` (new) | P2 reporting + invariants + deprecation pointer | short (<80 lines) |
| `CLAUDE.md` (new, symlink or absent per P7) | Pointer only, never content fork | 1 line/symlink |
| `docs/decisions/README.md` (new) | P3 home rules: triggers, Status lifecycle, supersede-don't-rewrite, link conventions | <100 lines |
| `docs/decisions/_template.md` (new) | Note skeleton: Status/Context/Decision/Alternatives considered/Consequences/Evidence tier | <40 lines |
| `docs/decisions/2026-12-06-api-error-contract.md` (new) | Records folder-8 E1 additive `ApiEvent::Error` decision + rejected alternative (message-only / full rename) | <100 lines |
| `docs/decisions/2026-12-06-keyboard-deferrals.md` (new) | Records K8 remap/vim deferral + dead-dispatch removal | <100 lines |
| `.github/workflows/dependency-lane.yml` + `deny.toml` (new, if P5 free-tier check passes) | cargo-deny/audit blocking lane | minimal |
| `scripts/check-file-sizes.mjs` (edit) | P6 walk extension + dated baselines for folder-8 homes | ratchet semantics unchanged |
| `README.md` (edit, single-home pass only) | P8: link AGENTS/decisions; remove duplicated facts; add evidence-tier note | no new claims without tier |

## Boundaries

- **Frozen invariants restated, not renegotiated:** cookies in Rust only;
  `packages/chat-ui` website-first (`../website` then `ui:sync`); GPUI
  `desktop/` out of scope; free-tier only, no billable calls without
  authorization; build from committed files; P0 contract list
  (`docs/code-rewrite-p0.md`) is the single home for frozen names/shapes.
- No fabricated facts: no invented security contact, no claimed
  verification tier without its check named (x3 honesty), no backend
  behavior asserted beyond what folders 1–8 verified.
- Docs-only plus the two named tooling edits (P5 workflow, P6 script).
  No product code, no `chat-ui` edits, no GPUI edits.
- This folder does not retroactively claim folders 1–8 done: it records
  their evidence tiers as reported at their gates.

## Acceptance criteria (checkable; folder end)

1. `AGENTS.md` within 120–180 lines; every command it names exists in
   `package.json`/`Cargo.toml`/scripts (grep-checked); every pointer
   resolves (link check by script or manual list recorded in PR).
2. `SECURITY.md` merged only with a human-supplied real reporting route;
   sandbox≠approval + cookie invariant present; no invented URL/address.
3. Decision template enforces `## Alternatives considered`; the two seed
   notes (E1, K8) exist with Status + evidence tier; supersede rule stated.
4. Single-home audit: grep shows frozen-contract list only in P0 doc;
   shortcut table only in keyboard-focus home; retry table only in
   errors-observability home — AGENTS/README link, never copy.
5. P5: either green free dependency lane in CI, or a decision note
   recording why not. P6: `check:sizes` walks folder-8 homes and passes.
6. `npm run build` unaffected (docs change); combined-tree gate per
   delegation playbook; remaining limitations stated (e.g. unfilled
   security contact = blocker, not footnote).
