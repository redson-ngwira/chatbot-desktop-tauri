# Multimodal — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.
This folder is created by this spec (no prior folder existed).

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
| `src/code-mode/multimodal/ModalityGate.ts` | Tri-state capability resolution (capable / not / unknown per modality per route) + re-gate at send/retry/switch/resume (pure) |
| `src/code-mode/multimodal/ClipboardIntake.ts` | Paste intake: DataTransfer first, `clipboardFiles()` seam only inside the gesture when bytes are otherwise unobtainable; busy refusal |
| `src/code-mode/multimodal/AttachTray.tsx` | Attachment/context chips for both grammars: progress states, remove/replace, partial-batch summary live region |
| `src/code-mode/multimodal/TokenEstimate.ts` | Per-modality pre-send estimates with stated basis; conservative when the formula is unpublished (pure) |
| `src/code-mode/multimodal/DerivedText.tsx` | Provenance card for derived text (filename, method, page/range, truncation) beside its original |
| `src/code-mode/multimodal/multimodal.css` | Tray, chips, progress, derived-text styles |

## Complete traced task checklist

20 tasks: 16 to-implement, 2 deferred, 2 blocked.

| ID | Task | Status | Source |
|---|---|---|---|
| M-01 | Tri-state modality gate: unknown ≠ capable; a known text-only route fails closed with a reason naming the fix and an action focusing the model selector; never silent strip/ignore/`[Unsupported …]` substitution | to-implement | IDX4:14/34; X06 §Transferable-11 |
| M-02 | Gate every door with one function: picker `accept`, drag-drop, paste, library/project door, Code `@`-image path; pasted Code images refuse by capability exactly like chat (never silent drop) | to-implement | X06 §Transferable-5/11 |
| M-03 | Re-gate at send, retry, model switch, and resume against the effective model; removal at send-time only via explicit user confirmation listing what will be dropped — never silent | to-implement | IDX4:34 (pipeline-at-upload/re-gate rule); X06 §Progress-retry-revalidates |
| M-04 | `ClipboardIntake`: `DataTransfer` files→items first; only when that yields nothing (the `file:`-URI-only branch) call the host `clipboardFiles()` seam inside the paste gesture, no polling; existing validation then runs unchanged | to-implement | X06 §Transferable-3; `src/runtime/api.ts:38-41` |
| M-05 | Paste/drop while busy produces a spoken refusal ("Wait for the current response…") — the silent-return drop is a named defect class here | to-implement | X06 §States-busy-block/§Transferable-6 |
| M-06 | Tray parity for both grammars: pasted-file chips (thumb → fallback chain) labelled as uploads-to-send; Code context paths labelled "referenced — excerpted at send"; remove frees caps immediately; order preserved and shown | to-implement | X06 §Tray/§Transferable-5 |
| M-07 | Replace: chip/row "Replace…" swaps one entry only after the replacement validates (and uploads, where that grammar applies); failure keeps the original; Code rows reopen the finder excluding other rows | to-implement | X06 §Transferable-7 |
| M-08 | Progress honesty: real percent only from real byte callbacks (`progressbar` role + sr percent); otherwise explicitly indeterminate — never a bar faked from elapsed time | to-implement | X06 §Transferable-1 |
| M-09 | One summary live region for partial batches ("2 added · `big.mov` too large · `scan.tiff` unsupported") while whole-batch pre-queue rejection stays a single message; successes announced ("Added {name}") | to-implement | X06 §Transferable-2/9 |
| M-10 | Dedupe device-door repeats (`name+size+lastModified`, per session, "already attached" wording); library door re-validates type + capability, not just duplicates/count (stale-model fix) | to-implement | X06 §Transferable-8/§Limits-library |
| M-11 | One source list generates `accept` + supported-types + image detection; HEIC/GIF decided explicitly — conversion support lands first, or the refusal names the remedy ("convert to PNG/JPEG") | to-implement | X06 §Transferable-10 |
| M-12 | PDF in Code surfaces: referenced workspace PDFs attach as derived-text/excerpt with provenance and page citations when supplied; pasted/dropped PDFs pass the PDF capability gate (known-no-PDF refuses with remedy; unknown sends only under a labelled client-default ceiling). Never claim whole-PDF native send without a catalog field | to-implement | IDX4:16 (hybrid routing, logical citations); X06 §Limits-capability-gates |
| M-13 | Images in Code surfaces: screenshots via `ClipboardIntake` gated by vision capability + per-model image cap; token estimate shown pre-send with its basis (unpublished formulas stay conservative, explicit detail choice — no silent auto-high); sniff/strip-EXIF/resize is a pipeline seam the UI must not claim to have done locally | to-implement | IDX4:15/34; X06 §Flows-2 |
| M-14 | Pre-send token estimates per attachment + total, labelled as estimates with basis; over-budget blocks send with a remove remedy named | to-implement | IDX4:34 (token estimates in UI) |
| M-15 | DerivedText provenance: filename, method, page/range, truncation — displayed beside the original; excerpt shortening always disclosed | to-implement | IDX4:14-18 (set-four summaries); X06 §Flows-3 |
| M-16 | Native multimodal send + backend pipelines (catalog modality fields, native PDF parts, ASR/extraction endpoints): blocked until the backend supplies modality/limit fields; client schema stays optional-fields-only, absent = unknown | blocked | IDX4:20/34; X06 §Open-Q5/6 |
| M-17 | Folder drops onto the Code composer are refused with guidance ("Drop individual files…"); folders map to project roots only via the shell/session gesture, never as attachments | to-implement | X06 §Flows-1 |
| M-18 | Folder-drop recurse-under-caps / map-to-context-paths semantics — separate product decision, not assumed | deferred | X06 §Open-Q9 |
| M-19 | Native file seam must distinguish cancel / error / unavailable — the current folder seam collapses all three to `''`; Code attach must not inherit that collapse (host-contract amendment, recorded) | blocked | X06 §Transferable-4; `src/host/HostApp.tsx:20-22` |
| M-20 | Audio/video in Code: capability-gated refusal/remedy only in this slice; transcript-mutates-draft audio behaviour is not copied without a product call | deferred | X06 §Anatomy-audio-side-path/§Open-Q10 |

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

