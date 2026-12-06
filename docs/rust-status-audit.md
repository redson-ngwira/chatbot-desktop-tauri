# Rust status audit — desktop-tauri

Snapshot: 2026-12-06, about 08:52 +02:00, working tree at
`/home/vincent/projects/chatbot/desktop-tauri`. Status words: **DONE** =
implemented in the tree (and, where stated, exercised by a named check in
this audit); **DEFERRED-BY-DECISION** = a plan document explicitly postpones
or rejects it for now; **NOT DONE** = planned/desirable but absent, with no
decision deferring it. Line references are to the snapshot tree.

> **Concurrent-work warning.** This tree was being edited by parallel work
> during the audit. At task start there was no root `Cargo.toml` (verified
> by directory listing); midway, a root workspace `Cargo.toml`/`Cargo.lock`
> appeared (`src-tauri/Cargo.lock` renamed to the root lockfile) and was
> committed by that parallel work as `8585ba3` during the audit, and
> uncommitted test additions landed in `git.rs`, `policy.rs`,
> `api/state.rs` and `api/events.rs`. None of that is this task's work, and
> this task modified only `clippy.toml` and this file. Counts below are
> timestamped; recount before relying on them. The Clippy placement proof
> was therefore run under both layouts (no workspace, then root workspace)
> and holds under both.

Sources: `docs/file-size-guidelines/map.md`,
`docs/engineering-deep-map/16-crate-split-plan-ours/map.md` (crate deferral
decision),
`docs/engineering-deep-map/03-cross-platform-win-linux-mac/map.md` (sandbox
matrix), `src-tauri/Cargo.toml`, `crates/*/Cargo.toml`, and the code cited
per row.

## Summary

