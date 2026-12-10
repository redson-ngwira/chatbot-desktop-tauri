# Freeze sign-off — PLAN §1 pins as revised

Date: 2026-12-06
Status: accepted
Supersedes: —
Superseded by: —
Evidence tier: recorded user agreement; implementation not yet verified

## Context

PLAN §2 blocker B0 requires user sign-off on the frozen-contract pins in
PLAN §1 (as amended by §0 reconciliation 3) and the §8 counts before
Folder 1 code starts. The user agreed the finished plan on 2026-12-06
and ruled D-LOCAL=B (see `2026-12-06-local-profile-decision.md`). This
note is that sign-off record (Folder 16a, Phase 0, before Folder 1).

## Decision

The user agrees PLAN §1 pins **as revised**, namely:

- **31 firm pins: 27 firm `code_*` + 4 preview**
  (`code_open_preview`, `code_control_preview`, `code_inspect_preview`,
  `code_close_preview`). The 27 excludes the three former `code_local_*`
  names, removed under D-LOCAL=B.
- **+ P14-conditional `code_worktree_create`** — firm only if the P14
  proposal (`2026-12-06-worktree-creation-contract.md`) is ratified in
  16a before Folder 8; refused ⇒ absent, switch-only is permanent.
  That gate is still open; this sign-off does not ratify it.
- **+ F22 spill pin `code_read_spill`**, as worded in PLAN §1
  (rust RP-U18; bridge `ports/spill.ts` only).
- **+ 5 terminal pins**: `terminal_start`, `terminal_write`,
  `terminal_resize`, `terminal_close`, `terminal_list`.

The §8 counts are likewise agreed: **623 folder-spec tasks**,
**253 enumerated firm files** (253 flat under D-LOCAL=B),
**COND 8** code paths. B0 is cleared on this record: Folder 1 may start
once the rest of Phase 0 (§3.0) completes. The former visual-baseline
leg of B0 stays retired (no Code surface exists to screenshot); it is
replaced by shell width-matrix screenshots at the post-F11 gate.

## Alternatives considered

- **Amend the pins or the §8 counts now** — rejected by the user's
  2026-12-06 agreement to the plan as revised. Any future pin change
  requires its own superseding decision note in the same PR (P3
  change-control), not a silent edit here.
- **Treat the P14-conditional pin as firm at sign-off** — rejected:
  `code_worktree_create` firms up only on P14 ratification, recorded in
  its own note before Folder 8.

## Consequences

- §1 is the binding creation-pin list for fresh code in `src/code-mode/`
  and the Rust host; names/shapes above are honoured verbatim, other
  behaviour is written fresh from folder specs.
- Decision-parameterised pieces remain exactly as §1 words them:
  `code_project_matches` (recorded gate, §0 rec. 3) and the
  P14-conditional pin. No local addition exists under any live option.
- This sign-off is agreement to a plan, not evidence of implementation
  or live behaviour; folders report their own evidence tiers.
