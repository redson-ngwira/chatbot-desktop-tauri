# Delegation playbook — how we will actually implement (agents, worktrees, PRs, merging)

Status: **plan, approved direction, no implementation started.** Date: 2026-12-06.
Evidence base: set four `x1` (Bun port), `x3` (big-company practice), `x4` (PR-factory mechanics),
`x5` (rewrite playbook for this repo); set three `16` (crate-split decision); set one `08`/`11`
(background work, subagents). 66 research maps under `docs/reference-agent-map/`,
`docs/second-agent-map/`, `docs/engineering-deep-map/`, `docs/multimodal-masscode-map/`.

## Short answer

Yes, this was researched. The pattern that works at scale is **not** "many agents edit one tree".
It is: **one coordinator decomposes work → one agent per slice → one git worktree + one branch
per slice → one PR per slice → automated gates → human/coordinator review → serial merge →
integration verification on the combined tree.** Bun peaked at 64 agent instances across only
**4 worktrees** (`x1`): parallelism is bounded by integration and review capacity, not by how
many agents you can spawn. Google deliberately throttled generation because review became the
bottleneck (`x3`). Cursor's parallel agents are compare-only best-of-N with no auto-merge (`x4`).

This playbook adapts that factory to a solo developer + agents in *this* harness, for the
complete Code-mode rewrite (`x5`): strangler-fig behind frozen seams, not a big-bang branch.

## Roles

| Role | Who | May do | May never do |
|---|---|---|---|
| Coordinator | Main agent (this session) | Decompose, freeze contracts, assign slices, review every diff, run gates, merge, integrate, report honestly | Merge own unreviewed work silently; change frozen contracts without a recorded decision |
| Worker agents | Subagents (`general`/`explore`, one slice each) | Research one component; implement one slice in its own worktree; write its own tests/fixtures | Touch files outside its slice; edit `packages/chat-ui/**`; change Tauri command names, IndexedDB keys, journal format |
| Verifier | Coordinator + CI (separate pass from author) | `npm run build`, `cargo test`, `cargo check`, replay fixtures, debug Tauri build, visual check where possible | Call a build "verified behavior" (repo standard) |
| Approver | Human (you) | Approve P0 contract freeze, phase gates, merges to `master`, any billable/live-model exercise | — (nothing merges to `master` without this unless you pre-authorize a phase) |

Separation matters: the agent that writes a slice is never the only checker of it
(Anthropic/Microsoft patterns, `x3`; our own maps were written this way — coordinator verified
all 66 files before indexing).

## Task decomposition rules (before any agent starts)

1. **Freeze the contract first (P0).** 34 Code-related commands (30 `code_*` in
   `src-tauri/src/code/` + 4 `preview::*`), IndexedDB `redchats-desktop-code`/`histories `
   scoped `redchats:code-tasks:v1:…`, journal `VERSION=1` + `scope_digest`. Frozen = no renames,
   no shape changes, no data migration during the rewrite (`x5`).
2. **Slice by ownership, not by layer.** One slice = one pane/feature + its hook + its tests,
   with an explicit allowed-paths list. Two write-agents never own the same file.
   Composition root (`src-tauri/src/lib.rs`, `CodeWorkspace.tsx` shell slot), the store, and
   `taskStorage.ts` are coordinator-only files.
3. **Interface before implementation.** If two slices share a seam (e.g. new `shell/` layout
   + `features/conversation/`), the coordinator lands the typed seam (props/store shape) first,
   in its own tiny PR, then agents build against it in parallel.
4. **Characterisation before rewrite.** For each slice, hand-authored golden fixtures
   (`workspace.expected/`-style, never auto-rewritten — set-two `d3`) capture *current* behavior
   before the rewrite of that slice begins. No fixture, no worker agent.
5. **Size cap.** A slice whose PR exceeds ~600 changed lines (excluding fixtures/generated) is
   split again before assignment. Bun squashed 6,755 commits into 1 PR — we do the opposite:
   many small PRs, each independently revertible.

## Execution loop per slice

```
0. Coordinator writes slice brief (goal, allowed paths, forbidden paths, acceptance checks)
1. git worktree add ../wt-<slice> -b slice/<name>   (one worktree per write-agent)
2. Worker agent implements in that worktree only; commits in small steps
3. Worker runs local gates: npm run build / cargo test --manifest-path src-tauri/Cargo.toml
4. Worker opens PR (template below) — draft until gates pass
5. Coordinator reviews the DIFF (not the agent's summary): correctness, contract drift,
   path scoping, secrets, tests added, fixture oracle untouched
6. CI (GitHub Actions: build + cargo test + release workflow unaffected) must pass
7. Combined-tree check: merge PR branch into integration branch `rewrite/integration`,
   re-run all gates on the COMBINED tree (merge-queue lesson, x4: per-PR green ≠ merged green)
8. Human/coordinator merges integration → master serially (one slice at a time);
   tag/rollback point per phase. PR merge = squash with slice id, or merge commit?
   → squash, keeping main history readable; branch commits remain in PR.
9. Cleanup: delete worktree + branch, update phase checklist, record decision note
```

