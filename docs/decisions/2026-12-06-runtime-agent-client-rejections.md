# Runtime / agent-client crate rejections (RP-E3/E4/E5)

Status: accepted (rejections recorded; alternatives implemented in-tree)
Date: 2026-12-06; completion evidence 2026-12-07 (Folder 16b)
Supersedes: —
Superseded by: —
Evidence tier: implemented — verified against the landed tree 2026-12-07

## Context

Map 16 proposed a crate chain `code-core → code-runtime → code-review →
code-vcs → agent-client`. Rust-platform RP-E3/E4/E5 require the rejected
forms to be recorded with rationale and the shipped alternative named;
folder 16b files the completion note (the 16a seam did not include it).

## Decision

- **`crates/code-runtime` [REJECTED].** As one crate (tickets + dispatch +
  checks) it would publish the `tools ↔ execution ↔ state` cycle instead
  of breaking it, and has no second consumer (gate C2). Shipped
  alternative: pure policy/preset types in `crates/code-core` (RP-B4);
  dispatch/tickets as fresh host modules under `src-tauri/src/code/execution/`.
- **`crates/agent-client` [REJECTED].** The account half is the TypeScript
  client over `src/runtime/**` + `src-tauri/src/api/**`; a Rust crate today
  duplicates it with no second consumer (C2). The local-model half is
  rejected/absent under **D-LOCAL=B** (backend inference, account-only —
  `2026-12-06-local-profile-decision.md`).
- **Protocol/app-server/publishing crates [REJECTED]** (RP-E5): one
  in-process Tauri channel behind the `"main"`-webview gate; no JSON-RPC
  app-server, no wholesale ACP adoption (P9 row 8).

## Alternatives considered

- **Create `code-runtime` now** — rejected: cements the cycle as public
  API and fails C2; host modules keep the seam movable.
- **Sink a Rust `agent-client` beside the TS client** — rejected:
  duplicated transport, cookie and retry logic in two languages for one
  consumer; revisit only for a non-Tauri host.
- **Adopt an external app-server/ACP wholesale** — rejected (P9 row 8):
  borrowed machinery expands the trust surface to a third-party boundary
  that does not exist in this single-client app.

## Consequences / evidence

- Workspace members (root `Cargo.toml`, read 2026-12-07): `src-tauri`,
  `crates/code-core`, `crates/code-review`, `crates/code-search`,
  `crates/code-vcs`. No `code-runtime`, `agent-client`, or protocol crate
  exists on disk.
- Revisit `code-runtime` only with a `Tool` trait seam **and** a real
  second consumer (C2); revisit `agent-client` only for a non-Tauri host
  with its own inventory. Either requires a superseding note.
