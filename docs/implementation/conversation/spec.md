# Conversation — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.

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
| `src/code-mode/conversation/SubmitPlanner.ts` | Pure four-outcome submit decision + IME/repeat guards + draft echo/restore |
| `src/code-mode/conversation/PendingTray.tsx` | Queued/steering preview labelled by delivery bucket, with edit-back |
| `src/code-mode/conversation/DecisionCard.tsx` | Approval card anchored at its call site; keyboard select/submit/skip; named grant scope |
| `src/code-mode/conversation/MentionPicker.tsx` | Anchored inline `@` picker bound to the caret token |
| `src/code-mode/conversation/MentionToken.ts` | Atomic token ranges for mentions/paste placeholders (pure) |
| `src/code-mode/conversation/PasteIntake.ts` | Paste classification; delegates file bytes to multimodal `ClipboardIntake` |
| `src/code-mode/conversation/MessageActions.tsx` | Copy actions; turn-initial edit-and-resend entry |
| `src/code-mode/conversation/ModeModelControls.tsx` | Composer-adjacent mode/model/permission controls with lock reasons (data from session seam) |
| `src/code-mode/conversation/ConversationScroll.ts` | Reader-attributed follow, single threshold, semantic anchors (pure) |
| `src/code-mode/conversation/conversation.css` | Timeline, composer, picker, card styles |

Conditional (not in firm manifest): `ReasoningRow.tsx` (C-30), `SlashMenu.tsx` (C-31).

## Complete traced task checklist

36 tasks: 29 to-implement, 6 deferred, 1 blocked.

