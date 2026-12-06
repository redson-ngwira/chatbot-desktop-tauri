# Conversation — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.
Binding root (G-01): this folder creates `src/code-mode/conversation/` only.
PLAN §3.6/§6 `*Next` names under `src/code-next/` are superseded pending the
coordinator's PLAN reconciliation — do not create both trees; this manifest is
the path/count authority for this folder until PLAN is regenerated from it.
Element-pick decision (G-03, binding): verification stays **T0/T1-lite — no
element pick** (see verification V-11). No task in this folder requires an
element picker, screenshot return, or DOM return; PLAN F11-T2 must be amended
to match (coordinator PLAN-side list).

## Purpose

The centre region: a grouped-step timeline (not raw tool calls), a composer whose
single Enter has four honest outcomes (send / queue / steer / interrupt+send),
an anchored inline `@` picker, anchored decisions, and reader-owned scrolling.
Streaming prose and tool rows are projections of session events; this folder
owns presentation and input gestures, never run semantics.

## Source maps

All paths verified to exist 2026-12-06.

| Code | Exact path |
|---|---|
| U1 | `docs/second-agent-map/u1-composer-input/map.md` |
| U2 | `docs/second-agent-map/u2-toolcall-rendering/map.md` |
| U3 | `docs/second-agent-map/u3-text-rendering/map.md` |
| U5 | `docs/second-agent-map/u5-conversation-steering/map.md` |
| M06 | `docs/reference-agent-map/06-diff-review-undo/map.md` |
| M15 | `docs/reference-agent-map/15-ui-shell-interaction/map.md` |
| U10 | `docs/second-agent-map/u10-model-profile-switching/map.md` |
| X06 | `docs/multimodal-masscode-map/06-file-attach-ux/map.md` |
| RED | `docs/code-agent-redesign.md` |
| P0 | `docs/code-rewrite-p0.md` |

Platform contracts consumed: `src/host/MenuBar.tsx:64` (host shortcuts guard
`isComposing`/`repeat` — composer handlers must apply the same guards),
`src/runtime/api.ts:38-41` (`clipboardFiles()` seam, owned by multimodal folder).

## Greenfield file manifest

Folder: `src/code-mode/conversation/`. Budgets: `.tsx` ≤300, `.ts` ≤300, `.css` ≤400.
Conditional files are listed separately and built only when their task unblocks.

| Path | Responsibility |
|---|---|
| `src/code-mode/conversation/Timeline.tsx` | Grouped steps + separate live tail; follow latch, jump-to-latest, prompt TOC anchors |
| `src/code-mode/conversation/StepGroup.tsx` | One turn's steps: prose slot, tool rows, anchored decision, artifact slots |
| `src/code-mode/conversation/ToolRow.tsx` | Collapsed/expanded tool-call row: states, truncation, tool-shaped bodies |
| `src/code-mode/conversation/ProseStream.tsx` | Streaming assistant prose at the Code surface (committed blocks immutable, live tail only) |
| `src/code-mode/conversation/ComposeBox.tsx` | Multiline buffer, seat swap, selector slots, attachment/context trays (multimodal-owned rendering passed in) |
| `src/code-mode/conversation/SubmitPlanner.ts` | Pure four-outcome submit decision + composer postures + IME/repeat guards + failed-send draft/attachment restore + detached-echo retirement |
| `src/code-mode/conversation/PendingTray.tsx` | Queued/steering preview labelled by delivery bucket, with edit-back |
| `src/code-mode/conversation/DecisionCard.tsx` | Approval card anchored at its call site; keyboard select/submit/skip; named grant scope |
| `src/code-mode/conversation/MentionPicker.tsx` | Anchored inline `@` picker bound to the caret token |
| `src/code-mode/conversation/MentionToken.ts` | Atomic token ranges for mentions/paste placeholders (pure) |
| `src/code-mode/conversation/PasteIntake.ts` | Paste classification; delegates file bytes to multimodal `ClipboardIntake` |
| `src/code-mode/conversation/MessageActions.tsx` | Copy actions; turn-initial edit-and-resend entry |
| `src/code-mode/conversation/ModeModelControls.tsx` | Composer-adjacent mode/model/permission controls, picker capability signalling, lifetime labels, lock reasons (data from session seam) |
| `src/code-mode/conversation/ContextUsage.tsx` | Composer-adjacent context readout + breakdown tray; exact-vs-heuristic labelling (data from session `budgetStatus` seam) |
| `src/code-mode/conversation/HistorySearch.tsx` | Ctrl+R prompt-history search surface bound to the composer buffer (query, preview-in-composer, exact restore) |
| `src/code-mode/conversation/ConversationScroll.ts` | Reader-attributed follow, single threshold, semantic anchors (pure) |
| `src/code-mode/conversation/conversation.css` | Timeline, composer, picker, card styles |

