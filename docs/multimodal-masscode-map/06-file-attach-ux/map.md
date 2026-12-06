# File attach UX

## Scope and sources

Scope: getting a file into a composer **before sending** — drag-drop, paste (text/image/files), OS picker, library/project picker, `@` mentions, native dialogs; tray/chip/token preview; count/size/type limits; upload or read; progress, cancel, retry; remove, reorder, replace; errors and accessibility. Excluded: assistant-produced files, post-upload library management, model-side extraction — except where the attach surface must disclose what happens to the bytes.

Local sources (authoritative for ours): `docs/second-agent-map/u1-composer-input/map.md` (read first; token/popup/attachment-rail anatomy); shared chat-ui in `packages/chat-ui/src/features/chat/{Composer.tsx,composer/*}`, `src/features/files/AttachmentTile.tsx`, `src/shared/lib/{media,client}.ts`, `src/features/library/useLibraryActions.ts`, `src/app/work-composer/Files.tsx`; `docs/library-status.md`; Code workspace `src/code/components/{Composer,CodeChat,ProjectContextPanel,FilesPane}.tsx`, `src/code/hooks/useCodeSession.ts`; native picker `src-tauri/src/folders.rs`, `packages/chat-ui/src/shared/lib/folderPicker.ts`, `src/host/HostApp.tsx`.

Web sources fetched directly 2026-12-06 (`webfetch`): Claude Code interactive-mode docs; Cline "Adding Context"; Zed Agent Panel; Windsurf/Devin Cascade (JetBrains) overview; Gemini CLI keyboard shortcuts. Tavily search and built-in web search failed on quota (432/402/429), so no snippets were used. `<https://cursor.com/docs/context/mentions>` now returns a "Grok Build — Prompting agents" page; it is reported as fetched, not as verified Cursor behaviour. Consumer web/app composers (Claude web/app, ChatGPT, Gemini app) are labelled **UX baseline (unverified)** — pattern, not verified limits. No live runs, uploads or screenshots.

Four attach models recur; confusing them is the main design risk:

1. **Upload-then-send** (our chat, consumer chats): bytes leave immediately on drop/paste/pick; queue, server id, progress, cancel, retry become composer state.
2. **Reference/excerpt** (our Code, Cline, Zed, Claude Code, IDE agents): file stays on disk; composer holds a path/token or bounded excerpt; agent/backend reads at send/tool time. No upload queue.
3. **Already-uploaded reference** (our Library/Work pickers): server id exists; attaching = picking an id under the same caps, duplicate-checked, zero transfer.
4. **Native-dialog reference** (our `pick_folder`): OS dialog returns a path over an event seam; nothing read yet.

## Anatomy (entry points, tray, limits, progress)

### Entry points

All doors should converge on one validation path — ours does (`useFileDrop.ts:3–4`: "same validated upload queue as the file picker and clipboard"):

- **Drag-drop:** document-level listeners scoped to closest `<main>`; `preventDefault` so the tab never navigates to a dropped file; `dropEffect='copy'` only when active, no modal open, not busy, else `'none'` (`useFileDrop.ts:27–33`). Text/link drags stay native (detection requires `Files` type or a `kind==='file'` item).
- **Paste:** form `onPaste` → `clipboardFiles()` (`composer/clipboard.ts`): `data.files`, else file `items` via `getAsFile()` (the two shapes browsers expose for screenshots). Files present ⇒ `preventDefault` + `attach()`; plain text falls through to the textarea. A `text/uri-list` starting `file:` (path, no bytes) is refused with directions, not silently inserted (`Composer.tsx:230–235`).
- **OS picker behind `+`:** hidden `<input type=file multiple accept=…>` (`Composer.tsx:278–285`) behind the Radix `+` menu item "Upload files" (`ComposerTools.tsx:64–66`), also `/attach` (`commands/catalog.ts:56`). The `accept` list duplicates the runtime regex in `useAttachments.ts:32–33` — two hand-kept lists that can drift; generate one from the other.
- **From library/project:** "Add from Library" (`ComposerTools.tsx:102–110`) opens the library dialog (return-focus saved, `App.tsx:563–568`), appends the existing attachment without re-upload (`useLibraryActions.ts:47–75`). Work has an inline 12-item variant, duplicates disabled (`work-composer/Files.tsx:47–58`). Code equivalent: `@`/`+` opens project `FileFinder`; editor paperclip includes the active tab (`FilesPane.tsx:84–94`).
- **`@` mentions:** IDE products make `@` the primary door and keep the token **in the text** (table below). Our chat `@` means plugins/apps (`Composer.tsx:162–178`) — a naming collision future file-mentions must resolve. Our Code `@` at a word boundary is intercepted to a modal finder, inserting no token (`src/code/components/Composer.tsx:79–86`); u1 flags the lost caret context.
- **Native dialog:** `pick_folder` (rfd, "Choose a project source folder", `folders.rs:6–12`) returns `Option<String>` via a requestId-keyed CustomEvent seam (`folderPicker.ts:15–31`, answered in `HostApp.tsx:24–28`). Folder-only, for project roots; **not** wired to chat attach, which uses the browser `<input>` in both builds.
- **Mobile/photo library (implicit):** a phone browser's `<input type=file>` opens the OS picker. Ours sets no `capture` and accepts only png/jpg/jpeg/webp images, so camera-default HEIC/HEIF photos are refused by the extension check despite the picker offering them. Claude-app behaviour: unverified (Open questions).