| Component | Status |
|---|---|
| `crates/code-search` | DONE |
| `crates/local-model` | DONE |
| `code-core` crate | DEFERRED-BY-DECISION (P6 step 1) |
| `code-review` crate | DEFERRED-BY-DECISION (P6 step 2) |
| `code-vcs` crate | DEFERRED-BY-DECISION (P6 step 3) |
| `code-checks` crate (map16 step 4 split from `code-runtime`) | DEFERRED-BY-DECISION (trigger-gated) |
| `code-runtime` crate | DEFERRED-BY-DECISION — map16 says do not create as one crate |
| `agent-client` crate | DEFERRED-BY-DECISION — rejected in map16; Ollama half shipped as `local-model` |
| Linux Bubblewrap check sandbox | DONE |
| macOS Seatbelt sandbox | NOT DONE |
| Windows sandbox (restricted token / MXC / Job Objects) | NOT DONE |
| Structured enforcement reporting (`full`/`partial`/`unavailable` + backend) | NOT DONE |
| Capability advertising (`code_execution_capabilities` payload) | DONE |
| Journal CAS (revision + phase + snapshot equality, reconcile) | DONE (residual race noted) |
| `paths::resolve` lexical fence | DONE |
| Unified canonicalization in host `resolve` | NOT DONE (crate-local canonicalization DONE) |
| File-size ratchet script | DONE (tree currently fails it on one concurrent TSX edit) |
| Clippy config (`clippy.toml`) | DONE (this task) |
| Clippy lint enablement (`[lints]` / CI `-D warnings`) | NOT DONE (deliberately not enabled here) |
| Rust tests — existence and pass | DONE (39 test functions at snapshot; see counts caveat) |
| Rust tests — sandbox/terminal/local-model coverage | NOT DONE |
| PTY shell/exit semantics (unix + Windows `cmd`) | DONE (static; not live-verified off Linux) |
| PTY hardening (PowerShell choice, `PATHEXT`, macOS GUI `PATH`) | NOT DONE |
| Windows path fence (reserved names, case-fold, `\\?\`) / macOS APFS case handling | NOT DONE |
| Browser-open per OS | DONE (static) |
| Clipboard file paste off Linux | NOT DONE (returns empty) |

## Crates

Evidence for the two existing crates: `crates/` contains only
`code-search/` and `local-model/`; `src-tauri/Cargo.toml:29-30` consumes
both by path (`redchats-local-model`, `redchats-code-search`), each
`publish = false`, edition 2024, `rust-version = "1.92"`
(`crates/code-search/Cargo.toml`, `crates/local-model/Cargo.toml`).
`code-search` is the ignore-aware walker/search (`crates/code-search/src/lib.rs`,
`path_filter.rs:12` `excluded`); `local-model` is the loopback Ollama
transport (`crates/local-model/src/lib.rs` exports `LocalModel`, `Turn`/`Call`,
`Ollama`). Both are webview-free as map16's precedent describes.

The host crate is still one Tauri package: `src-tauri/src/lib.rs` registers
all commands (including every `code_*` command) behind the `"main"`-webview
guard (`lib.rs:66-74`), and the Code modules that map16 step 1–4 would move
still live in the host — `paths` (`src-tauri/src/code/paths.rs:41`
`root_of(&CodeState)` still couples the leaf to the store),
`journal`/`changes` (`src-tauri/src/code/journal.rs`, `changes.rs`,
`changes/proposal.rs`), `git`/`worktrees` (`src-tauri/src/code/git.rs`,
`git/`, `worktrees/`), and `checks` (`src-tauri/src/code/checks/`,
`Channel`-coupled in `mod.rs`/`output.rs`/`sandbox.rs`). No
`crates/code-core`, `code-review`, `code-vcs`, `code-checks`,
`code-runtime` or `agent-client` directory exists. Per map16 §4–§5 that is
the decision, not an oversight: extraction is P6, gated on triggers
T1–T4, in the order paths/types → review → VCS, with `code-runtime` not to
be created as one crate (it would publish the `tools↔execution` cycle) and
`agent-client` rejected (its Ollama half already shipped as `local-model`;
the account half is the TypeScript transport at
`src/code-next/features/session/transport.ts:112` (`POST /api/agent/turn`)
over the Rust `src-tauri/src/api/` proxy — a Rust crate today would
duplicate the TS client, and there is no second consumer).

The root workspace manifest noted above (committed during the audit as
`8585ba3`, not by this task) groups the same three packages (`src-tauri`,
`crates/code-search`, `crates/local-model`); it does not create any P6
crate and does not change the statuses in this section.

## Sandbox and enforcement reporting

**Linux Bubblewrap — DONE.** `src-tauri/src/code/checks/sandbox.rs:17-84`
builds `/usr/bin/bwrap` with `--unshare-all --unshare-user --unshare-pid
--unshare-net --die-with-parent --new-session --cap-drop ALL --clearenv`,
read-only binds for `/usr /lib /lib64 /bin`, a 256 MiB tmpfs `/tmp`, and a
fixed `PATH`. Availability is a functional probe, not a path check:
`sandbox.rs:86-103` runs `bwrap -- /usr/bin/true` within 3 s.
`checks/mod.rs:5-8` gates `sandbox`/`snapshot` on
`#[cfg(target_os = "linux")]`; `snapshot.rs` copies the project through
`/proc/self/fd` anchors with `O_NOFOLLOW|O_DIRECTORY` (`snapshot.rs:41,101-106`);
`programs.rs:37-46` resolves tools only under canonical `/usr`/`/bin`
prefixes on `SYSTEM_PATHS`. Writable commands run a fixed POSIX `sh`
bootstrap with user data as positional arguments, never interpolated
(`sandbox.rs:175-184,199-208`).

**macOS Seatbelt and Windows — NOT DONE.** There are no Seatbelt,
`sandbox-exec`, restricted-token, MXC, Landlock or Job Objects references
in `src-tauri/src` (searched). Off Linux, `checks/mod.rs:97-98` returns
`Capabilities::default()` and `checks/mod.rs:108-112,148-152` hard-error
("Isolated project checks/commands require a Linux desktop with
Bubblewrap."). This matches the map03 matrix: Linux is the only OS with a
real runner; macOS/Windows isolation is open work, also stated in
`SECURITY.md` via the current `AGENTS.md` security notes.

**Structured enforcement reporting — NOT DONE.** The planned shape (map03
Phase 1: replace the boolean-ish payload with `full|partial|unavailable`
plus a backend name) is not implemented. `code_execution_capabilities`
(`checks/mod.rs:57-99`) serializes only
`{checks, commands, workspaceCommands}` (`Capabilities` at
`checks/mod.rs:58-63`); the TypeScript twin is
`src/code-next/bridge/types-execution.ts:72-76` (which additionally declares
an optional `directoryCreation` the Rust struct never emits). Empty lists
conflate "sandbox unavailable" (non-Linux, or `sandbox::available()` false
at `checks/mod.rs:70-72`) with "available but no tools installed"; there is
no enforcement level, backend name, or reason field anywhere in the
payload. Consumers use only the lists: the local-model tool definitions
(`src-tauri/src/code/local_model/mod.rs:116-117`) and the frontend
`noExecution` fallbacks. Capability advertising itself works; honest
enforcement labelling does not yet exist.

## CAS and canonicalization

**Journal CAS — DONE, with a stated residual race.**
`StagedChange` carries `path`, `before`, `after`, `phase`, `task_id`,
`revision` (`src-tauri/src/code/state.rs:29-39`); the journal is
`VERSION = 1` with `MAX_RECORDS = 120` and a file-lock guard held for the
transaction (`journal.rs:14-16,54-94`). Staging a re-edit requires the
disk to still match the pending proposal's `before`
(`changes/proposal.rs:42-49,76`, `matches_disk`) and bumps `revision`
(`proposal.rs:103-110`). Approve (`changes.rs:156-179`) checks revision,
then phase, then snapshot equality against `before` — twice: once before
persisting `Applying` and again after (`changes.rs:171-177`) — then
`atomic_write`s and marks `Applied`. Undo is symmetric against `after`
(`changes.rs:198-210`). On reopen, `reconcile` settles leftover
`Applying`/`Undoing` records by comparing the disk snapshot to `after`
(→ `Applied`) or `before` (→ `Proposed`, or record removal for completed
undo), else `Conflict` (`journal.rs:114-141`). Residual limits, honestly:
equality is over plaintext snapshots, not hashes; the second check
narrows but does not close the window between check and `rename` against
an external writer (the store mutex and journal lock do not bind other
processes); `Conflict` is reachable only via `reconcile`, as the replay
test at `src-tauri/src/code/tests.rs:242-255` documents.

**`paths::resolve` fence — DONE.** `paths.rs:15-39` rejects empty,
over-long (>1024 B) and absolute paths, accepts only `Component::Normal`
parts (so `..`, `.` and separators-as-components fail), depth ≤ 32,
excluded names via `redchats_code_search::excluded` (`paths.rs:13,25-27`),
and any existing symlink component via per-component `symlink_metadata`
(`paths.rs:29-33`). `snapshot()` additionally requires a regular file
≤ 64 KiB (`paths.rs:48-69`); `atomic_write` is temp-sibling + `sync_all` +
`rename`, copying the original permissions, with `0600` private mode on
unix only (`paths.rs:85-121`).

**Canonicalization — split verdict.** Host `paths::resolve` does **not**
canonicalize: no `canonicalize` call exists in `paths.rs`; the fence is
lexical plus the symlink-metadata walk (a check-then-open TOCTOU against
external mutation; the snapshot copier's `O_NOFOLLOW` + fd anchors are
stronger). The `code-search` crate **does** canonicalize both sides and
requires the canonical target inside the canonical root
(`crates/code-search/src/lib.rs:29-40`, root at `:184`, per-file at
`:226`), and project selection canonicalizes the root
(`src-tauri/src/code/files.rs:32`, `projects.rs:115`). A unified
canonical host `resolve` (and Windows `\\?\`/case/reserved-name handling,
macOS `/tmp`→`/private/tmp` and APFS case-folding — map03) is NOT DONE:
`resolve` would pass a `CON.txt` component, a trailing-dot name, or a
case-variant duplicate on NTFS/APFS today.

## Clippy config and the file-size ratchet

**Ratchet script — DONE.** `scripts/check-file-sizes.mjs` (Node ≥ 24, zero
dependencies; `npm run check:sizes`) walks
`src/code-next/**/*.{ts,tsx,css}`, `src-tauri/src/code/**/*.rs` and
`crates/*/src/**/*.rs`, applies the budgets from
`docs/file-size-guidelines/map.md`, and fails only on growth past a dated
baseline or an unbaselined breach. Run during this audit it reported one
hard breach — `CodeWorkspaceNext.tsx` at 437 lines vs its 426 baseline,
from the concurrent edits noted above — and no Rust breaches. The
mechanism is done; that one TSX file currently fails it.

**Clippy config — DONE (this task), root `clippy.toml` only.**
`too-many-lines-threshold = 100` and `cognitive-complexity-threshold = 25`,
both guideline-supported (file-size-guidelines map: Clippy defaults 100
and 25). No `[lints]` table was added to any `Cargo.toml` and no lint is
enabled by the config: `too_many_lines` is pedantic/opt-in and
`cognitive_complexity` is restriction/opt-in, so plain `cargo clippy`
output is unchanged. `src-tauri/Cargo.toml` is unmodified by this task.
Toolchain used: cargo/clippy/rustc 1.97.1 (manifests pin
`rust-version = "1.92"`).

Discovery proof (sentinel threshold 5, which differs from the 100 default
so discovery is observable; the crate `lib.rs` was touched before each run
to force re-checking):

| Probe | Result |
|---|---|
| No config, `code-search` standalone, default threshold | 0 `too_many_lines` |
| Root `clippy.toml` = 5, `code-search` manifest | 7 warnings, shown as `(N/5)` |
| Root `clippy.toml` = 5, `code-search` manifest from cwd `/tmp/opencode` | 7 (cwd-independent) |
| `crates/code-search/clippy.toml` = 5 only, `code-search` manifest | 7 |
| `src-tauri/clippy.toml` = 5 only, `code-search` manifest | 0 (sibling directory not discovered) |
| Root = 5 plus `crates/code-search/clippy.toml` = 1000 | 0 (nearest ancestor wins; no merging) |
| `src-tauri/clippy.toml` = 5 only, `src-tauri` manifest | 150 (host only) |
| Root `clippy.toml` = 5, `src-tauri` manifest (pre-workspace layout) | 150, all under `src-tauri/src/` — path dependencies are built but lint-capped in that invocation |
| Root `clippy.toml` = 5, `src-tauri` manifest from cwd `/tmp/opencode` | 150 |
| Root `clippy.toml` = 5, `local-model` standalone | 13 |
| Root `clippy.toml` = 5, `src-tauri` manifest (root-workspace layout, rechecked) | 170 = host 150 + `code-search` 7 + `local-model` 13 (workspace members now lint-reported) |
| `cognitive-complexity-threshold = 5`, `code-search` / `src-tauri` manifests | 2 / 17, shown as `(N/5)` |

Conclusion: one file at the repository root — an ancestor of all three
manifests, and the workspace root under the workspace layout — is
discovered for every package. Per-crate copies also work but shadow the
root file and would drift; a `src-tauri/`-only copy misses the crates.

Counts at the adopted thresholds (100 / 25), current tree, with the exact
task command `cargo clippy --manifest-path src-tauri/Cargo.toml --
-W clippy::too-many-lines`:

- Host + workspace members: **1** `too_many_lines` —
  `git_summary` at `src-tauri/src/code/git.rs:157`, 110/100. Not a flood;
  because 100 is also Clippy's default, no-config and configured counts
  coincide — the sentinel rows above are the discovery proof.
- `cognitive_complexity` at 25: **0** in host, `code-search`, `local-model`.
- `code-search` and `local-model` standalone at 100/25: **0 / 0**.

Lint enablement remains NOT DONE by design in this change: turning
`too_many_lines = "warn"` on in `[lints.clippy]` (guideline step 2, second
half) is a separate decision; at threshold 100 it would currently surface
exactly the one warning above on the host.

## Tests

At the 08:52 snapshot the tree contains **39 Rust test functions**:
38 in the host crate and 1 in `code-search`, 0 in `local-model`. The task
brief said 15; the difference is the concurrent uncommitted test additions
in `git.rs` (2 → 9), `api/state.rs` (1 → 6), `api/events.rs` (new, 3) and
`policy.rs` noted above — recount before citing a number. Verified in this
audit: `cargo test --manifest-path src-tauri/Cargo.toml` — 38 passed;
`cargo test --manifest-path crates/code-search/Cargo.toml` — 1 passed;
`cargo test --manifest-path crates/local-model/Cargo.toml` — 0 tests.
Four host tests are `#[cfg(target_os = "linux")]` (the journal-replay
module), so the runnable count off Linux would be lower.

Covered areas:

- Paths/atomic write: escapes, private/dependency paths, symlink and
  nested-traversal rejection, `atomic_write` replacement
  (`src-tauri/src/code/tests.rs:4-23,258-278`; symlink test is Linux-only).
- Journal CAS replay: stage→apply persists `Applied`, apply→undo restores
  `before` and removes the record (including created-file removal),
  stale-proposal rejection leaves the external edit untouched
  (`tests.rs:143-256`). These replay the command sequences below the Tauri
  seam — the actual `code_review`/`code_undo` commands cannot be called
  without a Tauri runtime (`tests.rs:28-35`), so coverage is equivalent-logic,
  not the commands themselves.
- Execution policy (9): mode/kind matrix incl. directory, independent
  permission toggles, directory still prompts with both toggles on,
  grant sets, lowercase-only serde, `begin_run` defaults
  (`src-tauri/src/code/execution/policy.rs`).
- Git parsing (9): numstat/porcelain splitting, dash/overflow handling,
  rename and special-character paths preserved verbatim / rejected
  (`src-tauri/src/code/git.rs` tests).
- API origin/events (9): origin normalization and rejection,
  loopback-http fallback, error classification/serialization
  (`src-tauri/src/api/state.rs`, `api/events.rs`).
- Cookies (3): store/remove, path scoping, expiry
  (`src-tauri/src/cookies/tests.rs`).
- Browser URL (2): scoped apps link, scheme/parameter rejection
  (`src-tauri/src/browser.rs:84-105`).
- Code search (1): million-line search and large matching file
  (`crates/code-search/src/lib.rs:294`).

Gaps — NOT DONE:

- Sandbox/snapshot/programs and `checks::run_snapshot`/capability probing:
  no tests; the Bubblewrap probe and snapshot copy are exercised only by
  live runs.
- `terminal` process/session (`src-tauri/src/terminal/`): no tests on any
  OS.
- `local-model` crate: 0 tests (Ollama transport, streaming, context
  window).
- `journal::reconcile` `Conflict` path and version-mismatch rejection:
  reached only indirectly; no direct unit test.
- `files`/`search`/`context`/`worktrees`/`projects`/`tools`/execution
  dispatch beyond `policy`: no direct Rust tests found.
- Windows/macOS: no per-OS test run in this audit (Linux host only); the
  Linux-gated replay tests do not run elsewhere.

## Cross-platform paths and PTY

**PTY — DONE (static), hardening NOT DONE.**
`src-tauri/src/terminal/process.rs:17-31` picks `$SHELL` (absolute,
existing file; fallback `/bin/sh`) on unix and `%COMSPEC%` (fallback
`cmd.exe`) on Windows, adding `/D` only on Windows (`process.rs:37-38`);
`portable-pty` provides forkpty/ConPTY underneath. Exit is reported from
`child.wait()` on all platforms (`session.rs:112`), with the unix `EIO`
EOF branch gated `#[cfg(unix)]` (`session.rs:153-154`) and foreground
process-group `SIGHUP` on close gated `#[cfg(unix)]`
(`process.rs:42-51`, invoked from `Session::drop`, `session.rs:42-50`) —
matching map03. Not done: selectable PowerShell (`pwsh`/`powershell.exe`),
`PATHEXT` program resolution (the only resolver,
`checks/programs.rs:37-46`, is Linux `SYSTEM_PATHS`-only), macOS GUI
`PATH` augmentation (Homebrew prefixes), and a Windows close-kill beyond
`ChildKiller::kill` (no group kill; ConPTY orphans possible per map03).
None of this was live-verified on Windows/macOS in this audit.

**Paths — fence DONE, platform specifics NOT DONE.** See CAS section:
`paths::resolve` is lexical, with no reserved-name (`CON`, `AUX`, …),
trailing dot/space, case-folded duplicate, `\\?\` normalization, or
legacy 260-char handling, and `atomic_write`'s private-mode hardening is
unix-only (`paths.rs:100-104`) with no Windows sharing-violation retry
around `rename` (`paths.rs:116`). On APFS/NTFS, case-variant proposals
can collide silently. These are the map03 Windows-fence items; status
NOT DONE.

**Misc per-OS — split.** Opening the system browser is DONE statically
for all three OSes (`src-tauri/src/browser.rs:60-65`: `/usr/bin/open`,
`explorer.exe`, `xdg-open`). Clipboard file paste is Linux-only: off
Linux `clipboard_files` returns an empty list
(`src-tauri/src/clipboard.rs:15-19`) — NOT DONE.

## Verification performed in this audit

- Clippy placement probes and final counts above (sentinel and adopted
  thresholds, both tree layouts, external-cwd runs).
- `cargo test` for all three packages: host 38 passed, `code-search` 1
  passed, `local-model` 0 tests (see counts caveat).
- `npm run check:sizes`: FAIL — 1 breach (`CodeWorkspaceNext.tsx`
  437 > 426 baseline, concurrent edit); no Rust breaches.
- Static searches: no Seatbelt/Windows-sandbox references; canonicalize
  call sites; test-function inventory by file.
- Probe artifacts created by the standalone-crate Clippy runs
  (`crates/*/Cargo.lock`, `crates/*/target/`) were removed; the root
  `clippy.toml`, root workspace files and `target/` from concurrent work
  were left untouched.

Not verified: any Windows/macOS build or run; a live Bubblewrap check
execution (code compiled and lint-checked on Linux, probe not invoked);
live model/OAuth behaviour (no billable calls made); `tauri build`.