Conditional (not in firm manifest): `ReasoningRow.tsx` (C-30), `SlashMenu.tsx` (C-31).

## Complete traced task checklist

53 tasks: 45 to-implement, 7 deferred, 1 blocked. (done = 0, greenfield)

| ID | Task | Status | Source |
|---|---|---|---|
| C-01 | Grouped timeline: turn → steps (assistant text + following tool results); raw calls collapsed by default | to-implement | U5 §Anatomy/§Transferable; U2 §Anatomy |
| C-02 | Live tail kept separate from committed history; settled step replaces the tail atomically, committed entries never mutate | to-implement | U5 §Anatomy-4; U3 §Anatomy-prose |
| C-03 | ToolRow anatomy: state glyph + sr-only state text, verb+object first-line summary (workspace-relative), chevron only when content exists. Failure semantics (G-26): errors **replace, not append to,** the collapsed summary (first error line; arg summary moves to expanded body); search/list non-zero exits (e.g. grep exit 1) render dimmed informational, never as terminal failure — exit codes are data, not verdicts; a result with no matching call (orphan `exec_end`) renders as its own labelled row, treated as signal not swallowed, never merged into or attached to a neighbouring call | to-implement | U2 §Anatomy-1-3/§Transferable-5/§States |
| C-04 | Tool-shaped expanded bodies (command terminal body with stderr distinct, read line-numbered, edit intended→applied swap); unknown tools generic fallback, never throws. Preservation (G-62, see also C-51): unknown kinds/statuses persist their raw payload, render as a labelled generic row, and are never coerced to a nearest known value (an unknown tool status must never silently become `failed`) | to-implement | U2 §Transferable-5; M06 §End-to-end-5; P6 §ACP-components |
| C-05 | Head+tail truncation with explicit omission count and expand hint in the ellipsis line; counts display rows, full text reachable once expanded | to-implement | U2 §Transferable-1 |
| C-06 | Consecutive read/list/search calls fold into one "Exploring" parent row; a failing call breaks the group and stays visible | to-implement | U2 §Transferable-2 |
| C-07 | Summary-as-file-link: single-path rows render the collapsed summary as the open-file button (stopPropagation, keyboard-operable) | to-implement | U2 §Transferable-4 |
| C-08 | Pending/running/success/error/denied/cancelled/unknown states textually distinct (never colour-only); duration shown for failed/interrupted too, dimmed | to-implement | U2 §States/§Transferable-8 |
| C-09 | Four-outcome submit plane in `SubmitPlanner`: idle=send, busy default=queue, accelerated=steer at next boundary, interrupt+send a distinct gesture — never "busy, please wait". Interrupt+send fate (G-20, binding): interrupt sends pending steers now (labelled), the parked queue stays parked with its "when you continue" label, and nothing auto-fires into the aborted run. Files-only/intake gating (G-17, C-43): empty buffer with validated attachments sends; while intake is in flight Send/Queue/Steer refuse with the intake reason spoken | to-implement | U1 §Anatomy-5/§Flows-2-4; U5 §Anatomy-verbs/§Flows-4/§Transferable-7; X06 §Flow-5/§Progress |
| C-10 | Seat swap by draft content: empty draft ⇒ Stop, actionable text ⇒ Queue (Stop still reachable); hint rendered from the same state that handles the key | to-implement | U1 §Transferable-1; M15 §Transferable-three-bucket |
| C-11 | IME-composition and held-key-repeat guards on every submit/queue/steer path, naming all three composition guards (G-30): a composition-closing Enter never submits or picks; `keyCode === 229` never submits; a short post-`compositionend` swallow window covers Safari's late Enter. Held Enter repeats never machine-gun sends | to-implement | U1 §States-IME/repeat (guards: `isComposing`, keyCode 229, short post-`compositionend` window); U7 §Focus-6; `src/host/MenuBar.tsx:64` |
| C-12 | Honest queue lifecycle on the session seam's slot: delivery label truthful to run state, edit-back pops text to draft with focus/caret, second busy-submit has explicit replace-or-append affordance (never silently disabled). Pending-row states (G-19, C-44): `queued → steering → rejected-to-end-of-turn`; when the steer window is closed the row degrades to queue and the preview says so ("submitted at end of turn"), never silently dropped or double-delivered | to-implement | U1 §Transferable-2; U5 §Transferable-3/7/§Flows-steer/§States-steer-rejected |
| C-13 | Ordered multi-item queue admission — only when the session record gains a stable-id list; no list UI faked over one slot | deferred | U1 §Transferable-2 |
| C-14 | Decision anchored inside the step whose call it answers (fallback: bottom, labelled recovered); the tool row keeps its shield state as the record | to-implement | U5 §Transferable-2 |
| C-15 | DecisionCard: grant scope named in words, keys 1–4+Enter select/submit, Esc skips (declared, no fall-through to interrupt), decline reason keyed to the actual decline choice, disabled-while-submitting with re-enable on failure; timeline stays expandable while pending. Instruments (G-24): click-to-edit command/path field first — editing invalidates the ticket (re-ask, never approve an edited-by-silence target); full command/path always visible, never auto-approve from title alone, re-ask if target changes; MCP scope axes rendered per kind (tool-vs-server × session-vs-permanent where MCP); `cancelled` recorded distinctly from skip and mandatory on cancel; run once/session/permanent named; YOLO/full-access pick requires explicit risk acknowledgement at pick time with the relaxation label always visible; grant-propagation consequence text when granting from a stricter mode ("applies in Plan and above" — grants propagate upward-only `plan < default < autoEdit < yolo`, a Plan-mode grant is a deliberate global and must say so). Question variant owned by C-47 | to-implement | U2 §Transferable-7; M15 §Transferable-keyboard-approvals; P3 §UI/UX-tool-call/§Transferable-4; P6 §ACP-permissions; U10 §Change-approval; P4 §Transferable-2 |
| C-16 | `@` picker anchored inline: bound to caret token, filters as typed, arrows navigate picker not history, Tab/Enter insert at caret + one separator, Esc dismisses only that token occurrence, focus returns to caret | to-implement | U1 §Flows-6/§Transferable-3; X06 §Flows-3 |
| C-17 | Atomic mention/paste tokens: ranges survive edit/undo/recall; submit expands or strips explicitly with ranges aligned | to-implement | U1 §Anatomy-2 |
| C-18 | Paste text: atomic insert; large-paste placeholder only shipped together with expansion-on-submit and a no-leak rule (literal placeholder text never reaches the model) | to-implement | U1 §Flows-8/§States-large-paste |
| C-19 | Paste files/images while busy: delegate bytes to multimodal intake and **refuse with a spoken message** ("Wait for the current response…") — never a silent drop; text paste while busy still buffers | to-implement | X06 §States-busy-block/§Transferable-6; U1 §Transferable-7 |
| C-20 | ↑/↓ history recall over **this task's** submitted prompts only, cursor-to-end, editing a recall never corrupts the stored entry, picker-open precedence respected | to-implement | U1 §Transferable-5 |
| C-21 | Cross-session prompt history — separate later decision, never silently mixed into per-task recall | deferred | U1 §Transferable-5 |
| C-22 | Freeze partial output on stop: persist non-empty streaming text as a final assistant turn with an "Interrupted" caption before tool-pairing settles. Stop mid-tool (G-21, C-48): a mid-tool call pairs with a synthetic interrupted result at settle, the row reads interrupted (never stuck running), and edits already landed appear in Review as applied/partial — never silently discarded or claimed rolled back | to-implement | U5 §Transferable-1/§States-stop-mid-tool/§Anatomy-3 |
| C-23 | Stop preserves the parked queue for Continue, stated in the activity line at the gesture moment. Fate split (G-20): pending admitted-but-undelivered **steers send now** on interrupt+send (labelled); parked queue stays parked ("when you continue"); queued items never auto-fire into the aborted run — park is the stated desktop policy, named at the gesture moment | to-implement | U5 §Transferable-7/§Flows-4/§Flow-stop |
| C-24 | Reader-attributed scrolling: programmatic writes recorded, only reader deviations unfollow; one documented threshold; jump-to-latest chip when unfollowed while streaming; anchors survive prepends | to-implement | U3 §Flows-1/§Transferable-1; U5 §Transferable-6 |
| C-25 | Streaming prose discipline at this surface: committed blocks immutable, selection survives re-render, prose kept out of live regions (activity label only) | to-implement | U3 §Transferable-5/8 |
| C-26 | Shared-renderer improvements inside `chat-ui`, website-first + re-copy, expanded checklist (G-28) — each item blocked-B-UI until synced: (a) block freeze incl. **2-block instability for setext/table-forming paragraphs** (trailing two top-level blocks stay mutable) and settle self-heal (full parse at settle); (b) math defer-to-settle, >100k chars drops highlighting to plain fallback, >8192-char math falls back to source; (c) table contract: focusable `role=region` scroll area, sticky header, `overscroll-behavior-inline: contain`, CSV/TSV actions disabled while streaming, formula escaping on export, wrap toggle `aria-pressed`; (d) code-fence streaming guards: copy disabled while streaming, 1 s check swap, re-clicks ignored, copy-failure text "Select code to copy"; (e) interleave rule: a tool card between chunks of one `messageId` splits the document — never concatenate across tool boundaries into one markdown document; (f) streaming article keeps `aria-label="Streaming response"`, prose kept out of live regions; (g) **selection-survival test** as the acceptance gate (a selection made before a chunk survives the chunk) | blocked | U3 §Boundary/§Transferable-5/§States-wide-content/§States-interleaved-tools/§Transferable-8 |
| C-27 | Copy actions: assistant copies raw markdown, user plain text, failures announced inline; code copy targets the expanded body | to-implement | U3 §Transferable-2; U2 §Interactions-copy |
| C-28 | Edit-and-resend for turn-initial user prompts only, idle only, labelled conversation-only rewind (files untouched, never implies code restored), confirm before truncating; steered/mid-turn prompts disabled with reason | to-implement | U5 §Transferable-4/5; U3 §Flows-4 |
| C-29 | Prompt TOC (step titles, scroll-only jump) decoupled from any revert gesture | to-implement | U5 §Transferable-6 |
| C-30 | Reasoning disclosure row (summary first/latest line, plain-text expand, sr running) + visibility control separate from effort — only when the backend emits a reasoning field | deferred | U3 §Transferable-3 |
| C-31 | Slash menu only for actually-registered commands (atomic token + argument phase, per-item descriptions); no dead entries | deferred | U1 §Transferable-6 |
| C-32 | Voice dictation / external editor — permission-heavy, never a paid service; port an affordance only if the shared UI already has one. Deferral detail (G-65): if dictation ever ships, the strip shows phases Connecting → Active with a live/muted indicator without displacing the buffer; recognised speech appends as ordinary editable text at the caret through the normal token/undo path; mute/stop are visible controls, never hidden keys | deferred | U1 §Transferable-10/§Interaction-11 |
| C-33 | Narrow composer: action row wraps and context bar truncates before the buffer shrinks; picker height capped with internal scroll | to-implement | U1 §Transferable-9 |
| C-34 | Admitted steers render a "Steering" chip; pending rows keep queued-vs-steering provenance until admission | to-implement | U5 §Transferable-4 |
| C-35 | Mode/model/permission controls lock while busy, approval-pending, or folder-not-ready, exposing the reason; selection frozen per run by the session seam — UI never rewrites a running turn. Picker signalling (G-25, C-50 owns the detail): busy-switch attempts refuse with spoken text, never silent disable. Ownership (G-64): conversation renders these controls and lock reasons inside the shell slot (shell S-11); session owns state | to-implement | U10 §Transferable-mode-lock/§Anatomy-placements |
| C-36 | Mermaid rendering — completed fences only, bounded, fallback notice + highlighted source; arrives only via the website-first renderer | deferred | U3 §Transferable-6 |
| C-37 | Context-usage surface (G-04): composer-adjacent readout/ring + click → breakdown tray (System/Tools/Rules/Skills/MCP/Subagents/Summarized/Conversation) with hover cross-highlight ring↔row; also the solver-width-gated derived Context section (Trace-tab) showing environment, instructions, changes count, context usage — derived, never stored truth. Acceptance rule verbatim: "provider-exact % drives the bar; heuristic breakdown is labelled estimate; no cost figure is shown without a backend cost field." Exact counts locale-grouped, exact visually distinct from heuristic; per-message facts (if ever shown) follow C-56/Boundaries, never an invented cost field | to-implement | M15 §Context-management/§Transferable-derived-status; P2 §UI/UX context ring; U6 §Transferable-10; U3 §Transferable-7 |
| C-38 | Composer postures (G-06): *inert* (no folder/account — placeholder names the prerequisite, e.g. "Choose a workspace", the satisfying control Open folder stays live, buffer preserved), *blocked* (no model/catalogue — reason inline, model seat + Refresh models stay live, Send disabled with spoken reason; blocked ≠ disabled because choosing a model is how the user clears it), ready, busy. Acceptance per posture: "disabled Send always shows why in text, never tooltip-only"; blocked states keep the draft readable and refuse submission with the reason inline | to-implement | U9 §Anatomy-2/§Transferable-composer-postures; U1 §States-error/blocked/§States-empty |
| C-39 | Empty/settling/retrying states (G-07): (a) blank-session hero mounts around the **resident composer** (same textarea node; prerequisite flips inert→ready without remount; first send moves hero→docked in place); (b) settling during session replay — composer hidden "settling" unless the summary proves blank (blank-summary exemption), never a hero↔docked flash; (c) retrying posture — activity line shows cause class + attempt x/y + countdown (cause named from attempt 1, tips suppressed), draft preserved. One resident composer, several postures — inert is a prop, not a different tree | to-implement | U9 §Anatomy-5/§Interaction F3/F4/F5/§Anatomy-3 |
| C-40 | Failed-send retention + detached-echo retirement (G-14, Critical): on send/admission failure the draft text **and all tray attachments are restored intact** with an inline notice naming the cause — failed sends restore draft+images with a notice, never silently, never a silent downgrade. The optimistic user-turn echo is registered **before serialising** (detached send clears the editor while admissions are in flight) and retires atomically when the durable node carries the same `rpcId` — never duplicated, never left as a phantom turn on failure | to-implement | U1 §Details-DeepSeek/§States-error/blocked; M15 §End-to-end-3 (echo registered before serialising, retires atomically on same `rpcId`) |
| C-41 | Ctrl+R history-search ownership (G-15): conversation owns the surface (keyboard-focus K5 binds the chord, this folder owns behaviour) — typing/pasting edits the query, matches preview in the composer, **Enter accepts the preview into the buffer as editable text (accept-to-edit decision, never execute from search)**, **Esc/Ctrl+C restores the pre-search draft exactly**. Acceptance mirrors C-16 picker precedence: search owns keys while open; composition/repeat guards (C-11) apply inside search | to-implement | U1 §Interaction-9 (Ctrl+R footer search, Esc/Ctrl+C restores pre-search draft exactly); U7 §History (Ctrl+C cancel-restore) |
| C-42 | Draft survival across reload/restart (G-16): owner seam named — session storage per task. Acceptance: "kill/reload mid-draft with >100k chars, with mentions and attachments: draft, caret-end focus, and tray restored; no silent truncation without a named limit." Typing is never lost to a remount; the resident textarea DOM survives transitions incl. the >100k-char case | to-implement | U1 §Per-product Cursor row (drafts >100k chars survive reload)/§Details |
| C-43 | Files-only send + intake-in-flight gating (G-17): empty buffer with validated attachments sends (button enables on `files.length`; Enter semantics named — Enter sends when validated attachments are present, otherwise empty Enter is a no-op). While any attachment is queued/uploading/transcribing (`reading = true`), Send/Queue/Steer refuse with the intake reason spoken; remove/replace stay governed by multimodal M-06/M-07/M-21 states | to-implement | X06 §Flow-5/§Progress; U1 §States-empty |
| C-44 | Steer-rejection bucket + two delivery classes (G-19): pending rows carry `queued`, `steering`, or `rejected-to-end-of-turn` states, the last labelled "submitted at end of turn" (pre-labelled bucket, never an error). Plain messages steer at the next tool boundary; slash/`!` command-prefixed follow-ups wait for turn end — same queue, two delivery classes the UI must label — and always carry the turn-end class label even when queued from the steer gesture | to-implement | U5 §Interaction-steer/§Details-Claude (same queue, two delivery classes) |
| C-45 | Interrupt+send fate, stated once (G-20): interrupt sends pending steers now (labelled); parked queue stays parked with its "when you continue" label; nothing auto-fires into the aborted run. This is the C-09/C-23 policy sentence-set made testable — no second interpretation anywhere in this folder | to-implement | U5 §Interaction-4/§Flow-stop/§Transferable-7 (park, stated at the gesture moment) |
| C-46 | Compaction boundary row (G-22): render the compaction entity **in place at its log position** as an expandable Context Compacted entry (summary expandable; shadowed history stays visible/scrollable above it, never hidden); process rows **fold at `turn/end`** (closed = summary + answer); manual `/compact` only when a real command exists (C-31). New-from-Summary: **explicitly deferred** — no affordance in v1 (rationale: needs a session summary-creation seam; shadowed rows remaining visible is the v1 honesty substitute; the <80k Continue/New From Summary banner is likewise deferred with it) | to-implement | U5 §Details-DeepSeek (marker at log position, fold at `turn/end`); P6 §Multi-model; P1 §Transferable-1/3 |
| C-47 | Question surface (G-23): `AskUserQuestion` variant — numbered choices + Other free text; blocking vs non-blocking labelled (clarification questions may be non-blocking: agent keeps working, the answer incorporates on arrival); waits indefinitely unless an auto-continue countdown is set, and then the countdown is shown (60s/5m/10m presets, 20 s countdown display). Semantics table (binding): **Decline** = tool denied, model continues (No alone stops the turn from main on the permission card; an optional comment on any choice is delivered to the model with the decision); **Esc** = skip, declared, no answer recorded, never interpreted as continue without answering; **Stop** = turn ends | to-implement | P1 §Questions/approvals; P2 §Steering (non-blocking clarification); U5 §States-approval (Esc never "continue without answering") |
| C-48 | Stop mid-tool settle acceptance (G-21): stopping during a tool call pairs the row with a synthetic interrupted result at settle; the row reads interrupted, not stuck running; any edits already landed appear in Review as applied/partial (review R-19 exactness) — never silently discarded or claimed rolled back. Tool calls always end paired with a real or synthetic result | to-implement | U5 §States-stop-mid-tool/§Anatomy-3 |
| C-49 | Expand-all transcript toggle + semantic disclosure labels (G-27): one global toggle expanding *everything* — chord **Ctrl+O** chosen here (keyboard-focus K4/K6 must bind this same chord from the one binding table; this folder renders its hint in the ellipsis line from that table, e.g. "… +N lines (ctrl+o to view transcript)"); semantic labels `+ Show details` vs `+ N output lines · Show less`; expand-on-row-click keeps native keyboard behaviour and coexists with the C-07 file-link stopPropagation rule (the link opens the file, the row toggles) | to-implement | U2 §Interaction-expand (Claude `Ctrl+O`, Codex `Ctrl+T`, hint in ellipsis) |
| C-50 | Picker capability signalling + lifetimes (G-25, expands C-35): each mode/model/permission option shows id + capability/budget facts already fetched (descriptions, provider disambiguation where names collide); unavailable model = disabled option **with reason**, fallback named; current choice marked; effort levels listed only when supported, advanced/expensive levels behind an explicit second step ("More reasoning…" pattern) with a usage warning, unsupported effort never silently clamped; switches validate against the live catalogue and error with the available list; in-flight work untouched, queued follow-ups keep the mode captured when queued; every successful switch announces its lifetime ("Accepted for future turns" / "future turns" vs "only this session" / "this session only"); busy-switch attempts refuse with that text (never silent disable) | to-implement | U10 §Anatomy-capability/§Anatomy-lifetimes/§Interaction-flows/§States-unavailable/§Transferable-model-select |
| C-51 | Unknown-update preservation (G-62): unknown update variants/enum values are **preserved raw in stored history** and shown generically (labelled generic row); unknown enum values must not be coerced to nearest known (graceful absence; generic rendering with raw payload preserved). Acceptance fixture: an unknown-kind + unknown-status tool row renders generically with its raw payload intact. Companion to C-04 | to-implement | P6 §ACP-components/§Transferable-2 (unknown update variants SHOULD be preserved raw in stored history) |
| C-52 | Ghost suggestion / `!` prefix / side questions — explicit decisions (G-29): next-prompt suggestion **deferred** (recorded for when it lands: grey suggestion, Tab/Right accepts it editable, bare Enter never sends it); `!` prefix = **literal prompt text in v1**, stated in placeholder/hint (typed leading `!` and paste-revealed `!` both stay literal; no shell mode — a user typing `!cmd` today must not silently get shell semantics); `/btw` side-question overlay **deferred/rejected in v1** (named: no bypass-transcript surface until a session-owned design exists) | deferred | P1 §UI/UX-composer; U1 §Details (paste-revealed `!` stays literal) |
| C-53 | Page-derived pending-context provenance (G-59/G-03): chips inserted from a browser report (verification V-11) are marked **untrusted-data**, visually distinct from typed text, removable like any tray entry, and never merged into system/user instructions. No element picker exists in v1 (T0/T1-lite decision, header) — provenance classes in the tray are exactly: typed text, user-pasted files, referenced paths, page-derived report text (untrusted) | to-implement | E12b §Security-injection (separate untrusted channel); E12a §Transferable-9 |