### Tray, chips, tokens

Three grammars, often mixed:

- **Tray above buffer** (ours, consumer chats): tiles in `role=group aria-label="Message attachments" tabIndex=0` (`AttachmentTray.tsx:39–40`). Images: local object-URL preview instantly, upgraded to server `/thumbnail` with full-image then icon fallbacks. Others: kind icon (PDF/Word/sheet/slides/audio/text) + name + kind label (`AttachmentTile.tsx:9–32,45–73`). Ours interleaves **task tiles** (spinner/alert, sr-only status "Uploading {name}", retry, X labelled "Cancel upload of…" vs "Remove…", `:102–166`) and a failed-errors list under `aria-live=polite` (`:175–185`).
- **Inline positional chip** (Claude Code): pasted image → `[Image #N]` **at the caret**, referable by position in prose. Ours has no positional reference; order is conveyed only by tile order + Move earlier/later menu (`AttachmentTray.tsx:56–97`).
- **Inline path token** (Cline/Zed/Cursor-class): `@/path/file` stays readable text; removal = text editing (atomic per u1). Any tray merely mirrors tokens.

Success is never announced in ours (only failures speak); removing frees quotas immediately since every admission check recomputes from `files` + non-cancelled tasks.

### Limits: count, size, types, capability

Three layers (`attachmentPolicy.ts`, `useAttachments.ts:115–176`):

- **Per-file:** 8 MiB `MAX_FILE_BYTES`; extension allow-list; capability gates (vision/PDF/video/audio-or-transcribe). Violations skip that file (`continue`) with a named remedy.
- **Batch count:** 4 files (16 MiB combined), or 20 (64 MiB) with server `image-batches` feature; separate per-model image cap (`maxImages`; 20 in image mode). Exceeding any rejects the **whole** selection pre-queue: "Attach up to N files. Remove or cancel a file first."
- **Capability messages** name the fix but nothing in the tray shows the current model (control lives in the footer).

Library attach re-checks duplicates/count/combined-bytes (`useLibraryActions.ts:49–68`) but **not** type or capability — trusting upload-time acceptability, stale when models change. Code has its own cap: 4 context paths, hard-coded in three places (`CodeChat.tsx:59`; `useCodeSession.ts:62–66` dedupe+slice; `canAttach` prop), no attach-time byte cap; size handled by server excerpting, disclosed as "Large excerpts were shortened" (`CodeChat.tsx:139–141`).

**Virus scanning:** no client scan state exists locally (`grep virus|scan|malware` in chat-ui: none). A server rejection surfaces only as generic `body.error` → failed task (`media.ts:37,61`). Any backend scanning is invisible to this UI contract.

### Progress, cancel, retry

- Serial queue by design: one upload at a time ("serializes uploads per account to protect quotas", `useAttachments.ts:66`); states `queued → uploading → transcribing → done/failed/cancelled`. While queued/uploading/transcribing, `reading=true` disables send (`Composer.tsx:415`) and remove/reorder/retry (`busy||reading`).
- **No visible percent, despite plumbing:** `uploadFile` can report XHR progress only with a callback **and** non-native client (`media.ts:15–32`); `useAttachments` passes none, and native goes through `ClientRuntime.request` (fetch, no progress). Users get an indeterminate spinner. Honest on native, an unforced omission on web.
- **Cancel** aborts via `AbortController` (`media.ts:19,50`); `AbortError` → `cancelled` tile persists until dismissed/pruned. **Retry** re-runs count/byte/image admission against current state (`useAttachments.ts:189–224`) — correct: retry is re-admission, not blind resend. Timeout (120 s XHR), connection and unreadable-response errors get distinct retry-worded messages (`media.ts:40–45`).
- **Audio side-path:** audio the model can't hear natively → tile "Transcribing" → transcript appended to draft (`useAttachments.ts:79–90`), the only attach that silently mutates draft text.

