# Testing infrastructure — deep map

## Scope and sources

This map deepens `docs/reference-agent-map/16-verification-evals/map.md`, which covered
verification *features* (Codex review pass, DeepSeek replay as evaluation, OpenCode
diagnostics). Here the subject is the harnesses themselves: tiers, fixture mechanics,
mocking, CI wiring, flakiness handling, and what is not tested. Local source wins over
`00-web-research.md`; its web-only figures remain unverified and unused here.

Sources, all read directly:

- **Codex** — `/home/vincent/clones/references/codex/`: root `justfile`, `codex-rs/.config/nextest.toml`,
  test layout across `codex-rs/*` crates (`core/tests/`, `exec/tests/`, `app-server/tests/`, `tui/tests/`),
  the shared harness in `codex-rs/core/tests/common/` (`test_codex.rs`, `responses.rs`, `streaming_sse.rs`),
  schema-fixture tests in `codex-rs/app-server-protocol/src/schema_fixtures_tests.rs`, and
  `.github/workflows/blocking-ci.yml`, `rust-ci.yml`, `rust-ci-full.yml`,
  `rust-ci-full-nextest-platform.yml`.
- **DeepSeek Harness** — `/home/vincent/clones/deepseek-harness/`: `docs/testing.md`, `snapshots/AGENTS.md`,
  `packages/test-support/session-snapshot/` (README + `src/{launcher,harness,manifest,identity,normalize,workspace,suite}.ts` + own `tests/*.spec.ts`),
  `packages/test-support/llm-replay/README.md`, `packages/test-support/llm-mock-server/README.md`,
  root `package.json` scripts, `vitest.config.ts`, `vitest.e2e.config.ts`, `vitest.snapshot.config.ts`,
  `vitest.expected.config.ts`, `vitest.web.config.ts`, `vitest.shared.ts`, `scripts/run-gates.ts`,
  `scripts/test-invariants.ts`, `.github/workflows/ci.yml`, and the corpus under `snapshots/{session,sdk,acp,web}/`.
- **OpenCode (archived)** — `/home/vincent/clones/references/opencode/`: complete `*_test.go` inventory
  (4 files), `sqlc.yaml`, generated code in `internal/db/`, and `.github/workflows/build.yml`.

Counts are offline inventories (excluding `node_modules/`); no suite was run for this map.

## What it does and why

The three repos sit at three maturity levels of the same idea: a test suite is a
*replayable evidence machine*, and its tiers must not be confused with each other.

**Codex** is the volume-and-process model: ~134 crate directories, ~1,007
`tests/**/*.rs` files (core 339, app-server 211, tui 156, exec-server 43, cli 42, exec 23)
plus ~20,900 inline `#[test]` occurrences in ~2,560 files. `just test` runs
`RUST_MIN_STACK=8388608 NEXTEST_PROFILE=local cargo nextest run --no-fail-fast`
(`justfile:81-92`); Bazel, benchmark smoke, and Python script unittests are adjacent lanes
(`justfile:97-119,156-157`). Breadth under one runner with explicit contention control,
not fixture replay.

**DeepSeek** is the tiered-evidence model, the only one with a recorded-session corpus.
`docs/testing.md:9-14` names six tiers: unit (~1,043 `*.spec.ts`), per-file 100% coverage,
real-API e2e (~150 `*.e2e.ts`), owner-local expected output (18 `*.expected.e2e.ts`),
recorded snapshots (129 `snapshot.yml`, 142 `session*.jsonl`; session 72, sdk 16, acp 8,
web 33 — web may borrow another lane's session), and the Chromium web lane (required Linux
PR gate). Policy: mock only the expensive/non-deterministic boundary, keep downstream real
(`docs/testing.md:24`); "a no-key test proves plumbing; only a with-key run proves the
agent works against a real model" (`docs/testing.md:18-20`).

**OpenCode (archived)** is the baseline: four `*_test.go` files, ten test functions, and a
build workflow with no test step (`build.yml` runs `goreleaser build --snapshot --clean`).

Shared rule: the oracle must be independent of the system's self-report — Codex regenerates
schemas against committed fixtures, DeepSeek compares logs plus a separate
`workspace.expected/` tree, desktop-tauri's checks separate command output from model prose.

