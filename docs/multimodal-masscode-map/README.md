# Multimodal + mass-code map — index (set four)

Status: **complete set, agent-written, incl. Tavily supplements.** Date: 2026-12-06.
Scope: documentation/research only. No product code changed.

Extends [set one](../reference-agent-map/README.md) (18), [set two](../second-agent-map/README.md) (19), [set three](../engineering-deep-map/README.md) (17): **66 maps total.** This set covers the two gaps identified afterwards: (1) multimodal input/output — text-only, images, PDF, other files, agent-sent media, attach UX, per-model modality matrix; (2) mass agent-written production code — Bun's Zig→Rust port, other large rewrites, big-company practice, PR-factory mechanics, and a rewrite playbook for our own complete Code-mode rewrite.

**Tavily note:** the first passes ran under an exhausted quota (HTTP 432) and fell back to direct official-page fetches — often stronger evidence than snippets. After the key rotation (verified working), **8 append-only Tavily supplements** were added (`## Tavily supplement — 2026-12-06 (rotated key)`): set-four `01,02,03,04,06,07` + set-three `06,10`. Maps whose fallback evidence was already primary-grade (Bun via GitHub API, PR factories via official docs) were deliberately not redone.

## Multimodal (01–07)

| # | Topic | Headline |
|---|---|---|
| [01](01-input-text-only/map.md) | Text-only input | Three senses disambiguated (native text-only vs text-request vs pipeline-converted). Frontier lines are vision-capable in 2026; text-only survives in split families (DeepSeek V4-Pro vs Flash) and local Ollama majority. Ollama silently ignores images on some text models (verified case) — capability-check via `/api/show`, never tags. Supplement: DeepSeek replaces images with `[Unsupported Image]` in Anthropic-format, 400s in OpenAI-format. |
| [02](02-input-images-vision/map.md) | Images & vision | Per-provider token math (Anthropic 28px patches, OpenAI tiles+patches with `detail:auto`→high trap, Gemini 258/tile). Supplement resolves DeepSeek (≤1024 tok/image, resize+cap, no closed formula) and hosted Qwen-VL (`h̄·w̄/token_pixels+2`, 16,384 cap); hosted≠Ollama defaults. |
| [03](03-input-pdf-documents/map.md) | PDF & documents | Native (Anthropic/OpenAI/Gemini per-page economics) vs extraction (PyMuPDF/pdfplumber/pdf.js); hybrid routing default; logical page citations. Supplement: PyMuPDF AGPL = **no** for closed distributed desktop without commercial licence; OpenAI raster size unpublished — set `detail:"low"` explicitly. |
| [04](04-input-other-files/map.md) | Audio/video/sheets/decks/archives/notebooks | Per-type pipelines table; security (zip-slip, OOXML/XXE, never-execute macros, indirect injection — enforce at tool boundary). Supplement confirms Excel limits (1,048,576×16,384), Gemini 32 tok/s audio, python-pptx `notes_slide` trap. |
| [05](05-agent-output-files-media/map.md) | Agent-sent files & media | Artifact taxonomy; model-vs-user media distinction; Redchats website `chat-ui` is ahead of our desktop snapshot (bundle download, preview tabs, sandboxed preview) — scheduled re-copy per website-first boundary, not Code-side reimplementation. |
| [06](06-file-attach-ux/map.md) | Attach UX | Entry points/limits/progress/states across products. Found in ours: paste-while-busy silently drops screenshots; upload progress plumbing exists but unwired on native path. Supplement resolves consumer limits (Claude 500MB/20, ChatGPT tiers, Gemini 10/prompt) and Cursor's correct mentions doc. |
| [07](07-model-modality-capabilities/map.md) | Modality capability matrix | Dated, tiered per-model input/output matrix + catalog schema recommendation (`vision`/`maxImages`/modality flags required from backend). Supplement resolves DeepSeek/Qwen/Mistral/Gemini caps; Llama numeric tile tokens and several PDF caps remain honestly quarantined. |

