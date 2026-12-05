# Engineering deep map — index (set three)

Status: **complete set, agent-written.** Date: 2026-12-06.
Scope: documentation/research only. No product code changed.

This third set goes *deep* on the engineering foundations a powerful programmer agent needs, extending [set one](../reference-agent-map/README.md) (18 component maps of Codex/DeepSeek/OpenCode) and [set two](../second-agent-map/README.md) (6 more products + 10 UI/UX maps + 3 deep passes). Per your direction: agent loop, code search, context windows across models, where models are chosen, Windows/Linux/macOS, required crates, large-project folder structures, when to create separate crates and when to start producing code, Cursor's and Windsurf's powerful features, parallel file editing, system prompts, efficiency/memory, terminals, and browser — preview-link tier kept distinct from full browser control.

## Foundations for a large project

| # | Topic | Headline |
|---|---|---|
| [01](01-folder-structure-large-projects/map.md) | Folder structures of very large agent projects | Codex 182 crates/185 Bazel targets, DeepSeek 257 packages, current OpenCode ~36 leaves, Cline/Aider/Continue compared. For us: conservative, pain-proven only — root Cargo workspace, split the 513-line `useCodeSession.ts`, one protocol home, `tests/` homes; no Bazel/Turbo/`apps/` monorepo at current scale. |
| [02](02-rust-crates-dependencies/map.md) | Required Rust crates | Our lockfile already compiles most candidates transitively — adoptions are mostly promotions (`url`, `globset`, `memchr` first). Occasion-gated later: `similar`, `notify`, `tree-sitter`, `rusqlite`/`sqlx` (sqlx 0.9.1 needs Rust 1.94 > our 1.92 MSRV). Never: `syntect`, `rayon`, `jsonschema`, direct `walkdir`. Base64 exists at two majors (debt noted). |
| [03](03-cross-platform-win-linux-mac/map.md) | Windows / Linux / macOS | Full subsystem×OS matrix. Our check runner is **Linux+bwrap only** today (`checks/mod.rs` empty elsewhere); macOS Seatbelt port and Windows options mapped; unsigned-installer signing/notarization roadmap; GUI `PATH`, ConPTY, reserved names, `/private/tmp` covered. |
| [15](15-best-practices-large-agent/map.md) | Best practices, large agents | 18-practice catalog staged now/later/never for our scale; AGENTS.md compared three ways (DeepSeek 155-line root+subtrees, Codex micro-files only, ours 36 lines with named gaps); protocol versioning regimes (ACP major-integer vs Codex `experimentalApi` vs internal-only). |
| [16](16-crate-split-plan-ours/map.md) | Crate-split plan for desktop-tauri | **Decision: start feature code after P0 baseline, in the current monolith**, under seam discipline. Extraction only at P6, trigger-gated: `code-core` → `code-review` → `code-vcs` (~2,200–2,500 of 3,957 lines). `code-runtime` and `agent-client` rejected as proposed. Measured module inventory included. |

## Agent core, in depth