## Activation occasions

| Occasion | Module / path | State change | User-visible effect |
|---|---|---|---|
| Local run (Codex) | `just test` → nextest `local` profile (`justfile:81-92`; `codex-rs/.config/nextest.toml`) | All crate tests run with `--no-fail-fast`, 8 MiB stacks; process-heavy groups serialize | Developer sees full failure list, not first failure |
| Local run (DeepSeek) | `pnpm run test` / `test:snapshot` / `test:e2e` (`package.json:35-44`; `vitest.*.config.ts`) | Unit lane in forked workers; snapshot lane defaults to read-only `replay`; e2e self-skips without keys | Fast keyless feedback; no fixture writes unless explicitly requested |
| Local run (OpenCode) | `go test ./...` (implicit; no script, no CI step) | Only the 4 `*_test.go` files execute | None in CI — release build does not run tests |
| CI, per-PR (Codex) | `blocking-ci.yml` → `rust-ci.yml`, `bazel.yml`, `sdk.yml`, `cargo-deny`, `codespell`, `repo-checks`, `blob-size-policy`; final `required` job runs `check_ci_results.py` | Changed-area detection gates the expensive lanes; argument-comment lint matrices Linux/macOS/Windows | Merge blocked unless every listed lane succeeds |
| CI, per-PR (DeepSeek) | `.github/workflows/ci.yml` → `scripts/run-gates.ts` modes `ci-static`, `ci-coverage`, `ci-consumers`, `ci-windows-blocking`, `ci-windows-observational` | Static gates, partitioned coverage, and the sole Linux build + snapshot/expected/web lanes run as separate jobs; `DSH_SNAPSHOT=replay` forced | PR shows split red/green per tier; snapshots never write in CI |
| CI, full platform (Codex) | `rust-ci-full.yml` + `rust-ci-full-nextest-platform.yml` | One nextest archive built per target/profile, uploaded (1-day retention), then run in 4 hash shards (`--partition hash:N/4`, `fail-fast: false`) across Linux GNU/ARM, macOS Intel/ARM, Windows MSVC x86/ARM64 | Full-matrix results without rebuilding per shard |
| Snapshot update (DeepSeek) | `test:snapshot:record` (live API) / `test:snapshot:refresh` (keyless replay) (`package.json:43-44`; `vitest.snapshot.config.ts:24-37`) | Record rewrites `session.jsonl` + header pins from a real model; refresh rewrites stdout/logs/pins from committed scripts; `workspace.expected/` is never rewritten by either (`snapshots/AGENTS.md:13`) | Fixture diffs appear in the working tree for human review before commit |
| Snapshot update (Codex, schema analogue) | `just write-app-server-schema` / `write_hooks_schema_fixtures` (`justfile:176-182`) | Regenerates committed JSON/TypeScript schema fixtures and the derived Python SDK | Drift becomes a visible diff; `schema_fixtures_match_generated` fails CI if unregenerated |
| Release (Codex) | `rust-release*.yml`, `build-for-release` (`justfile:169-170`); postmerge CI | Release binaries built via Bazel; full nextest matrix is the pre-release evidence | Shipped binary corresponds to a tested archive |
| Release (DeepSeek) | `release:dsh` / `release:verify` / `release:pack` / `release:publish` (`package.json:144-149`); `check:ci:artifacts` gate | Built-package invariants, publint, node-next-types, and packed-install smokes gate publication | A broken built artifact cannot publish behind green source tests |
| Release (OpenCode) | `goreleaser build --snapshot` in `build.yml`; `release.yml` | Snapshot binary built and uploaded; no `go test` step in the inspected workflow | Release proves compilation only |

## End-to-end flow

### DeepSeek recorded-session snapshot replay, step by step

This is the most fully engineered harness in the three repos, and the flow worth copying
in miniature.

1. **Select.** Vitest loads `snapshots/**/*.snapshot.ts` (plus the corpus gate
   `scripts/session-snapshot-corpus.corpus.ts`) under `vitest.snapshot.config.ts`.
   `DSH_SNAPSHOT` selects `replay` (default), `record`, or `refresh`; anything else throws
   (`packages/test-support/session-snapshot/README.md:43-52`). Only `record` loads `.env`
   (`vitest.snapshot.config.ts:29-37`).
