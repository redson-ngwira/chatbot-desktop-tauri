# Implementation — one folder at a time, from the specs

Status: **governing execution method.** Date: 2026-12-06.
This folder structure replaces ad-hoc slicing. Every unit of implementation
work belongs to exactly one subfolder here. No subfolder spec, no code.

## Why this exists (the failure it prevents)

The previous frontend rewrite copied the old tree's behavior slice-by-slice
with many agents writing fragments in parallel. Result: a port of the old
UI, not a system built from the researched specifications, with integration
debt discovered at the end. This structure is the corrective:

1. **Spec before code.** Each subfolder's `spec.md` is written first, from
   the research corpus (`docs/reference-agent-map/`, `docs/second-agent-map/`,
   `docs/engineering-deep-map/`, `docs/multimodal-masscode-map/`, indexes in
   each). The spec lists source maps, principles, the complete file manifest,
   boundaries, and checkable acceptance criteria.
2. **Complete folder, or nothing.** Work on a folder finishes *all* its files,
   wired to already-finished folders only. No placeholders, no TODO stubs
   presented as progress, no "part done" claims. A folder is either complete
   against its spec or not started.
3. **No behavior copying.** Old code may be read only for *frozen contracts*
   (command names, storage keys, journal format, error strings pinned by
   tests — `docs/code-rewrite-p0.md`). Behavior is derived from the spec's
   principles and acceptance criteria, never by porting old files.
4. **One writer per folder.** The coordinator writes, or assigns exactly one
   agent to exactly one folder. Agents read the folder spec **and** its cited
   source maps in full before writing anything. Two writers never share a folder.
5. **Evidence at folder end, not per edit.** When later re-enabled: build,
   tests, ratchet, and visual check per the spec's acceptance list. Until
   then, folders are marked `implemented-unverified` — never "done".
6. **Definition of done (per folder):** every file in the manifest exists with
   its stated responsibility; every acceptance criterion is checked; sizes are
   within budget or baselined with a dated reason; dependencies on unfinished
   folders are absent (stubs for unfinished folders are forbidden — sequence
   the folders instead, see below).

## Folder order (dependencies first — Rust ground up, frontend last)

Binding execution order is PLAN §3 (`docs/implementation/PLAN.md`); this table
is navigation only. Binding frontend root is `src/code-mode/` everywhere.

| Order | Folder | Code it governs | Why here |
|---|---|---|---|
| 0 | Phase 0 + `practices-docs/` 16a seam | `docs/decisions/` home/template, freeze pack, replay-oracle definition | Governance before any code folder |
| 1 | `rust-platform/` | fresh `crates/code-core`, `code-review`, `code-vcs`, `code-search`; `src-tauri/src/code|terminal|preview/**` host seam | The engine. Everything else is a client of these APIs. |
| 1a | `errors-observability/` 14a seam | `src/runtime/request.ts` gate, `src-tauri/src/api/error_classify.rs`, E1 taxonomy | Bridge/session consume coded errors from day one |
| 2 | `bridge/` | `src/code-mode/bridge/` typed wrappers over the Rust APIs frozen by folder 1 | Frontend seam; mirrors Rust public surface exactly |
| 3a | `state/` seam | `src/code-mode/store/**` | Layout/selection/readiness state bridge depends on |
| 3b | `keyboard-focus/` 15a seam | binding table, surface stack, focus rule | Shell/conversation consume it |
| 4 | `session/` (+4a) | `src/code-mode/session/**` storage, context projection, model loop | Owns task/session truth; depends on bridge/state |
| 5 | `shell/` | `src/code-mode/shell/**` three-region layout | Seam folder: frame + slots only, mounts finished features |
| 6 | `conversation/` (+6-pre files provider, 6a multimodal seam) | timeline, composer, approvals | Center region; consumes session events |
| 6b | `keyboard-focus/` 15b completion | approval/composer keys against real surfaces | Needs real DecisionCard/composer |
| 7 | `files/`, `review/`, `search/`, `tasks/`, `verification/` | respective `src/code-mode/**` panes | Inspector features on finished session/bridge |
| 7b | `errors-observability/` 14b presentation | banner renderer, activity line, transport strip | Presentation states against real surfaces |
| 8 | `artifacts/` | typed artifact cards over finished panes | Presentation of completed work products |
| 9 | `multimodal/` 13b completion | ModalityGate presentation, intake tray, token estimates | Seam types landed at 6a; completion here |
| 10 | `extensions/` (F17) | skills, MCP, internal hooks, ACP | Consumes finished loop/tool cards |
| 11 | `delegation/` (F18) | run registry, subagents, Mission Control, worktree factory | Needs scheduler + journal + worktrees |
| 12 | `parallel-editing/` (F19) | parallel reads, CAS writes, bundle preflight-all | Needs journal lock + review |
| 13 | `actuation/` (F20) | browser T2, screenshots, agent PTY | Needs preview/terminal/evidence finished |
| 14 | `hardening/` + frontend completion (F21) | fuzzing, OS probes, remaining frontend legs | Needs almost everything above |
| 15 | `media-and-search/` (F22) | spill, client resize, local index/BM25, regex/AST search | Needs catalog + search core |
| 16 | `practices-docs/` 16b completion | `AGENTS.md`, `SECURITY.md`, `docs/decisions/` completion | Records what was actually built, last |

Within `rust-platform/` the order is `code-core → code-review → code-vcs`
(per set-three `16` gates; `code-runtime`/`agent-client` rejected as crates
and redesigned as pure cores in `code-core`, PLAN §0 rec. 1), each its own
spec section and its own completion gate. The host crate `src-tauri/`
becomes an adapter: Tauri commands delegate to crates; no business logic
remains host-only except command registration, cookies, and OS windows.
No code is written for any folder until the user agrees the finished plan
(PLAN §9 undefer closure + verifier audit); folder order is never improvised.

## How a folder spec is written

`spec.md` per folder contains, in order: Purpose · Source maps (exact paths)
· Code manifest (every file that will exist, responsibility, size budget) ·
Principles (each citing its source map) · Boundaries (frozen contracts,
forbidden dependencies) · Acceptance criteria (checkable list) · Status.
A spec that names files not in the manifest, or criteria that cannot be
checked, is rejected and rewritten before code starts.

## Current status

- All 16 original folder specs exist, plus PLAN folders F17–F22
  (`extensions/`, `delegation/`, `parallel-editing/`, `actuation/`,
  `hardening/`, `media-and-search/`) specified inside PLAN §3.17–§3.21 and
  the owning folder specs — formerly deferred items are sequenced there
  (PLAN §9 undefer closure), with a verifier audit finishing the details.
- **Implementation not started.** All Code-mode code was deleted on user
  order (greenfield); no `src/code-mode/`, `src-tauri/src/code/`, or
  `crates/code-*` exists in the tree. No code is written until the user
  agrees the finished plan. The GPUI client in `../desktop/` is out of
  scope and untouched.
