# Security

Status: Folder 16b (practices P2/P12), 2026-12-07. **Implemented-unverified
for the reporting route** (see below); the posture statements describe the
landed tree.

## Reporting a vulnerability

**No public reporting route exists yet.** PLAN §2 blocker **B-REPORT** is
still open: no human-supplied private contact/channel has been recorded
(the P2b request was filed in Folder 16a; no answer supplied as of
2026-12-07). This file therefore publishes **no invented address or URL**.
Interim route, honestly local-only: keep the report in a private channel
with the maintainer you already have (no public issue with exploit detail),
and treat "route supplied" as the trigger to publish it here verbatim.
P2 stays **implemented-unverified** until B-REPORT closes — never "done".

## Sandbox ≠ approval (Code mode)

Confinement and permission are separate layers. Agent-run project commands
execute inside the per-OS sandbox where available, but **sandboxing never
implies approval**: tool execution still requires the approval-ticket path
(`src-tauri/src/code/execution/tickets*`, bridge `approval.ts`). A command
running sandboxed is contained, not vouched for; approval UI must never
present sandbox presence as trust.

Per-OS occupancy, as landed (2026-12-07):

| OS | Occupancy | Tier |
|---|---|---|
| Linux | bubblewrap (`bwrap`) runner in `src-tauri/src/code/checks/sandbox/`; probe-gated — the functional probe is a real bwrap run (RP-I2), and checks report `unavailable` when it fails. Path fence + flock/fence landed in `crates/code-core`. | implemented, probe-verified on Linux hosts that ran it |
| macOS | Seatbelt SBPL profile **generation** only (`checks/seatbelt.rs`, pure string logic); reports `unavailable-by-policy` until verified on macOS. **B-MAC** open. | implemented-unverified (generator); runner unavailable-by-policy |
| Windows | No runner. `checks/job_objects.rs` probe scaffolding exists; fence rules (reserved names etc.) are pure logic in `code-core`. Runner decision **RP-I7 still open** (B-WIN) — see `docs/decisions/2026-12-06-windows-runner-decision.md`. Terminal is **not** confined on Windows. | unavailable-by-policy |

Release signing: **B-SIGN open** — Windows/macOS packages currently ship
unsigned (`docs/releases.md`); trust prompts are expected. Unsigned ≠
unverified artifact: `scripts/verify-release-artifact.mjs` records
SHA-256/size per artifact (P15).

## Invariants

- **Cookies in Rust only.** The session cookie jar lives in
  `src-tauri/src/cookies/`; cookies never enter webview JavaScript or logs.
- **Secrets out of fixtures and logs.** Committed fixtures carry synthetic
  placeholders only; the gitleaks lane (`.gitleaks.toml`, Folder 11 V-26,
  re-gated at 14b/E21) must still trip on a planted synthetic-real-shaped
  secret. Coordinates (paths/hosts in diagnostics) are treated as local
  detail — E3 ring and E19 export stay on-device; no telemetry endpoints.
- **Free-tier only.** No paid service/gate is introduced without approval
  (P5 closure: `docs/decisions/2026-12-06-dependency-lane-gate.md`).

## Privacy matrix (P12 — what leaves the device)

| Feature | Leaves device | Retained | Refused by mode |
|---|---|---|---|
| Chat/work account transport (`src/runtime/`, `src-tauri/src/api/`) | Requests to the configured Redchats backend origin (HTTPS or loopback only); session cookie stays in Rust | Cookie jar on disk (0600, scoped); conversation data per account rules | — (account-only under D-LOCAL=B; no local-inference profile exists) |
| Local code search (`crates/code-search`) | Nothing — on-device scan/BM25 over the opened project | Derived index is on-device and deletable; no server/semantic index (rejected, P9 row 6) | Server embeddings refused by design |
| Code checks (project commands) | Nothing by itself; the checked command's own network behaviour is the OS/sandbox's, not the app's | Bounded captured output in run records | Unsandboxed execution refused where the probe fails (reports `unavailable`) |
| Diagnostics | Nothing by default | In-memory ring + explicit local export (errors E3/E19) | Telemetry endpoints rejected (P9 row 13) |
| Uploads/attachments | Only user-initiated sends to the backend origin via the Rust proxy | Per account/storage rules | Browser-only headers stripped; redirects never followed (no cookie leak) |

## Deprecation posture (P4)

Pre-1.0: breaking changes may land in minors, announced in release notes.
Journal/IndexedDB migrations are explicit, never silent. External wire
surfaces negotiate and preserve unknowns; internal diagnostics reject old
formats loudly with a version bump — never mixed.