2. **Guard fixtures before trusting them.** The suite factory's fixture guards reject
   orphan scenario directories, missing files, gapped/duplicate child logs
   (`session.1.jsonl`, `session.2.jsonl`, … must be contiguous), multiple pins for one
   header class, duplicate sidecar content, unscrubbed request headers, and malformed
   manifests — before any comparison runs (`session-snapshot/README.md:71-81,89-91`;
   exercised by `packages/test-support/session-snapshot/tests/suite.spec.ts`).
3. **Stage the workspace.** A scenario's committed `workspace/` seed is copied into a
   generated temp cwd; `{{cwd}}` replaces that path in fixtures so platform temp roots and
   random basenames never enter recordings (`session-snapshot/README.md:85`). The launcher
   owns unique per-scenario state, which is what makes parallel replay safe
   (`vitest.snapshot.config.ts:54-61`).
4. **Boot the real product.** Every process starts through the shipped `dsh` CLI with a
   shipped profile — no extra entrypoint or scenario driver (`snapshots/AGENTS.md:5`).
   Source mode runs under tsx; built mode runs `lib/` under plain Node
   (`DSH_EXAMPLE_MODE=lib`), because tsx masks resolution/settle failures the built
   artifact exposes (`docs/testing.md:36,44-46`).
5. **Install the replay model.** `dsh-llm-replay` replaces the provider adapter inside the
   real profile: `deriveReplayScript` groups `assistant/chunk` events at each `finish`,
   keyed by `(turn, step)`, one sequence per recorded `stream()` call; a marked compaction
   summary replays as one canonical stream (`llm-replay/README.md:98`). Live sessions bind
   scripts by first-call order (parent first, then children), each advancing its own
   cursor (`llm-replay/README.md:72,109`). What a log cannot reconstruct — pre-chunk throw,
   cancel/hang, injected retry — comes from `replay.override.json` (replace
   `ReplayEntry[]` or patch `{patches:[{at,entry}]}`) (`llm-replay/README.md:78`).
   `{{fromRequest:<regex>}}` placeholders resolve against the live request
   (`llm-replay/README.md:84,98`).
6. **Drive the public protocol.** The harness speaks ACP JSON-RPC over stdio (or
   headless/SDK/Web adapters), tees raw stdout, collects stderr, and **fails closed on
   unhandled permission requests** (`session-snapshot/README.md:105`).
7. **Harvest persisted truth.** After shutdown it collects every persisted raw JSONL log;
   configs force `compression: 'none'` for this — compressed/SQLite compositions have no
   snapshot path (`session-snapshot/README.md:90,157`).
8. **Normalize.** First-seen typed identity tokens (preserving parent/child relations),
   cwd → `{{cwd}}`, `system`/`tools` bulk → `{{system}}`/`{{tools}}` (real bytes in one
   pin-owned sidecar per header class), `seq`/`time` envelopes omitted from fixtures and
   synthesized on replay (`snapshots/AGENTS.md:9-11`; `session-snapshot/README.md:71-81`).
9. **Compare three ways.** Normalized stdout vs `stdout.expected.jsonl`; re-persisted logs
   vs committed `session*.jsonl` (fixture is both input and expected output,
   `snapshots/AGENTS.md:3-7`); and for mutating scenarios the full tree vs independent
   `workspace.expected/`, which record/refresh never rewrite (`snapshots/AGENTS.md:13`).
   Untouched files must be byte-identical (`docs/testing.md:30`).
10. **Assert consumption.** `assertConsumed()` fails if a script never bound or a cursor
    never drained (`llm-replay/README.md:82,109`) — under-calling is a failure, not a pass.
11. **Write back only in record/refresh.** Record (live) rewrites model fixtures; refresh
    (keyless) rewrites stdout/logs/pins. Both stay serial (`vitest.snapshot.config.ts:58-61`);
    every diff is reviewed before commit (`snapshots/AGENTS.md:15`).

### Codex integration flow (contrast)

