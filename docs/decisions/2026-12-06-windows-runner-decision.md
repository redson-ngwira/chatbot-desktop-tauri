# Windows runner decision (RP-I7 / B-WIN) — OPEN, no verdict fabricated

Status: proposed (decision task open; current end state below is policy, not a verdict of record)
Date: 2026-12-06; completion record 2026-12-07 (Folder 16b)
Supersedes: —
Superseded by: —
Evidence tier: decision-unverified — **RP-I7 is still open**

## Context

RP-I7 is a BLOCKED (B-WIN) decision task: choose the Windows confinement
runner before any Windows catalog exists. Folder 16b records the options
and the current end state; it does **not** invent a verdict the user/
product has not taken. PLAN §2 B-WIN stays open.

## Options (as specified in rust-platform RP-I7/RP-I8)

1. **Restricted token + ACLs, advertised `partial`** (+ Job Objects for
   process limits): Everyone-caveat and NTFS hard-link aliasing must be
   stated, not hidden. Exit-127 + `windows-acl-run:` stderr contract if
   chosen. Job Objects probe scaffolding already exists
   (`src-tauri/src/code/checks/job_objects.rs`).
2. **MXC (Microsoft Execution Control class), probe-and-upgrade only**:
   transitional builds must not lie about confinement tier.
3. **Elevated helper** — **rejected for the unsigned distribution**:
   elevation prompts + unsigned helper is a trust-surface regression
   while B-SIGN is open.

RP-I8 constraint inside the note, whichever option wins: the prefix-rule
catalog stays path-pinned; Windows `PATHEXT` shims (`.bat`/`.cmd`
cwd-shadowing) are designed before any Windows catalog is written. No
first-token allowlists.

## Decision

**None taken.** No option is chosen here, and `checks/windows_acl.rs` is
correctly absent (created only on a "build" verdict).

## Alternatives considered

- **Record a verdict now to "close" RP-I7** — rejected: fabricating a
  user/product decision would silently bless a runner design (with its
  Everyone-caveat/aliasing limits) that nobody approved.
- **Ship Windows checks unconfined meanwhile** — rejected: enforcement
  reports `unavailable` honestly (`2026-12-06-enforcement-reporting.md`);
  the Windows terminal is never described as confined.
- **Elevated helper (option 3)** — rejected for unsigned builds, above.

## Consequences / revisit trigger

- Current end state: Windows enforcement `unavailable`; fence rules
  (reserved names, trailing dot/space, case-folded duplicates, banned
  chars — RP-I6) are landed pure logic in `code-core` and do not depend
  on the runner verdict; live NTFS proof stays BLOCKED B-WIN.
- **Revisit trigger:** a user/product pick of option 1 or 2 recorded in a
  superseding note, at which point `windows_acl.rs` may be created and
  the ci-matrix Windows probe leg promoted from non-blocking.
