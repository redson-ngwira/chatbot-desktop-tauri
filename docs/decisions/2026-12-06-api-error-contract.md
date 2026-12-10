# ApiEvent error contract — E1 single-source taxonomy

Date: 2026-12-06
Status: accepted
Supersedes: the "E1 seed note" framing in PLAN §3.0 (this note is complete)
Superseded by: —
Evidence tier: recorded decision (complete note, not a seed); implementation in F14a, not yet verified

## Context

Errors-observability E1 (Folder 14a seam, before Folder 2) owns the one
typed error contract from Rust wire to screen. PLAN §1 froze its shape;
audit findings X-02/X-03/X-04 require a single taxonomy with `willRetry`
kept off the wire. PLAN §3.0 asked 16a to record this before
implementation starts; this note is that complete record.

## Decision

- `ApiEvent` keeps four variants (`status|chunk|end|error`). Only the
  error variant changes, additively:
  `Error { code, message, phase, status?, retryAfterMs? }` — wire fields
  `{code, phase, status?, retryAfterMs?}`, 2 KiB message cap. Command
  names/shapes (`api_request`, `cancel_request`, `save_file`) unchanged.
- The `code` union is **lowercase and owned solely by errors
  (F14a/E1)**, classified in Rust (`error_classify.rs`) from reqwest
  error kinds, never by parsing strings downstream:
  `connect | timeout | http-status | stream-interrupted | cancelled |
  auth-denied | sandbox | capability-denied | cold-start-html | unknown`,
  with `phase ∈ connect|status|stream`. TS formats user text from
  `code`, never from Rust prose. Local codes are rejected/absent under
  D-LOCAL=B (`2026-12-06-local-profile-decision.md`).
- **`willRetry` is a TS-side verdict only** — computed by the E2 retry
  table in `request.ts`, carried on `TransportError`, never a Rust wire
  field (X-04).
- Bridge `faults.ts` **mirrors this union exactly** and defines no
  second taxonomy; session consumes E1 codes only.

## Alternatives considered

- **Bridge-owned taxonomy** — rejected (X-03): a second code set in
  bridge/session would drift from the Rust classifier and split the
  retry table's inputs. Shipped alternative: errors F14a owns the wire
  union; bridge `faults.ts` is a fixture-checked exact mirror.
- **Uppercase d1 values as wire codes** — rejected (X-02): the d1
  uppercase names are retired as wire values. Shipped alternative: the
  lowercase E1 union above; any display-key mapping in `faults.ts` maps
  each old name to exactly one E1 code, fixture-checked.

## Consequences

- Folder 1 (rust) and Folder 2 (bridge) implement against this shape from the
  start; nobody builds against the message-only baseline, and no other
  folder may add fields to any `ApiEvent` variant.
- Any later change to this shape is a P3 same-PR decision-note change.
- Enforcement reporting consumes the dedicated `sandbox` code, and
  Tauri ACL invoke rejects surface as `capability-denied`, never
  `unknown` — both consequences of the single taxonomy, not new codes.