Codex has no recorded-session corpus in the inspected layout; its evidence is scripted
live-process tests. `core/tests/common/test_codex.rs` builds a real `ThreadManager`
against a `wiremock::MockServer`; `responses.rs` `ResponseMock` captures every request
and answers `saw_function_call`/`function_call_output_text`; `streaming_sse.rs`
`StreamingSseServer` gates chunks by oneshot, so a test releases one SSE chunk, asserts
intermediate state, then releases the next. `core/tests/all.rs` aggregates
`tests/suite/*` (approvals, apply_patch, compaction, exec policy, sandbox, resume/fork);
`exec/tests/suite/` covers headless CLI; `app-server/tests/suite/` spawns a fresh
app-server per case. Oracle = assertions over captured requests/events, not a committed log.

### OpenCode flow (absence)

`ls_test.go` makes a temp tree, runs `NewLsTool().Run`, asserts with testify. Nothing
drives a full turn, provider, or persistence through a harness.

## State/data model

**DeepSeek.** A scenario dir is a closed manifest plus evidence: `snapshot.yml`
(`version`, `scenario`, `profile`, `composition`, `recording`, `header.class`, optional
`header.pin`/`workspace.final: true` — see `snapshots/session/text-turn/snapshot.yml`,
`workspace-edit/snapshot.yml`); `session.jsonl` + contiguous `session.<n>.jsonl` children;
`stdout.expected.jsonl`; optional `input.json`, `replay.override.json`; pin sidecars
(`system-prompt.expected.md`, `tool-schemas.expected.json`, one owner per header class,
others reference by name or declared symlink resolved by the corpus gate,
`snapshots/AGENTS.md:11`); `workspace/` seed → `workspace.expected/` oracle. Override
entries are typed: chunks, `throw` (optional prefix chunks, `accepted` post-2xx flag),
`hang` (`readyFile` for deterministic cancel), `{{fromRequest:<regex>}}`
(`llm-replay/README.md:78,84,98`). Canonical packed rows; migrator in
`scripts/migrate-packed-session-fixtures.ts`.

**Codex.** (1) In-memory mock state: `ResponseMock` vectors, `StreamingSseServer` queues,
`WebSocketTestServer` — uncommitted. (2) Committed generated fixtures: app-server schema
trees `schema/{json,typescript}/` compared tree-for-tree to fresh generation by
`*_schema_fixtures_match_generated`, stable-sorted (`schema_fixtures_tests.rs:18,38,191`).
Update = `just write-app-server-schema`, review diff, commit; CI fails on drift (codegen
tests serialized, `nextest.toml`).

**OpenCode sqlc.** `sqlc.yaml`: sqlite, schema `internal/db/migrations`, queries
`internal/db/sql`, package `db` → `internal/db/` (`emit_json_tags`,
`emit_prepared_queries`, `emit_interface`, `emit_empty_slices`). Generated: `db.go`
("Code generated by sqlc. DO NOT EDIT", v1.29.0), `sessions/messages/files.sql.go`,
`models.go`, `querier.go`; hand-written `connect.go`/`embed.go`. **No `*_test.go` under
`internal/db/`**, and no regeneration-diff check found in workflows — generated queries
and migrations are untested against a real SQLite file in this clone.

**OpenCode test inventory (complete).** Exactly four files, ten test functions:

| File | Tests | Subject |
|---|---|---|
| `internal/llm/prompt/prompt_test.go` | `TestGetContextFromPaths` | Context assembly from paths |
| `internal/llm/tools/ls_test.go` | `TestLsTool_Info`, `TestLsTool_Run`, `TestShouldSkip`, `TestCreateFileTree`, `TestPrintTree`, `TestListDirectory` | The `ls` tool only, via temp directories and testify |
| `internal/tui/components/dialog/custom_commands_test.go` | `TestNamedArgPattern`, `TestRegexPattern` | Custom-command argument parsing |
| `internal/tui/theme/theme_test.go` | `TestThemeRegistration` | Theme registry |

Everything else — agent loop, providers, other tools (including `diagnostics.go`, per map
16), session/message persistence over the sqlc layer, TUI interaction, cancellation — has
no test file in the clone.

## Context management

Test harnesses are context-shaping machines: they decide what bulk is comparable, what is
tokenized away, and what must never enter a fixture.

