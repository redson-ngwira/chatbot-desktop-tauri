# Multimodal — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `blocked` / `rejected` (done = 0). No task is parked: blocked rows below are only PLAN §2 B-CAT backend halves, each naming its in-plan contract/proposal task.
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.
This folder is created by this spec (no prior folder existed).
Binding root (G-01): this folder creates `src/code-mode/multimodal/` only —
the one root PLAN §0 rec. 4 already harmonised; the coordinator's PLAN
reconciliation (choosing `src/code-mode/` vs `src/code-next/` globally) must
keep this folder's six paths/count unchanged either way and say so.

## Purpose

Attach/send UX for non-text input **in Code surfaces**: capability-gated
intake for images and PDFs (paste, drop, picker, `@`, library door), honest
progress, re-gating at send, pre-send token estimates, and provenance-labelled
derived text. The governing rule: capability-check before attach; never
silently strip, ignore, or placeholder-substitute an attachment. Code has two
attach grammars — referenced workspace files (path/excerpt, no upload) and
pasted/dropped file bytes — and this folder keeps them labelled as such.

## Source maps

All paths verified to exist 2026-12-06.

| Code | Exact path |
|---|---|
| X06 | `docs/multimodal-masscode-map/06-file-attach-ux/map.md` |
| X05 | `docs/multimodal-masscode-map/05-agent-output-files-media/map.md` |
| IDX4 | `docs/multimodal-masscode-map/README.md` |
| U1 | `docs/second-agent-map/u1-composer-input/map.md` |
| P0 | `docs/code-rewrite-p0.md` |

Platform contracts consumed (host-owned, read 2026-12-06):
`src/runtime/api.ts:38-41` — `tauriRuntime.clipboardFiles()` already invokes
`clipboard_files` and synthesises `File`s; `src/host/HostApp.tsx:17-25` —
`pick_folder` seam collapses cancel/error/non-native to `''` (see M-19).

## Greenfield file manifest

Folder: `src/code-mode/multimodal/`. Budgets: `.tsx` ≤300, `.ts` ≤300, `.css` ≤400.

| Path | Responsibility |
|---|---|
| `src/code-mode/multimodal/ModalityGate.ts` | Presentation of the session-owned modality decision (X-09: the one pure decision is session `catalog/modalityGate.ts`, PLAN F4/6a — this file renders its verdict + refusal copy and owns no second decision logic) |
| `src/code-mode/multimodal/ClipboardIntake.ts` | Paste intake: DataTransfer first, `clipboardFiles()` seam only inside the gesture when bytes are otherwise unobtainable; busy refusal |
| `src/code-mode/multimodal/AttachTray.tsx` | Attachment/context chips for both grammars: progress states, remove/replace, partial-batch summary live region, folder chips (M-18) |
| `src/code-mode/multimodal/TokenEstimate.ts` | Per-modality pre-send estimates with stated basis; conservative when the formula is unpublished (pure) |
| `src/code-mode/multimodal/DerivedText.tsx` | Provenance card for derived text (filename, method, page/range, truncation) beside its original |
| `src/code-mode/multimodal/MediaIntake.ts` | M-18 folder-drop expansion model + M-20 audio/video admission, transcript-insert and cited-interval models (pure) |
| `src/code-mode/multimodal/multimodal.css` | Tray, chips, progress, derived-text styles |

## Complete traced task checklist

29 tasks: 22 to-implement, 7 blocked, 0 rejected. (done = 0, greenfield)

