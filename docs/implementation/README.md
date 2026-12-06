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

| Order | Folder | Code it governs | Why here |
|---|---|---|---|
| 1 | `rust-platform/` | `crates/code-core`, `code-runtime`, `code-review`, `code-vcs`, `agent-client` (per `16-crate-split-plan-ours`) | The engine. Everything else is a client of these APIs. |
| 2 | `bridge/` | `src/code-next/bridge/` typed wrappers over the Rust APIs frozen by folder 1 | Frontend seam; mirrors Rust public surface exactly. |
| 3 | `state/` + `session/` | `src/code-next/state/`, `features/session/` (storage, checkpoint, loop) | Owns task/session truth; depends on bridge. |
| 4 | `shell/` | `src/code-next/shell/` three-region layout | Chrome mounts finished features; slots only. |
| 5 | `conversation/` | `features/conversation/` timeline, composer, approvals | Center region; consumes session events. |
| 6 | `files/`, `review/`, `search/`, `tasks/`, `verification/` | respective `features/` panes | Inspector features on finished session/bridge. |
| 7 | `artifacts/` | `features/artifacts/` cards over finished panes | Presentation of completed work products. |
| 8 | `errors-observability/`, `keyboard-focus/` | cross-cutting (`src/runtime/`, trace, shortcuts) | Crosses finished surfaces; done against real APIs. |
| 9 | `practices-docs/` | `AGENTS.md`, `SECURITY.md`, `docs/decisions/` | Records what was actually built, last. |

Within `rust-platform/` the order is `code-core → code-runtime → code-review
→ code-vcs → agent-client` (set-three `16`), each its own spec section and
its own completion gate. The host crate `src-tauri/` becomes an adapter:
Tauri commands delegate to crates; no business logic remains host-only
except command registration, cookies, and OS windows.

## How a folder spec is written

`spec.md` per folder contains, in order: Purpose · Source maps (exact paths)
· Code manifest (every file that will exist, responsibility, size budget) ·
Principles (each citing its source map) · Boundaries (frozen contracts,
forbidden dependencies) · Acceptance criteria (checkable list) · Status.
A spec that names files not in the manifest, or criteria that cannot be
checked, is rejected and rewritten before code starts.

## Current status

- `rust-platform/` — spec in progress (first folder).
- All other folders — not started; folders are created when their spec is
  written, in the order above. Empty folder shells from earlier attempts
  were deleted with the discarded work; only committed code at `bd82ead`
  (frontend rewrite + workspace + clippy/audit) remains in the tree.
