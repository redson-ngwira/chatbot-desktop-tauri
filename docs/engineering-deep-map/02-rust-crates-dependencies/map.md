# Rust crates for a Tauri coding agent

## Scope and sources

Which Rust crates does a Tauri AI coding agent actually need, which only
look necessary because a reference project has them, and which should wait
for a named feature? This map follows `AGENTS.md`: inspect before adding,
reuse what is present, free-tier only. No code or manifest is changed.

Sources, in trust order: (1) our manifests/lockfile — `src-tauri/Cargo.toml`,
`crates/code-search/Cargo.toml`, `crates/local-model/Cargo.toml`,
`package.json`, `src-tauri/Cargo.lock` (525 packages); (2) the two research
sets read first — `docs/reference-agent-map/README.md` (Codex, DeepSeek
Harness, archived OpenCode) and `docs/second-agent-map/README.md` (37 maps,
plus Claude Code, Cursor, Gemini CLI, Cline, Zed/ACP); (3) local Codex source
at `/home/vincent/clones/references/codex/codex-rs/` (~136 crates, 1,510-package
lockfile), grepping both its central pins and real `use` sites to separate
*declared* from *imported*; (4) the crates.io API, queried 2026-12-06 for
version, licence, MSRV, update date, and downloads. Web search returned
HTTP 402, so no Tavily corroboration exists — noted again under Open questions.

One caveat governs everything: only Codex is Rust. DeepSeek is TypeScript,
archived OpenCode is Go, so they give behavioural evidence (maps 06, 10:
our journalled proposals already beat all three on diff/undo; Codex has no
LSP and no typed search), not crate evidence. "Who uses it" below means Codex.

## Current dependency inventory (ours)

Direct (`src-tauri/Cargo.toml`, edition 2024, MSRV 1.92, Apache-2.0):
`tauri` 2.13 / `tauri-build` 2.8; `reqwest` 0.13 (`default-features=false`,
`json,rustls,stream` — deliberately no native-tls/decompression);
`tokio` 1 (`fs,macros,rt,sync,time` — no `process`/`net`/`rt-multi-thread`);
`serde`/`serde_json` 1; `base64` 0.22 (reqwest also pulls 0.23.1 — two majors
in one lockfile); `sha2` 0.11.2; `futures-util` 0.3; `httpdate` 1; `rfd` 0.15;
`portable-pty` 0.9.0; `libc` 0.2 **`cfg(unix)` only**; `tempfile` 3.27
**`cfg(target_os="linux")` only**. Workspace crates: `local-model` (reqwest,
serde) and `code-search` (**`ignore` 0.4.35 only**, `tempfile` dev-only).
JS side: `@tauri-apps/api` ^2.13, `highlight.js` ^11.11.1 (in `CodeViewer.tsx`
and chat-ui `HighlightedCode.tsx`), `@xterm/xterm` 5.5.0.

Transitive-but-present in the lockfile, via Tauri/reqwest/`ignore`:
`globset` 0.4.22, `memchr` 2.8.3, `regex` 1.13.2, `walkdir` 2.5.1, `url` 2.5.9,
`tracing` 0.1.44 (no subscriber, zero call sites in our code), `anyhow`,
`thiserror`, `uuid`, `chrono`, `windows-sys` 0.61.2, and **three** schemars
versions (0.8.22, 0.9.0, 1.2.3). Promoting these costs no new downloads —
that distinction drives most verdicts below. Genuinely absent: `similar`,
`tree-sitter`, `syntect`, `notify`, `rusqlite`, `sqlx`, `jsonschema`, `rayon`.

How we do those jobs now: search = `ignore::WalkBuilder` in
`crates/code-search` with hand budgets (64k entries, 192 MiB, 10 s, cancel
flag) plus substring `str::find`, and a hand-written exclusion list in
`path_filter.rs` over gitignore handling; diff = shelling to
`git diff --unified=3`/`--numstat -z` (`src-tauri/src/code/git.rs`), journal
records proposals not diffs; highlighting = JS `highlight.js` only;
persistence = TS IndexedDB (`taskStorage.ts`) + Rust journal files, no SQLite,
no watcher; errors = uniform `Result<T,String>` (~180 sites), no logging.

