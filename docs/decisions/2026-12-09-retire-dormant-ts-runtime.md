# Retire the dormant TypeScript session/store runtime
Date: 2026-12-09
Status: accepted
Supersedes: —
Superseded by: —
Evidence tier: implemented-unverified

## Context
The mounted Code workspace runs the Rust agent (`agent_send_message`
+ host queue) behind `src/code-mode/app/tauriDataSource.ts`. The
Folder-3/4 TypeScript runtime under `src/code-mode/store/**` and
`src/code-mode/session/**` (89 files, ~15.7k LOC) is imported by no
mounted code — its only consumers are its own 42 colocated suites
and each other. Import-graph audit (2026-12-09, from
`src/main.tsx → DesktopApp → HostApp → CodeApp`) found exactly
three live implementation files: `store/preferences.ts`
(keymap ← MenuBar), `session/catalog/accountCatalog.ts`
(HostApp account capture), and `session/window/limits.ts`
(type-only `WindowFacts` import).

## Decision
Delete the 82 dormant files (40 impl / 7,696 LOC + 42 tests /
6,697 LOC): everything under `store/` and `session/` except the
seven keepers (`preferences.ts` + test, `accountCatalog.ts` +
`accountCatalog.test.ts` + `accountIdCapture.test.ts`,
`limits.ts` + test). The Rust turn loop is the single agent
runtime; the TS data-source seam in `app/` stays. Bridge ports
that only the dormant runtime called (`ports/runs.ts` ticket
path, `ports/spill.ts`, `ports/extensions.ts`,
`ports/delegation.ts`, `ports/actuation.ts`) remain as tested
contracts for the host ticket path and are not deleted here.

## Alternatives considered
- **Mount `useTaskSession`/`send.ts` as the live loop** — rejected:
  it would create a second competing turn loop beside the Rust
  agent, with no consumer for its IndexedDB record model.
- **Keep quarantined indefinitely** — rejected: two architectures
  for one job is the "harness not well built" defect; dead suites
  (6.7k LOC of tests) implied coverage of code that never runs.
- **Delete including the seven keepers** — rejected: `preferences`
  and `accountCatalog` are runtime-live; `limits.ts` is a
  compile-time type dependency of `accountCatalog`.

## Consequences
- `store/` + `session/` shrink to the seven keeper files; the
  Folder-3/4 specs remain as historical planning record.
- 384 dormant Node tests leave with their code; all remaining
  suites must stay green (gate below).
- Restoring the TS runtime later is a fresh build from the specs
  (git history retains the deleted tree at the parent commit).

## Evidence and follow-up
- `npx tsc --noEmit` clean after deletion; `node --test` over all
  remaining `src/code-mode` suites green; `npm run check:sizes`
  PASS (2026-12-09, this machine).
- Follow-up (separate slice if ever wanted): delete-or-wire the
  dormant-only bridge ports named above.
- Follow-up done (2026-12-09, separate slice): all five named ports
  deleted (`ports/runs.ts`, `ports/spill.ts`, `ports/extensions.ts`,
  `ports/delegation.ts`, `ports/actuation.ts`) with their dedicated
  tests and barrel exports, after an export-level caller audit
  showed zero live (non-test, non-barrel) callers. Host commands
  stay registered Rust-side. Kept deliberately: `shapes/run.ts`
  (`Decision`/`ToolKind` are live via `bridge/approval.ts`),
  `shapes/extensions.ts` (`SkillSummary`/`McpServerDescriptor`/
  `ExtendedProjectContext` are live via `ports/context.ts` →
  Settings/McpPanel), and the spill types in `shapes/media.ts`
  (Rust DTO mirror; the `code_read_spill` port itself is gone).
  Same slice wired `code:files-changed` (`ports/files.ts`
  `onFilesChanged`, previously callerless) through
  `panes/useFilesChangedRefresh.ts` into FilesPane/EditorPane/
  DiffReviewPane reload nonces.
- Dependencies: none added.
