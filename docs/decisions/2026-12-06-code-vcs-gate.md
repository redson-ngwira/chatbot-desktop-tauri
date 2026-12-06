# Code-vcs gate decision (RP-D)

Status: CREATE (crate half) — accepted 2026-12-06 (F1 wave 2, verified standalone + in-repo).
Supersedes: none. Superseded by: none.

## Decision

Create `crates/code-vcs` as the pure git/PR/worktree parsing and argv-planning
crate per rust spec WS-D. No network in crate; host owns process execution
(`CommandSpec` program+args only, never shell), current-worktree marking,
common-dir verification, and command registration.

## Gate verdicts (crate half)

- **RP-D1 (≤100-line rule): pass** — all crate functions <100 lines (clippy
  `too_many_lines` clean incl. tests, coordinator-verified in-repo). Host
  summary assembly keeps ≤100-line helpers (host wave duty).
- **RP-D2 (gate record): filed by this note** — C5-style timing remains
  unverified (RP-A5 measurement table owned by coordinator); no
  compile-benefit claim.
- **RP-D3: pass** — pure parsers first, generic `GitRunner` second;
  headless, no repo/Tauri/network needed by tests (scripted FakeRunner).
- **RP-D4: crate-side pass** — contracts for all six pinned names
  (`code_git_status`, `code_git_action`, `code_pull_request_context`,
  `code_open_pull_request`, `code_worktrees`, `code_switch_worktree`);
  host adapters/registrations are the host wave.
- **RP-D5: n/a** — crate built gate-in this wave, subject to this record.
- **RP-D6: standalone + in-repo pass** — `cargo test -p redchats-code-vcs`
  green after coordinator workspace integration.

## RP-D7 / P14 status (explicit)

Crate-side only: `WorktreeCreateRequest{root,name,branch,baseRef}` →
`WorktreeCreateResult{path,branch}`, `plan_create` argv planning with
fences (dirty → cap → existing branch/path). **No host registration, no UI,
no setup execution.** The P14 ratify/refuse gate
(`2026-12-06-worktree-creation-contract.md`, still *proposed*) decides:
ratified ⇒ host registers `code_worktree_create` before F8 (bridge B-U5
leg A); refused ⇒ delete these types and switch-only is permanent.
Per-repo cap is a host-config parameter (no number invented in crate).

## Alternatives considered

- **Shell-string git invocation** — rejected: argv arrays only (injection
  safety, RP-H argv discipline).
- **`git` crate / network PR API in-crate** — rejected: parsing + URL
  building from given data; no polling, no `gh`, no tokens in crate.

## Flags

- `github.rs` 254 lines > §5.4 ≤200 guide (≤300 budget met, includes unit
  test). Host summary merge (numstat by path) is host-wave work.
- Create candidate placement is host-owned (absolute, ending in `name`,
  outside root; parent fenced via code-core `resolve` host-side).