## Candidate evaluation

| Crate | Purpose | Codex use | Ours | Licence / maintained | Verdict |
|---|---|---|---|---|---|
| `ignore` | gitignore-aware walk | `file-search`; 4 manifests | **Direct** | Unlicense/MIT; 0.4.35, 2026-11 | **Keep** |
| `globset` | Glob-set matching | `protocol/permissions`, network-proxy | Transitive | Unlicense/MIT; 0.4.22, 2026-11 | **Adopt now*** (promote at next pattern use) |
| `memchr` | SIMD byte search | rollout, message-history, ollama | Transitive | Unlicense/MIT; 2.8.3, 2026-07 | **Adopt now*** (promote only in byte scanners) |
| `regex` | Linear-time regex | 18 manifests, only 8 `use` files | Transitive | MIT/Apache; 1.13.2, 2026-11 | **Later** — regex search mode |
| `similar` | Text diff | `apply-patch` (`TextDiff::from_lines`); 5 manifests | Absent | Apache-2.0; latest 3.2.1, Codex pins 2.7.0 | **Later** — first in-memory diff |
| `tree-sitter` | Incremental parsing | `apply-patch` only (bash/PowerShell invocation parsing); runtime+grammars exact-pinned | Absent | MIT; 0.27.2 needs Rust 1.90 | **Later** — structural patch parsing only |
| `syntect` | Sublime highlighting | `tui` only, `regex-onig` feature | Absent | MIT; 5.3.0, updated 2025-09 | **Never** |
| `notify` | FS events | Dedicated `file-watcher` crate (coalescing, ref-counted subs); 5 manifests | Absent | CC0-1.0; latest 9.0.0, Codex pins 8.2.0 | **Later** — external-change refresh |
| `rusqlite` | Sync SQLite | **Unused by Codex** | Absent | MIT; 0.43.0, 2026-11 | **Later** — if Rust-side DB designed |
| `sqlx` | Async checked SQL | thread-store/app-server; 7 manifests, 49 uses; bundled SQLite, git-forked subcrates | Absent | MIT/Apache; 0.9.1 needs **Rust 1.94 > our 1.92** | **Later** — after MSRV/storage decision |
| `schemars` | Derive JSON Schema | 28 manifests, 112 uses (tool schemas) | Transitive ×3 | MIT; 1.2.3, 2026-10 | **Later** — Rust-generated tool schemas |
| `jsonschema` | Schema validation | **Unused** (hand-rolled internal types) | Absent | MIT; 0.64.1, 2026-12 | **Never** for now |
| `tracing` | Structured logging | 82 manifests, 298 uses, +subscriber/appender/otel | Crate only, no subscriber | MIT; 0.1.44, 2025-12 | **Later** — with a bounded/redacting sink design |
| `url` | WHATWG URLs | 36 manifests, 95 uses | Transitive; we use `reqwest::Url` | MIT/Apache; 2.5.9, 2026-11 | **Adopt now*** (promote) |
| `rayon` | Work-stealing parallelism | **Zero uses** in 136 crates | Absent | MIT/Apache; 1.12.0, 2026-04 | **Never** (until profiling demands it) |
| `tempfile` | Temp dirs | 89 manifests, unconditional | Direct, **linux-only** | MIT/Apache; 3.27.0, 2026-03 | **Adopt now*** — widen cfg before win/mac checks |
| `windows-sys` | Windows FFI | 17 manifests, 140 uses (job objects) | Transitive 0.61.2 (=Codex pin) | MIT/Apache; latest 0.101.0 | **Later** — named `cfg(windows)` feature only |
| `libc` | Unix FFI | 29 manifests (sandbox/signals) | Direct, `cfg(unix)` | MIT/Apache; lock 0.2.191 | **Keep** |
| `anyhow`/`thiserror` | Errors | 74 / 46 manifests | Transitive only | MIT/Apache, active | **Later** — new crates only, no retrofit |
| `walkdir`/`glob` | Walk/glob | 5 manifests / code-mode-protocol | Transitive | Unlicense-MIT / MIT-Apache | **Never** direct — `ignore` supersedes |
| `uuid`/`chrono`/`time` | IDs/dates | `v7` ids, persisted timestamps; 35+ manifests each | Transitive | Apache/MIT; MIT/Apache | **Later** — when Rust mints ids/times |