## Mass agent-written code (x1–x5)

| # | Topic | Headline |
|---|---|---|
| [x1](x1-bun-zig-to-rust-port/map.md) | Bun Zig→Rust port | Primary-verified: **one squashed PR** (#30412, 6,755 branch commits → 1 merge commit, +1,009,257 lines); peak (not sustained) 64 Claude Code instances across 4 worktrees; pre-release Fable 5 "for much of" it; 11 days to merge, ~3 months to stable 1.4; ~$165k at list pricing pre-merge; TS test suite *reused*, not ported; 19 known regressions. |
| [x2](x2-large-rewrites-cases/map.md) | Other large rewrites | Discord Go→Rust (2019 blog), Cloudflare Pingora, Twitter correction (Ruby→Scala direction), Astral `uv`, Amazon Q Java transforms (vendor magnitudes tier-C), Meta codemods. **Laravel verdict:** garbled premise — Dec 2026 Laravel Rust/Go are new parallel frameworks ("not a blind port"), FrankenPHP is Go *serving* PHP; no production Laravel-app port found. |
| [x3](x3-mass-coding-big-companies/map.md) | Big-company practice | Anthropic >80% merged lines (footnoted) + shadow Rust migration 98% tests vs ~24% parity initially; Google 74% of 595 migration changes LLM-generated (arXiv paper) with review throttling deliberate; Meta figures are *targets*; Microsoft Rust port 128 PRs/$120k tokens/96.2% cache; six-rung measurement ladder (generated→accepted→opened→merged→retained→outcome). Second pass ran on rotated Tavily key. |
| [x4](x4-parallel-agents-pr-factories/map.md) | Worktrees & PR factories | Full pipeline: decompose → claim → sandbox → worktree → draft PR → CI → review → merge queue → soak/rollback. Solo-dev minimum viable factory specified; for us: run registry over existing managed worktrees, serial apply-worktree integration, **no client-side merge queue**. |
| [x5](x5-rewrite-playbook-ours/map.md) | Rewrite playbook (ours) | "Complete rewrite" = new shell/features/state/bridge via strangler-fig behind frozen seams (34 `code_*` commands, IndexedDB `redchats-desktop-code`/histories, journal `VERSION=1`+`scope_digest` — no data migration, binary rollback). Characterisation fixtures first (hand-authored oracle, never auto-rewritten), P1–P5 behind shell flag, P6 crate moves per set-three `16`, P7 deletion. One worktree/PR per pane slice, serial merges, never a long-lived rewrite branch. `packages/chat-ui` (52,284 lines measured) explicitly **not** rewritten — it stays the synced website copy. |

## Cross-cutting answers

- **Multimodal rules for us:** capability-check before attach (never silent strip/ignore); pipeline-at-upload (sniff, strip EXIF, resize once); token estimates per modality in UI; backend must expose modality fields — currently our aggregator contract is the top unverified item (`06`/`07`).
- **Mass writing rules for us:** many agents only work with many *isolated* worktrees + one-PR-per-slice + automated gates + human seam at merge (`x1`, `x4`); Bun's 64 agents peaked across just 4 worktrees — parallelism is bounded by integration/review capacity, not agent count (`x3` review bottleneck, Google throttling).
- **Evidence discipline held:** Tavily quota failures (432) and websearch failures (402) disclosed in-map; fallbacks to primary sources noted; conflicting figures quarantined, several resolved by supplements, the rest left explicitly open. No live model/backend/Ollama runs; no billable requests.

## Next step

The research corpus (66 maps) is complete for planning. Recommended next action remains: P0 baseline + contract freeze per `x5`, then the P1 shell slice plan. Nothing in `src/`, `src-tauri/`, or `packages/chat-ui/` was changed by sets three–four (documentation under `docs/` only, plus the earlier WIP untouched).
