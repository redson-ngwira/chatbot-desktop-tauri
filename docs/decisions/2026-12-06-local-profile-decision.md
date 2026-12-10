# D-LOCAL decision — drop the local profile (B)

Date: 2026-12-06
Status: accepted
Supersedes: research-gaps (a) recommendation as a proposal (see below)
Superseded by: —
Evidence tier: recorded user ruling; local tasks rejected/absent, nothing implemented

## Context

Research gap (a) (`docs/implementation/research-gaps.md` §a) compared
Ollama native, llama.cpp-server, and LM Studio transports and
*recommended* including one opt-in Ollama-native loopback profile.
PLAN §2 carried that question as decision D-LOCAL with options A/B/C.
The user ruled on 2026-12-06: **"drop it"** — backend provides
inference, account transport only. This note is the sole recording
owner (PLAN F0-T2); rust RP-E7 and PLAN §2/§3 lines are pointers here.

## Decision

**B — Drop the local profile entirely.** Ship account-only: the backend
provides inference over account transport (`src/runtime` + existing
`src-tauri/src/api/` proxy). No local/Ollama profile is built, fresh or
otherwise, and no former local code is assumed or reused.

## Alternatives considered

- **A — Fresh Ollama-native profile, loopback-only** (`127.0.0.1:11434`,
  `/api/chat` NDJSON with adapter accumulation, capability via
  `/api/show`, no model pull/create/delete in v1). Rejected: the user
  ruled to drop local scope; PLAN §2 prices A at ~8 conditional paths
  plus an ongoing local-model surface, and research-gaps (a) itself
  records "drop local entirely" as the legitimate smallest-surface
  option when v1 scope must shrink — no transport matrix at all.
  llama.cpp-server, LM Studio, and embedded inference were already
  rejected for v1 in §a/PLAN §2 and stay rejected.
- **C — Defer with seam** (account-only now, conditional paths kept
  enumerated but uncreated, revisited when a driver exists). Rejected:
  PLAN §2 records the drift risk — a seam with no driver rots, and
  under C folder "complete" would have meant *recorded absence* of the
  paths, the sole exception to the one-folder-complete rule. The
  2026-12-06 ruling removes that ambiguity: there is no temporary-C
  fallback and no conditional local manifest to keep in sync.

## Consequences

- No `crates/local-model/`, no `code_local_*` pins (the three former
  pins are removed from PLAN §1 by this recorded decision — 27 firm
  `code_*` + 4 preview = 31), no local transport/catalog/opening paths.
- Local-spec tasks are rejected/absent, not gated: session LP tasks,
  rust RP-E8/E9 (RP-E7 records final B), bridge B-C11 and its
  `ports/localRuntime.ts`, and the E1 local error codes
  (`local-unreachable`, `local-model-missing`,
  `local-capability-unsupported`) never enter the tree ad hoc.
- Firm file count stays **253 flat** under B (PLAN §6/§8); the COND 8
  paths that remain are the non-local gates (`code-checks`, Windows
  ACL), unaffected by this decision.
- Session has exactly one transport; the sole live profile is the
  account profile. Cost accepted, per PLAN §2: users without an
  account/backend cannot use Code mode at all.