| # | Topic | Headline |
|---|---|---|
| [04](04-agent-loop-deep/map.md) | Agent loop | Stop/budget/loop-detection per product (incl. our `MAX_ROUNDS=24`, Rust `CALL_LIMIT=320`); three-layer retries with cancellation-wins; one-active-run admission everywhere; steering only at step boundaries (Codex preempt token the lone exception). |
| [05](05-code-search-deep/map.md) | Code search | Modes compared (literal/regex/AST/semantic/BM25/LSP). Verified our WIP bug: UI path drops `proposed` flag and passes empty overlay, cancellation unreachable. Plan keeps native crate, separates collection from retention, bars server indexes without recorded decision. |
| [06](06-context-windows-models/map.md) | Context windows across models | Date-stamped, evidence-tiered table (Claude 5.x/4.x, GPT-5.x, Gemini, DeepSeek V4, Qwen3, Llama/Mistral, Ollama tiers); nominal-vs-effective window; token-vs-byte counting; our 148,000-byte cap kept as outer bound with soft trigger → prune → checkpoint → synthesis phases. |
| [07](07-model-selection-places/map.md) | Where models are chosen | Catalog anatomy, tri-state `tools`/`configured` filtering in `useCodeAccount`, smallest-route `codingInputTokens`, per-task persistence, account-vs-local unavailable asymmetry; Nemotron claim found *absent* locally — flagged unverified. |
| [08](08-system-prompts-deep/map.md) | System prompts | Layering/precedence (`AGENTS.override.md` first in Codex and ours), injection framing, prefix-cache invalidation economics, account-vs-local asymmetry (backend rejects client system prompts; local re-reads per turn). |
| [09](09-parallel-file-editing/map.md) | Parallel file editing | Three senses of parallel kept distinct (tool calls / sub-calls / worktree agents). Conflict taxonomy C1–C7, detection ladder mtime→CAS; **no examined system has multi-file atomicity**. Our plan: parallel reads behind tickets → write concurrency only with byte-exact CAS + disjoint paths → agents only via worktrees. |
| [10](10-efficiency-memory/map.md) | Efficiency & memory | Token economics (cache reads 0.1×, writes 1.25–2.5×), RAM/disk budgets, retention; grep-188k-vs-LSP-33k claim marked unverified (contradicted as established fact locally); Ollama 4096-fallback vs documented 2048 default gap noted. |

## Surfaces a programmer lives in

| # | Topic | Headline |
|---|---|---|
| [11](11-terminals-deep/map.md) | Terminals | PTY vs pipe, owner-scoped sessions, readiness polling, ConPTY/OSC 133, dev-server lifecycle; our user/agent shell separation verified in code. |
| [12a](12a-browser-preview-link/map.md) | Browser preview (link-in tier) | **This is our tier** — three-rights boundary (human drives / fixed host JS / bounded validated return), origin lock, no-IPC label gate. Improvements listed that stay inside the tier. |
| [12b](12b-browser-control-tiers/map.md) | Browser control tiers | T0 preview → T1 observe → T2 act local → T3 hosted. Tauri webviews have **no CDP parity**; recommendation: stay T0/T1-lite, 7 prerequisites before T2, T3 rejected on free-tier cost. |
| [13](13-cursor-powerful-features/map.md) | Cursor's powerful features | Resolved: server embeddings *removed* → on-machine Instant Grep; Memories shipped then removed (Nov 2025) → explicit Rules; Tab acceptance-model (show-nothing first-class); parallel agents compare-only best-of-N; pricing timeline with Dec-2026 conflicts flagged. |
| [14](14-windsurf-powerful-features/map.md) | Windsurf's powerful features | Fast Context/SWE-grep evidence-tiered (RL recipe real, tok/s claims vendor-disclaimed); Cascade invisible planner vs Devin Local external plan artifact; tool-cap 20/25/40 contradictions carried, not resolved by fiat. |

## What this means for starting code

Per `16` (the decision map): **you do not need the crate split first.** After P0 (visual baseline + frozen contract checklist in `docs/code-agent-redesign.md`), feature code starts in the current structure under five seam rules — keep module boundaries clean (`paths`/`journal`/`changes` pure-ish, dispatch/store in host), no new dependencies without an occasion trigger from `02`, no protocol/server crates. Extraction at P6 only when triggers fire (second consumer, measured test-loop pain, size/churn, audit need).

Per `15`: expand our `AGENTS.md` (~120–180 lines), lite decision notes, miniature replay harness (`d3` design from set two), prompt pins, coded errors + retry table, short `SECURITY.md` — staged now/later/never, explicitly *not* importing Codex/DeepSeek apparatus wholesale.

## Boundaries held

Documentation only (`docs/engineering-deep-map/`); static source/doc reading; no live models, builds, installs, or billable requests; Tavily/web failures (402/432 quota) disclosed in-map with fallbacks to official fetches; conflicting figures quarantined as unverified instead of tabulated as fact. Total research corpus now: **54 maps** across the three sets, plus Tavily input (set one `00`).

## Next step

Pick the first slice (redesign P1 shell is the doc's recommendation) and I'll write the behavior-level plan — current code traced end to end, gaps from these maps, exit criteria — before any implementation.