| ID | Task | Status | Source |
|---|---|---|---|
| C-01 | Grouped timeline: turn → steps (assistant text + following tool results); raw calls collapsed by default | to-implement | U5 §Anatomy/§Transferable; U2 §Anatomy |
| C-02 | Live tail kept separate from committed history; settled step replaces the tail atomically, committed entries never mutate | to-implement | U5 §Anatomy-4; U3 §Anatomy-prose |
| C-03 | ToolRow anatomy: state glyph + sr-only state text, verb+object first-line summary (workspace-relative), chevron only when content exists | to-implement | U2 §Anatomy-1-3 |
| C-04 | Tool-shaped expanded bodies (command terminal body with stderr distinct, read line-numbered, edit intended→applied swap); unknown tools generic fallback, never throws | to-implement | U2 §Transferable-5; M06 §End-to-end-5 |
| C-05 | Head+tail truncation with explicit omission count and expand hint in the ellipsis line; counts display rows, full text reachable once expanded | to-implement | U2 §Transferable-1 |
| C-06 | Consecutive read/list/search calls fold into one "Exploring" parent row; a failing call breaks the group and stays visible | to-implement | U2 §Transferable-2 |
| C-07 | Summary-as-file-link: single-path rows render the collapsed summary as the open-file button (stopPropagation, keyboard-operable) | to-implement | U2 §Transferable-4 |
| C-08 | Pending/running/success/error/denied/cancelled/unknown states textually distinct (never colour-only); duration shown for failed/interrupted too, dimmed | to-implement | U2 §States/§Transferable-8 |
| C-09 | Four-outcome submit plane in `SubmitPlanner`: idle=send, busy default=queue, accelerated=steer at next boundary, interrupt+send a distinct gesture — never "busy, please wait" | to-implement | U1 §Anatomy-5/§Flows-2-4; U5 §Anatomy-verbs |
| C-10 | Seat swap by draft content: empty draft ⇒ Stop, actionable text ⇒ Queue (Stop still reachable); hint rendered from the same state that handles the key | to-implement | U1 §Transferable-1; M15 §Transferable-three-bucket |
| C-11 | IME-composition and held-key-repeat guards on every submit/queue/steer path (composition-closing Enter never submits) | to-implement | U1 §States-IME/repeat; `src/host/MenuBar.tsx:64` |
| C-12 | Honest queue lifecycle on the session seam's slot: delivery label truthful to run state, edit-back pops text to draft with focus/caret, second busy-submit has explicit replace-or-append affordance (never silently disabled) | to-implement | U1 §Transferable-2; U5 §Transferable-3/7 |
| C-13 | Ordered multi-item queue admission — only when the session record gains a stable-id list; no list UI faked over one slot | deferred | U1 §Transferable-2 |
| C-14 | Decision anchored inside the step whose call it answers (fallback: bottom, labelled recovered); the tool row keeps its shield state as the record | to-implement | U5 §Transferable-2 |
| C-15 | DecisionCard: grant scope named in words, keys 1–4+Enter select/submit, Esc skips (declared, no fall-through to interrupt), decline reason keyed to the actual decline choice, disabled-while-submitting with re-enable on failure; timeline stays expandable while pending | to-implement | U2 §Transferable-7; M15 §Transferable-keyboard-approvals |
| C-16 | `@` picker anchored inline: bound to caret token, filters as typed, arrows navigate picker not history, Tab/Enter insert at caret + one separator, Esc dismisses only that token occurrence, focus returns to caret | to-implement | U1 §Flows-6/§Transferable-3; X06 §Flows-3 |
| C-17 | Atomic mention/paste tokens: ranges survive edit/undo/recall; submit expands or strips explicitly with ranges aligned | to-implement | U1 §Anatomy-2 |
| C-18 | Paste text: atomic insert; large-paste placeholder only shipped together with expansion-on-submit and a no-leak rule (literal placeholder text never reaches the model) | to-implement | U1 §Flows-8/§States-large-paste |
| C-19 | Paste files/images while busy: delegate bytes to multimodal intake and **refuse with a spoken message** ("Wait for the current response…") — never a silent drop; text paste while busy still buffers | to-implement | X06 §States-busy-block/§Transferable-6; U1 §Transferable-7 |
| C-20 | ↑/↓ history recall over **this task's** submitted prompts only, cursor-to-end, editing a recall never corrupts the stored entry, picker-open precedence respected | to-implement | U1 §Transferable-5 |
| C-21 | Cross-session prompt history — separate later decision, never silently mixed into per-task recall | deferred | U1 §Transferable-5 |
| C-22 | Freeze partial output on stop: persist non-empty streaming text as a final assistant turn with an "Interrupted" caption before tool-pairing settles | to-implement | U5 §Transferable-1/§States-stop |
| C-23 | Stop preserves the parked queue for Continue, stated in the activity line at the gesture moment | to-implement | U5 §Transferable-7 |
| C-24 | Reader-attributed scrolling: programmatic writes recorded, only reader deviations unfollow; one documented threshold; jump-to-latest chip when unfollowed while streaming; anchors survive prepends | to-implement | U3 §Flows-1/§Transferable-1; U5 §Transferable-6 |
| C-25 | Streaming prose discipline at this surface: committed blocks immutable, selection survives re-render, prose kept out of live regions (activity label only) | to-implement | U3 §Transferable-5/8 |
| C-26 | Shared-renderer improvements (tail-block freeze, math defer-to-settle) inside `chat-ui` — website-first change + re-copy required | blocked | U3 §Boundary/§Transferable-5 |
| C-27 | Copy actions: assistant copies raw markdown, user plain text, failures announced inline; code copy targets the expanded body | to-implement | U3 §Transferable-2; U2 §Interactions-copy |
| C-28 | Edit-and-resend for turn-initial user prompts only, idle only, labelled conversation-only rewind (files untouched, never implies code restored), confirm before truncating; steered/mid-turn prompts disabled with reason | to-implement | U5 §Transferable-4/5; U3 §Flows-4 |
| C-29 | Prompt TOC (step titles, scroll-only jump) decoupled from any revert gesture | to-implement | U5 §Transferable-6 |
| C-30 | Reasoning disclosure row (summary first/latest line, plain-text expand, sr running) + visibility control separate from effort — only when the backend emits a reasoning field | deferred | U3 §Transferable-3 |
| C-31 | Slash menu only for actually-registered commands (atomic token + argument phase, per-item descriptions); no dead entries | deferred | U1 §Transferable-6 |
| C-32 | Voice dictation / external editor — permission-heavy, never a paid service; port an affordance only if the shared UI already has one | deferred | U1 §Transferable-10 |
| C-33 | Narrow composer: action row wraps and context bar truncates before the buffer shrinks; picker height capped with internal scroll | to-implement | U1 §Transferable-9 |
| C-34 | Admitted steers render a "Steering" chip; pending rows keep queued-vs-steering provenance until admission | to-implement | U5 §Transferable-4 |
| C-35 | Mode/model/permission controls lock while busy, approval-pending, or folder-not-ready, exposing the reason; selection frozen per run by the session seam — UI never rewrites a running turn | to-implement | U10 §Transferable-mode-lock |
| C-36 | Mermaid rendering — completed fences only, bounded, fallback notice + highlighted source; arrives only via the website-first renderer | deferred | U3 §Transferable-6 |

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
