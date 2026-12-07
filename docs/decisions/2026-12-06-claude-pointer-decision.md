# CLAUDE.md pointer-or-absent (P7 binary check)

Date: 2026-12-06 (recorded completion 2026-12-07, Folder 16b)
Status: accepted — absence recorded; no `CLAUDE.md` created
Supersedes: —
Superseded by: —
Evidence tier: implemented-unverified (repo-local evidence only; no external
tool was installed or run)

## Context

Practices P7 requires a binary check in Folder 16a: grep the repo's tool
configurations for a consumer that expects `CLAUDE.md`; if one exists,
create a symlink `CLAUDE.md → AGENTS.md` (never forked content); if none
exists, record the absence. This note is that record (filed at 16b
completion because the 16a seam did not include it; no folder depended on
it).

## Decision

**No consumer exists in this repo; `CLAUDE.md` stays absent.** Evidence,
2026-12-07:

- `ls CLAUDE.md .claude` → neither exists.
- `grep -rn "CLAUDE\.md\|\.claude" --include='*.json' --include='*.toml'
  --include='*.yml' --include='*.yaml'` over tool configs (excluding
  `node_modules`/`target` and research maps under `docs/*-map/`) → no
  config-file hits. All hits elsewhere are research-map prose describing
  other vendors' tools, not this repo's configuration.
- `.github/workflows/`, `package.json`, Cargo manifests: no reference.

If a Claude Code (or compatible) consumer is later adopted, the lawful
move is a symlink `CLAUDE.md → AGENTS.md` recorded in a superseding note —
a forked copy is never created.

## Alternatives considered

- **Always create the symlink "just in case"** — rejected: an unread
  pointer is dead surface claiming a consumer that does not exist; P7's
  binary is evidence-gated precisely to avoid it.
- **Fork AGENTS.md content into CLAUDE.md** — rejected permanently: two
  diverging homes for one fact (P8). Pointer-or-absent only.

## Consequences

- Claude-tool consumers, if any appear, read nothing repo-specific until
  a superseding note creates the symlink. AGENTS.md remains the single
  guidance home.
- Revisit trigger: a committed tool config (project config, CI step, or
  documented workflow) that reads `CLAUDE.md`.