\* "Adopt now" = promote/widen at the next change to that area, not today.

**Details.** `ignore` is the model adoption — already in the right crate,
with our own credential exclusion layered over gitignore semantics; Codex's
`file-search` adds `nucleo` fuzzy matching we have no occasion for yet.
`globset` promotion is free (Codex compiles permission globs with it in
`protocol/src/permissions.rs`). `memchr` only pays where we scan raw bytes
(Codex: `memrchr` in rollout scanning, `memmem::Finder` in listing);
`str::find` already uses it internally. `regex` is Codex's most-declared-
least-used crate here — its hot paths are substring scans and shell `rg` —
and ours needs a designed regex mode (pattern limits, timeouts) before
promotion. `similar`: Codex renders patch results with `TextDiff::from_lines`;
our `git diff` on a real tree is stronger evidence, so `similar` waits for
in-memory diffs — notably proposed-file overlays, which `code-search` already
carries as a `BTreeMap<PathBuf,String>`. (Codex also declares `diffy`; two
diff libraries is a warning, not a shopping list.) `tree-sitter`'s only Codex
use is parsing bash/PowerShell *invocations* in `apply-patch` — not code
understanding, no AST navigation — and each grammar is a version-locked
separate crate (`tree-sitter-powershell = "=0.26.4"`). `syntect` is
TUI-terminal highlighting (`regex-onig` → C Oniguruma, slowest-moving crate
here); a webview already has `highlight.js`, so Rust syntect would duplicate
a working JS pipeline at C-build cost: never. `notify`: the transferable
Codex asset is the coalescing/ref-counting/ancestor-fallback layer in
`file-watcher`, not `RecommendedWatcher` itself; we have no refresh loop for
it to feed yet. SQLite: Codex chose `sqlx` for thread-store metadata but pins
exact versions and a patched `libsqlite3-sys` over a WAL-reset corruption
bug — that scar tissue is the price list. Our split persistence (IndexedDB +
journal files; maps say keep journal format stable) argues rusqlite-first
*if* a Rust-side store is ever designed — sync API matches our sync Rust,
no build-time DB — with sqlx only if async + compile-time checking are
required and the 1.94 MSRV is accepted. `schemars`: Codex derives tool
schemas but feeds them into its own controlled `JsonSchema` types; ours live
in backend/TS today, and our lockfile already holds three schemars majors —
adopt the Tauri-aligned 1.x when Rust generates schemas. `jsonschema`
validator: unused by Codex, unneeded for trusted inputs — never for now.
`tracing`: facade alone is dead code; Codex pairs it with subscriber, file
appender, OpenTelemetry. We have no sink and no redaction policy (set-two
`d2` warns via archived OpenCode's unredacted dumps) — adopt only as a
designed observability slice, and skip the otel exporter. `url`: we already
parse via `reqwest::Url` in preview/browser/github code; naming `url` 2.5.9
directly is manifest-only and removes coupling to reqwest's re-export.
`rayon`: zero Codex uses — `ignore`'s internal threads and tokio cover
parallelism; never without a profiled, owned hot loop. `tempfile`: correct
crate, wrong cfg — widening beyond linux is owed before Windows/macOS checks
compile-fail on the checkout snapshot code. `windows-sys`: Codex names it for
sandbox job objects we don't build; stays transitive until a named Win32
feature, then minimal features only. `anyhow`/`thiserror` and
`uuid`/`chrono`: both pairs are Codex's boundary/library and id/timestamp
patterns, both already transitive; our `Result<T,String>` is a legitimate
Tauri-boundary contract, so adopt typed errors only inside *new* crates and
promote id/time crates when Rust mints them locally. `walkdir`/`glob`:
dominated by `ignore`/`globset` respectively — never direct. (Ripgrep's
`grep-searcher` crates are likewise unused by Codex; see Open questions.)

## Activation occasions

| Occasion | Crate | Effect |
|---|---|---|
| Search run in Code (today) | `ignore` (have) | Budgets/cancel apply; gitignore honoured |
| Exclusions become user globs; raw-byte scanning added | `globset`, `memchr` promoted | Expressive filters / faster scans, no new UX |
| Regex search mode ships (future) | `regex` promoted | Pattern errors join existing budget UX |
| Proposal diff without a git tree (overlays) | `similar` | In-memory diff rendered, journalled as today |
| Model patch text parsed structurally (future apply) | `tree-sitter` + 1 grammar | Heredoc/invocation extraction in apply path |
| External file changes auto-refresh UI (future) | `notify` + coalescing layer | Tree/proposal state refreshes, debounced |
| Session indexing designed into Rust (future) | `rusqlite`/`sqlx` | Rust metadata queries; formats stable until migration designed |
| Rust generates tool schemas (future) | `schemars` 1.x | Schemas from types; backend contract unchanged |
| Field diagnostics slice (future) | `tracing` + subscriber | Bounded, redacting logs; no network export |
| Next URL-import change; next checks change | `url` promoted; `tempfile` cfg widened | Manifest-only; win/mac checks compile |
| New crate cut / Rust mints ids | `thiserror`, `uuid`, `chrono` | Internal rigour; String at Tauri boundary |

Negative space: no current or planned occasion activates `syntect`
(JS does it), `rayon` (tokio/`ignore` do it), `jsonschema` (serde+backend
do it), or `walkdir`/`glob` (`ignore` does it).

## Risks

**Supply chain.** 525 packages vs Codex's 1,510 is a feature: audit surface
is ours to grow carefully. Promotions of already-compiled pure-Rust crates
(`url`, `globset`, `memchr`, `regex`, `tracing` facade) add naming, not
exposure. Step-changes come from C-backed/macro-heavy crates: tree-sitter
(C core × per-language grammars, exact-pin discipline), syntect (Oniguruma),
rusqlite/sqlx (bundled SQLite — Codex's WAL-bug pins and git-forked sqlx
subcrates are the warning; treat SQLite version as a security pin),
sqlx macros (slow builds, build-time DB access). Pre-existing hygiene debt
to clear at the next lockfile touch: base64 at two majors, schemars at
three — dedupe before either becomes direct. Codex's central pins +
`deny.toml` are the model once we pass ~10 direct deps.

**Compile time / size.** Promotions ≈ free; `similar` small pure Rust;
`notify` adds per-OS watcher backends + a thread. Tree-sitter is the
expensive one: a grammar per language, each compiled, lockstep versions.
Sqlx macros tax every build and may need offline query data for hermetic CI.
Syntect+onig compiles C and drags theme/syntax data. Rule: a crate taxing
every build for a single-mode feature belongs behind a feature flag or in
its own crate — as `ignore` already is in `code-search`.

**Platform cfg & MSRV.** Our seams are `cfg(unix)` libc, linux-only
tempfile/checks, `cfg(windows)` terminal stubs. New crates must slot in:
`windows-sys` only `cfg(windows)` with named features; `notify` backends
differ per OS (the coalescing layer absorbs it); C-backed crates multiply
Windows `cc` pain for a Linux-first product. MSRV 1.92 admits similar 3.x
(1.85), notify 9 (1.91), tree-sitter 0.27 (1.90) — but not sqlx 0.9.1
(1.94). All licences are permissive and free (MIT/Apache/Unlicense/CC0);
the one copyleft-adjacent Codex crate nearby is `nucleo` (MPL-2.0 fuzzy
finder) — conscious choice required if ever adopted. Real constraint is
audit attention, not money.

## Recommended minimal set + when to add each

**Keep today, unchanged:** tauri, reqwest-rustls, tokio, serde(_json),
base64, sha2, futures-util, httpdate, rfd, portable-pty, libc (unix),
ignore (code-search), tempfile (linux). Complete for all shipped features.

**Promote at next touch (zero new downloads):** `url` (first URL-import
change); `tempfile` cfg widened (next checks change or first win/mac build);
`globset`/`memchr` (only inside a change that adds globs/a byte scanner).

**Add only when its occasion ships:** `similar` → first in-memory proposal
diff (start on Codex-proven 2.x behaviour, test-pinned); `notify` → external-
change refresh (current major then; coalescing layer designed first);
`tree-sitter`+grammar → structural patch parsing (lockstep pins);
`rusqlite` or `sqlx` → approved Rust-side storage design (sync-vs-async
decided first; MSRV + bundled-SQLite pins); `schemars` 1.x → Rust tool
schemas; `tracing`+subscriber → observability slice (no otel exporter);
`regex` → regex search mode; `thiserror`/`uuid`/`chrono` → new crates /
local ids; `windows-sys` → named Win32 feature, minimal features.

**Never for this product shape:** syntect, rayon, jsonschema,
walkdir/glob as direct deps.

Sequencing rule for future slices: re-check this table, then adopt exactly
one row with `cargo tree` evidence (promotion vs addition), a licence/MSRV
line, and stated cfg placement. That is "inspect before adding," mechanised.

## Open questions / unverified claims

1. **No Tavily/web corroboration** (search failed HTTP 402). Licence/MSRV/
   maintenance facts are crates.io-API-only, 2026-12-06; downloads used as
   exposure proxy, not quality proof. Re-confirm at adoption time — latest
   versions already drift past Codex's pins (similar, notify, sqlx,
   tree-sitter).