Concurrency cap: **max 3–4 write-agents in flight**, all on disjoint files (Bun's 4-worktree
peak is the evidence; review is the bottleneck — `x1`/`x3`). Read/explore agents may run in
parallel freely; they never write product code.

## PR template (every implementation PR)

```markdown
## Slice
- Phase / slice id:
- Coordinator brief: (link + allowed paths)

## Contract check
- [ ] No Tauri command renamed/reshaped (or ADR recorded)
- [ ] No IndexedDB key/schema change (or migration + rollback recorded)
- [ ] No journal format change (or future-version plan recorded)
- [ ] packages/chat-ui untouched (website-first rule)

## Verification (actually performed — paste commands + results)
- [ ] npm run build
- [ ] cargo test --manifest-path src-tauri/Cargo.toml
- [ ] cargo check --manifest-path src-tauri/Cargo.toml
- [ ] Replay fixtures: <names> pass, oracle NOT regenerated
- [ ] Visual/manual check: <what was seen, or explicitly "not visually verified">

## Remaining limitations
- <honest list; "implemented" ≠ "verified" ≠ "live-verified">
```

## Merging rules

- **Serial merges, one slice at a time**, into `rewrite/integration`; integration → `master`
  only at phase gates (P1 shell working, P2 conversation+artifacts working, …), per `x5`.
  No long-lived rewrite branch: branches live days, not months (Bun's branch lived 11 days to
  merge then ~3 months to stable — the long tail was stabilisation, not writing, `x1`).
- **Rebase daily** during a slice's life; conflicts resolved by the slice's worker in its
  worktree, never by the coordinator editing worker code in the integrating tree.
- **Combined-tree CI is the merge gate** (GitHub merge-queue pattern, `x4`): gates re-run on
  `integration + this PR`. A red combined tree blocks the merge even if the PR alone was green.
- **Revert = rollback.** Every phase merge is a single squash commit; reverting it restores
  the previous phase exactly because contracts/data formats never changed underneath.
- **No force-push, no direct pushes to `master`** for implementation slices. Docs/research
  commits follow existing repo practice.

## Phase plan with delegation (from `x5` + set-three `16`)

| Phase | Content | Delegation |
|---|---|---|
| P0 | Baseline screenshots, contract freeze list, characterisation fixtures | Coordinator + 1 explore agent (inventory); human approves freeze |
| P1 | New three-region shell + design tokens behind flag | Coordinator lands seam; 2–3 workers (shell, tokens, toolbar) disjoint paths |
| P2 | Conversation grouped steps + first artifact (diff bundle) | Workers per component; journal untouched |
| P3 | Files/quick-open/editor tabs | Workers per pane; `code-search` changes only in `crates/code-search` slice |
| P4 | Terminal/browser/checks as inspector evidence | Workers per pane; hidden-terminal lifecycle fixed here (`09` set1) |
| P5 | Task list + pending-decision inbox | Workers; parallel agents explicitly **not** in this phase |
| P6 | Crate extraction (`code-core` → `code-review` → `code-vcs`), trigger-gated | One worker per crate move, mechanical moves + tests, command surface unchanged |
| P7 | Delete old shell, dead `TaskPanel.tsx`, stale CSS; docs update | Coordinator; deletion PRs reviewed line-by-line |

Known blockers carried into the phases (not agent-fixable): real Plan mode/artifact feedback
may need a backend change — `POST /api/agent/turn` rejects client-supplied system prompts
(`docs/code-agent-redesign.md:119`, set-one `12`); macOS/Windows isolation (set-three `03`);
Google sign-in for desktop remains unverified (README).

## Failure handling in the factory itself

- **Agent quota exhausted** (hit repeatedly in sets 1–4): coordinator batches smaller, resumes
  sessions, or does the slice directly — and says which happened. Never silently downgrade
  verification because an agent died.
- **Agent writes wrong slice/files:** PR is closed unmerged; worktree deleted; brief rewritten.
  Coordinator never salvages by editing the worker's branch in place.
- **Combined tree red:** stop the line. Fix lands as its own slice PR; no "quick fix" commits
  on the integration branch.
- **Cost:** no billable model calls without explicit authorization (repo working agreement).
  Fixture/replay verification is keyless by design (set-two `d3`); live-model checks are
  scheduled human gates, not worker-agent steps.

## Boundaries (unchanged throughout)

- `packages/chat-ui/**` in this repo is a snapshot: shared-UI needs go to
  `../website/packages/chat-ui` first, then `npm run ui:sync` (its own slice PR).
- GPUI `desktop/` untouched. Session cookies stay in Rust. Free-tier deployment only.
- A green build is never reported as live-verified behavior.

## Decision needed from you before P0 starts

1. Approve the contract freeze list (§P0) as-is, or add/remove commands?
2. Integration branch name/flow: `rewrite/integration` → `master` at phase gates (recommended),
   or merge each slice straight to `master`?
3. Max concurrent write-agents: 3 (recommended) or 4?