## Per-product behavior (table)

`—` = not in fetched/local source consulted. Baseline rows are pattern-level and unverified for exact limits/labels.

| Product | Drag-drop | Paste | Picker / `@` | Tray/preview | Limits documented | Progress/cancel/retry | Remove/replace pre-send |
|---|---|---|---|---|---|---|---|
| Ours chat (local) | Whole-chat overlay; busy/sign-in variants; folders refused | Files via files→items; `file:`-URI-only refused w/ guidance | `+`→multi `<input>`; `/attach`; Library (no re-upload) | Tiles + task tiles; local→thumb; reorder menu | 4/16 MiB (20/64 w/ batches); 8 MiB/file; allow-list; model gates | Serial; spinner only; abort-cancel; retry re-validates | X remove; reorder; **no replace** |
| Ours Code (local) | — (no drop target) | Text only | `@`/`+`→modal finder; paperclip = active tab | Path rows; click opens; no thumbs | 4 paths deduped; excerpt truncation at send | No upload; host validates read | X per path; no reorder/replace |
| Claude Code CLI (fetched) | — in page (terminal-dep.) | Ctrl/Cmd/Alt+V image → `[Image #N]` at caret; large text → placeholder, resent on recall | `@` path autocomplete (+live sessions) | Inline positional chips | — in page | Local read | Delete chip; Up take-back restores images |
| Claude web/app, ChatGPT-class, Gemini app (baseline, unverified) | Overlay on chat | Screenshot → tile | `+` attach (device/photos/cloud varies) | Thumbs + named chips above composer | Plan/model-dep.; unverified here | Uploading→ready gates send | X removes; replace ≈ remove+re-add |
| Gemini CLI (fetched shortcuts) | n/a terminal | Ctrl/Cmd/Alt+V; `[Pasted Text: X lines]`, Ctrl+O/double-click expands | `@path` per u1 (secondary) | Inline expandable placeholders | — | Local | Edit in place |
| Cursor-class / fetched Grok page | Image drag into input (fetched); files+screenshots (u1) | Cmd/Ctrl+V incl. screenshots | `@` files/folders (`/` deeper), terminals, chats, diffs, browser/docs (u1) | Prompt chips | — fetched; u1 notes double-attach/vanishing-queue fixes | Local workspace | Remove chip; queue reorder/delete (u1) |
| Windsurf/Devin Cascade (fetched JetBrains pg + u1) | — in page | — in page | `@` files/symbols/docs/conversations (u1); `.codeiumignore` exclusions | Input chips (u1) | Ignore-rules are the documented gate | Local; queue deletable | Delete pre-send |
| Cline (fetched) | Drag in; **Shift** in VS Code; workspace drag ⇒ `@` mention | Right-click "Add to Cline" for selections | `@/path/file`, `@/folder/`, `@ws:/path`; `+` browses files/images | Mentions stay as text | Workspace text + FS images/PDF/CSV/Excel; images need multimodal model | Local reads | Edit/delete token |
| Zed (fetched) | FS image drag into editor | Paste image; buffer paste ⇒ `@` mentions w/ file context; Cmd/Ctrl+Shift+V = raw | `@` files/dirs/symbols/threads/skills/diffs/URLs; Cmd/Ctrl+`>` selection; `+` menu | Editor context entries | Vision-provider gate (list given) | Local | Edit token; re-edit sent msg w/ new context |
| Archived OpenCode TUI (u1, cautionary) | n/a | Terminal paste | Ctrl+F filepicker; `@` completion dialog | 5 files × 5 MiB; digit-delete mode | 5×5 MiB | None | Ctrl+R+digit/`r` deletes |

## Interaction flows (drag image, paste screenshot, @ file, oversize error, remove before send)

### 1. Drag an image