- DeepSeek normalizes rather than truncates: a prompt change fails only its owning pin
  while the loop still sends its real assembled prompt (`session-snapshot/README.md:73,79-81`).
  The invariant host (`scripts/test-invariants.ts`, `setupFiles` in every config) loads
  only the owning package's companion (lazy glob) instead of 168 companions per file.
  Bare imports resolve to `src` via `vite-tsconfig-paths` (`vitest.config.ts:16-20`) so a
  stale `lib/` cannot load a second module-singleton copy — context pollution designed out.
- Codex's nextest config serializes exactly the resource-bound suites (app-server
  subprocess-per-case, `core_apply_patch_cli`, Windows sandbox/process-heavy groups) while
  unit tests stay parallel; local profile relaxes app-server to 4 threads (`nextest.toml`).
- DeepSeek's coverage gate excludes types-only files, self-executing bins/workers, and
  enumerated GUI/webworker debts with reasons/TODOs (`vitest.config.ts:192-343`); a custom
  reporter prints `path:line:col` per uncovered item (`vitest.config.ts:10-14`). Codex has
  no equivalent gate in the inspected files — breadth substitutes for a threshold.

## Background/spawned work

Every mature harness here treats spawned processes as owned resources with explicit
lifecycles, not fire-and-forget helpers.

DeepSeek's launcher owns `dsh` boot/shutdown, tees stdout bytes, collects stderr, fails
closed on unhandled permissions; logs harvest only after exit
(`session-snapshot/README.md:105`). The mock server's `close()` force-terminates stalled
connections; its FIFO cursor is shared across concurrent callers, so per-session faults
need separate instances (`llm-mock-server/README.md:124,159`). Replay parallelizes
(`DSH_SNAPSHOT_MAX_CONCURRENCY`, default `min(5,parallelism)`) only because each scenario
owns unique temp state; record/refresh are serial writers (`vitest.snapshot.config.ts:54-65`).

Codex spawns in-process (`ThreadManager` vs mocks), per-case subprocesses
(`TestCodexExec`, app-server, CLI daemon cases), and CI shards: one nextest archive +
sandbox-helper binaries built once, downloaded by 4 shard runners (1-day retention,
`rust-ci-full-nextest-platform.yml`) — no per-shard rebuild. OpenCode tests spawn nothing.

## Failure, cancellation, recovery

Failure handling is where the harnesses differ most instructively.

**DeepSeek** makes failure first-class at three boundaries. (1) *Loop contracts*:
`contract-regressions.spec.ts` mounts real loop/store/registry/JSONL with only a
`MockAdapter` mocked, throws from observers at every lifecycle boundary, and asserts
pre-commit vetoes leave no durable state, post-commit failures are contained, turn reasons
balance, and a second turn survives (map 16 §Failure); failed chunks must derive no message
or tool side effect (`docs/testing.md:26`). (2) *Wire faults*: `llm-mock-server` scripts
resets, stalls, partial disconnects, malformed SSE, 429/5xx, auth/quota errors, EOF without
`[DONE]`, seeded `random` mixes over real HTTP; validation precedes cursor advance, exhaustion
is a structured 500, `--repeat-last` is opt-in (`llm-mock-server/README.md:54-72,93-98,111`).
(3) *Replay honesty*: pre-chunk throws/hangs must be declared in `replay.override.json`;
`assertConsumed()` fails under-consumption (`llm-replay/README.md:78-84`). Flake handling is
structural: e2e `retry: 2` for provider quota (`vitest.e2e.config.ts:50-55`), forked pools
avoiding a Node 24 worker-lexer crash (`vitest.config.ts:164-167`), named process-bound suites.

**Codex** contains flake by termination: `retries = 1`, `slow-timeout {period:"30s",
terminate-after:2}` — a hang is killed and retried once; heavy tests get 1-minute periods;
JUnit output preserves evidence (`nextest.toml`). Cancellation is tested via gated SSE and
`abort_lifecycle.rs`/`dynamic_tool_cancellation.rs` suites. No coverage threshold or
refresh mode in the inspected config; drifted schema fixtures fail until regenerated.

**OpenCode** has no cancellation, persistence-failure, or timeout tests; its CI cannot fail
for a test reason.