## Boundaries

- **P0 frozen contracts only**: run/tool commands via the bridge seam
  (`code_begin_run`, `code_prepare_tool`, `code_execute_tool`, `code_end_run`),
  task record keys owned by the session folder. This folder adds no command,
  renames nothing, changes no IndexedDB/journal shape.
- Session folder owns: run loop, steering admission point, queue storage,
  steering marker field, edit-truncate path, mode-freeze capture. Files folder
  owns path search behind the `@` picker. Multimodal folder owns file intake
  bytes; conversation owns the busy-refusal gesture copy.
- Forbidden: editing `packages/chat-ui/**` here (website-first — C-26/C-36),
  GPUI `desktop/`, fake multi-queue UI over a single slot, per-row "retry this
  tool call" buttons (conversational Continue is the honest affordance per
  U2 §Interactions), prompting while a decision surface owns focus.
- Per-message facts decision (G-31): per-message model/duration/output-token
  chrome is **deferred to the trace/artifact surfaces in v1** — no footer
  chrome in the timeline and no invented cost field (no cost field exists;
  do not invent one). If ever shown: reuse a details pattern, exact counts
  locale-grouped.
- Checkpoint architecture (G-43): journalled proposals in Review are the
  **only restore surface**; timeline checkpoint bookmarks are rejected in v1
  (rationale: our journal is stronger than shadow Git/checkpoint snapshots —
  add transcript semantics later, never shadow checkpoints). Three-axis
  restore (Files / Task Only / Files & Task) and Compare are likewise not
  tasked here (review R-21 owns the statement).