Dragover classified by `types`/`items`; default prevented (no tab navigation); `dropEffect=copy` only inside active chat, no modal, not busy. Portal overlay (`role=status`) has three honest variants — busy "Wait for it to finish…", signed-out "Sign in to upload files", ready "Drop files into this chat… upload immediately" (`Composer.tsx:197–221`). Drop: folder ⇒ "Drop individual files. Folder uploads are not supported"; empty `files` ⇒ "Choose the files with + instead"; busy ⇒ error (`useFileDrop.ts:44–60`). Then Flow 5 admission; tiles show local preview while uploading, server thumbnail after. Gap: Code composer has no drop target at all; a too-large multi-drop fails atomically as the overlay vanishes.

### 2. Paste a screenshot

Cmd/Ctrl+V → `clipboardFiles()` (`data.files`→file `items`); if files exist, preventDefault + `attach()`, else text pastes normally. Synthesised names/MIME (`image/png`) pass the image regex (`attachmentPolicy.ts:7–8`); **GIF/HEIC/AVIF/BMP screenshots and pasted video clips** hit per-file unsupported/capability refusal — and the paste is already swallowed, so clipboard content is lost behind one `onError` toast (re-paste after model change works). `file:`-URI-only paste (some file managers) errors with next steps instead of pretending a path is bytes (`Composer.tsx:230–235`) — the branch a native seam could redeem. Text paste is unbounded inline (no placeholder compression, unlike Claude Code/Gemini CLI); only `maxLength=32000` chars guards it.

### 3. `@` a project file

Local Code: `@` at a word start (or `+`) preventDefaults → modal `FileFinder` → host validates via `code_read_document` → path appended if the scope guard (`project:taskId`, stale-pick protection) still matches, deduped, ≤4 (`CodeChat.tsx:56–69`, `useCodeSession.ts:62–67`). Errors → `role=alert` line. Path renders as removable row in `ProjectContextPanel`; backend excerpts at send, truncation disclosed. Nothing uploads. External IDE pattern (fetched Cline/Zed): completion bound to the caret token, folder drilling (`/` deeper, Cursor-fetched; trailing slash = folder, Cline), atomic token, Esc dismisses that occurrence — removal is text editing and positional prose ("bug in @/src/api.ts") works. Ours guarantees root-validated paths but cannot do positional prose and loses the caret on close.

### 4. Oversize / unsupported / wrong-model error

Order matters. **Batch first:** image-count, file-count or combined-bytes exceeded ⇒ whole selection refused pre-queue, one remedy message, attached files untouched. **Per-file next:** `>8 MiB`, unsupported extension, image w/o vision, PDF w/o PDF model, video w/o video, audio w/o transcribe/native ⇒ named `onError` + `continue`, so mixed batches partially succeed; picker value reset so re-choosing re-fires (`useAttachments.ts:130–176`). **Upload-time:** failed tile + `aria-live` error list (server string, timeout, connection, unreadable); retry re-validates caps. Weaknesses: successive per-file `onError` calls may overwrite (only last survives depending on host notify queue) — no "3 of 5 added" summary; capability errors say "choose a model" with no shortcut to the selector; server "unsafe/unreadable" vs network failure are indistinguishable beyond the raw string.

### 5. Remove (and reorder) before send

Completed: tray X filters `files[]`, disabled while `busy||reading`; local preview URLs pruned by id (`useAttachments.ts:55–61`); quotas freed instantly. In-flight: X **aborts** → `cancelled` tile (retry or dismiss) — cancel ≠ remove ≠ dismiss, three verbs, three labels. Reorder exists only in chat (Radix menu Move earlier/later, ends disabled; pointer-first but keyboard-reachable). Code: per-path X in `ProjectContextPanel`, append order only, no reorder, no replace anywhere — remove then re-attach. Send with files but empty text is allowed (button enables on `files.length`, `Composer.tsx:410–419`); failed send keeps files mounted with a notice (u1).

### 6. Attach from Library / native folder (no-transfer doors)

Library: picker (focus saved) → duplicate/count/byte checks → append `{id,name,mime,size}` → close → `chat:focus`; "Use in chat" (`library-status.md`) is the same call plus optional question appended to draft. No progress/cancel — correct, no bytes move; but no type/capability re-validation. Native folder: dispatch → rfd dialog → publish `path`, with `''` for **both** cancel and error (`HostApp.tsx:24–28`); `requestFolder()` also resolves `null` for non-native clients — three outcomes collapse into one. Tolerable for project roots; not for a file seam.