2. **Why Codex declares `regex` in 18 manifests but imports it in 8 files**
   is unverified (dev convenience? `regex-lite` substitution?). Only the
   negative claim — hot search paths don't need it — is relied on.
3. **Ripgrep's `grep-searcher` crates were not evaluated** (Codex doesn't
   use them). Whether they'd beat our substring+budget scan for regex mode
   is open; belongs to that future design.
4. **Compile-time/binary deltas are unmeasured** (documentation-only scope;
   nothing was added or built). Any adoption of C-backed crates needs
   measured Linux+Windows builds first.
5. **`notify` 9 vs Codex's 8.2** breaking changes and per-OS watcher
   behaviour unassessed; only Codex's coalescing *behaviour* is endorsed.
6. **rusqlite-vs-sqlx is undecided** — no storage design exists; sqlx
   0.9.1's Rust-1.94 MSRV vs our 1.92 and bundled-SQLite CVE pinning are
   noted, not resolved.
7. **Zed's Rust crates were not inspected** (set-two `p6` covers its
   ACP/thread model, not its manifest). A Zed comparison is a separate pass.
8. **Lockfile duplication causes unexplored**: which internals pin schemars
   ×3 and base64 ×2 was only partially traced; dedupe feasibility needs a
   `cargo tree -d` attempt before promising it.
9. **Tauri-plugin ecosystem was out of scope.** This map covers library
   crates, not `tauri-plugin-*` crates (fs, shell, dialog, store, updater).
   Our current tree uses only core Tauri plus `rfd` directly — no plugins —
   consistent with the maps' rule that capabilities stay Rust-side,
   default-off, and cookies never reach webview JS. Any future plugin
   (e.g. a store or updater) needs its own inspection pass: plugin crates
   widen the JS-visible command surface, which is a security decision
   before it is a dependency decision, and none is recommended here.
10. **Version numbers are a snapshot, not a pin recommendation beyond
    where stated.** Where Codex's pin and crates.io latest differ
    (`similar`, `notify`, `tree-sitter`, `sqlx`), this map recommends
    starting from Codex-proven behaviour and deliberately choosing — not
    because older is inherently safer, but because a reference project's
    tested combination is evidence, whereas latest-on-the-day is not.
    Each adoption should record its chosen version and the reason in the
    adopting change itself.
