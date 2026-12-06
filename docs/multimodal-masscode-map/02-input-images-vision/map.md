# Image input and vision

## Scope and sources

How an image gets from a user's clipboard, a file picker, a screenshot tool, or a
generation tool into a model's context — what it costs in tokens, how products
resize/compress/tile it, when it is activated, and what the attach UX must
guarantee — and what `desktop-tauri` (Code workspace + shared `chat-ui` attach)
should copy. Text turns, sessions, and non-image files are covered by
`docs/reference-agent-map/02-session-turn-model/map.md` and
`docs/second-agent-map/u1-composer-input/map.md`; this map only adds the image
specifics those two maps established (atomic composer tokens, queued/steered
delivery, failed-send draft retention).

**Local source (static reading, no live runs):**

- Archived OpenCode (Go): `internal/message/content.go` (`ImageURLContent`
  57–66, `BinaryContent{Path,MIMEType,Data []byte}` 68–82,
  `AddImageURL/AddBinary` ~321–326), `internal/message/message.go`
  (part (de)serialisation 180–281), provider encoders
  `internal/llm/provider/{anthropic.go:76–80, openai.go:78–83, gemini.go:60–66}`.
- Codex (Rust): `codex-rs/guardian-context/src/images.rs` (bounded transcript
  image selection, dedupe against admitted history, REPL screenshot view),
  `codex-rs/app-server-protocol` plugin `screenshots[]/screenshot_urls[]`
  (catalog artwork, not model input — do not confuse the two).
- DeepSeek Harness (TS): `packages/core/session/src/` (no image event type —
  grep finds only a `chunk-rows.ts` comment about encoder images),
  `packages/client/ui-conversation/src/client/service.ts`
  (`sendSession` 199–246, `encodeImage` 392–398, `imageMediaType` allowlist
  401–411), `…/input/facade.ts` (image flight/restore logic),
  `packages/client/ui-attachment/` (`README.md:12,28–40,76–94`,
  `src/client/ComposerAttachments.tsx`, `src/ImageLightbox.tsx`).
- Ours: `packages/chat-ui/src/features/chat/composer/useAttachments.ts`,
  `attachmentPolicy.ts`, `Composer.tsx:53–54,122–123`,
  `features/files/AttachmentTile.tsx`, `features/chat/rendering/InlineImage.tsx`,
  `features/chat/images/{GeneratedImages.tsx,image-actions.ts}`,
  `features/library/ImageTools.tsx`, `docs/library-status.md:12` (image tools),
  `src/code/components/PreviewInspection.tsx`, `src/code/components/Composer.tsx`
  (no image intake today — grep for paste/clipboard/image finds only
  copy-to-clipboard buttons).

**Web / official docs (accessed 2026-12-06):** Tavily search and the built-in
web search were both quota/rate limited on this run (Tavily HTTP 432,
web search HTTP 402/429), so every provider figure below is from a direct fetch
of the official page, not a search snippet:

- Anthropic, *Vision*: <https://platform.claude.com/docs/en/build-with-claude/vision>
- OpenAI, *Images and vision*: <https://developers.openai.com/api/docs/guides/images-vision>
- Google, *Image understanding* (Gemini):
  <https://ai.google.dev/gemini-api/docs/image-understanding>
- Ollama library pages for `llava` and `qwen2.5vl`:
  <https://ollama.com/library/llava>,
  <https://ollama.com/library/qwen2.5vl>; Qwen2.5-VL model card:
  <https://huggingface.co/Qwen/Qwen2.5-VL-7B-Instruct>; LLaVA-1.6 card:
  <https://huggingface.co/liuhaotian/llava-v1.6-mistral-7b>
- MCP specification, *Tools* (image content type):
  <https://modelcontextprotocol.io/specification/2025-06-18/server/tools>
- Playwright MCP README (`browser_take_screenshot`, `--image-responses`,
  `--caps vision`): <https://raw.githubusercontent.com/microsoft/playwright-mcp/main/README.md>

Provider prices are **not** quoted as facts here: token *counts* are stable
enough to design budgets against, prices and model names in the fetched docs
already move faster than a static map. Re-verify against the live model
catalog before hardcoding any multiplier (see Open questions).

## Image token economics (table per provider, dated)

All counts are *input* tokens per image, before prompt text. One shared law:
**cost scales with pixel area after the provider's resize cap, not with file
bytes** — a 3 MB PNG and a 300 KB JPEG of the same dimensions cost the same
tokens. File size only gates transport limits.

