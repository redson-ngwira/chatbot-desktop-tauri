# PDF and document input

## Scope and sources

This map covers how a user-attached PDF (and, by extension, DOCX/PPTX/XLSX
documents that providers convert to a PDF-like form) reaches a model, what it
costs, how answers are grounded to pages, and how an agent both reads and
*produces* PDFs. It is written for the Tauri desktop client, whose starting
point is narrow and specific:

- PDF pages are rendered **client-side by pdf.js** from
  `/api/uploads/{file}/inline`; the pdf.js worker asset is emitted in both web
  and Tauri builds (`docs/library-status.md`).
- The backend `/preview` route still returns **415 for PDFs**, so PDFs render
  client-side only.
- "Ask about this file" attaches the file and returns to chat; there is **no
  dedicated file-scoped question endpoint with citations** yet.
- Version history (upload/restore, `/api/uploads/{file}/versions`) already
  exists in the library UI — relevant to the binary-diff problem below.
- Nothing in the library status is verified against a live deployed backend or
  a running desktop session; a passing build is not proof of live behaviour.

Sources were fetched directly from official documentation on 2026-12-06:
Anthropic PDF support and pricing, OpenAI file-inputs / vision / pricing,
Gemini document-processing / tokens / pricing, the PyMuPDF and pdfplumber
repositories, and the Ollama vision blog. Tavily search returned a quota
error (432) and generic web search a payment error (402) this session, so
provider claims below come from official pages fetched whole, not snippets.
Prices/limits are dated 2026-12-06; re-check before baking into code.

Two distinctions organise everything that follows. First, *who parses the PDF*:
the provider (native), a local/server library (extraction), or the model
looking at rendered page images (vision-per-page) — these differ in fidelity,
cost, and what can be cited. Second, *what the user sees* (a pdf.js viewer) is
independent of *what the model sees*; conflating the two is how a working
viewer ships with no usable model input, which is roughly the current state.

## Native PDF vs extraction pipelines

### Provider-native PDF

All three hosted providers now ingest PDFs directly, and all three internally
do roughly the same thing: extract embedded text **and** render each page to
an image, then give the model both. The differences are in limits, in who
pays for which half, and in how much control the caller gets.

**Anthropic (Claude).** A `document` content block accepts a URL, base64 data,
or a Files-API `file_id`. Limits fetched 2026-12-06: 600 pages per request
(100 when the context window is under 1M tokens), 128 MB maximum request size
on the first-party API, standard unencrypted PDFs only. Each page becomes an
image plus extracted text; the docs advise placing PDFs before text, using
standard fonts and upright pages, referring to pages by their logical
(viewer) numbers, splitting large PDFs, and downsizing embedded images for
dense files. Prompt caching (`cache_control: ephemeral` on the document
block) and the Batch API are explicitly supported for repeated/high-volume
analysis. Plain `.txt/.csv/.md` go through document blocks as text;
`.xlsx/.docx` binaries do not and must be converted first — a useful warning
against assuming "document block" means "any office file".

**OpenAI.** In the Responses API, `input_file` for a PDF extracts both text
and page images for vision-capable models; non-PDF documents (`.docx`,
`.pptx`, text/code) are text-only — embedded images and charts are *not*
extracted, so OpenAI's own advice is to convert chart-bearing files to PDF
first. Chat Completions accepts only PDFs (no `detail`, no external URL). Key
control: `detail: auto|low|high` governs page-image resolution only; extracted
text is always included. `auto` means `high` for GPT-5.6-and-later models and
`low` for earlier ones — a default that silently changed meaning across a
model generation. Limits: each file under 50 MB, 50 MB combined per request.
For corpora too large to send whole, OpenAI steers to File Search (chunked
retrieval over stored files, storage billed per GB-day plus per-call) rather
than context stuffing.