## States catalog

● ours · ○ baseline-only · ✗ absent:

- **Idle:** tray unmounted; `+` Upload/Library enabled if signed in ●
- **OS picker open:** web `<input>` cancel silent ●; native folder cancel ≡ error (`''`) ●/✗ distinction
- **Drag-over:** valid / busy / signed-out / modal-open variants + `dropEffect` cursor ● chat; ✗ Code (no target)
- **Paste files:** → task tiles ● · **paste `file:`-only:** guidance error ● · **paste unsupported image:** swallowed + toast ● (no in-place recovery state)
- **Queued** "Waiting to upload" ● · **Uploading** indeterminate spinner, **no percent** ● (percent plumbing unused; ○ baseline varies) · **Transcribing** ●
- **Failed:** tile + `aria-live` list (timeout/connection/unreadable/server-string) ●; **virus-scan-rejected** ✗ no such state anywhere local
- **Cancelled:** "Upload canceled", retry (re-validated)/dismiss ●
- **Complete:** local→thumbnail→full→icon fallback chain ●; image preview dialog ●
- **Removed:** completed-X (frees caps+preview) vs in-flight abort vs terminal dismiss — three distinct verbs ●
- **Reordered** ● chat only · **Replaced** ✗ everywhere (○ baseline ≈ remove+re-add)
- **Batch-rejected** (count/bytes/images): whole selection, one message ● · **Per-file-rejected** (size/type/capability): partial, overwriting toasts ●; summary state ✗
- **Library duplicate:** "already attached" ● · **device duplicate:** not deduped (double upload) ● as omission
- **Signed-out:** login routing; drop says sign-in-then-redrop ●
- **Busy block:** drop errors correctly; **paste-files silently returns** `useAttachments.ts:116` — screenshot vanishes, no message ● (worst state; fix in patterns)
- **Folder-drop / empty-drop-data:** explicit errors ●
- **Folders as attachments:** refused in chat ●; Code maps folders to project roots instead (different product object)
- **Code finder:** open/excluded-hidden, validating read, `contextError` alert, cap disables `@`/`+`/paperclip (tooltip only — no spoken reason), excerpt-shortened notice ●
- **Focus:** library restores (saved element + `chat:focus`) ●; Code finder close loses caret ●; tray = one Tab stop ●
- **Sendable-with-files-only:** empty text + files enables Send ●

## Transferable patterns for desktop-tauri (Composer.tsx attach, Code @-file excerpts, ClientRuntime.clipboardFiles seam)

Placement: chat-side changes belong in `../website/packages/chat-ui` first, then re-copy (repo rule); Code/host changes in `src/`, `src-tauri/`. Priority order:

1. **Wire real progress or delete the plumbing.** Pass `onProgress` into task state for the web XHR path, render `role=progressbar` + sr-only percent; native stays explicitly indeterminate. Never fake a bar from elapsed time. True native progress needs pattern 3's seam, not `fetch`.
2. **One summary live-region for partial batches.** Replace successive per-file `onError` calls with a tray list (home: `AttachmentTray.tsx:175–185`): "2 added ·/photo `big.mov` too large (8 MB) · `scan.tiff` unsupported". Keep pre-queue whole-batch rejection single-message.
3. **`ClientRuntime.clipboardFiles` seam (+ sibling picker).** `ClientRuntime` today: `request/saveFile/openAppConnection/reportError` (`client.ts:3–8`) — no byte source. Add optional `clipboardFiles?: () => Promise<File[]>`, consulted in `onPaste` **only** when DataTransfer yields nothing and the `file:`-URI branch would error; called inside the paste gesture (no polling ever); host (Tauri) synthesises `File`s (e.g. clipboard image → `screenshot.png`); existing `attach()` validates/queues unchanged. Optional `pickFiles?: () => Promise<File[]|null>` (`null`=cancel, throw=failure). Mirror `folderPicker`'s requestId-event style if interface extension is awkward for the website copy. Web default keeps today's explicit error.
4. **Disambiguate the folder seam before reusing it:** add `error?: string` to `FolderResult`; absent = cancel. Stop collapsing cancel/error/non-native in `HostApp`/`requestFolder`.
5. **Code composer: tray parity, keep excerpt model.** (a) anchored inline `@` picker bound to caret token (u1) instead of modal finder; (b) drag-drop project files onto composer → same `code_read_document` validation + root check; (c) pasted images: real attachment only with a modality decision (maps 02/07), else capability refusal like chat — never silent drop; (d) single `MAX_CONTEXT_FILES` constant replacing three hard-coded `4`s, remaining count in the disabled tooltip/aria ("4 of 4 included").
6. **Make busy refusals speak.** Paste-while-busy must produce the drop path's message ("Wait for the current response…"), not `useAttachments.ts:116`'s silent return.
7. **Add Replace (differentiator — undocumented in all fetched products).** Chat: tile menu "Replace…" → single-file picker → swap `files[index]` only after validate+upload succeeds (order/caps preserved, failure keeps original). Code: "Replace…" on a context row reopens finder excluding other rows.
8. **Dedupe the device door** by `name+size+lastModified` per session, reusing library's "already attached" wording; prevents double-upload against 8/16 MiB budgets (the bug class in u1's Cursor notes).
9. **Accessibility completions:** announce success ("Added {name}") in the same live region as failures; preserve `alt=""`-inside-labelled-button pairing (`AttachmentTile.tsx:63,116`) in any redesign; `progressbar` role only with real numbers (pattern 1); label the reorder trigger "More actions for {name}" (today anonymous `⋯`); restore caret focus after every attach entry incl. Code finder close.
10. **Decide HEIC/GIF explicitly, from one list.** Generate `accept` + `supported` + `isImageFile` from a single source. Either server thumbnail/convert support lands first, or the refusal message names the remedy ("convert to PNG/JPEG") — a phone photo failing as "unsupported" is the worst mobile outcome here.
11. **Gate all doors by capability**, not just `attach()`: picker `accept`, Library door, and Code paste-image should consult the same `canVision/canPDF/canVideo/canNativeAudio` flags threaded at `Composer.tsx:119–124`; capability errors should offer an action focusing the model selector.

## Open questions / unverified claims

1. **Consumer limits unverified:** Claude web/app, ChatGPT, Gemini app counts/bytes/tiers/wording couldn't be fetched (search quota; guessed OpenAI help URL 404). Baseline rows ≠ current facts.
2. **Claude app photo-library/camera flow** unverified — no fetched source covers it or HEIC handling there.
3. **Cursor anomaly:** the docs URL returned Grok Build content. Acquisition/redirect vs successor surface unresolved; Cursor claims rest on u1's earlier extraction.
4. **Windsurf/Devin:** fetched page is the deprecated JetBrains plugin; `@` details are u1 secondaries; Devin-over-ACP attach UX unknown. Gemini CLI successor (Antigravity, per fetched page) likewise.
5. **Virus scanning** appears in no fetched client doc and no local code; whether any backend scans, and its error contract, is a backend question — tray has no scan state to bind to.
6. **Server enforcement parity** unverified: all caps above are client-side; live-backend behaviour untested (`library-status.md` says the same of recent frontend work).
7. **Tauri webview payloads** untested live: whether desktop paste/drop yields bytes, items, or `file:`-only determines how load-bearing pattern 3 is. Needs one manual built-app check (paste a screenshot).
8. **Replace** documented for no external product fetched; pattern 7 is a differentiator claim, not parity.
9. **Folder-drop semantics** undecided: refuse (current), recurse under caps, or map to Code context paths — interacts with caps and ignore-rules (`.codeiumignore`-class).
10. **Audio transcript mutation** (pattern: transcript appended to draft, file also attached) needs a product call on what users expect to be sent, before copying it to Work/Code.
11. Static reading only — no live runs or model calls. Line refs drift as the website chat-ui evolves; edit there first, then re-copy.

## Tavily supplement — 2026-12-06 (rotated key)

Method: 5 Tavily searches (no 432), restricted to official help/docs domains; findings below are from search-result snippets of those pages, with Tavily-returned publication dates. This supplement resolves Open questions 1–3 only; the original text above is unchanged.

### Consumer app attach limits

**Claude (chat uploads)** — <https://support.claude.com/en/articles/8241126-upload-files-to-claude> (published Thu 23 Jul 2026): 500 MB per file; up to 20 files per chat; images up to 8000×8000 px; PDFs limited to 1000 pages. No plan/tier split is stated for chat uploads in the snippet. Separate bucket: **Project files** are 30 MB per file, unlimited count but total content must fit the context window, text extraction only (except multimodal PDFs). Supported documents: PDF, DOCX, CSV, TXT, HTML, ODT, RTF, EPUB, JSON, XLSX (XLSX requires code execution/file creation enabled on the account — a capability gate, not a tier). Supported images: JPEG, PNG, GIF, WebP.

