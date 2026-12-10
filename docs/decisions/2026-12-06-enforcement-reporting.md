# Enforcement reporting (RP-I1/I2)

Status: accepted — reporting shape landed; per-OS occupancy honestly partial
Date: 2026-12-06; completion evidence 2026-12-07 (Folder 16b)
Superseded by: —
Evidence tier: implemented-unverified on macOS/Windows (unavailable-by-policy);
Linux probe-gated (real bwrap run), implemented on hosts that ran it

## Context

Rust-platform RP-I1 (enforcement inputs/report) and RP-I2 (functional
probes only) require one reporting shape so callers never guess whether a
check actually ran confined. Honesty rule: a probe is a real run, never a
version string or a `which` lookup (x3 evidence ladder).

## Decision

Enforcement is reported per backend (`src-tauri/src/code/checks/mod.rs`):

- **Linux / bwrap:** the probe is a real functional bwrap run. Pass →
  available with reason `bwrap functional probe passed`; fail →
  `unavailable` (`bwrap functional probe did not pass; no checks run`) —
  checks refuse to run unconfined rather than silently downgrade.
- **macOS / Seatbelt:** `unavailable-by-policy` — `Seatbelt unverified
  (B-MAC); unavailable-by-policy`. SBPL profile generation
  (`checks/seatbelt.rs`) is pure logic and does not promote the report.
- **Windows:** `unavailable` until the RP-I7 runner decision lands
  (`2026-12-06-windows-runner-decision.md`); the terminal is never
  described as confined on Windows.

Sandbox presence is never reported as approval: execution still goes
through the approval-ticket path (SECURITY.md, "Sandbox ≠ approval").

## Alternatives considered

- **Probe by binary presence/version** — rejected: presence is not proof
  the confinement mechanism works (userns/namespaces can be disabled).
  Shipped alternative: the real-run probe above.
- **Report macOS available once SBPL text generates** — rejected:
  generation is unverified string logic; promoting it would claim a
  runner that has never executed (B-MAC).
- **Fail open on Linux probe failure** — rejected: an unconfined check
  presented as confined is worse than a refused check.

## Consequences / evidence

- Callers must handle `unavailable`/`unavailable-by-policy` as first-class
  outcomes, not errors to retry away.
- Evidence read 2026-12-07: `checks/mod.rs` backend enum + probe reasons;
  `checks/seatbelt.rs` generator isolation header; `checks/job_objects.rs`
  probe scaffolding mirroring the Seatbelt pattern. Live macOS/Windows
  proof remains BLOCKED B-MAC/B-WIN (PLAN §2).
- Revisit: promote a backend only when its probe executes successfully on
  that OS (ci-matrix.yml probe legs are the named vehicle; non-blocking
  until then).