**Gemini.** PDFs and Office/OpenDocument files are processed the same way:
up to 1,000 PDF pages or 2,000 Office pages/slides, 50 MB per file, both
inline and via the Files API (stored 48 hours, `PROCESSING → ACTIVE`, poll
before use). Gemini is the most controllable: a `processing` object can slice
`start_page`/`end_page`, choose content layers (`page_image`, `page_text`, or
both), and set resolution (`low` ≈280, `medium` ≈560 default, `high`
≈1,120 tokens/page on Gemini 3/4; flat 258 tokens/page on Gemini 2.5). Two
traps worth recording: when `processing` is set, the layer **defaults to
`page_image` only** — asking for a page range silently drops extracted text
unless both layers are listed; and file/page limits apply to the *whole*
uploaded file even when only a slice is billed. For default PDF processing,
embedded text is extracted alongside page images **at no extra token charge**,
which makes Gemini's native PDF unusually cheap for text-dense files
(see Economics). Sliced requests are billed only for the pages/layers sent, and
the model is told total page counts so it can request follow-up ranges — the
closest any provider comes to a built-in "read the rest later" protocol.

### Local/server text extraction

Extraction means a library reads the PDF's internal text operators and layout
and hands the model plain or structured text. No images, no vision tokens.

- **PyMuPDF** (MuPDF C engine, AGPL-3.0): `page.get_text()` plus rich dict
  output (font, size, colour, bounding boxes), `find_tables()` exporting
  Markdown/Pandas, page rendering to pixmaps at any DPI, built-in OCR hooks
  (Tesseract, or RapidOCR via an extra), `to_markdown()` / `to_json()` for
  LLM-ready output with page grounding, and full PDF creation/editing. The
  repository claims 10–50× extraction speed over pure-Python libraries and
  publishes an ExtractBench comparison (RapidOCR 85.20% overall vs Tesseract
  78.31% on its corpus) — vendor numbers, to be treated as directional. It is
  **not thread-safe**; parallel extraction needs multiprocessing, one handle
  per process. The AGPL licence is a real constraint for a distributed
  desktop app and needs a deliberate decision, not an accident.
- **pdfplumber** (MIT, on pdfminer.six): character/line/rect/curve-level
  objects, `extract_text` / `extract_words` with bounding boxes, layout mode,
  and table extraction driven by ruled lines, rectangle edges, or inferred
  text alignment, with visual debugging overlays (`im.show()`,
  `debug_tablefinder`). It states plainly that it "works best on
  machine-generated, rather than scanned, PDFs" and offers **no OCR, no PDF
  generation, no modification**. Pure-Python speed is the price of the MIT
  licence and the debugging ergonomics.
- **pdf.js** (Mozilla, already in this app): renders pages to canvas/WASM and
  exposes `getTextContent()` items with transforms, from which a text layer
  and reading order can be reconstructed in the browser. This is extraction
  that runs where the viewer already runs — no upload, no server round-trip,
  no new dependency. Its weaknesses are structural: reading order for
  multi-column layouts, hyphenation, ligatures, and table geometry must be
  inferred from item positions, and there is no OCR or table semantics.

### Vision-per-page (self-built native)

The fourth pipeline is DIY: extract nothing, render each relevant page to an
image (pdf.js canvas, PyMuPDF `get_pixmap(dpi=…)`, pdfplumber `to_image()`),
and send page images to a vision model as ordinary image inputs. This is the
only pipeline available for models/APIs with no document input at all —
including local Ollama vision models (LLaVA-family etc.), whose API accepts
`.jpg/.png` paths or base64 `images[]`, not PDFs. Vision-per-page sees layout,
charts, handwriting, and scans exactly as a human would, at the cost of
per-page image tokens, weaker verbatim text fidelity, and small-print /
rotation failure modes that every provider's vision docs warn about.
Increasing DPI buys legibility at linear token cost; 150 DPI is a common
floor for body text, dense tables want more.

### Which pipeline preserves what