**Not tested (cross-repo).** DeepSeek: compressed-JSONL and SQLite session compositions
have no snapshot-harvest path (`session-snapshot/README.md:157`); concurrent sibling
subagents would bind replay scripts non-deterministically (`llm-replay/README.md:143`);
exempted GUI/webworker/inspector branches run uninstrumented or not at all; with-key e2e
proves plumbing against a real model but asserts behavior only where individual suites
re-check the world externally. Codex: no recorded real-model session replay was found —
mock Responses fixtures prove request shaping and event handling, not live-model behavior;
the graphical Codex App UI is not in the repo at all. OpenCode: essentially the whole
product beyond `ls`, one prompt helper, two dialog regexes, and theme registration.

## Transferable patterns for desktop-tauri

**Existing tests inventory (desktop-tauri today).** Rust only — 11 test functions, no
frontend tests, no integration-test directory, no test script:

| Location | Tests | Subject |
|---|---|---|
| `src-tauri/src/code/git.rs:274,289` | `parses_numstat_lines`, `parses_porcelain_untracked_records` | Git output parsing |
| `src-tauri/src/code/tests.rs:4,14` | `rejects_escapes_and_private_paths`, `atomic_write_replaces_file` | Path scoping (the Code security invariant), atomic write |
| `src-tauri/src/code/execution/policy.rs:27` | `ask_and_plan_accept_reads_only` | Mode/tool-kind policy |
| `src-tauri/src/api/state.rs:137` | `normalizes_backend_origin` | Backend origin normalization |
| `src-tauri/src/cookies/tests.rs:15,32,53` | `stores_and_removes_session_cookies`, `respects_cookie_path_scope`, `drops_expired_cookies` (tokio) | Rust-side cookie jar |
| `src-tauri/src/browser.rs:61,70` | `builds_a_scoped_apps_link`, `rejects_non_web_schemes_and_parameters` | Scoped external-link construction |

`package.json` scripts are only `dev`, `build`, `preview`, `tauri`, `ui:sync` — there is
no `npm test`, and `.github/workflows/` contains release/preview builds, not a test gate.
Per `README.md:290-291` the repo's own verification standard is `npm run build` +
`cargo test --manifest-path src-tauri/Cargo.toml`, explicitly "not proof of live behavior."
Nothing tests `src/code/**` (trace caps, model-history projection, steering), the journal
lifecycle (`src-tauri/src/code/journal.rs`), proposal staging (`changes.rs`/`proposal.rs`),
or tool dispatch (`tools.rs`) end to end.

**Smallest useful recorded-fixture harness (no live models).** Borrow DeepSeek's shape,
not its machinery — no vitest, no nextest, no snapshot corpus, no provider. The fixture
script is a list of *tool calls*, because our Code tools are deterministic Rust
(`Tool::parse`/`execute`, `tools.rs:64-153`) and the journal is on-disk JSON
(`journal.rs:28-32,54-94`):

```
src-tauri/tests/fixtures/code-tools/<scenario>/
  scenario.json        # ordered tool calls: [{name, arguments}] — the "script"
  snapshot.yml         # closed manifest: version, scenario, platform facts if any
  workspace/           # seed tree, copied into a temp project root per run
  workspace.expected/  # independent oracle: complete expected tree after the run
  journal.expected.json# normalized EditJournal (phases Proposed/Applying/Applied/Conflict)
  results.expected.json# normalized per-call result strings / errors, in order
```

Harness mechanics, each traced to a reference behavior:

1. **Drive below Tauri.** `Tool::execute` needs `State<CodeStore>` (`tools.rs:89-95`), so
   the harness should exercise the layer under it: construct the store/journal transaction
   against a temp data dir (`JournalPath::open`, `journal.rs:54-94`), stage via the same
   `changes::stage_write/stage_edit` path, then apply/undo through the journal phases.
   If that seam proves awkward, the minimal refactor is a `pub(crate)` pure core behind
   the Tauri commands — do not build a mock Tauri runtime for tests.
2. **Replay is read-only by default.** `cargo test` compares; it never writes fixtures.
   Two explicit update modes mirror DeepSeek's split: `refresh` (keyless, rewrites
   `results.expected.json` + `journal.expected.json` from a replay run) and never an
   automatic "record from live model" mode, because we have no live-model fixture source
   to record from. `workspace.expected/` is hand-authored and *never* rewritten by either
   mode — the external-oracle rule (`snapshots/AGENTS.md:13`).