| Provider / system (docs accessed 2026-12-06) | Unit | Formula | Worked examples | Hard limits (formats, count, size) |
|---|---|---|---|---|
| **Anthropic (Claude)** | 28×28 px patch = 1 visual token (`⌈w/28⌉×⌈h/28⌉`) | Server downscales to tier cap (aspect preserved): standard ≤1568 px long edge / ≤1568 tokens; high-res (Claude 4.7+) ≤2576 px / ≤4784 tokens | 200×200 → 64; 1000×1000 → 1,296; 1920×1080 → 1,560 standard (shrunk to 1456×819) but 2,691 high-res (unshrunk); 3840×2160 → 1,560 standard / 4,784 high-res | JPEG, PNG, GIF, WebP (first frame only). 20 images/msg on claude.ai; 100/req (200k-context models) or 600/req (others) on API; ≤8000×8000 px; 10 MB base64/image (5 MB Bedrock/GCP-managed). >20 images in a request (incl. resent history and `tool_result` images) triggers a stricter per-image dimension limit — docs advise ≤3000 px per side or staying ≤20 blocks. Tool-result (screenshot/zoom) images are **rejected**, not downscaled, when oversize |
| **OpenAI — patch models** (GPT-5.x/6 families in current docs) | 32×32 px patch, then a model multiplier (1.2× for most GPT-5.x/6; 1.5–2.46× for small/legacy snapshots) | `ceil(patch_count × multiplier)` after model/`detail`-specific fit + patch-budget shrink. `detail`: `low`/`high`/`original`/`auto`, model-dependent and surprising: on `gpt-5.4*`, `low` (2048 px, 6144-patch budget) can cost **more** than `high` (2500 patches). `gpt-6-astra` high: 2500-patch budget, 65535 px max dim; `original` preserves size but >30,000 patches is rejected, not resized | `gpt-6-astra` high: 1024×1024 → 1024 patches → 1,229 tokens; 2048×2048 → shrunk to 1600×1600 → 2,500 patches → 3,000 tokens; 4096×512 → 2,048 patches → 2,458 tokens | PNG, JPEG, WebP, non-animated GIF. ≤1500 images/request, ≤512 MB total payload, fit model's context. GPT Image generation/editing tokens are priced separately — never estimate them with the vision calculator |
| **OpenAI — tile models** (legacy GPT-4o/4.1/5.1 generation) | 512×512 tile + base fee | `low` = base only (85 for GPT-4o/4.1; 70 for GPT-5.1; 2833 for GPT-4o-mini — its `low` is not cheap). `high`/`auto`: fit 2048×2048, shortest side →768 px, then 85 + 170×tiles (GPT-4o/4.1) or 70 + 140×tiles (GPT-5.1); GPT-4o-mini 2833 + 5667×tiles | 1920×1080 GPT-4o high: shortest side 1080→768, width ≈1365 → ⌈1365/512⌉×⌈768/512⌉ = 3×2 = 6 tiles → 85 + 1020 = 1,105 tokens | Same formats/limits as above. Two tokenisation systems coexist in one API — the detail string alone does not tell you the formula; the model does |
| **Gemini** | 768×768 tile = 258 tokens | ≤384×384 px (both sides) → flat 258. Larger: crop unit ≈ `floor(min(w,h)/1.5)`, tiles = ⌈w/unit⌉×⌈h/unit⌉, ×258. `media_resolution` (Gemini 3+) caps tokens allocated per image/frame — the explicit budget knob | 960×540 → unit 360 → 3×2 tiles → 1,548 (docs' own example). 1920×1080 → unit 720 → 3×2 → 1,548. A 384×384 thumbnail also costs 258 — small images are not proportionally cheap | PNG, JPEG, WebP, HEIC, HEIF. ≤3,600 image files/request. Inline request ≤20 MB total; Files API for larger/reused images (uri + mime_type) |
| **Local: Ollama `llava`** (LLaVA 1.5/1.6, CLIP vision tower) | Fixed vision grid → fixed tokens/image (architecture-level, not $/token) | LLaVA-1.5: CLIP tower on a 336×336 grid (24×24 patch tokens before the projector). LLaVA-1.6 "anyres" pads/crops to grids up to 672×672, 336×1344, 1344×336 (Ollama page) — token count grows with chosen grid(s) | Cost shows up as context-window consumption and prefill latency/memory, not billing. Ollama listings: 7b/`latest` 32K context, 13b/34b 4K (page values, treat cautiously). No Ollama-published token formula under its llama.cpp projector | Input via API `images: [base64…]` or CLI path suffix. Ollama page accepts paste/drop of .png/.jpeg/.jpg/.svg/.gif in its web UI — that is the playground's list, not a model guarantee |
| **Local: Ollama `qwen2.5vl`** (Qwen2.5-VL, dynamic resolution) | 28×28 px merged patch = 1 visual token, count variable | Processor resizes into `[min_pixels, max_pixels]`; HF card: default visual-token range 4–16,384/image, suggested balanced range 256–1280 tokens (`256·28·28` … `1280·28·28` px); explicit `resized_height/width` rounded to a multiple of 28 | 1024×1024 at default bounds ≈ (1024/28)² ≈ 1.3k tokens — enough to matter in a 32K-context local model. Ollama lists 125K context for 3b/7b/32b/72b; sizes 3.2 GB / 6 GB / 21 GB / 49 GB — the binding local constraint is RAM/VRAM and prefill time, not a per-token price | Same Ollama transport. Dynamic resolution is the point: the *caller* picks the pixel budget, the model accepts many resolutions — budget must be set by the client, not discovered |

Three cross-provider consequences for an agent loop:

1. **History resends are the multiplier.** Every turn re-sends the whole
   conversation; an image attached once is re-billed (or re-charged against
   context) on every subsequent request unless the provider path uses a file
   reference or prompt caching. Anthropic's docs say this explicitly and push
   the Files API (`file_id`) for multi-turn work; OpenAI (`purpose: vision`
   file upload) and Gemini (Files API uri) offer the same escape. Transport
   size is separate: base64 inflates bytes by ~33% every resend.
2. **Screenshots are the expensive case**, because they are wide (1920×1080+),
   text-dense (tempting you to high-res/original detail), and produced in a
   loop (one per tool step). At Anthropic high-res tier a 1080p screenshot is
   2,691 tokens; ten steps of screenshots ≈ 27k tokens before any code.
   Codex's guardian recognises this: transcript images are capped at
   **4 images / 8 MiB total**, oldest evicted first, and images already in
   admitted history are deduped by prepared reference so they are not sent
   twice (`images.rs:26–27,30–76`).
3. **"Small" is model-relative.** Gemini's 258-token floor, GPT-4o-mini's
   2833-token `low`, and Anthropic's 1,568-token standard cap mean the same
   thumbnail can cost 64, 258, or 1,568+ tokens depending on routing. A client
   that picks the model must estimate with *that* model's formula — which is
   why catalogues need `vision` + `maxImages` + ideally a token-estimate
   function per model (ours has the first two; see Transferable rules).

## Pipelines (resize/compress/tiles)

The pipeline has six stages; products differ in which stages they own and
which they delegate to the provider.

1. **Intake validation.** Reject unsupported MIME before any bytes move.
   DeepSeek's client does this at the boundary: `imageMediaType()` accepts
   only `image/png|jpeg|webp|gif` and throws otherwise
   (`service.ts:401–411`), then probes dimensions (`probeDimensions`) for the
   composer echo. Ours is weaker in a specific way: `isImageFile`
   (`attachmentPolicy.ts:7–8`) accepts on MIME *or* extension
   (`/^image\/(png|jpeg|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/`), so
   a mislabelled file passes whichever check happens to match (see rules).
2. **Decode, orient, strip metadata.** Apply EXIF orientation *then* strip
   EXIF/XMP/GPS on re-encode. Providers do not parse metadata for the model
   (Anthropic FAQ: "does not parse or receive any metadata"; OpenAI
   limitations: model doesn't process filenames/metadata) — but that protects
   the model's view, not yours: the original file, with GPS/device serials,
   still lands in upload storage, logs, and any share link. Stripping is a
   client/storage duty, not a provider behaviour to rely on.
3. **Resize to the chosen model's budget.** Server-side caps (table above)
   are a safety net, not a strategy: Anthropic silently downscales user
   images but *rejects* oversize `tool_result` screenshots; OpenAI preserves
   aspect without enlarging, then shrinks to a patch budget, then rejects
   >30,000 patches; Gemini tiles at native resolution unless
   `media_resolution` caps it. Products that care (computer-use/browser-use
   loops) pre-resize in the harness and map coordinates back — Anthropic
   explicitly recommends resizing before upload for coordinate workflows.
   The cheapest single lever for screenshots is capture scale:
   Playwright MCP's `browser_take_screenshot` offers `scale: "css"` (CSS
   pixels, device-independent) vs `"device"` (physical pixels ×DPR) — a
   1920-wide CSS viewport at DPR 2 is a 3840px image, roughly tripling
   Anthropic high-res cost for no extra layout information.
4. **Compress once, lossily if at all.** JPEG/WebP shrink *transport* bytes,
   never tokens (tokens follow dimensions). Anthropic warns heavy/multiple
   JPEG passes destroy small text. Rule: decode → resize → encode **once**
   (PNG for screenshots/UI text where bytes allow; quality ≳85 JPEG/WebP
   where they don't), never re-encode an already-compressed image.
5. **Tile/patch (provider-side).** Anthropic 28px patches, OpenAI 32px
   patches or 512px tiles, Gemini 768px tiles, Qwen 28px merged patches,
   LLaVA grid-crops. Clients cannot choose tiles directly; they choose
   dimensions, `detail`/`media_resolution`/pixel bounds, and crop-vs-whole.
   Cropping to the region of interest (a zoomed screenshot crop returned as
   a second tool result) is usually cheaper and sharper than sending the
   whole frame at high detail.
6. **Encode/reference for transport.** Three options, in ascending order of
   multi-turn efficiency: inline base64 (OpenCode's `BinaryContent`:
   `data:<mime>;base64,…` for OpenAI, bare base64 otherwise,
   `content.go:74–80`; DeepSeek `{mediaType, data}` wire parts,
   `service.ts:392–398`), URL reference, or uploaded-file reference
   (`file_id`/Files-API uri) which keeps payloads small across turns.
   Gemini's encoder in archived OpenCode even splits the MIME on `/` and
   keeps only the subtype (`gemini.go:61–65`) — correct only while MIME
   strings are well-formed.

Archived OpenCode is the cautionary reference for stage 6/1 fidelity: the
internal split is sound (`ImageURLContent{URL,Detail}` for URLs,
`BinaryContent{Path,MIMEType,Data}` for bytes, both persisted as typed parts
in `message.go:180–281`), but its OpenAI converter drops `Detail`
(`openai.go:78–83` never sets it), and `unmarshallParts` constructs an
`ImageURLContent` without appending it (`message.go:245–249`) — URL images
silently vanish on reload in that checkout. Any port must round-trip-test
every part type, not just the happy path.

## Activation occasions

| Occasion | Who/what produces the image | How it enters the turn | Notes from sources |
|---|---|---|---|
| User picks/pastes/drags a file | User (picker, drag-drop, clipboard paste, screenshot tool) | User message content parts, before/alongside text | Cursor: drag-drop + Cmd/Ctrl+V incl. screenshots. Zed: paste/drag images, vision models only. Claude Code: paste directly (u1 map). DeepSeek: clipboard files route to image intake (`keymap.ts:35` area); intake is MIME-allowlisted, dimensions probed for the echo |
| User asks about a library file | User via "Ask about this file" | Attaches the stored file and returns to chat (ours, `docs/library-status.md:13`) | No dedicated file-scoped QA endpoint exists; attach-to-chat is the deliberate flow |
| Browser/desktop tool returns pixels | Agent tool: Playwright MCP `browser_take_screenshot`; Anthropic computer-use/browser-use `tool_result`; Codex REPL/node_repl screenshots | Tool-result image content block in the *next* model step (MCP `type:"image", data, mimeType`); counts toward Anthropic's >20-image request limit and is rejected if oversize | Playwright MCP defaults to accessibility snapshots ("better than screenshot"), screenshot for elements not in the a11y tree; `--caps vision` enables coordinate tools; `--image-responses allow\|omit\|only` gates whether images reach the client at all. Codex freezes REPL screenshots into a request-local view (`TranscriptImageInput`, `images.rs:84–88`) with caps + dedupe |
| Screenshot evidence for a UI bug | User pastes it, or agent captures the preview it just built | User message (user-supplied) or tool result (agent-supplied), ideally paired with the text layout/DOM report | Ours today has the text half only: `PreviewInspection` reports viewport, overflow elements, timings — copyable as text, no pixel capture (see rules) |
| Image editing tools | User-invoked library tools (markup, comment, erase, resize, background-remove) | Mutates the stored file server-side (`/api/uploads/{file}/edit`, `/comments`); model sees it only if the user then asks about the file | Ours (`ImageTools.tsx`, `library-status.md:12`). These are *file* operations returning a file, not model-visible tool results — background removal is solid/border-connected backgrounds only (`library-status.md:24`) |
| Image generation/editing tools | Agent tool: `create_image`-style server tools (ours), OpenAI Responses `image_generation` tool / GPT Image models | Tool returns base64 image; shown to user as the response (ours: `GeneratedImages`, `create_image` labels in `ResponseWork.tsx`) and available to the model in later steps if it re-reads it | Generation input tokens (reference images) are priced on OpenAI's separate GPT Image scale. A vision-capable model can self-critique its generated image next turn — each re-read costs the table's tokens again |
| Image-only send | User with empty text + attached images | DeepSeek allows it: empty draft + `imageIds.length > 0` submits (`facade.ts:361–380`); commands that don't declare `images:true` refuse with one notice and retain everything (`facade.ts:382–388`) | Gate by *target* capability, not by text presence |

Composition rules that recur across providers: put images before the question
text where the API allows ordering (Anthropic and Gemini both advise this);
label multiple images ("Image 1:", "Image 2:") when they will be compared or
referred to later (Anthropic docs); never let a literal placeholder string
reach the model (u1 map, large-paste rule applies equally to images).

## UI/UX (attach preview, zoom, remove)

**Draft rail.** DeepSeek's `ui-attachment` package is the most specified
reference: fixed 64px thumbnails in one horizontally scrolling row, edge
arrows page the rail with the scrollbar hidden, a newly added item is revealed
at the rail end, removal keeps scroll position, single click opens the
original (`README.md:30–32`). Intake is document-level drag/drop with a
full-viewport overlay that *only shows state* — the owner decides
accept/reject and the overlay carries the limits line (`README.md:38–40`;
`ComposerAttachments.tsx:30–79` tracks drag depth so the overlay doesn't
flicker). Ours renders `AttachmentTile`s (thumbnail endpoint with
full-image fallback on error, local `objectURL` for pending files,
icon fallback on failure — `AttachmentTile.tsx:34–73`) and gates intake with
actionable errors: per-model image cap ("This model accepts up to N images.
Remove images or choose another model."), file-count cap, combined-bytes cap,
per-file 8 MiB (`useAttachments.ts:126–166`, `attachmentPolicy.ts:1–6`).

**Preview timing.** DeepSeek creates the draft (object URL + probed
dimensions) synchronously on drop/paste, so the thumbnail exists before any
network work, and hands the preview URL to the durable cache on observed
submission retirement (`service.ts:253–261,362–365`). Ours registers the
local preview only *after* upload completes (`useAttachments.ts:92–95`) —
during upload the tile shows task status instead. Acceptable, but the
no-preview window is exactly when users re-drop the same image; reserve the
slot (ours already counts queued uploads against caps — keep that) and show
the local thumbnail immediately when a local `File` is in hand.

**Remove and failure restore.** Removal must be instant, reversible while
draft, and refused (with the draft intact) during admission serialization:
DeepSeek's `addImages`/`removeImage` refuse while an admission transaction
is locked (`facade.ts:284–305`), and on *any* failed send the images are
restored to the head of the rail — "never a silent downgrade"
(`facade.ts:824–834`; u1 map). Ours prunes previews when files leave the
draft (`useAttachments.ts:55–61`) and re-validates caps on retry
(`useAttachments.ts:211–220`) — the same contract from the other side.
Archived OpenCode's TUI shows the minimal form: max 5 attachments × 5 MiB,
Ctrl+R + digit deletes one, `r` deletes all (u1 map) — a cap and a removal
gesture are the irreducible minimum.

**Zoom/lightbox.** DeepSeek: lone message image at 240px on its longer edge
(aspect clamped to [0.25, 4], never upscaled), multi-image messages as 64px
squares, click opens a document-level lightbox (body portal) closable by
Esc/mask/close with focus restored to the opener (`README.md:34–36`,
`ImageLightbox.tsx`). Its documented gaps are instructive: **no zoom or
download in the lightbox** (fit-to-viewport only) and **no focus trap**
(`README.md:92–94`). For screenshots of code/UI, fit-to-viewport is not
enough — small text requires actual-size pan/pinch. Ours has an enlarge
modal for inline chat images with an "Open original image" escape
(`InlineImage.tsx:54–75`) and a generated-image viewer; neither offers
pan/zoom either. Message images also need a failure state with retry
(DeepSeek) rather than a broken icon (ours falls back to a placeholder icon,
`AttachmentTile.tsx:55–60`).

**Capability honesty in the composer.** If the selected model cannot see,
say so *before* attach, not after: ours blocks image attach when
`!canVision` with "Choose an image-capable model…" (`useAttachments.ts:158`)
and caps by the model's `maxImages` from the catalog
(`Composer.tsx:122–123`); DeepSeek refuses image submission to commands that
don't declare image acceptance. The model's `vision`/`maxImages` come from
the server catalog (`shared/graphql` `ModelInfo{vision, maxImages}`) — the
composer defaults (`canVision = true`, `maxImages = 20`,
`Composer.tsx:53–54`) are only safe because the host overrides them.

## Transferable rules for desktop-tauri Code + chat attach

Ordered by leverage; "chat" = `packages/chat-ui` (edit in `../website`, re-copy
per AGENTS.md — never diverge the snapshot), "Code" = `src/code` + Rust bridge.

1. **One internal image representation, encode at the provider edge.**
   Port OpenCode's split, not its bugs: store `{mime, bytes|uploadId,
   width, height}` once; serialise per provider (OpenAI `data:` URL /
   file_id, Anthropic bare base64 or `file_id`, Gemini blob/Files uri,
   Ollama raw base64 list). Round-trip-test persistence for every variant —
   including a `detail`-equivalent field — before shipping (OpenCode lost
   URL images on reload and dropped `detail` on the OpenAI path).
2. **Validate by content, then strip, then resize — server-side at upload,
   once.** Sniff magic bytes (don't accept MIME *or* extension —
   `isImageFile`'s OR is spoofable), apply EXIF orientation, strip
   EXIF/XMP/GPS, resize to the *selected model's* budget, encode once.
   Keep the original only if a product reason exists (library editing);
   otherwise the stripped/resized derivative is the stored file. This also
   fixes the GIF/HEIC gap deliberately: either transcode to PNG/JPEG at
   intake or reject with a named reason — don't silently accept what the
   chosen provider will reject.
3. **Budget in tokens, shown before send.** Extend the catalog contract
   (`vision`, `maxImages`) with a per-model estimator (patch/tile formula +
   resize cap from the table) and surface "≈2,691 tokens · resized to
   1920×1080" on Code screenshot attaches. Default Code screenshots to the
   *standard* tier (≤1568 px long edge) and CSS-scale capture; offer
   high-res/original only per-attach, because ten loop screenshots at
   high-res ≈ 27k tokens.
4. **Chat attach: keep what works, close three gaps.** (a) Instant local
   thumbnail from the `File` (object URL) instead of post-upload preview
   registration. (b) Actual-size pan/zoom in the lightbox (pinch/wheel),
   focus-trapped, Esc returns focus to the opener — DeepSeek's two
   documented gaps. (c) A stated per-model token estimate and the reason
   when a file was resized/compressed (transparency DeepSeek/Ollama CLIs
   don't offer; cheap to add once rule 2 exists).
5. **Code attach: clipboard/drag image → chip, draft-only first.**
   `src/code/components/Composer.tsx` has no image intake. Add paste/drop
   of clipboard *files* through the same rail/policy as chat (u1 pattern
   7), persisted by upload id — never persist `blob:` URLs or raw base64 in
   the IndexedDB task record, and don't shoehorn images into the single
   `queuedPrompt` string slot from map 02. If attaching while busy isn't
   supported in v1, say so in the empty-state hint (u1).
6. **Screenshot evidence loop for Code preview.** `PreviewInspection`
   already produces the text half (viewport, overflow, timings). Add
   "Attach screenshot" that captures the preview webview at CSS scale,
   cropped to the viewport, and sends it *with* that text report, labelled
   `Image 1:` before the image block. Dedupe identical captures (prepared-
   reference comparison, Codex `images.rs:30–76` — compare references, don't
   hash megabytes per step) and cap tool-returned images per turn
   (Codex's 4-image/8 MiB transcript cap is a sane default to propose, then
   tune). If the selected Code model isn't vision-capable, degrade to the
   text report + a11y/DOM snapshot (Playwright MCP's default) — never drop
   the evidence silently.
7. **Tool-returned images are gated like Playwright MCP.** MCP image
   content (`{type:"image", data, mimeType}`) is normalised at the bridge:
   check model `vision` first (else text alternative), resize to budget
   *before* the provider (Anthropic rejects oversize tool images),
   honour an allow/omit-style setting so a non-vision or cost-sensitive
   turn never receives pixels. Generation tools (`create_image`) stay
   chat-mode; in Code, image *editing* remains the user-invoked library
   operations (markup/erase/resize via `/edit`), not invisible agent tools.
8. **Privacy for screenshots of secrets.** (a) Warn at attach when the
   image came from a screenshot/clipboard: terminal tokens, `.env` files,
   cookies and private chats are *in the pixels* — EXIF stripping does not
   help, and the pixels are logged/retained wherever chat history goes.
   (b) Offer crop/redact before send (the library markup/erase tools
   already exist — reuse them on the draft, don't invent a second editor).
   (c) Never auto-capture the full desktop or other windows; capture only
   the app's own preview surface, at CSS scale. (d) Secrets-redaction
   helpers (Playwright MCP `--secrets`/`--redact-url-params`) cover
   *text* responses only — its own docs say the screenshot path is not
   redacted; don't claim otherwise.

## Open questions / unverified claims

1. **Tavily/web-search quota** blocked search on this run; provider figures
   are from direct official-page fetches dated 2026-12-06. Model names in
   those pages (e.g. OpenAI `gpt-6-astra`, Anthropic Claude 4.7+/Opus 5.5
   tiers, Gemini `media_resolution`) must be re-checked against the live
   catalogs before any multiplier, cap, or tier list is hardcoded — treat
   the table as formulas + dated snapshots, not permanent constants.
2. **Anthropic's exact >20-images dimension limit** is stated only in the
   rejection error; the ≤3000px guidance used above is the docs' safe
   recommendation, not the enforced number. **Gemini's `media_resolution`
   token table per level** was not extracted (only that it caps tokens per
   image/frame). **OpenAI GPT Image** input-token pricing for generation/
   editing was deliberately excluded — separate scale, needs its own check.
3. **Local token counts under Ollama are unverified.** LLaVA's 336px/576-
   patch figure is the original CLIP architecture; Ollama/llama.cpp may
   project differently under LLaVA-1.6 anyres grids, and Qwen2.5-VL's
   `min/max_pixels` defaults inside Ollama (vs the HF processor's
   4–16,384 range) are not published. Measure with `prompt_eval_count` /
   context usage on the actual pinned builds before quoting numbers.
4. **Our backend** (`../website` server) was not read for this map: whether
   `/api/uploads` strips EXIF, resizes, or generates the `/thumbnail` the
   client falls back to — and the real per-model `maxImages` values in the
   catalog — are unverified. Rule 2 may be partly implemented there.
5. **Claude Code / Cursor / Cline internal resize behaviour** (do they
   downscale pasted screenshots before sending? at what cap?) is not in
   the official pages consulted (u1 map); only their intake gestures are
   documented. Don't cite caps for them.
6. **Prompt-caching discounts for resent images** (Anthropic ephemeral
   cache, OpenAI prompt cache) and whether file-reference paths avoid
   double-billing across turns were not verified per provider — the
   context-window cost is certain, the billing nuance is not.
7. **GIF animation and HEIC/HEIF**: Anthropic/OpenAI use first frame /
   reject animation; Gemini accepts HEIC/HEIF; ours accepts neither.
   Whether first-frame extraction or transcode is the right product
   behaviour (and its EXIF interaction) is an open decision, flagged in
   rule 2 rather than resolved.
8. No live model calls, uploads, or OAuth flows were run; every behaviour
   above is static reading of source or docs, and provider docs drift.

## Tavily supplement — 2026-12-06 (rotated key)

Append-only re-verification with the rotated Tavily key (4 searches + 1
multi-URL extract; no HTTP 432). Per Open question, **resolved** vs
**still unverified** — existing table above is unchanged.

1. **DeepSeek vision token formula — resolved as a resize+cap rule; no
   closed-form patch formula is published.** Official Vision page (accessed
   2026-12-06): every image is resized before inference — below roughly
   544×544 total pixels it is scaled **up** (aspect preserved), larger
   images are scaled **down** (aspect preserved) to a total pixel count
   roughly that of 1300×1300, giving an **upper bound of 1024 tokens/image**
   (2000×2000 and 5000×5000 cost the same; each image in a multi-image
   request counted independently). The Token & Token Usage page offers an
   image token calculator but warns it is an estimate only and the API's
   returned `usage` is the source of truth — so budget with "resize to
   ~1300×1300-equivalent ⇒ ≤1024 tokens", not a patch equation.
   Limits (same page): JPEG/PNG/GIF/WebP; ≤600 images/request; 8192 px/side
   dropping to 4096 px/side at ≥15 images; 48 MiB request body; single
   image ≤32 MiB inline/URL (≤64 MiB via Files API `file_id`); total image
   size ≤64 MiB without `file_id`, up to 200 MiB with; images in `assistant`
   messages return 400. URLs: <https://api-docs.deepseek.com/guides/vision>,
   <https://api-docs.deepseek.com/quick_start/token_usage>
2. **Hosted Qwen-VL (Alibaba Cloud Model Studio / DashScope) — formula and
   pixel limits resolved; pricing partially resolved.** Official vision
   page (accessed 2026-12-06): `Image Tokens = h_bar × w_bar / token_pixels
   + 2` on the *scaled* dimensions. `token_pixels` = 32×32 (÷1024) for
   Qwen3-VL series and `qwen-vl-max`/`qwen-vl-plus`; 28×28 (÷784) for
   QVQ/Qwen2.5-VL series. With `vl_high_resolution_images: true`,
   `max_pixels` is ignored and the cap is 16,384 tokens (16,777,216 px at
   32×32; 12,845,056 px at 28×28). With it `false` (default), Qwen3-VL
   series default `max_pixels` = 2,621,440 px (≈2,560 tokens), max
   16,777,216 px; the same page's search chunk gives the `false`-mode
   default for `qwen-vl-max`/`qwen-vl-plus` as 1,310,720 px (≈1,280
   tokens) — that row was truncated in the extract, so treat it as
   search-confirmed, not extract-confirmed. These are **hosted-API**
   defaults: Open question 3's Ollama-internal `min/max_pixels` remain
   **still unverified** and must not inherit these numbers.
   Pricing (official pricing page, International scope, per 1M tokens,
   input/output, tiered by input tokens per request): `qwen3-vl-plus`
   (= `qwen3-vl-plus-2025-12-19`) — 0–32K $0.20/$1.60, 32–128K $0.30/$2.40,
   128–256K $0.60/$4.80; `qwen3-vl-flash` (= `qwen3-vl-flash-2026-01-22`)
   — 0–32K $0.05/$0.40, 32–128K $0.075/$0.60, 128–256K $0.12/$0.96 (1M-token
   free quota shown). Only the **context-caching-discount** rows for the
   legacy names were isolated: Chinese mainland `qwen-vl-max` $0.23/$0.574,
   `qwen-vl-plus` $0.115/$0.287 (no tiering); International `qwen-vl-max`
   $0.8/$3.2, `qwen-vl-plus` $0.21/$0.63 — base (non-discount)
   `qwen-vl-max`/`qwen-vl-plus` prices are **still unverified** in this
   pass, as is the deployment scope of a second regional flash table
   ($0.022/$0.215 at 0–32K) whose heading the extract did not capture.
   Rate limits (International table, same-day search): `qwen3-vl-plus`,
   `qwen3-vl-flash`, `qwen-vl-max`, `qwen-vl-plus` at 1,200 RPM / 1M TPM.
   URLs: <https://www.alibabacloud.com/help/en/model-studio/vision>,
   <https://www.alibabacloud.com/help/en/model-studio/model-pricing>,
   <https://www.alibabacloud.com/help/en/model-studio/rate-limit>
3. **Anthropic >20-images limit (Open question 2) — guidance resolved,
   enforced constant still not printed.** Current official docs (accessed
   2026-12-06 via search) still state only that a stricter per-image limit
   applies above 20 images, that oversize images are rejected with an
   `invalid_request_error` referencing "many-image requests" **stating the
   current limit in pixels**, and advise ≤3000 px per side (or ≤20 blocks)
   "to stay under the limit on all platforms". A ClaudeDevs post dated
   2026-10-29 claims the >20-image per-image limit was raised from
   2000 px to 3000 px — consistent with the docs' guidance, but the docs
   themselves still do not print a fixed enforced number, and older
   third-party pages still say 2000 px. URLs:
   <https://platform.claude.com/docs/en/build-with-claude/vision>,
   <https://x.com/ClaudeDevs/status/2115923973188034637>
4. **Gemini `media_resolution` per-level token table (Open question 2) —
   still unverified.** The combined search surfaced Anthropic/OpenAI
   results only; no per-level Gemini table was confirmed within budget.
   No new Gemini figure is asserted here.
5. **OpenAI re-verification (Open question 1) — model/multiplier
   re-confirmed, GPT Image pricing still unverified.** Official
   images-vision page and cost calculator (accessed 2026-12-06 via search)
   still list `gpt-6-astra` with `detail: high` at a 2,500-patch budget,
   65,535 px max dimension and a 1.2× multiplier (calculator example
   priced at $10.00 per 1M input tokens, excluding caching/long-context/
   data-residency). GPT Image generation/editing input-token pricing was
   again pointed at a separate calculator and **not** extracted — still
   unverified, per Open question 2. URLs:
   <https://developers.openai.com/api/docs/guides/images-vision>,
   <https://developers.openai.com/api/docs/guides/image-cost-calculator>
6. Everything else in Open questions 3–8 (Ollama-internal token counts,
   our own backend upload handling, Claude Code/Cursor/Cline resize caps,
   prompt-caching/file-reference billing nuances, GIF/HEIC product choice)
   was out of scope for this supplement and remains as stated above.
