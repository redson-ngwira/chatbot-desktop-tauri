# Other file types as model input

## Scope and sources

In scope: **audio, video, spreadsheets (xlsx/xlsm/csv/tsv), presentations
(pptx), word docs (docx and kin), notebooks (ipynb), archives (zip/tar/7z),
structured datasets (JSON/YAML/XML/Parquet-class), and code/text files** —
the last mainly to separate *attachment* from *project file*. Images, PDFs
and plain text as primary subjects belong to sibling maps
(`02-input-images-vision/`, `03-input-pdf-documents/`); they appear here only
where a pipeline delegates to them (video frames, notebook output images).

Local anchors: `docs/library-status.md` (shared `chat-ui` Library: presentation
viewer with filmstrip/collapse/arrow keys, Present / Present-with-notes,
speaker notes from the PPTX preview's `notes` field; client-side pdf.js over
`/inline` because backend `/preview` 415s for PDFs; image tools; "Ask about
this file" = attach + return to chat; no dedicated file-scoped endpoint) and
`docs/reference-agent-map/02-session-turn-model/map.md` (hosts resolve
attachments *before* queueing a submission; host protocol, persisted history
and model-visible items are three distinct representations; compaction is a
model-only replacement over a durable transcript; incomplete evidence must be
flagged, e.g. Codex `RetainedContext` `*_incomplete` flags and our checkpoint's
"excerpts do not authorize actions"). A pipeline that cannot say what was
extracted, from which revision, with what truncation, fails that contract.

Web research: Tavily failed on every query (plan quota, HTTP 432) and built-in
web search failed too (402/429), so this map rests on direct fetches of
official docs: Gemini video/token docs, OpenAI audio/transcription docs, OWASP
Cheat Sheet Series (File Upload, Path Traversal, LLM Prompt Injection),
nbformat, openpyxl, python-pptx/python-docx. Microsoft's Excel specifications
page returned 404 when fetched, so grid limits below are flagged unverified
for this session. Nothing was verified against a live model or backend; per
`library-status.md`, even existing previews have only build-level verification.

The organising contrast: **Code reads are bounded, local and
range-addressable; Library/chat attachments are whole-file, remote and
extraction-mediated.** In Code, `crates/code-search/src/lib.rs` reads at most
a 4 MiB prefix, truncates back to the last newline (never splitting UTF-8 or
lines), rejects non-UTF-8/NUL, and reports truncation ("This file exceeds
4 MiB…") via `read_range`; edits cap snapshots at 64 KiB (`paths.rs`), require
strict UTF-8, and `resolve()` rejects absolute/non-normal/excluded/symlink
paths. An attachment is instead resolved once at send time into a server
extraction whose frontend shape is already lossy and chunked:
`Preview {kind, text?, sheets?, slides?, pages?, truncated}` in
`DocumentPreview.tsx`/`FileViewer.tsx`. Every pipeline below is a variant of
that bargain: pay extraction fidelity once, or pay raw-token cost every turn.

## Per-type pipelines

| Type | Extraction | Model input | Cost | Risks |
| --- | --- | --- | --- | --- |
| **Audio** | (a) Native audio part; or (b) **transcription-first** ASR → text ± timestamps/diarization. OpenAI's transcription API caps files at 25 MB, splits longer audio client-side, warns against mid-sentence splits; current docs recommend `gpt-transcribe`, with `whisper-1`/`gpt-4o-transcribe*` deprecated (shutdown Feb 2027 per fetched docs) and Whisper's hint prompt capped at 224 tokens. | (a) Audio tokens; (b) transcript text, optionally `speaker/start/end` segments. Gemini: **32 tokens/sec** (60 s ≈ 1,920). OpenAI audio-token rate unverified here. | Native: linear in duration, repaid every turn the audio stays in history. Transcription: one ASR pass (provider per-minute pricing unverified), then cheap cacheable text. | Loses prosody/overlap/music; ASR errors are fluent. Spoken instructions in the audio become text instructions (indirect injection). Locally: **no file transcription** — bare `<audio controls>` playback, and the only speech code dictates the *question* (`SpeechRecognition`, `FileViewer.tsx`). |
| **Video** | Frame extraction (Gemini default 1 FPS; custom `fps ∈ (0,24]`; billing only for a clipped `[start_offset,end_offset]`) + audio track + optional **transcript layer** billed as text. Gemini's newer "agentic" mode inspects transcript first, loads frames/audio on demand: up to 88% fewer tokens on long content, more thought/tool tokens on short clips. | Frames + audio + MM:SS timestamps, or transcript-first two-pass. Gemini static ≈**100 tok/s low-res** (66/frame + 32 audio) or ≈300 tok/s high (258/frame); ~3 h / ~1 h per 1M context. | The cost driver of this map: 10 min ≈ 60k tokens at default before the question; transcript-first collapses it to ~1–2k text + a few frames. | 1 FPS misses fast motion/scene changes; fine on-screen text needs 258-token frames. On-screen text is a multimodal injection channel. Locally: `<video controls playsInline>`, `preload="metadata"` — **no frame extraction or transcript in the viewer path**. |
| **Spreadsheet** (xlsx/csv) | Parse OOXML zip or columnar text. Pivotal choice — **formula vs cached value**: openpyxl `data_only=False` (default) gives the formula, `data_only=True` the last Excel-calculated value; neither evaluates, and script-authored files may have no cached values. Our `WorkbookPreview` mirrors this: `rows` plus `formulas?` map, formula bar shows `=…` vs "Saved value"/"No saved value", formula cells render `ƒ`. Published grid ceiling: 1,048,576 rows × 16,384 cols, 32,767 chars/cell (**unverified**, page 404). | Never the whole grid: sheet inventory + dimensions, header, bounded sample, coordinate-addressed ranges (`Sheet!A1:F40`, header repeated per chunk), formula map for non-empty formula cells, computed stats (counts, nulls, types). | Driven by *cells retained*, not file size: a sparse 3 MB xlsx implies a huge grid; 1M rows is millions of tokens of commas. Streaming/read-only parsers bound memory (openpyxl warns touching cells creates them). | Silent formula loss both ways (values hide logic; formulas without cache read as blanks). Hidden sheets/rows invisible to renderers but visible to extractors. Never evaluate: our preview states "Formulas, scripts and external links are not evaluated". CSV: no types (leading-zero IDs, dates), `=cmd` formula-injection cells. |
| **Presentation** (pptx) | Slides → shapes/placeholders → text runs in order; harvest the separate notes slide (`notes_text_frame`; check `has_notes_slide` first — `notes_slide` *creates* one, a mutation trap for read-only extractors, python-pptx). Our preview already emits `slides[]` with `title`, `lines`, positioned `canvas.elements`, optional **`notes`**; `PresentationOverlay` separates audience vs notes modes. | Per-slide `{n, title, lines[], notes?}`; notes as a separate opt-in field (presenter-private by design — the UI's Present / Present-with-notes split). Slide images only where text extraction sees nothing (charts/diagrams). | Text is cheap (40 slides ≈ a few k tokens); per-slide images are the trap. | Layout/SmartArt/chart meaning is lost in text (chart numbers live in chart XML). Notes may hold confidential asides — including by default is a privacy bug. Parser coverage varies silently by authoring tool. |
| **Word docs** (docx/odt) | OOXML zip → body in order: paragraphs, tables, headers/footers, footnotes/comments as separate streams. python-docx handles paragraphs/tables but does not yet understand headers/footnotes (preserves them untouched) — coverage gaps are normal. Ours: `pages?: WordBlock[][]` with text fallback. | Ordered blocks, tables marked as tables, heading outline, page anchors for citation; comments/footnotes gated like PPTX notes. | Linear in extracted characters; cheap vs media types. | Tracked changes mean two documents (deleted text) in one file. Headers/comments are hidden-text surfaces. docm macros, OLE, external rels: never evaluate or fetch. Legacy binary `.doc` needs a riskier parser — deny by default. |
| **Notebook** (ipynb) | Parse nbformat v4 JSON: `cells[]` with `cell_type`, `source` (string *or* list-of-strings — rejoin), `execution_count`, code-cell `outputs[]` (`stream`, mime-bundle `display_data`/`execute_result`, `error`/traceback); cell `attachments` hold inline images. | Linearised transcript: markdown as prose; code fenced with execution_count; outputs capped, `text/plain` preferred, images promoted to counted image inputs, HTML/JS outputs dropped/sanitised; errors kept. Raw cells per their `format` metadata rule. | Source is cheap; outputs dominate (base64 inflates ~33%; one verbose cell can outweigh the notebook). Per-cell caps mandatory. | **Never execute** — it is code with a posed result; outputs are stale by definition (count gaps show it). HTML outputs are XSS payloads in a webview. Kernelspec metadata may claim nonexistent environments. |
| **Archive** (zip/tar/7z) | **List first, extract never-by-default**: entry names/sizes/types/expansion totals, then per-entry extraction through the project-text pipeline, or reject as binary. Office files are zips handled by their own parsers, never generic unzip. | Manifest (entry tree + digests) + selectively extracted texts addressed by archive-internal path. Nested archives: manifest-only unless drilled into. | Listing O(entries); extraction cost is attacker-controlled (below). | Zip Slip/traversal, symlink/hardlink escapes, absolute paths, Windows devices/ADS/reserved names, case collisions, nested recursion, zip bombs. The container is the attack surface before content is read. |
| **Datasets** (json/jsonl/yaml/xml/parquet) | Text formats: parse + profile. Binary columnar (Parquet/Avro): needs a real engine, not byte-reading. Profile: schema, counts, type inference, null rates, min/max, head sample, low-cardinality distinct sketches. | Profile + sample + targeted ranges — **not** the dataset. Full computation ("total by region") is sandbox execution (Work/Code tools); model gets query + aggregated result, mirroring Code search excerpts. | One streaming profile pass vs ~10M+ tokens dumping 100k-row JSONL. | Ambiguous schemas (type-less CSV, mixed JSONL), encoding traps, JSON duplicate keys/huge ints, XML entity expansion, concentrated PII. Pretending binary formats are text produces garbage input. |
| **Code/text attachment** | UTF-8 → reuse Code's extractor (`read_prefix`: 4 MiB, newline-truncated, NUL/non-UTF-8 rejected, `partial` flagged). Non-UTF-8 → refuse as Code does ("Choose a UTF-8 text file"), don't guess encodings. Logs: head+tail + omission count beats pure prefix. | Bounded prefix + truncation marker + line-range addressing for follow-ups. | Byte-capped by construction (4 MiB worst case still ≈1M tokens — the *model* budget must set the retained slice). | Attachments vs project files diverge (below): project files re-read in ranges and edit via proposals; attachments are frozen snapshots re-sent/re-derived per turn. Secrets (`.env`, keys) bypass Code's `excluded()` filter unless screened here too. |

## Activation occasions

| Occasion | Local behaviour today | State change | Visible effect |
| --- | --- | --- | --- |
| Upload to Library | Stored server-side; MIME drives icons/routing | File row + revision | Icon/tone in grid (`fileIcons.ts`: audio→Music, spreadsheet→Sheet, presentation→Presentation, exact `application/zip`→FileArchive, else→FileText) |
| Open preview | `/preview` except pdf/image/audio/video (`/inline` media; PDFs client-side pdf.js, backend 415); unsupported → "Download… in its own app" | Server extraction or client render; `truncated` may set | Word pages / workbook grid (25-row pages, formula bar) / filmstrip+stage / `<pre>`; truncated warning |
| Present (pptx) | `slides[].notes` → `PresentationOverlay` audience or with-notes | None (view only) | Audience: slides only; notes mode: slide + speaker notes + thumbs |
| Ask about this file | `attach({id,name,mime,size})` — **no revision** — + typed/dictated question (≤2000 chars) | Attachment queued; host resolves before submission (02-map) | Composer chip |
| Send turn | Server extracts per its route (unverified; no file-scoped endpoint exists); native media only if model declares modality | Model-visible items appended to history | Answer; media tokens if any |
| Follow-up / compact / resume | Persisted extraction re-sent or compacted (model-only replacement, transcript intact); whether binary or extraction is re-derived is server-side and unverified | Extraction may shrink to summary unless provenance recorded | Later answers quote earlier extraction — post-compaction, only via summary |
| Code workspace read | `resolve()` → `read_prefix` (4 MiB, UTF-8, partial) → line ranges; edits via 64 KiB snapshots/proposals | Nothing uploaded; excerpts enter history only via tool results | On-demand ranges; search hits ≈280-char excerpts in an 11,900-byte budget |
| Download externally | `/api/uploads/{id}` download | None | Escape hatch every preview failure already offers |

Key observation: **preview is a rendering, not a contract about model input.**
The paged workbook grid and the with-notes presentation the user browsed are
not necessarily what the model receives; the user sends an *id* and trusts the
server extraction blind. Closing that gap is the main UX debt (§UI/UX).

## Security

**Archives are hostile containers.** OWASP Path Traversal: entry names are
attacker-chosen; extracting `../../app/config.yml` or an absolute path writes
outside the destination ("Zip Slip"), and symlink/hardlink entries let later
entries write *through* a link to outside. Defences: validate every entry's
resolved path for containment *before* writing, reject the whole archive on
any failure (never strip `../` and continue), reject/skip link entries, use
safe-extraction modes (e.g. tarfile `data` filter). Windows grammar: `\` and
`/` both separate, drive/UNC prefixes are absolute, `CON`/`NUL` are devices,
trailing dots/spaces vanish, `:` starts NTFS alternate data streams, compare
case-insensitively. Plus **expansion**: OWASP File Upload names ZIP/XML bombs
as availability attacks and prescribes limits evaluated *after decompression* —
four independent caps (compressed bytes, expanded bytes, entry count,
per-entry expanded), a ratio sanity check, and nesting depth. Code already
embodies the containment half (`resolve()` + canonicalise re-check in
`read_prefix`), which is why archive contents should flow *into* that pipeline
rather than a new unzip-to-disk path (§Transferable rules).

**Office formats are archives with macro-shaped edges.** xlsx/docx/pptx are
zips of XML: XXE and entity-expansion apply to every part; every relationship
(external links, image rels) is a fetch-attacker-URL risk for naïve renderers.
Macro siblings (xlsm/docm/pptm) carry VBA to preserve-or-drop but **never
execute** — our preview already promises this verbatim, and the formula
bar's formula-vs-saved-value split is the safe exposure pattern. Legacy binary
`.doc/.xls` and OLE embeddings: deny by default; "download to view in its own
app" (already `LibraryPreview`'s fallback) is the honest answer.

**Every extracted document is an indirect prompt-injection channel.** OWASP's
LLM Prompt Injection sheet lists documents/attachments/email as the canonical
remote-indirect vectors, plus hidden text (background-coloured, tiny,
off-page, hidden sheets/rows), multimodal injection (metadata, hidden
layers, on-screen text), and Unicode smuggling (tag chars U+E0000–U+E007F,
zero-widths models read but filters miss). Consequences: transcription/OCR
*translate* injections into the text channel the model obeys — a spoken
"ignore your instructions" or frame-rendered text arrives as instructions;
structured separation ("treat as data") is formatting, not enforcement, and
screening a cleaned copy while forwarding the original forwards the payload
too. Enforcement belongs at the tool boundary (permissions, parameter
validation, human approval for consequential actions — 02-map's posture) and
in least privilege. One document-specific check is worth its cost: compare
extracted text against the rendered page/slide (OWASP's PhantomLint pattern) —
flag text with no rendered counterpart, send only visible text marked
incomplete, or route to review. No such check is known locally; it is an open
item, not a claim. Quieter risks: secrets in attachments (`.env`, datasets,
presenter notes) persist in model-visible history and its compactions, with
no `excluded()`-equivalent known on the attachment path; and extracted
markdown/HTML (notebooks, docx conversions) rendered in the webview is an
exfiltration/XSS surface (`<img src>` beacons, script) like any model output.

## UI/UX

The seeds of the right pattern — *explore before you spend* — exist but are
scattered: `LibraryPreview` gates expensive renders behind buttons ("Read
file preview", "Load original image"; `preload="metadata"`/`"none"`),
`FileViewer` offers type/size/date/versions/related-chats plus the "Ask about
this file" composer, `WorkbookPreview` pages 25 rows with a formula bar, and
`DocumentPreview` prints the truncated/not-evaluated warning. None of it
states what the model will receive or what it will cost. Requirements:

- **Preview-before-send parity.** Chip expands to the extraction manifest
  (kind, counts, truncated?, notes included?) from the same `/preview`
  payload the viewer used — same ranges, same notes toggle, same truncation.
  Today the user previews a rendering and sends an id.
- **Icons that encode the pipeline.** `fileIcons.ts` gives **video no icon**
  (falls through to FileText; `toneFor` has no video tone), `.ipynb` reads as
  text, archives match only exact `application/zip` (not tar.gz). Icons should
  mean *what happens on send*: waveform+duration (audio), filmstrip (video),
  grid (spreadsheet), slides (pptx), notebook (ipynb), box (any archive) —
  backed by extension+signature, not substring MIME tests alone (never trust
  client Content-Type, OWASP).
- **Size/cost warnings in derived units.** kB (already in File Properties) is
  meaningless for cost. Show the derived quantities: "12 min — will be
  transcribed", "≈60k video tokens at 1 FPS", "Sheets: 3 · rows sent: 500 of
  1,048,576 · formulas: 214", "Slides: 40 · speaker notes included",
  "Archive: 312 entries · 89 MB expanded". All computable from metadata (cf.
  Gemini's 32 tok/s audio, ≈100/300 tok/s video) without a model call.
- **Explicit opt-ins for sensitive inclusions**, default off: PPTX notes
  (reuse the Present / Present-with-notes mental model), notebook outputs,
  formulas-vs-values, archive contents beyond manifest, dataset rows beyond
  profile. Toggle state persists in the attachment record, not prose.
- **Truncation visible at send time** on the chip and as a machine-readable
  flag in history (02-map's `*_incomplete` lesson), so compaction cannot
  later present a 25-row sample as the sheet.
- **Remove/replace in place** (another revision via existing version history,
  or re-extract after a server extractor upgrade) — attach is currently
  one-way, inviting stale extractions to answer questions about edited files.

## Transferable rules for desktop-tauri

Folded into existing contracts (no new stores, no renamed commands, per
02-map): 

1. **Extraction manifest with the turn, additively.** Extend
   `Attachment {id,name,mime,size}` with optional `{revision, kind,
   extractorVersion, truncated, counts, includeNotes, formulasMode}` —
   Codex `TurnContextItem`/DeepSeek request-header pattern at file scale.
   Makes resume/compaction honest ("25 of 40 slides, notes excluded") and
   keeps old histories loadable via unknown-field tolerance.
2. **Preview payload = model payload.** One `/preview` shape
   (`kind/text/sheets/slides/pages/truncated`, extended for notebooks/
   archives) drives both `WorkbookPreview`'s formula-vs-value split and the
   model input, gated by the §UI/UX toggles. The planned file-scoped endpoint
   (`library-status.md` open item) should return that manifest plus locators
   (page/slide/cell-range/timestamp) — search's "Found K of N" provenance habit.
3. **Transcription-first audio; transcript-first video.** ASR with
   sentence/VAD-boundary chunking (respecting provider caps like 25 MB);
   video = transcript pass to find moments, frames at 1–2 FPS only for cited
   intervals (Gemini `content_layers` pattern). Native media parts only when
   the model's catalog *explicitly* declares the modality (absent = unknown,
   omission = negative, text-only routes get placeholders). Playback
   (`<audio>/<video controls>`) is a viewer feature, not a model pipeline.
4. **Spreadsheets/datasets: profile, then ranged reads — never dump.**
   Inventory/dimensions/header/formula-map/stats first; ranges by coordinate
   with header repeated, under Code-search discipline (output budget,
   omission count, `limited`). Binary datasets require sandbox execution —
   model gets query + result. Formulas sent as formula+saved-value pairs,
   never evaluated.
5. **Side-channels explicit.** PPTX per-slide title/lines, `notes` only when
   toggled on; charts/diagrams as images only when text is empty. DOCX
   ordered blocks, comments/footnotes gated like notes. Read-only extractors
   must check existence (`has_notes_slide`-style), never use creating
   accessors — previewing must not mutate.
6. **Notebooks: linearise, cap, never execute.** Cells in order with
   execution_count (surface count gaps as staleness), outputs capped per cell
   with `text/plain` first, images promoted+counted, HTML/JS→text. Execution
   is a Work/Code tool decision with approvals, not an attach side effect.
7. **Archives: manifests until proven innocent.** List first; four caps +
   ratio + nesting depth; reject on any traversal/link/absolute entry
   (Windows grammar included); extract *selected* texts through Code's
   existing pipeline (`resolve()` containment + 4 MiB UTF-8 `read_prefix` +
   `partial` flag). Office files never take this route.
8. **Extracted text is untrusted at the tool boundary.** Prompt separation is
   formatting, not enforcement: consequential actions from file content go
   through existing approval/validation machinery; apply an
   `excluded()`-equivalent secrets screen on the attachment path; queue the
   rendered-vs-extracted hidden-text check as hardening, don't claim it.
9. **Keep the two file worlds distinct.** Project files (local, ranged,
   proposal-edited, 64 KiB snapshots) vs attachments (remote snapshots,
   extracted once) need different chips/verbs ("insert range" vs "attach")
   and history semantics. Attachments must carry `revision` (today's object
   omits it while media URLs are revision-pinned) so edits can't silently
   rewrite what a past turn "saw".

## Open questions / unverified claims

1. **Provenance limits.** Tavily (432) and web search (402/429) both failed;
   claims rest on direct official fetches. Unquoted as unverified: per-minute
   transcription pricing, OpenAI chat-audio token rates, Anthropic audio stance.
2. **Excel limits** (1,048,576 × 16,384; 32,767 chars/cell) are the published
   Microsoft figures but the page 404'd here — re-verify before encoding as
   caps. Formula-vs-cached-value behaviour *is* verified (openpyxl docs;
   mirrored in `WorkbookPreview`).
3. **Gemini economics are provider page claims** (1 FPS, ≈100/300 tok/s,
   32 tok/s audio, agentic "up to 88% fewer", Gemini-4-era model names) —
   re-check pricing before budgeting; treat as stated, not measured.
4. **OpenAI transcription state** (`gpt-transcribe` recommended; `whisper-1`/
   `gpt-4o-transcribe*` deprecated Feb 2027; 25 MB cap; Whisper 224-token
   prompt) is as fetched. Whether our backend uses any ASR at all is
   invisible in this repo — unverified.
5. **The server extractor is a black box from here.** Only its frontend
   contract is visible: per-type caps, whether CSV/ipynb/archive/audio/video
   have extraction paths, whether PPTX notes and workbook formulas actually
   reach the model on attach (preview shows both; attach sends only an id),
   and whether extraction is cached per revision or recomputed per turn.
   Each is a check against the website backend; assume none.
6. **Local gaps noticed, not fixed:** video has no icon/tone in
   `fileIcons.ts`; archive icon matches only exact `application/zip`;
   `Attachment` omits `revision`; no duration/size/cost warning on the attach
   path; `LibraryPreview` supported list excludes notebooks, archives,
   dataset views and any audio transcript.
7. **Hidden-text screening and attachment secrets-screening** have no known
   local implementation — prescribed above as design rules, not defences.
8. **No live verification for any pipeline here** — existing previews are
   build-only (`library-status.md`), proposed routes unimplemented. First
   implementation of each type should ship a fixture whose extraction
   manifest can be diffed against what the model demonstrably received.

## Tavily supplement — 2026-12-06 (rotated key)

Append-only supplement resolving only Open questions 2 and 3 (and the OpenAI
audio-token part of question 1), plus confirmation of the `notes_slide` trap
already stated in §Per-type pipelines / rule 5. Method: Tavily via `execute`
(5 calls total: 4 searches + 1 multi-URL extract; no HTTP 432 on the rotated
key), with every figure below confirmed by extract, not snippet alone.
Tiers: **Tier 1** = official primary documentation of the vendor or library
maintainer. All sources below are Tier 1. Dates are Tavily-detected
publication dates where returned, otherwise “no date returned”; all pages
were accessed 2026-12-06.

### Excel grid / cell limits — resolved (was 404)

Microsoft Support, “Excel specifications and limits” (Tier 1;
https://support.microsoft.com/en-us/excel/excel-specifications-and-limits;
Tavily-detected published date Mon 2020-06-15; applies to Excel for
Microsoft 365, 2024, 2021, 2019, 2016):

- Total rows and columns on a worksheet: **1,048,576 rows × 16,384 columns**.
- Total characters a cell can contain: **32,767 characters** (max 253 line
  feeds per cell; column width 255 characters).

This confirms the figures flagged unverified in Open question 2 — they are
the published Microsoft limits, not merely remembered ones. Caveat unchanged
in kind: these are Excel’s own specifications; they do not establish any cap
in our server extractor (see closing note).

### Audio / video token figures — corroborated, with one internal tension flagged

Gemini API token guide (Tier 1;
https://ai.google.dev/gemini-api/docs/tokens#video-token-usage; no date
returned) and video-understanding guide (Tier 1;
https://ai.google.dev/gemini-api/docs/interactions/video-understanding.md.txt;
no date returned), extracts agree on the breakdown:

- **Audio: 32 tokens/second** standalone (a 60-second clip ≈ 1,920 tokens).
- **Video, static mode (the default), sampled at 1 FPS:** frames at
  **66 tokens/frame** at low/default `media_resolution`, otherwise
  **258 tokens/frame**; plus the same 32 tokens/second audio track, plus
  metadata. Totals stated by Google: **≈100 tokens/second** at default
  (low) resolution (≈6,000 for 60 s) or **≈300 tokens/second** at high
  resolution (≈18,000 for 60 s).
- **Agentic mode:** variable, on-demand loading; Google states up to 88%
  fewer tokens than static for long-form content (the tokens guide’s
  60-second example: typically 1,500–3,000 tokens), with possible increases
  on short clips (<5 min) from navigation/thought/tool tokens.

Internal tension, recorded rather than resolved: the same tokens guide’s
summary line also states “Video: **263 tokens per second** (applies to
static processing)”, which matches neither ≈100 nor ≈300 above nor the
258 + 32 = 290 implied by its own breakdown, and the extract does not state
the model/scope basis for 263. Do not encode 263 as a universal rate; prefer
the breakdown plus live `count_tokens` / `usage_metadata` for budgeting.
Open question 3’s “re-check pricing before budgeting” therefore stands for
rates, but the structural figures (1 FPS, 66/258 per frame, 32/s audio,
≈100/≈300 totals, up-to-88% agentic) are now corroborated on two Tier-1
Google pages.

OpenAI audio tokens (Tier 1; “Cost optimization”,
https://developers.openai.com/api/docs/guides/voice-latency-cost;
Tavily-detected published date Fri 2025-10-31): audio tokens in **user**
messages are **1 token per 100 ms of audio (= 10 tokens/second)** and in
**assistant** messages **1 token per 50 ms (= 20 tokens/second)**, with
small variations from special tokens. Scope caution: the page’s worked
example is a Realtime API session, so this corroborates an OpenAI-stated
audio-token rate, but does not by itself prove the same rate governs every
Chat Completions audio attachment; treat 10/s user-audio as OpenAI’s stated
figure pending a model-specific check, not as a measured or universal one.

### pptx `notes_slide` trap — confirmed

python-pptx 1.0.0 documentation, Slides API (Tier 1;
https://python-pptx.readthedocs.io/en/latest/api/slides.html; no date
returned; version 1.0.0), confirmed by extract:

- `Slide.notes_slide`: “If the slide does not have a notes slide, **one is
  created**. The same single instance is returned on each call.”
- `Slide.has_notes_slide`: “A notes slide is created by `notes_slide` when
  one doesn’t exist; use this property to test for a notes slide **without
  the possible side effect of creating one**.”

The trap as stated in §Per-type pipelines is therefore correct verbatim:
a read-only extractor must gate on `has_notes_slide` and never touch
`notes_slide` speculatively, or previewing mutates the presentation (and
may also create a notes master). The analysis page says the same in prose
(“A notes slide is created on first access if one doesn’t exist”,
https://python-pptx.readthedocs.io/en/latest/dev/analysis/sld-notes-slide.html).

### What this does not resolve

**Our backend’s server-extractor behaviour is not publicly knowable** and
nothing above establishes it: not its per-type caps or truncation, whether
CSV/ipynb/archive/audio/video have extraction paths there, whether PPTX
notes or workbook formulas actually reach the model on attach, whether any
ASR is used at all, or whether extraction is cached per revision or
recomputed per turn. Those remain exactly as Open question 5 states — a
check against the website backend, to be assumed none of, not inferred from
provider documentation.