3. **Normalize like `identity.ts`.** Replace the temp root with `{{root}}`, generated
   change ids with first-seen tokens (`{{id1}}`, …), and drop timestamps; keep everything
   else byte-exact. `EditJournal.edits` is a `BTreeMap` (`journal.rs:31`), so key order is
   already deterministic once ids are tokenized.
4. **Guard before comparing.** Reject orphan fixture dirs, missing seeds/oracles, and
   unnormalized absolute temp paths in the committed JSON — the cheap version of
   DeepSeek's fixture guards (`session-snapshot/README.md:89`).
5. **Assert consumption.** Every scripted call must execute exactly once, in order; an
   extra or skipped call fails with the scenario name — the `assertConsumed()` rule
   (`llm-replay/README.md:82`) applied to tool calls.
6. **First three scenarios** (each pins an invariant the current 11 tests do not):
   - `write-apply-undo`: stage a write, apply, undo; oracle = seed tree restored;
     journal ends `Proposed`→`Applied`→(undo)→record removed (`journal.rs:114-141`).
   - `stale-proposal-conflict`: stage an edit, mutate the file on disk, reopen the
     journal; oracle = phase `Conflict`, workspace byte-identical to the mutation
     (`journal.rs:121-137`; `proposal.rs` stale-check).
   - `escape-and-oversize-rejected`: scripted `../secret`, `.ssh/...`, and oversize
     writes; oracle = errors, no journal record, workspace unchanged — promoting
     `rejects_escapes_and_private_paths` from unit to behavior level.
7. **Keep the existing standard.** This lane sits between the current builds and any
   authorized backend run; it does not replace `npm run build` + `cargo test`, and a
   green fixture run must be reported as "Code tools/journal replay verified," never as
   live model behavior (repo standard, map 16).

What *not* to transfer: DeepSeek's 100% per-file coverage gate and partitioned coverage
machinery (disproportionate at 11 tests), Codex's archive/shard CI (no matrix to shard),
and any recorded *model* transcript — our tools' inputs are the script, so the model
boundary stays outside the harness entirely.

## Open questions / unverified claims

- **Codex recorded replay:** no DeepSeek-style committed session-replay corpus was found in
  the inspected Codex layout; absence is based on the `tests/` inventory and `justfile`,
  not an exhaustive content search for replay fixtures. Whether any crate replays recorded
  live sessions is **unverified**.
- **Codex coverage:** no coverage gate or threshold was found in `justfile`, `nextest.toml`,
  or the inspected workflows. Whether coverage is collected elsewhere (Bazel config,
  postmerge lanes) is **unverified**.
- **DeepSeek counts:** spec/e2e/snapshot counts are filesystem inventories excluding
  `node_modules/` at inspection time; suites that self-skip (no key, no pwsh, Windows
  exclusions in `vitest.config.ts:22-69`) were counted as files, not as executed tests.
  No suite was run for this map, so pass/flake state is **unverified**.
- **DeepSeek CI strength:** `ci-windows-observational` and parts of `ci-windows-complete`
  run with `allowFailure` semantics in `scripts/run-gates.ts`; which Windows lanes are
  merge-blocking beyond `ci-windows-blocking` (build + production site only) should be
  confirmed against branch protection before citing Windows coverage as required.
- **OpenCode release lane:** `release.yml` and `.goreleaser.yml` test hooks were not fully
  read; the "no test step" claim is verified for `build.yml` only. Whether sqlc output is
  regeneration-checked anywhere is **unverified** — no such check was found in the clone.
- **Web-lane borrowing:** web scenarios borrowing another lane's canonical session
  (`docs/testing.md:14`) mean the web snapshot count (33 `snapshot.yml`, 20 local
  `session*.jsonl`) overstates independent recordings; alias resolution was read as
  policy in `snapshots/AGENTS.md:11`, the gate code itself was not inspected.
- **desktop-tauri seam:** whether `CodeStore`/`proposal::stage` can be driven from an
  integration test without a Tauri `State` wrapper was assessed from
  `tools.rs:89-95` and `changes.rs` signatures, not by compiling a prototype; the
  harness design above may need a small internal refactor, which is **planned, not verified**.
