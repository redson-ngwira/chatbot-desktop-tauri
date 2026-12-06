# Backend request — Plan mode shapes and catalog modality/limit fields (P13)

Date: 2026-12-06
Status: proposed
Supersedes: —
Superseded by: —
Evidence tier: proposal filed in Phase 0; backend has **not** agreed — no field below is claimed to exist

## Context

Addressed to the backend team. Two PLAN §2 blockers need backend fields
this client cannot supply itself; this note is their in-plan proposal
task (practices P13, Folder 16a), keeping the blocked halves legitimately
BLOCKED with a named proposal instead of a vague wait.

## Request

**(a) B-PLAN — Plan mode on `POST /api/agent/turn`.** That endpoint
currently rejects client-supplied system prompts, so server-enforced
Plan mode cannot be built client-side. We request the backend carry,
on `POST /api/agent/turn`:

- a backend-owned system-prompt / mode-guidance channel (Plan vs
  Build), so enforcement sits in the prompt the backend composes,
  not in client-supplied text it rejects;
- real Plan tools, `todo_write` and `exit_plan_mode` (names provisional
  — backend to confirm), with server plan artifacts and feedback;
- mid-run instruction refresh on the account path (replacement
  snapshot delivery at round boundaries).

**(b) B-CAT — catalog modality/limit fields** (errors E20). Per model,
in the catalog payload: modalities supported, per-modality limits/caps,
token accounting (usage splits incl. cache-read figures), exact cost
reporting, and whether `Retry-After` is guaranteed on 429/overload.

For each field, the Folder 16b addendum to this note records:
supplied / refused / still absent, with consuming task IDs.

## Alternatives considered

- **Fake the backend half client-side** (client-invented Plan
  enforcement, guessed catalog maxima) — rejected: a client plan card
  may render under the fallback below, but no producer is faked (e.g.
  the todo strip renders nothing without a backend snapshot); invented
  provider maxima are never shipped.
- **Treat the request as already agreed** — rejected: nothing in this
  note asserts backend support. DTOs touching Plan shapes stay gated
  on this proposal until the addendum records an outcome.

## Consequences — client fallbacks meanwhile

- **B-PLAN fallback (client-only, shipped meanwhile):** versioned
  transcript-tail mode guidance, plan as a client artifact with a
  marker protocol, refresh-on-touch within account payload limits.
  Real `todo_write`/`exit_plan_mode`, server artifacts/feedback, and
  server-enforced Plan remain BLOCKED on this request.
- **B-CAT fallback:** tri-state unknown handling — absent field =
  unknown/constrained, rendered `unknown` (never 0, never an estimate,
  errors E7), client transport ceilings as fallback. Exact token
  estimates and modality gating beyond client defaults remain BLOCKED.
- No client folder-end claim may assert backend Plan enforcement,
  usage/cache/cost splits, or a `Retry-After` guarantee until supplied.