| Content | Text extraction | Native (text+image) | Vision-per-page |
| --- | --- | --- | --- |
| Body text, search, exact quotes | Excellent (if embedded text + sane CMAP) | Excellent | Good; small print degrades |
| Reading order, multi-column | Fragile; heuristics differ per library | Model sees layout; usually good | Good |
| Tables (ruled) | Good with a table detector; cells as Markdown/CSV | Good; dense/merged cells error-prone | Good at high DPI |
| Tables (borderless) | Weak without ML layout | Moderate–good | Moderate–good |
| Figures/charts | Lost (vector charts aren't raster images; must render page) | Seen | Seen |
| Formulas/maths | Glyphs + positions; superscripts/subscripts scramble | Read visually, structure approximate | Read visually |
| Scanned pages | Nothing — OCR required | Works (page image) | Works |
| Form fields | Extractable (AcroForm) | Visible, values readable | Visible |
| Cost per page | ~0 model tokens beyond the text itself | Text + image tokens (provider-dependent) | Image tokens only |

The recurring failure of pure extraction is **custom font encodings without a
character map**: glyphs render correctly but map to no Unicode, so extraction
yields garbage or nothing while the page *looks* fine. PyMuPDF's own FAQ gives
OCR as the fallback. The symmetric failure of pure vision is quoting: a model
that read pixels paraphrases confidently and cannot be diffed against a
string. The robust default is therefore **hybrid**: always extract text
(cheap, citable, searchable), and add page images natively or per-page only
where extraction is empty (scans), broken (CMAP failures), or visually
loaded (charts, dense tables, forms).

## Economics (tokens/page/table dated)

All prices below were fetched from official pricing pages on **2026-12-06**.
They are worked examples, not constants; re-verify before shipping any cost
estimate in UI copy.

**Anthropic** publishes the clearest accounting: each page costs its extracted
text (≈1,500–3,000 tokens depending on density) **plus** at most 1,568 visual
tokens (page images are fitted to the standard resolution tier), i.e.
roughly **3,100–4,600 tokens/page** billed as ordinary input. At Claude
Sonnet 5 pricing fetched the same day ($2.00/MTok input, $0.20/MTok cache
hits, $10/MTok output), one pass over a page costs ≈$0.006–0.009; a 100-page
spec ≈$0.61–0.91 per full pass. That pass repeats on *every turn* unless the
document block is prompt-cached — with cache hits at 0.1× the input price the
same 100 pages cost roughly $0.06–0.09 per follow-up turn after the first
write (1.25×). Token counting is available via API before sending, which is
the only honest way to price a dense PDF in advance. Batch processing halves
token prices but is asynchronous.

**Gemini** charges for page images by resolution tier (280/560/1,120
tokens/page at low/medium/high on current models; flat 258 on Gemini 2.5) and,
for default PDF processing, throws in the extracted text free. At Gemini 4
Hydrogen paid pricing fetched 2026-12-06 ($1.50/MTok input), a medium-res page
is ≈$0.00084 and a high-res page ≈$0.0017 — an order of magnitude below
Anthropic per page, *if* the text-free accounting holds for the model/tier in
use. Page slicing compounds the saving: sending 8 of 300 pages bills 8 pages.
Context caching exists but its availability and storage pricing vary by model
generation (implicit-only on some, explicit with per-hour storage on others);
do not promise a cached-doc discount in UI without checking the specific
model's pricing row.

**OpenAI** gives no flat per-page PDF price because page-image tokens follow
the model's vision tokenisation: older tile-based models charge a base plus
per-512px-tile tokens (`low` = base only, e.g. 85 tokens for GPT-4o-class
models), while patch-based models charge patches-per-image × a model
multiplier (1.2× on several current families, with a 2,500-patch budget at
`detail: high` ⇒ ≈3,000 image tokens/page worst case), **plus** the extracted
text tokens, which are always included. `detail: low` is the cost lever;
`auto` silently resolving to `high` on newer models is the cost trap. At
gpt-4o-mini's $0.15/MTok (fetched), even 3,000 tokens/page is ≈$0.0005/page;
at flagship $5–10/MTok input it is $0.015–0.03/page — provider *model choice*
dominates page economics more than pipeline choice does.

**Extraction pipelines** cost model tokens only for the text actually sent:
a typical text page is ≈500–800 tokens, and sending only retrieved chunks
(Section "Citation/grounding practices") can cut a 300-page document to a
few thousand tokens per question. Local extraction (pdf.js in the webview,
PyMuPDF/pdfplumber server-side) is otherwise free of per-page fees —
compute, not tokens. OCR-via-extra-model or vision-per-page reintroduces
per-page image costs at whatever the chosen vision model charges.

Rules of thumb that survive price changes: (1) native PDF to a frontier model
costs roughly **3–10× the tokens of extracted text** for the same pages;
(2) caching or slicing beats model-shopping for repeated questions about one
document; (3) always estimate with the provider's token-counting endpoint
where one exists (Anthropic and Gemini both expose one) and show the user a
pages × tokens estimate before a large native send.

## Activation occasions

PDF handling should be *occasioned*, not automatic. The occasions, in order
of increasing cost/commitment:

1. **View** — user opens the file in the library. pdf.js renders client-side;
   no model involvement, no cost. This already works and must not regress
   behind the backend 415.
2. **Ask about this file** — the existing library action attaches the file and
   returns to chat. The right upgrade is a scoped chip in the composer
   ("Asking about spec.pdf") so the attachment's scope is visible and
   removable, rather than a silent context appendage.
3. **Ask about this page / pages** — from the viewer, with the current page
   (or a thumbnail selection) as scope. Cheapest competent question about a
   long document; pairs naturally with page slicing (Gemini) or per-page
   rendering (vision).
4. **Agent tool read** — the agent, mid-task, decides a spec PDF is needed and
   reads pages through a tool (`read_pdf(file, pages[], layers[])`) rather
   than the whole file being pre-loaded into every turn. This is the occasion
   that needs the file-scoped endpoint the library status notes is missing.
5. **Agent generates a PDF** — report/export task; the agent writes PDF via a
   document toolchain and the artifact lands in the library with its source
   (Section below).
6. **Watch/summarise on upload** — auto-summarising every upload is the
   occasion to refuse by default: it spends tokens on files the user may only
   want to store, and in desktop-tauri's free-tier posture it needs explicit
   opt-in.

Detection should also be occasioned: on attach, a cheap probe (page count,
byte size, extracted-chars-per-page sample) decides routing — text-dense →
extraction-first; sparse/scanned → OCR or vision; chart-heavy → native or
vision. The probe is local computation (pdf.js can do the sampling in the
webview) and should never itself cost a model call.

## Citation/grounding practices

Page-level grounding is the difference between an assistant that *summarises*
a PDF and one whose claims can be checked. Practices that work across
pipelines:

- **Cite by PDF page number, disambiguated.** Use the 1-indexed logical page
  number as shown in a PDF viewer (Anthropic's docs explicitly recommend
  "logical page numbers (from PDF viewer)"), and distinguish it from the
  printed folio on the page ("p. 42 of the PDF, printed p. 38") when they
  differ. A citation format like `[spec.pdf · p.17]` that the UI can turn
  into a viewer jump is worth more than a footnote nobody clicks.
- **Keep coordinates with quotes.** Extraction libraries yield bounding boxes
  per word/block (PyMuPDF `dict`, pdfplumber `extract_words`). Stored with
  each chunk, they let the UI highlight the cited passage on the rendered
  page — the single most trust-building surface in the whole feature.
- **Chunk by page first, then by block.** The page is the natural citation
  unit and the natural retrieval unit; sub-chunk within pages for long pages,
  carry `file_id + page + block_id` as the chunk key, preserve headings/TOC
  paths (PyMuPDF exposes bookmarks), and treat tables as first-class chunks
  (a table split across pages needs both pages cited, with the header row
  repeated in the chunk text).
- **Verify quotes against extracted text.** When extraction exists, a claimed
  quote can be string-checked (modulo whitespace/ligatures) before the answer
  is shown; unverifiable quotes are flagged or dropped. Vision-only answers
  cannot be checked this way — another reason hybrid extraction is the
  default even when native vision does the reading.
- **Name the layer honestly.** Answers should distinguish "read from the
  text layer" from "read from the page image (OCR/vision)" — confidence and
  failure modes differ, and users calibrate trust accordingly. Scanned-PDF
  answers carry OCR uncertainty that a confident inline citation would hide.
- **Retrieval over stuffing for large files.** Beyond a few hundred pages,
  sending everything per turn is both expensive and *worse* (lost-in-the-middle
  effects); chunk-and-retrieve (locally, or via provider file-search) with
  page citations scales where context stuffing does not. Gemini's slice-and-
  follow-up model and OpenAI's File Search steer are both admissions of this.

## UI/UX (page viewer, thumbnails, ask-about-file)

The viewer is already the strongest part of the local implementation: pdf.js
rendering from `/inline`, with a worker emitted in both builds. The UX
lessons to preserve and extend:

- **Thumbnails/filmstrip.** The presentation viewer already ships a filmstrip
  with arrow-key navigation; PDF pages deserve the same strip (rendered at
  low scale via pdf.js), because page thumbnails are how users *find* the
  chart/table page they mean — and how "ask about these pages" gets selected.
  Lazy-render off-screen pages; a 600-page PDF must not rasterise at open.
- **Text layer on, selection works.** pdf.js provides a selectable text layer
  over the canvas; keep it, and let "ask about selection" take the selected
  text (plus its page/bbox) as scoped context — the cheapest, most precise
  question form there is.
- **Ask-about-file as visible scope.** The current flow (attach + return to
  chat) should surface a removable scope chip showing filename, page count,
  and estimated tokens/cost band for the chosen routing; whole-file native
  sends above a threshold (say, >50 pages) should confirm, with "these pages
  only" offered. Scope chips must be legible as *untrusted document content*,
  not system instructions — PDF text is prompt-injection surface.
- **Citation jumps.** Clicking `[file · p.N]` opens the viewer at page N and
  highlights the cited bbox region. This closes the loop that makes
  page-number grounding real rather than decorative.
- **Honest states.** Encrypted PDFs (providers refuse them), scanned PDFs
  ("no text layer — OCR/vision needed"), and routing downgrades ("sent as
  extracted text; charts not included") are states to show plainly, with the
  remedy attached, not errors to swallow. Progress for extraction/OCR of long
  files belongs in the viewer, cancellable.
- **Keyboard parity.** Page go-to, arrow navigation, and zoom shortcuts
  matching the presentation viewer's conventions; the viewer is a document
  surface, not a modal preview.

## Transferable rules for desktop-tauri

1. **Keep pdf.js as the viewer; do not block it on the backend.** The `/preview`
   415 only matters if a server-side preview/thumbnail service is wanted.
   Rendering and text-layer sampling already work client-side from `/inline`
   through the existing authenticated path (session cookies stay in Rust per
   the working agreement; the webview must never see them).
2. **Add the missing file-scoped read path, hybrid by default.** A
   `read_pdf` capability (endpoint + agent tool) returning per-page
   `{page, text, blocks[] with bbox, tables[], text_density}` with hard caps,
   plus optional page-image rendering for pages that need vision. Extraction
   first; native provider PDF only when the configured provider supports it,
   the file fits its limits, and the question needs layout.
3. **Never send a whole large PDF natively by default.** Estimate tokens
   (provider count endpoint or local heuristic), show pages × est. tokens,
   default to page ranges or retrieved chunks, cache the document block for
   multi-turn work where the provider allows it.
4. **Route by probe, visibly.** Sample pages on attach: dense text →
   extraction; near-empty pages → OCR/vision fallback labelled as such;
   chart/form-dense → native or vision-per-page for those pages only. Record
   the routing in the answer's provenance.
5. **Cite or it didn't happen.** Every document-derived claim carries
   `[file · p.N]`; quotes verified against extracted text where available;
   citation click jumps and highlights in the viewer. No dedicated citation
   endpoint exists yet (library status) — this rule is the spec for building
   one, ideally as the read path in rule 2 rather than a second service.
6. **Treat PDF content as untrusted input.** Delimit document text in prompts,
   never promote it to instructions, cap extracted text per turn, and keep
   the ask-about scope removable. PDFs are the classic injection carrier.
7. **Local-first economics.** Default to free local extraction (pdf.js
   sampling in the webview; a Rust-side or server-side extractor only if
   table/OCR quality demands it — noting PyMuPDF's AGPL and pdfplumber's
   no-OCR limits). Paid native calls only through the user's configured
   provider, within the no-billable-requests-without-authorisation posture.
   Ollama/local models get extracted text or rendered page images — there is
   no local PDF endpoint to lean on.
8. **Edit shared UI in the website repo, then re-copy.** The viewer and
   ask-about surfaces live in `packages/chat-ui`, a snapshot of
   `../website/packages/chat-ui`; changes made only in the copy here will be
   overwritten by `ui:sync`. (Working agreement, desktop-tauri AGENTS.md.)
9. **Agent-generated PDFs: source is truth, PDF is render.** Agents should
   author reports as Markdown/HTML/code, generate the PDF from that source
   (PyMuPDF creates/converts PDFs; HTML-to-PDF toolchains are unverified
   here), store source alongside the artifact, and render-verify the output
   pages before presenting. Re-opening the generated PDF through the same
   read path catches layout breakage the source never shows.
10. **Version/diff semantically, never bytewise.** PDF bytes churn with
    timestamps, object IDs, and compression even when content is identical,
    so git-style diff is meaningless (the library's upload/restore versioning
    already treats versions as opaque blobs — keep that). Diff instead at
    three levels: extracted-text diff per page (what changed *says*), table
    diff for numeric churn, and side-by-side page thumbnails / region
    highlight for layout-only changes. Store a per-page text hash with each
    version so "pages 12 and 19 changed" is answerable without re-extraction.
11. **Verify live before claiming done.** Per the working agreement and the
    library status: build/typecheck gates are necessary, not sufficient —
    test against a deployed backend and a running desktop session, including
    encrypted, scanned, multi-column, and >100-page fixtures.

## Open questions / unverified claims

- **Provider numbers are a snapshot.** Page limits (Anthropic 600/100-pages-
  under-1M-context, Gemini 1,000 pages/50 MB, OpenAI 50 MB/request), token
  rates (Anthropic 1,500–3,000 text + ≤1,568 visual per page; Gemini
  280/560/1,120 by resolution, 258 flat on 2.5), and prices were fetched
  2026-12-06 from official pages, but model line-ups and pricing rows were
  already mid-transition on those pages. Re-fetch before implementing any
  cost display; in particular, do not hard-code the Gemini "text free"
  accounting or OpenAI `detail: auto` resolution into a cost estimator
  without a per-model check.
- **OpenAI per-page PDF tokens are not a constant.** They follow each model's
  patch/tile vision tokenisation plus extracted-text tokens; an exact figure
  needs the model-specific sizing rules or OpenAI's image-cost calculator
  per model snapshot. Any flat "$X per PDF page" for OpenAI sources should be
  treated as unverified.
- **Gemini caching terms vary by generation** (implicit-only vs explicit with
  hourly storage, free-tier availability differing between pricing tabs on
  the same fetched page). Whether a given desktop-tauri deployment can cache
  a PDF cheaply is unverified until tested against the actual API tier in use.
- **Extraction quality claims are vendor-sourced.** PyMuPDF's ExtractBench
  OCR figures and speed multipliers, and both libraries' table-extraction
  behaviour on borderless/merged/multi-page tables, are unverified on
  desktop-tauri's actual document corpus (specs, invoices, scanned forms).
  pdf.js reading-order quality on multi-column pages is likewise untested
  locally.
- **Licence posture undecided.** PyMuPDF is AGPL-3.0 (commercial licence
  available); pdfplumber/pdfminer are MIT but slower and OCR-less. Whether
  AGPL is acceptable for this app's distribution model is open and must be
  settled before adopting PyMuPDF server-side.
- **Ollama capabilities are dated.** The fetched vision source is the LLaVA
  1.6 announcement (2024): image-in, no PDF input. Current Ollama vision
  models, context sizes, and document accuracy in 2026 are unverified here;
  "Ollama = text extraction or page images supplied by us" is the safe
  assumption until tested.
- **No live verification exists for the local claims.** The library status
  itself states the pdf.js viewer and ask-about flow are unverified against
  a deployed backend or running desktop session, and the citation endpoint
  does not exist yet. Every desktop-tauri rule above that says "already
  works" means "builds and is wired in the frontend", nothing stronger.
- **PDF generation toolchain is unscoped.** PyMuPDF's create/convert features
  are documented in its repository; HTML/CSS-to-PDF fidelity (the usual
  agent-report path) was not researched for this map and should not be
  assumed print-quality without a spike.

## Tavily supplement — 2026-12-06 (rotated key)

Append-only supplement resolving three of the open questions above. Method:
Tavily search (3 queries, advanced) + extract (official pages) on 2026-12-06;
no 432 error this session. Source tiers: **T1** = vendor/manufacturer official
pages, **T2** = secondary sources quoting official pricing/licensing pages,
**T3** = community/forum measurements (anecdotal, dated). Figures below are
as retrieved 2026-12-06; pricing rows with 2026-12-31 / 2027-01-01 boundaries
must be re-checked after those dates.

### 1. OpenAI non-flat per-page PDF cost — RESOLVED (accounting); per-model figure UNRESOLVED

- **Trap confirmed (T1).** The `detail: auto|low|high` field on a Responses
  API `input_file` item defaults to `auto`; for **GPT-5.6 and later models
  `auto` uses `high`**, for earlier models it uses `low`. `detail` affects
  only page-image processing — extracted text is always included — and Chat
  Completions file inputs do not support `detail` at all, so there is no
  cost lever there. PDF parsing puts **both extracted text and a page image
  into context on every page**, regardless of whether the page has images.
  (T1, retrieved 2026-12-06, page dated 2026-09-04:
  https://developers.openai.com/api/docs/guides/file-inputs)
- **No flat per-page price exists (T1+T2).** Page-image tokens follow the
  model's vision tokenisation, per the official images/vision guide and its
  image-input cost calculator (T1, retrieved 2026-12-06:
  https://developers.openai.com/api/docs/guides/images-vision). Two families
  are in the secondary literature: tile-based models (T2, 2026-04-19,
  GPT-4o-class: `low` = flat **85 tokens/image**; `high` = 85 base + **170
  tokens per 512px tile** after fitting within 2048×2048 and scaling the
  shortest side to 768px —
  https://multimodalcalc.net/blog/openai-image-token-calculation-explained)
  and patch-based models (patches-per-image × a model-specific multiplier).
  The 30,000-patch cap in the official vision guide is an *image-input* API
  limit after resizing, **not** a PDF per-page budget — do not use it as one.
- **Illustrative trap magnitude (T3, handle with care).** A June 2025
  community measurement for gpt-4.1-mini calculated ≈2,424 billed tokens for
  a letter-size page image at high detail (≈28× the 85-token low figure,
  before adding extracted-text tokens, which compress the *total* ratio for
  text-dense pages) but observed only 1,296 tokens billed for an image-only
  PDF page via the Responses API — i.e. OpenAI's internal PDF page raster
  size does not match either published image formula. (T3, 2025-06-07/08:
  https://community.openai.com/t/how-does-openai-charge-tokens-when-sending-pdf-content-in-a-prompt/1280985)
- **Consequence for a cost estimator:** per-page cost = extracted-text tokens
  (always) + image tokens from the *specific model's* patch/tile rules at the
  *explicit* detail level. Never default to `auto` on GPT-5.6+ if cost
  matters; set `detail: "low"` explicitly in the Responses API. The exact
  PDF page-raster resolution/budget per model snapshot remains **unresolved**
  from public docs — price a real file with the token-counting/calculator
  path per model before showing any per-page figure in UI.

### 2. Gemini PDF caching variance by generation — RESOLVED (direction); free-tier availability UNRESOLVED

- **Generation split is now explicit (T1).** Explicit caching (manually
  created cache objects) is **not supported in the Interactions API or for
  Gemini 4 models**; it remains available on supported Gemini 3 and 2.5
  models via the generateContent path. The Interactions API supports
  **implicit caching only**. (T1, retrieved 2026-12-06:
  https://ai.google.dev/gemini-api/docs/caching ; pricing page:
  https://ai.google.dev/gemini-api/docs/pricing)
- **Pricing is date-bounded per generation (T1+T2).** The official pricing
  page (retrieved 2026-12-06) shows storage at **$1.00 / 1M tokens / hour
  starting 2027-01-01**, superseding the $0.50 rate through 2026-12-31
  reported for Gemini 3.8/3.6 Flash (T2, 2026-10-30 and 2026-12-04, quoting
  the pricing page: https://blog.laozhang.ai/en/posts/gemini-context-caching ,
  https://blog.redlinesoft.net/posts/gemini-cached-token-cost-savings).
  The same T2 rows: Gemini 4 Argon is implicit-only — cached input $0.10/1M
  through 2026-11-30, then $0.20/1M from 2026-12-01 (input $2.00→$4.00);
  Gemini 3.8/3.6 Flash cached reads $0.075/1M through 2026-12-31, then
  $0.15/1M (90% off input $0.75→$1.50). Older T2 (2026-01-30) records the
  2.5-era pattern: explicit storage $1/1M/hr, 90% cached discount on 2.5
  (75% on 2.0), implicit minimums 1,024 (2.5 Flash) / 2,048 (2.5 Pro) tokens
  and a 32,768-token explicit minimum (https://www.aifreeapi.com/en/posts/gemini-api-context-caching-reduce-cost).
- **Practical reading for a PDF-in-prefix workload:** implicit caching is
  default-on for Gemini 2.5+ models, has no storage fee and no write
  surcharge, but is best-effort (T2, 2026-12-04: up to ~24h in memory,
  evictable; verify via `cachedContentTokenCount` / `total_cached_tokens`
  in live responses — never promise a hit). Explicit caching buys a
  deterministic TTL at hourly storage cost; at $0.50/1M/hr a 50k-token cache
  kept for an hour costs $0.025 in storage alone, so it only beats resending
  from roughly the second in-hour request. **Unresolved:** whether caching
  (implicit or explicit) is available on the free tier / the exact tier
  desktop-tauri would run — the extracted official pricing text did not
  confirm free-tier caching, so do not advertise a cached-PDF discount
  without a live per-model, per-tier check. All the $0.50→$1.00 and
  $0.075→$0.15 steps land on 2027-01-01: re-fetch before baking any number in.

### 3. PyMuPDF AGPL posture for a commercial desktop app — RESOLVED (default: no, unless open-sourced or licensed)

- **Dual licence, no permissive option (T1+T2).** PyMuPDF/MuPDF is offered
  under GNU AGPL-3.0 **or** a paid Artifex commercial licence; there is no
  MIT/permissive PyMuPDF licence, and Artifex does not publish commercial
  prices. The official licensing page explicitly markets the commercial
  licence for "redistribution and customer-facing workflows" and for keeping
  proprietary code private, framing AGPL use as "friction" for that case.
  (T1, retrieved 2026-12-06: https://pymupdf.io/licensing ; T2, 2026-10-20:
  https://parsebridge.com/blog/pymupdf-license)
- **Desktop distribution is the triggering case (T1/T2).** Artifex's own
  guidance (PyMuPDF blog, 2026-07-02, https://pymupdf.org/2026/07/02/pymupdf-2,
  and its August 2026 case table as quoted T2 on 2026-10-20): internal work
  never distributed or exposed as a service — "AGPL obligations generally
  don't bite"; **shipping a proprietary product (including a traditional
  desktop app that is sold/distributed) or running it behind a public API /
  SaaS — a commercial licence is required**, because AGPL copyleft + the
  network clause would otherwise reach the whole application. The free path
  exists only if the entire product is released under AGPL-compatible terms.
  An OEM distribution licence is the named product for the shipping case
  ("no need to disclose your code").
- **Posture for this repo:** the Tauri desktop client is a *distributed*
  app, so embedding/bundling PyMuPDF under the free AGPL would oblige
  AGPL terms for the conveying work (and likewise for a PyMuPDF-backed
  hosted extraction service via the network clause). Default decision:
  **do not adopt PyMuPDF for a closed-source desktop build** — either buy
  the Artifex commercial/OEM licence (price and exact terms unpublished;
  obtain a quote), open-source the relevant whole under AGPL, or stay with
  pdf.js (extraction in the webview) / pdfplumber-pdfminer (MIT) as the
  free-tier-safe extractors. This is an engineering posture summary, not
  legal advice; settle OEM terms with Artifex/legal before any adoption.
  **Unresolved:** commercial price points and whether any process-separation
  arrangement changes the analysis — no source found supports relying on one.