| ID | Task | Status | Source |
|---|---|---|---|
| M-01 | Tri-state modality gate, **consuming the session-owned pure decision** (`session/catalog/modalityGate.ts`, X-09 — this folder renders the verdict, it does not re-decide): unknown ≠ capable; a known text-only route fails closed with a reason naming the fix and an action focusing the model selector; never silent strip/ignore/`[Unsupported …]` substitution | to-implement | IDX4:14/34; X06 §Transferable-11; session MC-2 (owner) |
| M-02 | Gate every door with one function: picker `accept`, drag-drop, paste, library/project door, Code `@`-image path; pasted Code images refuse by capability exactly like chat (never silent drop) | to-implement | X06 §Transferable-5/11 |
| M-03 | Re-gate at send, retry, model switch, and resume against the effective model; removal at send-time only via explicit user confirmation listing what will be dropped — never silent | to-implement | IDX4:34 (pipeline-at-upload/re-gate rule); X06 §Progress-retry-revalidates |
| M-04 | `ClipboardIntake`: `DataTransfer` files→items first; only when that yields nothing (the `file:`-URI-only branch) call the host `clipboardFiles()` seam inside the paste gesture, no polling; existing validation then runs unchanged | to-implement | X06 §Transferable-3; `src/runtime/api.ts:38-41` |
| M-05 | Paste/drop while busy produces a spoken refusal ("Wait for the current response…") — the silent-return drop is a named defect class here | to-implement | X06 §States-busy-block/§Transferable-6 |
| M-06 | Tray parity for both grammars: pasted-file chips (thumb → fallback chain) labelled as uploads-to-send; Code context paths labelled "referenced — excerpted at send"; remove frees caps immediately; order preserved and shown. Lifecycle completion in M-21 (cancel/retry/reorder/overflow/remaining-count); send gating while intake is in flight in M-22 | to-implement | X06 §Tray/§Transferable-5 |
| M-07 | Replace: chip/row "Replace…" swaps one entry only after the replacement validates (and uploads, where that grammar applies); failure keeps the original; Code rows reopen the finder excluding other rows | to-implement | X06 §Transferable-7 |
| M-08 | Progress honesty: real percent only from real byte callbacks (`progressbar` role + sr percent); otherwise explicitly indeterminate — never a bar faked from elapsed time | to-implement | X06 §Transferable-1 |
| M-09 | One summary live region for partial batches ("2 added · `big.mov` too large · `scan.tiff` unsupported") while whole-batch pre-queue rejection stays a single message; successes announced ("Added {name}") | to-implement | X06 §Transferable-2/9 |
| M-10 | Dedupe device-door repeats (`name+size+lastModified`, per session, "already attached" wording); library door re-validates type + capability, not just duplicates/count (stale-model fix) | to-implement | X06 §Transferable-8/§Limits-library |
| M-11 | One source list generates `accept` + supported-types + image detection; HEIC/GIF decided explicitly and recorded in the implementing PR (F22 client-pipeline slice): either conversion ships first (named converter + fixture) or the refusal-with-remedy ships ("convert to PNG/JPEG") — the PR states which branch, and acceptance B6 is checked against that stated branch only, never both | to-implement | X06 §Transferable-10 |
| M-12 | PDF in Code surfaces: referenced workspace PDFs attach as derived-text/excerpt with provenance and page citations when supplied; pasted/dropped PDFs pass the PDF capability gate (known-no-PDF refuses with remedy; unknown sends only under the labelled client-default ceilings (constants in `ModalityGate.ts`, shown in the proceed/refusal label; client transport ceilings, never provider maxima — revisable only via the P13 B-CAT proposal note): **≤20 PDF pages and ≤10 MiB per PDF, ≤8 images and ≤5 MiB per image**; exceeding any ceiling refuses with the remedy). Never claim whole-PDF native send without a catalog field. Probe + routing + whole-file constitution (G-36, M-29 owns citation): on attach a **cheap probe (page count, byte size, extracted-chars-per-page sample) decides routing** — text-dense → extraction-first, sparse/scanned → OCR/vision, chart-heavy → native/vision-per-page — the probe is local computation (pdf.js sampling in the webview) and **should never itself cost a model call**; routing is shown visibly (pages × est. tokens, default ranges/chunks) and **recorded in provenance per part** (extracted/native/vision); **never whole-PDF-native by default**; whole-file native send above the named threshold (**confirm above ~50 pages**, "these pages only" offered); chunk-and-retrieve over stuffing beyond a few hundred pages is to-implement under this task, sequenced on the M-16 read path: sends carry the chunk index plus retrieved chunks only, never the whole document | to-implement | IDX4:16 (hybrid routing, logical citations); X06 §Limits-capability-gates; X03 §Activation-detection/§Transferable-3/4/§Citation-retrieval |
| M-13 | Images in Code surfaces: screenshots via `ClipboardIntake` gated by vision capability + per-model image cap; token estimate shown pre-send with its basis (unpublished formulas stay conservative, explicit detail choice — no silent auto-high), and the unknown-capability client ceiling above (≤8 images, ≤5 MiB each) applies here exactly as in M-12; sniff/strip-EXIF/resize is a pipeline seam the UI must not claim to have done locally (client pipeline sequenced PLAN F22-T2, session I2-2 — experiment matrix incl. HEIC/GIF verdicts recorded as findings) | to-implement | IDX4:15/34; X06 §Flows-2 |
| M-14 | Pre-send token estimates per attachment + total, labelled as estimates with basis; over-budget blocks send with a remove remedy named | to-implement | IDX4:34 (token estimates in UI) |
| M-15 | DerivedText provenance: filename, method, page/range, truncation — displayed beside the original; excerpt shortening always disclosed | to-implement | IDX4:14-18 (set-four summaries); X06 §Flows-3 |
| M-16 | Native multimodal send + backend pipelines (catalog modality fields, native PDF parts, ASR/extraction endpoints): **blocked on PLAN §2 B-CAT** (in-plan contract/proposal tasks: PLAN F2-T2 catalog wire types + F16 backend-request note supplying modality/limit fields and the ASR/extraction/read endpoints). Client schema stays optional-fields-only, absent = unknown; frontend presentation contracts are to-implement now in M-13/M-15/M-23–M-27/M-29 | blocked | IDX4:20/34; X06 §Open-Q5/6; PLAN §2 B-CAT |
| M-17 | Folder drops onto the Code composer are refused with guidance ("Drop individual files…"); folders map to project roots only via the shell/session gesture, never as attachments | to-implement | X06 §Flows-1 |
| M-18 | Folder-drop semantics, decided here and to-implement in PLAN F22-T3 (experiment-first): the `webkitGetAsEntry` seam experiment runs first and its recorded result selects the branch — on the proven path-capture branch, dropping a folder on the Code composer maps it to **context paths, never uploads** (semantics immediately below); if the experiment refutes path capture, implementation uses the host native drag-drop seam (files F-12's named fallback; producer rust task RP-U28 — rust-platform folder, PLAN F22 sequence, strictly earlier within F22-T3) or, failing that, records a refusal finding and M-17's guidance is the shipped behaviour — one of these named branches, chosen by the recorded result, never a silent drop — one folder chip per dropped folder (labelled "referenced folder — excerpted at send", grammar of M-06's path rows) whose expansion lists entries under caps: ≤100 entries listed with total count + excluded count named, host root/containment validation identical to `@` (F-11), per-file excerpt caps at send from the same read path. The folder counts as **1** context path toward `MAX_CONTEXT_FILES` (M-21), is removable/replaceable like any path row, and a folder outside the project root is refused with guidance to the M-17 project-root gesture. Mixed drops (files + folders) admit per-file with the M-09 summary naming each outcome | to-implement | X06 §Open-Q9 (decided); X06 §Flows-1 |
| M-19 | Native file seam distinguishing cancel / error / unavailable, to-implement sequenced in PLAN F22 (per PLAN F13-T5) on the host-contract amendment (producer: rust task **RP-U24** `FolderResult` seam — rust-platform folder, PLAN F22 sequence, strictly earlier within F22 before the M-19 consumer slice: `FolderResult {status: 'ok'\|'cancel'\|'error'\|'unavailable', path?, error?}` in `src/host` + runtime api, replacing the `''` collapse in `src/host/HostApp.tsx:17-25`; existing project-root callers migrate to the same typed result; checked at the PLAN F22 gate). Code attach consumes the typed seam only: cancel is silent, error/unavailable are named states with remedies — never inherited collapse | to-implement | X06 §Transferable-4; `src/host/HostApp.tsx:20-22` |
| M-20 | Audio/video in Code, to-implement frontend pipelines sequenced in PLAN F22-T3 on M-16's backend half (B-CAT): **audio is transcription-first** — admit → "Transcribing" chip (M-06/M-22 states) → transcript lands as an **insertable draft fragment**: the user presses "Insert transcript" and text appends at the caret through the normal token/undo path; audio never silently mutates the draft (product call made here, superseding the chat side-path behaviour). **Video is transcript-first** — transcript pass first, frames only for user-cited intervals (chapter/interval picker), token-estimate warning before send (M-14 shape: "≈60k video tokens at 1 FPS"). Both stay capability-gated by M-01/M-03 with the named refusal/remedy until M-16 supplies the pipelines; native audio/video parts only when the catalog explicitly declares the modality | to-implement | X06 §Anatomy-audio-side-path/§Open-Q10 (decided); X04 §Transferable-3 |
| M-21 | Attachment in-flight lifecycle completion (G-18): **cancel-upload** aborts (`AbortController`) → the cancelled tile persists with Retry/Dismiss — **cancel ≠ remove ≠ dismiss, three labels**; **retry re-validates** count/byte/image admission against current caps/model (retry = re-admission, M-03, never a blind resend); **reorder adopted** via the labelled trigger "More actions for {name}" (Move earlier/later, ends disabled); overflow summary "+k hidden" on the rail; one shared **`MAX_CONTEXT_FILES` constant** imported by this folder and conversation (replacing hard-coded caps in several places; value owned by the session seam, today 4 context paths) whose exhausted state announces the remaining count in the tray live region — "4 of 4 included" — cap-disable must speak its reason. No percent is faked (M-08); batch-rejected vs per-file-rejected stays distinct (M-09) | to-implement | X06 §Progress-cancel-retry/§States/§Transferable-5d; U1 §Anatomy-4 (count cap + "+k hidden" overflow) |
| M-22 | Files-only send + intake-in-flight gating (G-17, multimodal side): send with files but empty text is allowed (button enables on `files.length`); while any attachment is **queued/uploading/transcribing, `reading = true` disables send** — Send/Queue/Steer refuse with the intake reason spoken (conversation C-43 owns the gesture copy; this folder owns the `reading` state the tray publishes); remove/reorder/retry stay governed by the M-06/M-07/M-21 states during intake | to-implement | X06 §Flow-5/§Progress; U1 §States-empty |
| M-23 | Spreadsheet pipeline (G-33): **profile-then-ranged-reads, never dump** — sheet inventory/dimensions/header/formula-map/stats first, then coordinate-addressed ranges (`Sheet!A1:F40`, header repeated per chunk); formulas sent as **formula+saved-value pairs**, **never evaluate** (formula bar shows "=…" vs "Saved value"/"No saved value"); derived-unit warning verbatim shape: "Sheets: 3 · rows sent: 500 of 1,048,576 · formulas: 214" (grid ceiling 1,048,576 rows × 16,384 cols); hidden sheets/rows are extractor-visible and must not render as absent. **Blocked on PLAN §2 B-CAT via M-16** (proposal task: PLAN F16 backend-request note / F2-T2 wire types); this frontend contract exists before the endpoint | blocked | X04 §Per-type-spreadsheet/§Transferable-4 (profile, then ranged reads — never dump) |
| M-24 | Presentation + word-doc pipelines (G-33): PPTX per-slide `{n, title, lines[], notes?}` — **notes opt-in, default-off, persisted in the attachment record**; read-only extractors gate on the existence check (`has_notes_slide`) and **never the creating accessor** (`notes_slide` creates one — previewing must not mutate); slide images only where text extraction sees nothing. DOCX ordered blocks (paragraphs/tables marked, heading outline, page anchors), comments/footnotes **gated like notes**; tracked-changes/deleted text never silently flattened. Derived warning shape: "Slides: 40 · speaker notes included". **Blocked on PLAN §2 B-CAT via M-16** (PLAN F16/F2-T2) | blocked | X04 §Per-type-pptx/docx/§Transferable-5 (side-channels explicit) |
| M-25 | Notebook pipeline (G-33): linearised transcript in cell order (markdown as prose; code fenced with `execution_count`); **per-cell output caps**, `text/plain` first, images promoted to counted image inputs, HTML/JS outputs dropped→text; **never execute** (outputs are stale by definition — **execution-count gaps surfaced as staleness**); kernelspec claims never trusted as environment proof. **Blocked on PLAN §2 B-CAT via M-16** (PLAN F16/F2-T2) | blocked | X04 §Per-type-notebook/§Transferable-6 (linearise, cap, never execute) |
| M-26 | Archive pipeline (G-33): **manifest-first** (entry names/sizes/types/expansion totals listed; extract never-by-default); four independent caps (compressed bytes, expanded bytes, entry count, per-entry expanded) **plus a ratio sanity check and nesting depth**; **reject any traversal/link/absolute entry** (never strip `../` and continue) incl. Windows grammar (`\` and `/` both separate, drive/UNC absolute, `CON`/`NUL` devices, trailing dots/spaces, `:` NTFS ADS, case-insensitive compare); extract **selected texts only through the Code pipeline** (containment + bounded UTF-8 read + partial flag); **office files never via generic unzip** (their own parsers, M-23/M-24). Derived warning shape: "Archive: 312 entries · 89 MB expanded". **Blocked on PLAN §2 B-CAT via M-16** (PLAN F16/F2-T2) | blocked | X04 §Per-type-archive/§Security-archives/§Transferable-7 (manifests until proven innocent) |
| M-27 | Dataset + audio/video pipelines (G-33): datasets **profile + targeted ranges, never dump** (schema, counts, type inference, null rates, head sample; binary/parquet-class needs a sandbox query + result — model gets query + aggregated result, never byte-dumped as text); **audio transcription-first** (ASR → text ± timestamps; native audio part only when the catalog explicitly declares the modality); **video transcript-first** (transcript pass, frames only for cited intervals; derived warning shape "12 min — will be transcribed" / "≈60k video tokens at 1 FPS"). **Blocked on PLAN §2 B-CAT via M-16** (PLAN F16/F2-T2); M-20's gated-transcript UI is sequenced on this half | blocked | X04 §Per-type-datasets/audio/video/§Transferable-3/4 |
| M-28 | Attachment manifest, preview parity, secrets screen, untrusted labelling (G-34): manifest fields ride with the turn, additive/optional — `{revision, kind, extractorVersion, truncated, counts, includeNotes, formulasMode}` — old histories stay loadable (unknown-field tolerance); **preview payload = model payload**: chip expansion shows the same manifest (same ranges/toggles/truncation) the model receives, never a prettier rendering; `truncated` is visible at send on the chip **and** a machine-readable flag persisted in history (compaction cannot later present a sample as the whole); scope/derived chips are legible as **untrusted document content**, not instructions; attachments carry `revision` (today's object omits it — edits must not silently rewrite what a past turn saw); **secrets screen**: an `excluded()`-equivalent screen on the attachment path (`.env`/key-shaped content refused/warned before send — frontend contract here, enforcement with M-16); rendered-vs-extracted hidden-text check is **to-implement under this task** as a named acceptance fixture: rendered text layer vs extracted text are compared host-side at attach, a mismatch renders an explicit "hidden text differs from what is shown" warning on the chip — never silently trusted | to-implement | X04 §Transferable-1/8/9/§UI/UX (preview=payload, truncated flag, revision); X03 §UI/UX (untrusted document content) |
| M-29 | Citation/grounding contract, producer side (G-35; viewer execution files F-20): chunk by page first then block, carrying `file_id + page + block_id` and word/block **bbox coordinates with quotes**; every document-derived claim carries `[file · p.N]` by 1-indexed logical page, disambiguated from printed folio ("p. 42 of the PDF, printed p. 38"); **verify quotes against extracted text before showing** (modulo whitespace/ligatures; unverifiable quotes flagged or dropped); **name the layer honestly** — "read from the text layer" vs "read from the page image (OCR/vision)" with OCR uncertainty labelled, never a confident citation over vision-only text. **Blocked on PLAN §2 B-CAT via M-16** (in-plan tasks: F16 backend note + F4-T3a `read_pdf` bbox path) returning bbox-bearing chunks; chip format + honesty labelling contract is fixed here now | blocked | X03 §Citation/grounding/§Transferable-5 (cite `[file · p.N]`, coordinates with quotes, verify quotes, name the layer) |

## Boundaries

- **P0 frozen contracts only**: no new Tauri command from this folder; file
  bytes move only through existing host seams (`clipboard_files` via
  `src/runtime`, `save_file` for downloads) and the bridge-owned catalog
  types. Catalog modality fields are additive-optional (bridge folder);
  absent = unknown, never invented provider maxima.
- Conversation folder owns the composer gesture and busy-refusal copy
  placement; this folder owns intake, gating, tray, estimates, derived-text
  display. Files folder owns referenced-path validation; artifacts owns
  tool-returned media cards (this folder never fakes a media card from text).
- Chat-side attach lives in `packages/chat-ui/**` (website-first repository —
  not edited here); only Code surfaces are governed by this spec.
- Forbidden: silent strip/ignore/placeholder substitution, polling the
  clipboard, fake progress, second previewers for PDF/Office, GPUI `desktop/`
  edits, billable pipeline calls without explicit authorisation.
- PDF extraction licence (G-66): **PyMuPDF rejected for this distribution**
  (AGPL — "default decision: do not adopt PyMuPDF for a closed-source desktop
  build"; pdf.js or MIT pdfplumber/pdfminer instead). Extraction frontends
  must not assume PyMuPDF; any future server extractor choice is a recorded
  decision (files Boundaries carries the same line).

## Acceptance criteria

Visual:
- V1. Tray shows distinct chips for uploaded bytes vs referenced paths, each with name, kind, and remove control; progress reads as percent only when real, otherwise an explicitly indeterminate state; busy-refusal text is visible in the composer, not a transient toast only.
- V2. Each attachment shows its estimate line ("≈N tokens · basis") before send; DerivedText cards show filename + method + range + truncation beside the original's chip.

Behavioural:
- B1. Paste a screenshot on a known text-only route: refusal names the route and offers the model-selector action; nothing is attached, nothing silently dropped. On an unknown-capability route: a 21-page or >10 MiB PDF (or a 9th image / >5 MiB image) refuses naming the exceeded ceiling constant; at/under every ceiling it proceeds under the labelled client-default ceiling text.
- B2. Paste while busy (any grammar): spoken wait message; after the turn, the same paste succeeds.
- B3. Drop a mixed batch (one oversize, one unsupported, two valid): summary live region reports all four outcomes; valid two are attached; whole-batch count overflow instead rejects everything with one message and leaves existing attachments untouched.
- B4. Attach an image, switch to a model without vision, press Send: re-gate blocks with the reason and a confirm-to-remove path listing the image; no silent removal if the user proceeds differently.
- B5. Replace an attachment with an oversize file: original stays; replace with a valid file: order and caps unchanged, new chip in the same slot.
- B6. Attach a phone HEIC photo: checked against the single branch recorded in the implementing PR (M-11) — either it attaches (conversion supported, EXIF absent from the converted output) or the refusal says to convert to PNG/JPEG — never a bare "unsupported" and never both outcomes claimed.
- B7. `npm run build` passes; no polling timer for clipboard exists in this folder; no `packages/chat-ui/**` file modified.
- B8. Cancel an in-flight upload: the cancelled tile persists with Retry/Dismiss (three distinct labels, grep-verifiable); Retry after attaching two more files re-validates and refuses over-cap with the reason; exhausting `MAX_CONTEXT_FILES` announces "N of N included" in the tray live region. Empty-text send with a validated attachment is enabled; during upload-state Send refuses with the intake reason spoken.
- B9. Chip expansion for a truncated spreadsheet shows the model manifest ("Sheets: 3 · rows sent: 500 of 1,048,576 · formulas: 214", `truncated` set) — the same ranges the model receives; a `>50`-page PDF routes whole-file only behind its confirm with "these pages only" offered, routing recorded per part; a >300-page PDF sends the chunk index plus retrieved chunks only, never the whole document (M-12 chunk-retrieve). No PyMuPDF reference exists in this folder (grep).

- B10. Folder drop (M-18): the F22-T3 experiment result is recorded naming the implemented branch; on the path-capture branch, dropping a project folder lands one folder chip (1 context path) whose expansion names listed/total/excluded counts (on a refuted branch, the recorded refusal finding + M-17 guidance render instead, per M-18); dropping an outside-root folder refuses with the project-root gesture named; removing the chip frees the slot.
- B11. Audio/video (M-20, sequenced PLAN F22-T3 on M-16): with pipelines supplied, an audio attach transcribes to an Insert-transcript action that appends at the caret without touching existing draft text; a video attach shows the transcript-first plan + token warning before send. Until M-16, the capability refusal/remedy states render (M-01) and nothing silently mutates the draft.
- B12. Hidden-text + blocked-pipeline client states (M-28, M-23…M-27/M-29): the rendered-vs-extracted fixture (text present in extraction but absent/hidden in the rendered layer) renders the explicit "hidden text differs from what is shown" warning on the chip and is never silently trusted; with backend fields absent (B-CAT), spreadsheet/archive/notebook/dataset chips render their named unavailable-by-catalogue state with the manifest shape fixed here (preview = model payload, `truncated` flag visible) and no fabricated extraction — a citation whose quote verifies against neither layer is flagged unverifiable, never shown verified (M-29).

## Deferred-status closure (revision)

| ID | Was | Now |
|---|---|---|
| M-12 (chunk-retrieve) | deferred sub-item | to-implement (sequenced on M-16 read path (multimodal folder, B-CAT); checked at the M-16/B-CAT gate, not at this folder end) |
| M-16 | blocked | blocked kept — PLAN §2 B-CAT only, in-plan tasks named in row |
| M-18 | deferred | to-implement (PLAN F22-T3 experiment-first; map-to-context-paths on proven branch) |
| M-19 | blocked (internal host contract) | to-implement (sequenced on rust RP-U24 `FolderResult` typed-result amendment (rust-platform folder, PLAN F22, strictly earlier within F22); checked at PLAN F22 gate) |
| M-20 | deferred | to-implement (frontend pipelines sequenced PLAN F22-T3 on M-16 B-CAT half) |
| M-23–M-27, M-29 | blocked (via M-16) | blocked kept — PLAN §2 B-CAT via M-16, proposal tasks named per row |
| M-28 (hidden-text check) | deferred sub-item | to-implement (acceptance fixture under M-28) |