- Switcher ownership (G-64): this folder renders mode/model/permission
  controls, picker signalling, and lock reasons inside the shell slot;
  shell renders frame + profile switch + slot; session owns state.
- Derived activity line (G-47): owner file is errors-observability's
  `RunActivityLine.tsx` (PLAN F14); this folder consumes it. Contract:
  text derived from `(busy, liveTool.state, approvals)` in one place,
  rendered `Working (1m 05s • esc to interrupt)` with elapsed/interrupt
  pinned first; truncation priority interrupt hint + elapsed > background
  summary > hook text; 1 s tick only while busy; kept `role=status`;
  derived verb phrase, never hand-set strings. The no-output stale readout
  lives on running tool rows (tasks T-14), stated there.

## Acceptance criteria

Visual:
- V1. A multi-tool turn reads as grouped steps with one-line collapsed rows; expanding one row shows its tool-shaped body; a 500-line command output shows head+tail lines plus "… +N lines", never a page flood.
- V2. Empty-busy composer shows Stop; typing shows Queue; the pending tray labels its one item "before the next model step" while running and "when you continue" after Stop.
- V3. Decision card sits inside its step beside its tool row; the row's shield state remains after answering. At narrow width the action row wraps and the buffer keeps usable height.

Behavioural:
- B1. Idle Enter sends; busy Enter queues (editor clears immediately, second follow-up typeable); accelerated gesture steers at the next tool boundary and is labelled Steering in the timeline; Esc-interrupt is the only gesture that cancels in-flight calls.
- B2. IME composition Enter and held-Enter repeats never submit, queue, or steer.
- B3. Paste a screenshot while busy: a visible refusal appears and the clipboard content is recoverable after the turn (re-paste works) — nothing vanishes silently. Paste a large text block: either it stays inline or a placeholder whose expansion sends the full text; the literal placeholder never appears in the sent payload.
- B4. Type `@`, filter, pick with arrows+Enter: token lands at the caret, focus returns to caret, Esc on a second identical token dismisses only that occurrence; ↑/↓ with picker open navigates the picker.
- B5. Stop mid-stream: partial text remains as an Interrupted turn; parked queue still shown for Continue.
- B6. Scroll up mid-stream: view stays put across new chunks, jump-to-latest chip appears; clicking it pins to bottom and follow resumes. Selection made before a chunk survives the chunk.
- B7. Decision keys 1–4+Enter answer, Esc skips without interrupting the run; earlier tool rows remain expandable while the decision is pending.
- B8. `npm run build` passes; grep finds no direct `invoke` in this folder (bridge seam only) and no `chat-ui` modification.
- B9. Failed send: force an admission failure with a non-empty draft + tray attachments — draft text and every attachment return intact with an inline notice naming the cause; no phantom user turn remains. Successful send: exactly one durable user turn (detached echo retired on same `rpcId`), never duplicated.
- B10. No folder open: composer inert, placeholder names Open folder, the Open-folder control stays live and typing is preserved. No model: blocked posture, reason inline, model seat + Refresh live, Send disabled with the reason in visible text. Ctrl+R: search, Esc/Ctrl+C restores the pre-search draft byte-exact.
- B11. Steer at a closing boundary: row relabels to "submitted at end of turn" (rejected-to-end-of-turn), text delivered exactly once; slash/`!`-prefixed follow-up from the steer gesture carries the turn-end label. Interrupt+send: pending steer sends now labelled, parked queue still shows "when you continue", nothing auto-fires.
- B12. Stop mid-tool: row settles interrupted with a synthetic result (never stuck running); landed edits appear in Review. Orphan result fixture renders as its own labelled row; unknown-kind/status fixture renders generically with raw payload preserved (C-51); search exit 1 renders dimmed informational.
- B13. Context readout: provider-exact % drives the bar while the heuristic breakdown tray (System/Tools/Rules/Skills/MCP/Subagents/Summarized/Conversation) is labelled estimate; no cost figure appears (grep: no cost field rendered without a backend field).
