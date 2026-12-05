# Model modality capabilities

## Scope and sources

This map gives designers the matrix they need before any attachment UI is
designed: for each coding-relevant model family, what can be sent *in*
(text/image/PDF/audio/video), what can come *out* (text/image/audio), how
large and how expensive each non-text input is, whether tool calling
survives the presence of that input, and whether prompt caching covers
it. It builds on the two preceding maps — `06-context-windows-models`
(windows, accounting, caching economics) and `07-model-selection-places`
(where models are chosen, and how our Code path currently drops every
catalogued field except `id`, `codingInputTokens` and a tools filter) —
and answers the question those maps left open: our backend exposes
`tools` and `contextWindow`, but does it expose *modalities*, and what
silently breaks when a user attaches something the selected route
cannot actually consume?

**Local evidence (L).** Chat `ModelInfo` already carries `vision`, `pdf`,
`audio?`, `video?`, `maxImages?`, `tools?`
(`packages/chat-ui/src/shared/types.ts:19-38`) — Code discards all of it:
`CodingModel` is `{id, inputTokens?}` (`modelLimits.ts:4-7`),
`Turn.content` is a plain string (`src/code/types.ts:24-31`), the account
turn posts `{model, messages, projectContext}` only
(`accountModel.ts:93`), and Rust filters Ollama's `capabilities` on
`"tools"` only (`crates/local-model/src/ollama.rs:106-121`). Transport
ceilings bind first: 148K/68K wire bytes, 224 KiB local request
(`ollama.rs:14-15`) — one ~170 KiB raw image already exceeds the latter.


**Web evidence.** Tavily returned HTTP 432 (quota) for every query —
as in maps 06/07 — so figures come from official pages fetched directly
2026-12-06: Anthropic overview/vision/PDF (`platform.claude.com`, A);
OpenAI GPT-5.5/5.2-Codex `.md` pages, images-vision and file-inputs
guides (A); Gemini models/tokens/media/files/caching + 2.5 Pro & 3.1 Pro
pages (A); DeepSeek pricing/list-models (A); Qwen3-VL/2.5-VL and Llama 4
cards+configs (B, `huggingface.co`); Mistral launch/vision/config (B);
Ollama vision/Modelfile (B). Tiers: A = official API docs/pricing,
B = official card/vendor/runtime docs, D = third-party (Open questions
only), L = local code.

Warnings from map 06 still apply: pages describe successors beyond
the brief (Claude 5.5, GPT-5.5/6.x, Gemini 4, DeepSeek V4.1), so the
matrix records what was retrieved, not what our routes serve; and
families publishing modalities without a token formula (DeepSeek,
Llama 4, Mistral, hosted Qwen) are marked "not retrieved". Conflicts
are quarantined in Open questions, never averaged.

## Capability matrix (table with tiers/dates)

"In" is native input modality on the model's message API. PDF is listed
separately from image because providers implement it differently
(Claude: text + page image; OpenAI Responses: text + page images to
image-capable models; Gemini: a native document type). "Out" is the
model's own output modality — image/audio output almost always lives in
a *separate* model or a *tool*, which is the single most important
distinction in this table. All rows accessed 2026-12-06.

