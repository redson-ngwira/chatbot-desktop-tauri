# Working agreement

Redchats is a general-purpose assistant. This repository is the Tauri desktop client. The existing
GPUI client in `../desktop/` is out of scope: do not edit, delete or move it from work here.

## Finish the requested behavior

- Carry an authorized feature through the Vite host, the shared `chat-ui` snapshot and the Rust
  `src-tauri` bridge. Review cookies, streaming, cancellation, uploads, retries and failures.
- Treat `packages/chat-ui/` as a copy of `../website/packages/chat-ui`. Edit shared UI in the website
  repository, then re-copy the directory here. Do not create two diverging versions.
- Report partial implementation accurately. A static build or type check is not proof of live model
  behavior, Work execution, or OAuth.
- Track unresolved dependencies in the repository. Distinguish implemented, verified and planned.
- Fix known in-scope regressions before publishing the change. Build from committed files.

## Respect the user's resources

- Use free-tier-compatible deployment by default. No paid plans, APIs or services without approval.
- Preserve provider keys and runtime configuration. Keep secrets out of output and commits.
- Reuse existing crates and packages. Inspect a dependency before adding another.
- Batch related edits and independent reads. Use focused checks after an implementation batch.
- Do not ask the user to reconfirm authorized work. Ask only for information genuinely needed.
- Do not run billable model requests without explicit authorization.

## Follow the agreed product

- Follow the current user-approved direction across Chat, Work, and Code.
- Keep session cookies in Rust. Never expose them to the webview JavaScript or logs.
- Preserve account data, saved conversations and credentials during cleanup.

## Delivery

- Commit only requested changes and necessary dependencies.
- Follow existing push authorization. Distinguish committed, pushed, deployed and verified.
- End with the concrete result, verification performed and material remaining limitations.

---

# Practices (Folder 16b completion, appended 2026-12-07)

> **Preservation note:** everything above this line is the pre-existing user
> working agreement and is preserved verbatim. The practices spec P1 asked
> for a wholesale fresh `AGENTS.md` (120–180 lines); that conflicts with
> preservation — the working agreement wins, so this guidance is appended
> below it instead. Total length stays in the P1 range.

## Layout map (landed tree, 2026-12-07)

- `src/` — Vite host. `src/host/` (app shell, menus, edit actions),
  `src/runtime/` (typed API/events/retry/transport-error client over Tauri
  IPC), `src/app/`, `src/main.tsx`. `src/code-mode/` — Code workspace UI:
  `bridge/` (ports + shapes mirroring Rust commands), `conversation/`,
  `files/`, `review/`, `search/`, `session/`, `shell/`, `verification/`,
  `artifacts/`, `multimodal/`, `tasks/`, `store/`.
- `packages/chat-ui/` — **copy** of `../website/packages/chat-ui`. Edit in the
  website repo, then `npm run ui:sync`. Never fork here (see above).
- `src-tauri/src/` — Rust bridge: `api/` (commands, events, headers, proxy,
  state, error classification), `agent/home_layout.rs` (`~/.redchats/` +
  `<root>/.redchats/` folder tree; spec `docs/implementation/redchats-home-layout.md`), `cookies/` (session jar, Rust-only),
  `code/` (checks, execution, actuation, protocol, git, ports' host side),
  `terminal/`, `preview/`, `browser.rs`, `clipboard.rs`, `folders.rs`,
  `lib.rs` (command registration behind the `"main"`-webview gate).
- `crates/` — workspace members in root `Cargo.toml`: `code-core` (pure
  policy/paths/dto), `code-review` (journal/digest/proposal),
  `code-search` (scan/filter/bm25/ast), `code-vcs` (git/github/worktrees).
  Rejected forms (no crate): `code-runtime`, `agent-client`, `code-checks`
  — see `docs/decisions/2026-12-06-runtime-agent-client-rejections.md` and
  `2026-12-06-code-checks-gate.md`.
- Frozen command/shape names live only in `docs/code-rewrite-p0.md` (P0) —
  link there, never restate the list here. Shortcut table home:
  keyboard-focus spec. Retry/error table home: errors-observability spec.

## Check tiers (exact commands; a build is not live proof)

Run the smallest tier that covers the change, then the combined-tree gate:

1. TypeScript: `npx tsc --noEmit` (also inside `npm run build`).
2. Vite build: `npm run build`.
3. Node suites beside modules: `node --test` on the touched
   `*.test.ts` files under `src/code-mode/` (ambient types in
   `src/code-mode/bridge/node-test.d.ts`).
4. Size ratchet: `npm run check:sizes` (`scripts/check-file-sizes.mjs`;
   budgets pure `.ts` ≤300, `.tsx` ≤300/warn >250, hook ≤300, CSS ≤400,
   Rust ≤450 — `docs/file-size-guidelines/map.md`). Baselined files are
   shrink-only; never raise a baseline without a dated reason.
5. Rust workspace: `cargo test --workspace` and
   `cargo clippy --workspace` (workspace lints in root `Cargo.toml`).
6. chat-ui drift: `npm run ui:sync` then confirm no unexpected diff
   (PLAN G-26 drift guard, F16-T2).
7. Dependency lane: `cargo deny check` (`.github/workflows/dependency-lane.yml`,
   `deny.toml`; P5 closure note
   `docs/decisions/2026-12-06-dependency-lane-gate.md`, addendum 2026-12-07)
   plus the inspect-before-adding checklist in `docs/decisions/_template.md`.

## Evidence definitions (per-OS honesty)

- **planned** — specified, not built. **implemented-unverified** — code
  landed and its named local checks passed, but not exercised live.
  **verified (per OS)** — the named probe/suite actually executed on that
  OS; columns are Linux / macOS / Windows and a column is green only where
  execution happened. Builds, type checks and screenshots alone never
  promote a claim. Sandbox occupancy and blockers (B-MAC/B-WIN/B-SIGN) are
  recorded in `SECURITY.md`; decision history in `docs/decisions/`.

## One home per fact (P8)

AGENTS.md (guidance/commands), README.md (product/run description),
`docs/code-rewrite-p0.md` (frozen contracts), specs under
`docs/implementation/` (per-folder design), `docs/decisions/` (choice
history), `SECURITY.md` (security posture). Link; do not copy. Stale
command lists are bugs — fix the home, then the link.

## Factory + change control (P10/P3, one-line rules)

One coordinator, one slice per worktree/PR, combined-tree re-gate before
serial merge, oracle protection (code authors do not rewrite tests), per-task
ledger fields in the PR template — full rules in `docs/delegation-playbook.md`
(the PR template lives there; never copy it here). Any PR changing contracts
listed in `docs/decisions/README.md` must file/update its decision note in
the same PR.