**ChatGPT** — <https://help.openai.com/en/articles/8555545-uploading-files-and-audio-to-chatgpt> (published Sat 10 Oct 2026): documents/presentations up to 512 MB per file; images 20 MB per image; CSV/spreadsheets ~50 MB (row-size dependent); text/document files capped at 2 million tokens per file (spreadsheets exempt). Rate: up to 80 files every 3 hours; **Free tier: 3 uploads/day** (limits may be lowered at peak); shared storage capped at 25 GB/user and 100 GB/organisation. Per-message count: <https://help.openai.com/en/articles/6825453-chatgpt-release-notes> (Wed 02 Dec 2026) states "attach up to 20 files in a single message" (previously 10) — distinct from **Projects** quotas in <https://help.openai.com/en/articles/20001052-using-library-to-manage-files-in-chatgpt> (Fri 30 Oct 2026) and the Projects article (Mon 21 Sep 2026): Free 5 files/project, Go/Plus 25, Edu/Pro/Business/Enterprise 40. Library storage by tier (same Library article): Free 500 MB, Go 4 GB, Plus/Business 20 GB, Pro 100 GB.

**Gemini Apps** — <https://support.google.com/gemini/answer/14903178?hl=en&co=GENIE.Platform%3DAndroid> (published Sat 13 Sep 2025; note older than the Claude/OpenAI sources): up to 10 files per prompt "subject to availability" (folder contents each count); each video up to 2 GB, all other supported types up to 100 MB; total video length 5 minutes and total audio length 10 minutes, extended for **Google AI Pro/Ultra** subscribers to 1 hour (video) and 3 hours (audio) respectively — tier affects duration, not the stated byte caps. One code folder or GitHub repo: up to 5,000 files, 100 MB max. ZIP: up to 10 files, 100 MB, may not contain video/audio. Tier context windows (separate page, <https://support.google.com/gemini/answer/16275805?hl=en>, Tue 06 Oct 2026): no AI plan 32k tokens, AI Plus 128k, AI Pro & Ultra 1M tokens. No per-tier byte-size split is stated in the attach snippet.

### Claude mobile photo-library behavior

From the same Claude article (<https://support.claude.com/en/articles/8241126-upload-files-to-claude>, Thu 23 Jul 2026; identical text under article-id aliases `8241126-what-kinds-of-documents-can-i-upload-to-claude-ai` / `-to-claude` / `how-do-i-upload-files-to-claude`, dates null in Tavily index): on **iOS**, tap "＋" and choose "Camera", "Photos", or "Files" ("Add files" in some versions); on **Android**, tap "＋" and choose "Camera", "Photos", or "Files". Web/desktop flow is "＋" (lower left) → "Add files or photos", plus drag-drop and clipboard-image paste. Supported image formats are listed as JPEG/PNG/GIF/WebP only; the snippet does **not** state whether HEIC/HEIF phone photos are converted server-side or refused — still unverified, only the Camera/Photos/Files door is now confirmed.

### Cursor mentions doc — corrected source

The previously fetched `https://cursor.com/docs/context/mentions` (which returned "Grok Build — Prompting agents") is superseded as a citation by the current Cursor docs page **<https://cursor.com/docs/agent/prompting>** ("Prompting agents | Cursor Docs", published Wed 17 Sep 2025). Its "@ mentions" section confirms: type `@` in the chat input and start typing for matching suggestions; **Files & Folders** `@auth.ts` or `@src/components/` (type `/` after selecting a folder to navigate deeper); **Terminals** `@Terminals`; **Chats** `@Chats`; **Git diffs** `@Commit (Diff of Working State)` / `@Branch (Diff with Main)`; **Browser** `@Browser`. It also states users can attach context, images, and voice and switch models at any point. The old `/docs/context/mentions` URL's behaviour (redirect vs. takeover) was not further investigated; no Cursor attach count/size limits are stated on the prompting page.

### Still unresolved within scope

Claude HEIC conversion/refusal; Gemini attach-page currency (Sep 2025 vs. 2026 limits page) and any unlisted tier byte-splits; Cursor mention limits (none documented on the corrected page).
