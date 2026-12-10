# Worktree creation contract — P14 proposal (gate open)

Date: 2026-12-06
Status: accepted (ratified 2026-12-08 by coordinator — see Consequences)
Supersedes: —
Superseded by: —
Evidence tier: implemented + host-tested (`src-tauri/src/agent/worktree_create.rs`)

## Context

The frozen command list has `code_worktrees` and
`code_switch_worktree` but no creation command, so review R-10
(worktree creation UI) has no contract to consume. Practices P14 files
this proposal in Phase 0 (Folder 16a) with a ratify/refuse **gate
before Folder 8 starts**. This note proposes; it does not decide.

## Proposal

Create one command, exactly:

```
code_worktree_create { root, name, branch, baseRef } → { path, branch }
```

with coded errors via errors E1 (`2026-12-06-api-error-contract.md`),
under existing and R-10 invariants:

- path fence: ≤1024 B path, depth ≤32, relative-only, symlink-component
  and excluded-name rejection (PLAN §1 limits);
- branch-name validation; creation only from a **clean, named base**
  (`baseRef` required, dirty-workspace warning required);
- creation-time only: chosen at task/session creation, immovable after
  session start (R-20); setup surfaced in the panel at creation only;
- setup copies **only an explicit named-file allowlist**, with a
  secret-sprawl warning (e.g. `.env`-class copies named, never globbed);
- **no arbitrary setup-command execution** — creation runs no
  project-supplied commands (`worktrees.json` setup commands are not
  executed by this command);
- relative-path build-breakage warning shown when a worktree is chosen.

## Alternatives considered

- **Switch-only panel** (`code_worktrees` list + guarded
  `code_switch_worktree`, review R-09) — the safe end state, and the
  **permanent recorded end state if this proposal is refused**: no
  creation form exists, nothing to fence. It leaves creation unmet,
  which is why this proposal exists.
- **External `git worktree add` outside the app** — rejected as the
  shipped path: creation then bypasses the path fence, branch
  validation, dirty/base checks, and the named-file setup allowlist
  above, and the panel can neither state nor guard what it did not do.

## Consequences and gate

- **Gate: RATIFIED 2026-12-08 (coordinator).** Implemented as
  proposed in `src-tauri/src/agent/worktree_create.rs` +
  registered `code_worktree_create`: name fence (single segment,
  no separators/`..`/leading `-`/excluded names; path ≤1024 B,
  depth ≤32; symlink parent refused), code-vcs branch validation,
  `baseRef` required and must resolve to a named branch/tag
  commit, clean-tree requirement (dirty refused), setup copies
  only the explicit `.redchats/worktrees.json` `setupFiles`
  allowlist (globs and secret-class names refused before
  creation), no setup commands ever executed. Host tests cover
  happy-path creation + list surfacing, dirty refusal, unknown
  base, name escapes, and secret-allowlist refusal. R-10's
  creation form may now consume `{path, branch}` verbatim.
  (Earlier gate text retained below for history.) The coordinator
  ratifies or refuses this proposal in this note before Folder 8;
  until then R-10 stays blocked-on-P14 and any creation form
  renders disabled naming the pending contract. No verdict is
  recorded here. [superseded by ratification above]
- If ratified: rust RP-D7 lands in its reopen-before-F8 slot, bridge
  B-U5 leg A adds the wrapper in `ports/versioning.ts`, PLAN §1 gains
  the conditional pin as firm, and review F8 ships the creation UI
  consuming this shape verbatim (no second shape).
- If refused: the pin is never created, switch-only is permanent, and
  this note is updated to `accepted` with the refusal recorded — either
  outcome completes P14, the open gate today completes nothing.