| Family / route | In: text / image / PDF / audio / video | Out | Size & count limits (retrieved) | Tokens per image / page | Tools with media input | Tier |
| --- | --- | --- | --- | --- | --- | --- |
| Claude Sonnet 5.5 / Opus 5.5 / Haiku 5.5; Opus/Sonnet 4.6–4.8; 4.5 legacy | Text, image, PDF / — / — | Text only (cannot generate/edit images) | Image ≤10 MB base64 (5 MB Bedrock), ≤8000×8000 px; 600 images/request (100 on 200K-window models), 20/claude.ai turn; >20 images ⇒ stricter per-image dimension (~3000 px safe bound); 128 MB request. PDF ≤600 pages/request (100 if window <1M) | Image: 28×28 px patches, `⌈w/28⌉×⌈h/28⌉`; standard tier ≤1568 visual tokens & ≤1568 px long edge, high-res (Claude 4.7+) ≤4784 tokens & ≤2576 px; oversized downscaled except `tool_result` screenshots, which are rejected. PDF page: ~1500–3000 text tokens + page image ≤1568 visual tokens | Tool use on Messages API; images inside `tool_result` count toward the many-image threshold; tools recommended to extract from PDFs | A |
| GPT-5.5 / GPT-5.4 (and 5.6/6.x pages retrieved) | Text, image; PDF via Files/Responses `input_file` / — / — | Text natively; image only via `image_generation` tool (separate GPT Image model) | Images: PNG/JPEG/WebP/non-animated GIF, ≤512 MB total payload, ≤1500 images/request, ≤30,000 patches/image hard reject. No per-model PDF page/size cap retrieved | Patch-based (5.2+): 32×32 patches × model multiplier (1.2 for 5.2–5.6/6-astra); 5.5 `high` ≤2500 patches/≤2048 px, `original` ≤10,000/≤6000 px; `low` ≤512×512 (5.5); 5.4 `auto`=`high`, 5.5 `auto`=`original`. Tile-based (5.1/4.1/4o): base + per-tile, `low`=base only. PDF: extracted text included regardless of `detail`; page-image budget by `detail` (auto/low/high) — exact per-page tokens not retrieved | `function_calling`, web/file search, code interpreter, hosted shell, computer use, image generation (5.5 page); Codex variants omit some hosted tools | A |
| GPT-5.2-Codex / GPT-5.1-Codex | Text, image; PDF as above / — / — | Text (image via tool where listed) | As GPT-5.x above; Codex window 400K, max input 272K | 5.2: 2048 px max dimension, 6144-patch budget, no `original` detail | Responses API functions, web search, hosted shell, skills | A |
| Gemini 2.5 Pro / 3.1 Pro Preview / 3.x Flash | Text, image, PDF, audio, video | Text (image/audio via separate Nano Banana / TTS / Live models) | Images ≤3600 files/request; inline total request ≤20 MB (Files API above). Video ≤10/request (2.5+), ≤3 h at low res / ≤1 h high res on 1M models. Audio ≤9.5 h/prompt, downsampled 16 Kbps mono. Files API: 2 GB/file, 20 GB/project, 48 h retention | Image: 258 tokens if ≤384 px both dims, else 768×768 tiles × 258. Video: ~100 tok/s low-res / ~300 tok/s high-res at 1 FPS static (≈263 tok/s headline), agentic mode variable, up to 88% fewer. Audio: 32 tok/s. PDF/page formula not retrieved (use `count_tokens`) | Function calling, code execution, file search, URL context (supported badges on model pages); tool tokens reported separately (`total_tool_use_tokens`); `media_resolution` caps tokens/frame | A |
| Gemini 4 Carbon/Neon/Hydrogen | Text, image, audio, video, documents (PDF, Office, OpenDocument) | Text | As 2.5/3 above; shared 1M pool (see map 06) | As above; agentic video on Carbon/Neon/Hydrogen + 3.8/3.6 Flash onward | Function calling (family, A via tokens page) | A |
| DeepSeek V4.1-Flash (`deepseek-flash`) | Text, **image** | Text | Not retrieved (no image size/count on pricing or list-models pages) | Not retrieved — no published per-image formula | Tool calls ✓ (pricing page); effort levels low/high/max | A |
| DeepSeek V4-Pro | Text only | Text | — | — | Tool calls ✓ | A |
| Qwen3-VL Instruct/Thinking (8B–32B+, open weights) | Text, image, video | Text | Native context 262,144 (`config.json`), card claims expandable to ~1M; processor-configurable, no fixed max images retrieved | Processor-defined: patch 16, temporal patch 2, merge 2; preprocessor longest edge 16,777,216 / shortest 65,536 px — i.e. tokens/image is a *deployment setting*, not a model constant. Qwen2.5-VL card (B): default visual-token range 4–16384/image, examples set 256–1280 to balance cost | Agent/tool interaction claimed on card; template-level tool calling | B |
| Llama 4 Scout (17B×16E) / Maverick (17B×128E) | Text, image (no audio/video/PDF modality listed) | Text/code | Scout 10M context, Maverick 1M (card table); max images/image size not retrieved. "Long document analysis" is text-context marketing — PDF-as-file is not a listed modality | Not retrieved | Chat template handles tool cases (card); per-provider `toolCalling` flags retrieved on the card page conflict — route-dependent, see Open questions | B |
| Mistral Small 3.1 / Ministral 3 (vision variants) | Text, image | Text | 128K context (Small 3.1); image via URL or base64 `image_url`; max size/count not retrieved | Runtime-dependent: Pixtral vision encoder, patch 14, `image_size 1540`, spatial merge 2 (`config.json`) — no published tokens/image formula retrieved | Function calling (Small 3.1 launch page) | B |
| Ollama-hostable vision models (e.g. docs' `gemma4` example; any tag whose `/api/show` lists `vision`) | Text, image (`images: [base64]` on `/api/chat` message) | Text | Bounded by allocated `num_ctx` and, in desktop-tauri, by the 224 KiB local request ceiling — which binds first (L). No per-model image cap in Ollama docs retrieved | Per-model processor (as Qwen above); not catalogued by Ollama `/api/show` | Only if the same tag also lists `tools` — Ollama capabilities are per-tag strings, and `vision` + `tools` must both be present | B/L |

Reading notes. **PDF is three features**: Claude = text + page image,
no PDF fee (A); OpenAI Responses = same for PDFs but **text only for
non-PDF documents** — embedded `.docx`/`.pptx` charts reach the model
as nothing (A); Gemini = first-class document type (A). **Audio/video
exist only on Gemini** among hosted families above; elsewhere audio
is a separate endpoint the mainline page lists as *not supported*
for that model (A). **Output modality is the trap**: Claude "cannot
generate… images" (A), OpenAI image-out is a tool on a different
model, Gemini image/audio-out is the Nano Banana/TTS/Live lines.
Merging image-in and image-out into one `vision` flag lies.


## Economics per modality

Media tokens are billed as ordinary input tokens on every hosted
family retrieved — there is no separate "image price" except where a
separate image-*generation* model is invoked — but the *count* formulas
differ enough that a byte-based budget (map 06) misprices them in both
directions.

**Images.** Claude 1000×1000 = 1,296 tokens on both tiers; 1920×1080
= 1,560 standard / 2,691 high-res; 4K = 4,784 (A) — at Opus 5.5's
$4/MTok, ~$19 per thousand 4K images. OpenAI 1024² at `detail:high` =
1,229 tokens (1.2× multiplier); 2048² shrinks to the 2,500-patch
budget = 3,000 (A). Gemini: 258 tokens flat ≤384 px, 258/tile above,
≤3600 images/request (A). Consequence: **downsampling before send is
a pricing control**, and providers silently downscale oversized
images (Claude, OpenAI within budgets, Gemini `media_resolution`,
Qwen processor pixels) — except Claude `tool_result` screenshots and
OpenAI >30,000 patches, which are *rejected*. Acceptance never means
"full resolution was seen".

**PDF/documents.** Claude: 1500–3000 text tokens/page *plus* ≤1568
page-image tokens — a dense 100-page PDF is ~300K–450K tokens (A).
OpenAI: text always included; page images scale with `detail` (A) —
lowest detail preserving needed tables/charts is the cheap correct
setting. Gemini: no per-page figure retrieved; `count_tokens` only
(A). Locally the same tokens consume allocated context; Qwen2.5-VL
frames its 256–1280 visual-token range as a speed/memory dial (B).

**Audio/video.** Gemini audio ≈1,920 tok/min (32 tok/s); video
≈6,000/min low-res / ≈18,000 high-res static at 1 FPS, but 1,500–3,000
per 60 s agentic (A). That ~88% spread is a *mode choice* — it belongs
in the catalog as a field. No other retrieved family accepts
audio/video natively.

**Caching per modality.** Anthropic: full prefix (tools/system/
messages) is cacheable — including image/PDF blocks — 5-min TTL
refreshed on use, reads 0.1× (exceptions: 2.5% Fable 5.2/5.1, 5%
Opus/Sonnet 5.5); but base64 images re-ship every turn unless the
Files API `file_id` form is used (A). OpenAI: automatic, cached input
10% on both retrieved pages (A). Google: implicit by default on 2.5+;
Gemini 4 implicit-only, 95% discount, ≥4096-token floor, no storage
cost, and changing `thinking_level` busts 100% of prefix (A);
2.5/3 explicit caches add hourly storage (A). DeepSeek cache-hit
input is orders below cache-miss (A). Universal rules: caching is
**prefix**-based, so a mid-prefix image busts it like edited text;
aggregator preservation is unverified (map 06) — windfall, never a
budgeting assumption.

## Activation occasions (user attaches X -> model capability check)

Check at **attach time**, not send time — by then the user has
composed around media the route may drop or downscale.

| Occasion | Check | Required behaviour |
| --- | --- | --- |
| User attaches an image, selected model is text-only (e.g. DeepSeek V4-Pro, most local Ollama tags) | `input_modalities ∋ image`? Absent ≠ false (map 07) — unknown must block with "unknown", not pass | Block attach (or attach-but-disable Send) naming a remedy: pick a vision model (list candidates from catalog), or convert: OCR/crop description via a vision model the user chooses. Never silently strip to a filename |
| User attaches an image to a vision model, count/size over route limits (Claude >600, >20 with large dims; OpenAI >1500 or >30K patches) | Count + dimensions + bytes vs route limits | Offer resize/crop (state the resulting token estimate); tell the user oversized images are downscaled by the provider and coordinates may shift — except Claude tool screenshots, which must be pre-resized by us |
| User attaches a PDF | Route implements PDF as document (Claude/Gemini/OpenAI-Responses) vs text-extraction-only; page count vs cap (Claude 600/100); encrypted/password PDF rejected by Claude | State what will reach the model: "text + page images" vs "text only — charts will not be seen". For text-only routes, offer page-render-to-image conversion explicitly. Show estimated tokens *before* send (Claude: ~1.5–3K text + ≤1568 image per page) |
| User attaches audio or video | Only Gemini-class routes accept them; everything else needs transcription/extraction | Offer the explicit conversion path (transcribe via a speech model, extract frames + transcript) and label the result as derived media, with its own cost. Do not let the attachment evaporate into "the model couldn't hear it" |
| User attaches a GIF / animated image | Claude uses first frame only; OpenAI accepts non-animated GIF (A) | Warn: motion will not be seen; offer frame-strip (first/middle/last) as separate images |
| User attaches a non-PDF document with charts (`.docx`, `.pptx`) | OpenAI-Responses extracts text only — embedded images never reach context (A) | Same conversion offer as PDF row; this is the canonical *silent downgrade* — the model will answer fluently about a chart it never saw unless the UI says so |
| Model is switched mid-task with attachments already in the transcript | Re-run the attach checks against the new route (maps 06/07: switch already invalidates cache domain and can shrink the window) | If the new route lacks a modality present in history, warn *at switch time*, with per-attachment remedies; do not discover it as a send-time backend error string |
| A tool returns a screenshot/image (`tool_result`) | Route accepts images in tool results (Claude: yes, counts toward many-image threshold; oversized ⇒ rejected, not resized) | Pre-resize tool screenshots to the route's tier before returning them; a rejected tool result must surface as a tool failure state, not a dropped observation |
| Catalog refresh removes/changes a modality; healing replaces the saved model (map 07 asymmetry) | Re-validate conversation attachments against the healed model | Notice, not silent swap: name the attachments at risk. Account path currently heals silently to `models[0]` — with modalities that can mean healing from a vision model to a text-only one |
| Profile switch account ↔ local (Ollama) with attachments | Local support requires `vision` *and* `tools` in the tag's capabilities, re-checked at turn time in Rust (pattern exists for tools, `ollama.rs:176`) | Same attach-time gate locally; also enforce the 224 KiB request ceiling by resizing before the Rust bridge sees the body, so the error is "image too large for local model — resized to X" rather than the generic context-limit string |
| Fallback routing (backend/aggregator tries another model on error) | Fallback must respect the modalities/tools *of this request* | Require the backend contract: fallback candidates filtered by modality+tools (the OpenRouter `require_parameters` shape from map 07), and `servedModel` reported back. Without it, a vision request can be served by its text-only sibling and nobody can tell from the trace |

Unifying rule (map 07, per modality): **absent = unknown =
block-and-ask; explicit empty = cannot** — DeepSeek's list-models
types state exactly this (A).

## Catalog schema recommendation (fields desktop should require)

Chat `ModelInfo` has the fields but encodes them inconsistently —
`vision`/`pdf` required booleans (unknown lied into `false`),
`audio`/`video` optional, `maxImages` with no sibling limits, no
output-modality/caching/tools-with-media fields (L); Code uses none.
The backend (`/session` `modelCatalog`) should supply, per model:

- **Modalities, tri-state, split in/out.** `inputModalities?:
  ("text"|"image"|"pdf"|"audio"|"video")[]` and `outputModalities?:
  (...)[]`, where *absent = unknown* and an explicit array without a
  member = unsupported. This is DeepSeek's list-models shape verbatim
  (`input_modalities`, `output_modalities`, A) and OpenRouter's
  `architecture.input/output_modalities` (map 07). Replace the
  required `vision`/`pdf` booleans with optional tri-state fields;
  keep derived booleans client-side for existing Chat UI.
- **Tools, per media combination.** Existing `tools?: boolean` plus
  `toolsWithImageInput?`, `toolResultImages?` (screenshots back from
  tools) — Claude's page proves these are independent facts (A).
  Absent = unknown, excluded from agent defaults (map 07 plan item 3).
- **Limits per modality, nullable never invented.** `maxImagesPerRequest?`,
  `maxImageBytes?`, `maxImageDimensionPx?`, `maxPdfPages?`,
  `maxPdfBytes?`, `maxAudioSeconds?`, `maxVideoSeconds?`,
  `maxVideosPerRequest?`, `maxRequestBytes?` (transport). Every field
  optional; a missing field must render as "limit unknown", and the
  client falls back to its own transport ceilings (148K/224K bytes),
  never to an assumed provider maximum.
- **Per-image/page token accounting.** `imageTokens?: {mode:
  "fixed"|"patch-formula"|"tile-formula"|"processor-configurable"|
  "unknown", patchPx?, tokensPerTile?, multiplier?, maxTokensPerImage?}`
  — enough to estimate Claude (`28px patches, ≤4784`), OpenAI
  (`32px patches ×1.2, ≤2500/10000 by detail`), Gemini (`258/tile`) and
  to say "unknown" for DeepSeek/Llama/Mistral/Qwen-hosted. Also
  `detailLevels?` where the client must choose (`detail: low|high|
  original|auto` is a *cost* decision the client currently cannot
  even express).
- **Caching.** `promptCache?: {mode: "implicit"|"explicit"|"both"|
  "unknown", minTokens?, appliesToModalities?: boolean}` — boolean-ish
  on purpose: the client needs to know whether a stable image/PDF
  prefix will be discounted, not the discount itself.
- **Route truth.** `servedModel` echo (Chat already has `actualModel`/
  `fallbackFrom` in `MessageMeta`, L), `fallbackRespectsModalities?`,
  and per-field provenance `{source, verifiedAt}` so a Dec-2026 fact
  can be invalidated by a Jan-2027 catalog refresh instead of rotting
  in code.
- **Local derivation (no backend).** Rust `LocalModel` gains
  `vision: Option<bool>` and `tools: bool` from the same `/api/show`
  `capabilities` array it already parses — one extra string match,
  re-checked at turn time exactly like `supports_tools`. Per-model
  image-token counts for local models stay "processor-configurable/
  unknown" unless the tag's processor config is read; the 224 KiB
  ceiling is the honest local limit today.

Never require a single `vision` boolean or a unitless `maxImages`,
and never let the backend guess-fill absent fields — map 07's
failure mode 1 (absent read as true), per modality.

## Transferable plan for desktop-tauri

No new dependency or paid service; cookies stay in Rust; shared-UI
changes website-first and re-copied, per `AGENTS.md` / map 07.

1. **Stop dropping what Chat already fetches.** `useCodeAccount`
   already joins `models[]` to `modelCatalog`; retain `vision`, `pdf`,
   `audio`, `video`, `maxImages` (and map 19's `contextWindow`,
   `maxOutputTokens`, `label`) in an extended `CodingModel` beside
   `codingInputTokens`. Zero backend change; the data is on the wire
   today and discarded in the hook.
2. **One pure attach-time resolver.** `canAcceptAttachments(model,
   attachments) -> {ok} | {blocked, reasons[]} | {convert: [...]}`,
   unit-tested with tri-state fixtures (true/false/absent ×
   image/pdf/audio/video). Wire it to: attach UI (when added), model
   switch, catalog healing, and profile switch — the five occasions
   in the table above that exist *before* any attachment UI ships.
   Until attachments exist in Code, the resolver still earns its keep
   at switch/heal time for transcripts that gain attachments later.
3. **Budget media inside existing caps.** Keep the byte ceilings
   (map 06); add an estimated-media-tokens term (known formulas where
   retrieved, processor-max where configurable, bytes-only + flagged
   estimate where unknown). Media is never free in the estimate: a
   600-page PDF is a window-sized input.
4. **Backend contract ask (website repo, tracked by name).** Per-model
   tri-state `inputModalities`/`outputModalities`, per-modality
   limits, tools-with-media flags, and `servedModel`/`fallbackFrom`
   in the turn response mirroring Chat's `MessageMeta`. State the
   fallback rule explicitly: candidates must satisfy the request's
   modality+tools requirements or the turn fails visibly — a
   text-only fallback serving an image turn is a correctness bug,
   not a degradation. Until this exists, README claims must say
   modalities are *advertised*, not guaranteed (map 07 item 3
   pattern).
5. **Local Ollama: surface `vision`, enforce at the wire.** Rust:
   parse `"vision"` alongside `"tools"` in `supports_tools`-style
   helpers, return it in `LocalModel`, re-check at `turn()` before
   `/api/chat` (the existing tools re-check at `ollama.rs:176` is the
   template). Client: resize images to fit the 224 KiB request
   ceiling *before* encoding, and say so. PDF/audio/video locally =
   explicit client-side conversion (text extraction / transcription
   is out of scope for the local profile until a speech capability
   is verified — see Open questions), never a silent `images` field
   on a text-only tag.
6. **Picker honesty.** Composer select options gain modality
   annotations from the retained catalog fields (`label · vision ·
   1M`), disabled options carry `unavailableReason` (map 07 plan
   item 4), and a model that cannot accept the transcript's existing
   attachments shows why at pick time. Cost: one-time catalog
   retention; no new fetches.
7. **Tests.** Resolver tables (modality tri-state × attachment kind ×
   profile), heal-with-attachments fixtures, resize-under-ceiling
   fixtures for the local path. Pure functions; no live backend or
   Ollama needed — consistent with maps 06/07 that static reading is
   not live proof.

Not planned: raising byte caps toward media-sized windows (map 06);
per-provider image tokenizers in-client (backend/model counters);
client-side PDF rendering before the modality contract exists
(rendering for a text-only route is waste — conversion behind the
resolver's `convert` outcome only).

## Open questions / unverified claims

Quarantined — deliberately absent from the matrix above. Do not
design against any figure here until a primary page is retrieved.

1. **DeepSeek vision economics.** `input_modalities: ["text","image"]`
   for V4.1-Flash is verified (A), but no retrieved official page
   states tokens-per-image, max image size/count, PDF support, or
   whether tool calling behaves identically on image turns. The
   pricing page's "Vision ✓" column confirms the capability, not
   its cost.
2. **Hosted Qwen modality limits.** Open-weight Qwen3-VL processor
   configurability is verified (B); DashScope/QwenCloud hosted
   per-image tokens, max images, PDF page caps and video duration
   limits were not retrieved from a primary Alibaba page (same gap
   as map 06). Third-party figures circulating for these routes
   conflict and are not tabulated.
3. **Llama 4 tool calling and image budget.** Card-level input/output
   modalities and context lengths are verified (B); max images,
   tokens/image, and whether hosted routes support tool calling
   reliably are not — the retrieved card page itself shows
   conflicting per-provider `toolCalling` flags (D-tier provider
   metadata), which is evidence of route variance, not of either
   value.
4. **Mistral per-image cost and PDF.** Vision input and function
   calling are verified (B); max image bytes/count, tokens/image
   under the runtime's tiling, and native PDF support were not
   retrieved. Small 3.1 ≠ hosted `mistral-small-latest` limits.
5. **Gemini PDF caps and one same-page conflict.** PDF is a listed
   input type (A), Files API generic limits are verified (2 GB/file,
   20 GB/project, 48 h, A), but no per-model PDF page cap was
   retrieved. Separately, the video-understanding guide's summary
   table (`inline <100MB`) conflicts with its own inline section
   (`<20MB total request`) on the same primary page — both are
   quoted in the research notes of this map's sources and neither
   is used as a design limit here; treat 20 MB total-request as the
   conservative inline bound until Google reconciles it.
6. **OpenAI PDF page-image tokens and PDF size/page caps.** `detail`
   semantics and text-always-included are verified (A); an exact
   per-page token budget by detail level and PDF-specific
   page/size caps under `input_file` were not extracted. The
   512 MB / 1500-image figures in the matrix are the *image-input*
   requirements, not a PDF guarantee.
7. **Anthropic audio/video negative.** "Text and image input" for
   all current models (A) is treated as audio/video unsupported on
   the Messages API. No retrieved page states a planned
   audio/video modality; if the backend catalog ever claims
   `audio: true` for a Claude route, that claim needs a primary
   source before the client trusts it.
8. **Ollama per-tag vision inventory.** The `vision` capability
   string and `images` API shape are verified (B/L); which current
   library tags carry `vision` (and `vision`+`tools` together),
   their image-token behaviour, and the new Speech capability's
   scope were not enumerated per tag in this pass. No local Ollama
   instance was queried; local claims are code readings plus docs.
9. **Our aggregator's modality behaviour — the load-bearing unknown.**
   Whether `/api/agent/turn` preserves images/PDF page-images
   end-to-end (vs extracting text server-side), which route types
   it can select, whether fallbacks respect modalities, and whether
   cache discounts survive routing cannot be decided from this
   repository (website backend out of scope, no live call made) —
   identical in kind to map 06 question 2 and map 07 question 4.
   Plan item 4 is blocked on this answer, and every "advertised"
   modality in `/session` must be read as unverified until it lands.
10. **Tavily unavailable throughout** (HTTP 432). Aggregator-only
    figures were not used even as cross-checks for modality limits.

## Tavily supplement — 2026-12-06 (rotated key)

Append-only supplement to the Open questions above. The rotated Tavily
key worked (no HTTP 432): 5 `tavily_search` queries followed by
`tavily_extract` on the best official results, all accessed
**2026-12-06**. Only the six quarantined items named in the task are
addressed; Open questions 6–10 are unchanged. Tiers as defined at the
top of this map (A = official API docs/pricing, B = official
card/vendor docs). No third-party (D) figure below is used as a design
number. Retrieved pages again describe successors beyond the brief
(Qwen 3.5–4.x, Mistral Large 3/4, Gemini 4), so "resolved" means a
primary page now states the figure — not that our routes serve that
model today.

### 1. DeepSeek vision economics — RESOLVED for `deepseek-flash` (A)

- **Tokens/image:** images are billed with text tokens; every image is
  resized before inference (below ~544×544 px scaled up, larger scaled
  down to a total of roughly 1300×1300 px, aspect ratio preserved),
  giving an **upper bound of 1024 tokens per image**. A 2000×2000 and a
  5000×5000 image cost the same after resizing. Each image in a
  multi-image request is counted independently — there is no separate
  multi-image formula. The site's image token calculator is an
  estimate only; API `usage` is the source of truth.
- **Detail:** `detail: "low"` downscales to 512×512 (cheaper);
  `"high"`/`"original"` keep the original; `"auto"` currently equals
  `"original"`.
- **Limits:** JPEG/PNG/GIF/WebP; **600 images/request**; max dimension
  8192 px/side, dropping to 4096 px/side when a request contains ≥15
  images; 32 MiB max single image via base64/external URL, 64 MiB via
  Files API `file_id`; 48 MiB request body; totals 64 MiB without
  `file_id` images / 200 MiB including them; external URL ≤8192 chars.
- **Tools/media:** images are supported in `user`, `system` and
  `tool` messages (an image in an `assistant` message returns 400) —
  image-bearing tool results are at least a defined shape on this API.
- **Superseded figure, do not average:** the DeepSeek-V4-Flash-
  Vision-Exp announcement (2026-08-21) said "up to 384 tokens each"
  for that experimental model. The current Vision guide states the
  exp model is retired and its requests are served by the latest
  Flash model, whose stated bound is 1024. Use 1024 for
  `deepseek-flash`; 384 is an exp-era figure, not a competing design
  value.
- **Still unverified:** PDF support. The Vision guide lists image
  formats only; no PDF modality, page cap or per-page cost was stated
  on the retrieved page. Do not infer PDF-as-image support.

Sources (A, accessed 2026-12-06):
<https://api-docs.deepseek.com/guides/vision>;
<https://api-docs.deepseek.com/news/news260821>;
<https://api-docs.deepseek.com/quick_start/pricing>.

### 2. Hosted Qwen (Alibaba Model Studio / DashScope) — image/video RESOLVED, PDF still unverified (A)

- **Tokens/image:** `Image Tokens = h̄ × w̄ / token_pixels + 2` on the
  scaled image. `token_pixels` is 32×32 for the Qwen3-VL series and
  28×28 for QVQ and other Qwen2.5-VL models. Scaling is controlled by
  `max_pixels` / `vl_high_resolution_images`: with high-resolution
  mode on, the Qwen3-VL series cap is 16,384 tokens/image
  (16,777,216 px = 16,384 × 32 × 32); otherwise `max_pixels` defaults
  to 2,621,440 px and is customizable up to 16,777,216 px. So hosted
  per-image cost is formula-plus-deployment-setting, exactly as the
  matrix's open-weight row anticipated — but with named hosted
  defaults.
- **Still-image count:** via public URL/local path, the Qwen3-VL
  series accepts up to **256 images**; via Base64, up to **250**.
  (Do not conflate with the video-frame-list counts below.)
- **Per-image size:** Base64 original file ≤20 MB for the Qwen3-VL
  series (≤10 MB for other models), encoded Data URI ≤20 MB on the
  OpenAI-compatible API/DashScope; total request body ≤64 MB shared
  across images (DashScope domains themselves limit the body to
  16 MiB — use the workspace domain). That source's truncated
  URL-image size line was not relied on.
- **Video:** as a video file, durations are 2 s–1 h (qwen3-vl-plus
  series), 2 s–20 min (other Qwen3-VL series), 2 s–10 min (open-source
  Qwen2.5-VL/QVQ series), 2 s–40 s (other models); up to 64 videos;
  audio tracks are not understood. As an image list (frames), counts
  are 4–512 frames for Qwen3-VL/Qwen2.5-VL (commercial and open-source
  per the page) and 4–2,000 for qwen3-vl-plus.
- **Still unverified:** hosted PDF page/size caps for Qwen-VL chat.
  The retrieved vision page states no PDF cap; a generic Model Studio
  error page mentions file page/size errors, but nothing retrieved
  ties a 15,000-page (or any) figure to a Qwen-VL PDF modality. PDF
  for hosted Qwen stays quarantined.

Source (A, accessed 2026-12-06):
<https://help.aliyun.com/en/model-studio/vision>.

### 3. Llama 4 image budget and tool calling — model level RESOLVED, per-route still unverified (B)

- **Image budget (model level):** Meta's official Llama 4 page states
  Scout and Maverick both take **text + up to 5 images**, text-only
  output. Image handling is dynamic tiling into 336×336 px tiles plus
  one appended global tile (whole image resized to 336×336), with
  `<|patch|>` tokens per tile/patch-region.
- **Still unverified (numeric):** tokens per tile/patch and any
  max-tiles-per-image cap are **not stated numerically** on the
  retrieved page — the tiling structure is verified, a numeric
  tokens/image formula is not. No figure is adopted here.
- **Tool calling (model/template level):** the same page describes
  the models as optimized for "tool-calling, and powering agentic
  systems", defines a `tool` role (template name `ipython`) and
  tool-call prompt formats. That verifies the *model/template*
  supports tool calling.
- **Still unverified (route level):** whether a given hosted route
  exposes tool calling reliably. The retrieved Meta page is not a
  per-provider matrix, and the conflicting per-provider `toolCalling`
  flags noted in Open question 3 remain unresolved D-tier evidence of
  route variance. Provider routes may also impose fewer than the
  model's 5 images. Keep this per-route, never a global
  `tools: true`.

Source (B, accessed 2026-12-06):
<https://www.llama.com/docs/model-cards-and-prompt-formats/llama4>.

### 4. Mistral image/PDF limits — hosted vision RESOLVED, PDF still unverified (A)

- **Tokens/image (hosted API table):** Mistral Large 3, Mistral
  Small 3.2, Mistral Medium 3 and Ministral 3: max resolution
  1540×1540, ≈(ResolutionX × ResolutionY)/784, ≈3025 tokens max.
  Pixtral Large / Pixtral 12B: 1024×1024, ≈(X×Y)/256, ≈4096 max.
  Images above a model's max resolution are downscaled; above
  10000×10000 is an error. Images are billed as ordinary input
  tokens.
- **Limits:** PNG/JPEG/WEBP/non-animated single-frame GIF; current
  file-size limit stated as "10Mb" on the page (reproduced as
  written, not silently converted); **maximum 8 images per request**
  via the API.
- **Scope caveat:** the retrieved table lists **Small 3.2, not Small
  3.1**. Do not transfer the 3.2 formula to Small 3.1 or to
  open-weight checkpoints without a primary page for those variants.
- **Still unverified:** native PDF in chat. The retrieved Vision page
  covers `image_url` images only and points document parsing/OCR/
  extraction to the separate Document AI surface. No chat PDF
  page/size cap was retrieved; Mistral PDF stays quarantined as a
  chat modality (Document AI ≠ a PDF input modality on the chat API).

Source (A, accessed 2026-12-06):
<https://docs.mistral.ai/inference/conversations/vision>.

### 5. Gemini PDF page caps — RESOLVED (A)

- **Up to 50 MB per file and 1,000 pages per PDF** (2,000 pages/slides
  for Office/OpenDocument), applying to both inline data and Files
  API uploads, and to the full uploaded file even when slicing.
- PDF/Office pages are rendered to 2-megapixel images (288 DPI,
  aspect ratio preserved); input pixel dimensions do not change
  token cost — `resolution` controls the token budget.
- Per-page tokens (same A page): Gemini 4/3 ≈280/page at `low`,
  ≈560 at `medium` (default), ≈1,120 at `high`; Gemini 2.5 flat
  ≈258/page. Embedded PDF text is extracted alongside page images at
  no extra token charge under default processing, with page-image
  tokens reported under the `image` modality.

Source (A, accessed 2026-12-06):
<https://ai.google.dev/gemini-api/docs/document-processing>.

### 6. Gemini inline video 20 MB vs 100 MB — conflict CONFIRMED on the same page; general cap reconciled cross-page, video bound stays conservative (A)

- The video-understanding page still contains **both** statements:
  its summary table lists Inline Data at `< 100MB` (File API
  recommended especially above 100 MB), while its body says "Always
  use the Files API when the total request size … is larger than
  20 MB" and describes inline video as suitable for "shorter videos
  under 20MB total request size". Google has not reconciled the page
  itself in the retrieved text.
- Cross-page official evidence indicates the underlying general
  inline limit was raised: the File input methods guide lists
  inline data at **100 MB per request or payload (50 MB for PDFs)**;
  the Files API page says to use the Files API when the total
  request exceeds 100 MB; and the changelog (2026-01-08) records
  "The file size limit has also increased from 20MB to 100MB." On
  that evidence the video page's 20 MB text reads as legacy.
- **Design stance:** the general inline cap is verified at 100 MB
  (A, multiple pages), but the video page's own operational guidance
  still says 20 MB total request. Until that page is updated or
  live-verified, keep **20 MB total-request as the conservative
  inline-video bound** and do not design to 100 MB inline video.
  (The ~14 MB raw / 20 MB body figure on the file-input page is a
  CLI-specific cap, not an API cap — do not conflate the three.)

Sources (A, accessed 2026-12-06):
<https://ai.google.dev/gemini-api/docs/video-understanding>;
<https://ai.google.dev/gemini-api/docs/interactions/file-input-methods>;
<https://ai.google.dev/gemini-api/docs/files>;
<https://ai.google.dev/gemini-api/docs/changelog>.