## Acceptance criteria

Visual:
- V1. Tray shows distinct chips for uploaded bytes vs referenced paths, each with name, kind, and remove control; progress reads as percent only when real, otherwise an explicitly indeterminate state; busy-refusal text is visible in the composer, not a transient toast only.
- V2. Each attachment shows its estimate line ("≈N tokens · basis") before send; DerivedText cards show filename + method + range + truncation beside the original's chip.

Behavioural:
- B1. Paste a screenshot on a known text-only route: refusal names the route and offers the model-selector action; nothing is attached, nothing silently dropped. On an unknown-capability route: attachment proceeds only under the labelled client-default ceiling.
- B2. Paste while busy (any grammar): spoken wait message; after the turn, the same paste succeeds.
- B3. Drop a mixed batch (one oversize, one unsupported, two valid): summary live region reports all four outcomes; valid two are attached; whole-batch count overflow instead rejects everything with one message and leaves existing attachments untouched.
- B4. Attach an image, switch to a model without vision, press Send: re-gate blocks with the reason and a confirm-to-remove path listing the image; no silent removal if the user proceeds differently.
- B5. Replace an attachment with an oversize file: original stays; replace with a valid file: order and caps unchanged, new chip in the same slot.
- B6. Attach a phone HEIC photo: either it attaches (conversion supported) or the refusal says to convert to PNG/JPEG — never a bare "unsupported".
- B7. `npm run build` passes; no polling timer for clipboard exists in this folder; no `packages/chat-ui/**` file modified.
