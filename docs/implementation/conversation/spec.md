# conversation — implementation spec (folder 5: timeline, composer, approvals)

Status: **spec complete (rewrite/expand); implementation not started.** Written 2026-12-06.
No prior `conversation/spec.md` existed in the tree at inspection time; this file
is the complete spec, expanding the folder’s surface from the cited maps only.
Folder order per `docs/implementation/README.md`: … state+session (3) → shell (4) →
**conversation (5)** → files/review/search/tasks/verification (6) → …

> **Greenfield mandate (binding).** This folder is designed new from the
> principles and acceptance criteria below, traced to the researched maps.
> The current `src/code-next/features/conversation/` components and the old
> `src/code/**` tree are **existing tree (to be replaced folder-by-folder,
> NOT copied)**. The previous frontend rewrite’s port-by-copying-old-behavior
> is the named anti-pattern to avoid (implementation README, “Why this
> exists”). No task below is justified by “match current file X”. The only
> legitimate reads of existing code are **frozen contracts**: Tauri command
> names/shapes, IndexedDB keys, journal format, `Turn`/`ToolCall` wire shapes
> at the bridge boundary (`docs/code-rewrite-p0.md`).

Status vocabulary: `done — preserve` = frozen contract already satisfied,
must survive the rebuild (not folder completion); `to-implement` = greenfield
build (including behaviors that exist only as copy-ports today); `deferred` =
out of phase with reason + trigger; `blocked` = named external dependency.
Nothing here is live-verified by a build.

## Purpose

Own the center region: the conversation timeline (grouped steps, tool rows,
streaming tail), the composer (draft, submit/queue/steer/stop seats, `@`
mention picker, mode/execution/model controls), queued-follow-up preview,
approval cards (live + recovered), and the scroll/follow rules that keep the
reader in charge of the viewport. Consumes session events and the bridge;
owns no persistence, transport, or run-loop logic (session folder, order 3).

Principles in one line each (full versions below): work is grouped into named
steps, not raw tool calls; queue/steer/interrupt are distinct outcomes of one
submit plane; approvals are anchored, keyboard-first, and never block
inspection; the reader owns scroll during streaming.

## Source maps (exact paths; read in full before writing code here)

Read at large: the four set indexes (`docs/reference-agent-map/README.md`,
`docs/second-agent-map/README.md`, `docs/engineering-deep-map/README.md`,
`docs/multimodal-masscode-map/README.md`), `docs/delegation-playbook.md`,
`docs/code-rewrite-p0.md`, `docs/code-agent-redesign.md` (§§3–6: grouped
steps, artifacts over tool noise, steer-while-running, keyboard-first),
`docs/implementation/README.md`, `docs/file-size-guidelines/map.md`.

Read in full:

- `docs/second-agent-map/u1-composer-input/map.md` — submit plane anatomy
  (send/queue/steer/interrupt+send), popup/focus arbitration, paste/IME/
  repeat rules, history recall, transferable list 1–10.
- `docs/second-agent-map/u2-toolcall-rendering/map.md` — row anatomy, six+
  render states, truncation/grouping/disclosure rules, approval-card rules,
  transferable list 1–9.
- `docs/second-agent-map/u3-text-rendering/map.md` — committed-blocks vs live
  tail, reader-attributed scroll follow, reasoning ≠ effort, copy rules,
  states/edge cases, transferable lists (Code-local vs website-first split).
- `docs/second-agent-map/u5-conversation-steering/map.md` — turn/step/item/
  live-tail anatomy, queue vs steer vs interrupt-and-send, stop semantics,
  edit-and-resend restrictions, transferable list 1–8.
- `docs/second-agent-map/u10-model-profile-switching/map.md` — four axes
  (mode / approval / model+effort / profile), lifetime must be shown, frozen
  per run, capability signalling gap, “do not import” list.
- `docs/multimodal-masscode-map/06-file-attach-ux/map.md` — attach entry
  points for Code (reference/excerpt model), paste-while-busy silent-drop
  defect, states catalog, transferable patterns 5–6, 9–11.
- `docs/multimodal-masscode-map/05-agent-output-files-media/map.md` — typed
  media/output blocks, collapsed-row vs expanded-card projections, spill
  with locator (shared with review/files specs).
- `docs/reference-agent-map/06-diff-review-undo/map.md` — intended vs applied
  diff at call/result time (rendering half; journal half in `review/spec.md`).

## Current code verified — existing tree (to be replaced folder-by-folder, NOT copied)

Measured 2026-12-06. Inventory only — presence here is **not** completion:

| Path | Lines | Existing-tree contents the rebuild must not transcribe |
|---|---|---|
| `features/conversation/ComposerNext.tsx` | 414 | Textarea composer: Enter send/queue, IME + repeat guards, busy Queue+Stop seats, single-slot queued preview with Edit/Remove, blocker reasons. Over the 400-line review budget; logic split below already started in-tree. |
| `features/conversation/useComposerStateNext.ts` | 156 | Draft/submit gating, blocker precedence, hints, focus-after-submit. |
| `features/conversation/ComposerControlsNext.tsx` | 210 | Mode (Ask/Plan/Build) + execution-permission selects with lock titles. Execution select renders outside Build too; no lifetime text. |
| `features/conversation/composerTypes.ts` | 125 | Public props. `findPaths` defaults to bridge `code_find_paths`; `null` disables `@`. |
| `features/conversation/useMentionPickerNext.ts` | 270 | Anchored inline `@` picker: caret-token bound, 180ms debounce, Esc dismisses that token, insert-at-caret + caret restore. |
| `features/conversation/MentionPickerNext.tsx` + `mentionToken.ts` | 124 + 38 | Non-focusable listbox driven by `aria-activedescendant`; word-start token detection. |
| `features/conversation/Timeline.tsx` | 128 | 48px follow latch from scroll geometry only (no reader attribution, no observed-top ledger); Jump-to-latest button; `resetKey` support exists but the composition root does not pass it. |
| `features/conversation/StepRow.tsx` | 190 | Grouped step/tool rows (`<details>`), Open-file only in expanded body, full untruncated `<pre>` output, duration text only on success. |
| `features/conversation/steps.ts` + `stepsTypes.ts` + `describers.ts` | 273 + 131 + 139 | Pure `groupTurns`: assistant turn absorbs following tool results by `toolId`; orphans preserved as tool-groups; status derivation. No consecutive-read (“Exploring”) grouping. |
| `features/conversation/ApprovalCardNext.tsx` | 266 | Number-key options, reason flow keyed by choice, deliberate no-Esc. Mounted in the existing root with `disabled={false}` always — submitting state is never wired; rendered after all steps, not at its call site. |
| `styles/features/composer.css` / `timeline.css` / `approval.css` | 419 / 282 / 229 | Per-feature sheets exist; composer sheet is over the 400 budget. |

Verified gaps across the tree (traced below): no history recall; no
clipboard-image or drag-drop handling (textarea default only — pasted images
vanish silently); no rendered context-path tray (attached paths exist in
session state but are invisible in the UI); streaming partial text is
discarded on stop (`runModelLoop` finally clears it, nothing persisted);
streaming tail renders as a whole-text `aria-live` `<pre>` in the root;
no steer marker, no Edit-and-resend, no prompt TOC, no message copy actions;
no reader-attributed scroll. In the session folder (consumed, not owned):
queue admission at the next round exists (`runModelLoop.appendFollowUp`),
`attachFile` hard-caps at 4 in three places, mode/model are captured per run.

## Principles

1. **Greenfield from principles** (see mandate above). Frozen wire shapes at
   the bridge (`Turn`, `ToolCall`, `ApprovalRequest`) are contracts; internal
   step types are designed here.
2. **Four outcomes, one submit plane.** Idle→send, busy→queue (after turn),
   busy→steer (next step boundary), and interrupt+send are distinct; the UI
   never collapses them into “busy, please wait” (u1 anatomy; u5 anatomy).
   Our admitted set today: send / queue-as-steer-at-next-step / stop-with-park.
3. **Steps, not calls.** An assistant turn plus its paired tool results is one
   step; consecutive reads fold into one “Exploring” step; every started call
   ends paired with a real or synthetic result — the transcript never dangles
   (u5 anatomy; u2 grouping; set1-06 exactness).
4. **Reader owns scroll.** Only reader input changes follow ownership;
   programmatic scrolling is recorded, never mistaken for the reader; the
   reader’s own submission force-scrolls (u3 scroll flow).
5. **Approval ≠ stop, inspection never locks.** The card anchors at its call
   site, is keyboard-first with named scope, single-shot while submitting,
   and earlier tool rows stay expandable while it is pending (u2#7; u5#2).
6. **Effort ≠ visibility; mode ≠ approval ≠ model ≠ profile.** Four separate
   axes, each control states its lifetime, switches apply from the next
   turn/tool call and never rewrite a running turn (u10).
7. **Attach is reference, not upload.** Code attachments are validated
   project paths excerpted at send (u1 token layer; set4-06 Code model);
   refusals speak — nothing pasted, dropped, or picked is ever silently lost.

## Complete task checklist

### Submit plane, queue, steering

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| CO-01 | Idle submit: snapshot draft, expand/strip tokens per contract, clear, record, keep focus in composer | u1 flow 1 | to-implement | Rebuild; controlled/uncontrolled draft contract as specified in manifest props. |
| CO-02 | Busy submit = queue: typing stays enabled, Enter queues, editor clears for the next follow-up, preview labels *when* it fires | u1 flows 2–3; u5 | to-implement | Single-slot queue (CO-09). Label derived from run state, never hard-coded. |
| CO-03 | Steer admission at the next step boundary: in-flight tool finishes, queued text joins the next request, slot clears atomically; if the window closed, degrade to queue **labelled** | u5 flows; u1#2–3 | to-implement | Session owns admission (`appendFollowUp` seam); conversation owns the label + the pure admission helper’s UI contract. Validation (prompt byte bound) lives in one place. |
| CO-04 | Interrupt+send as a distinct flow (Esc stops, pending steer sends now) | u1 flow 4; u5 | deferred | Park-on-stop is the chosen policy (CO-10), the opposite of Claude/Codex Esc-sends-queue. Revisit only with a product decision; never share the key with popup-dismiss. |
| CO-05 | Submit seat swap by draft content: empty busy draft ⇒ Stop primary; actionable text ⇒ Queue primary (Stop still reachable) | u1#1; set1-15 | to-implement | Existing tree renders Queue and Stop side-by-side when text exists. Primary seat must swap; hint rendered from the same state. |
| CO-06 | IME guards (`isComposing`, keyCode 229, post-composition window) and held-Enter repeat consumption on every submit/picker key | u1 states; u3 | to-implement | Rebuild the guards; a composition-closing Enter never submits or adjudicates. |
| CO-07 | Visible blocker reasons with declared precedence (disabled > cannot-send > approval pending > queue occupied), wired to `aria-describedby` | u1 states; u5 | to-implement | Rebuild derivation; empty draft disables silently (no reason spam). |
| CO-08 | Queued preview: Edit pops text back into the draft with caret restored; Remove discards; a second busy-Enter **replaces** the queued text (confirmation-free, atomic) instead of being silently disabled | u5#3; u1#2 | to-implement | Existing tree blocks the second submit outright. Replace semantics need the session slot contract (CO-03). |
| CO-09 | Multi-item queue (ordered list, reorder, per-row steer/delete) | u1#2; u5 | deferred | Requires an ordered list with stable ids in the task record (session folder). Do not fake a list over one slot. |
| CO-10 | Stop policy = park: stopping preserves the queued prompt; the moment of stopping surfaces “sent when you continue”, not just the card label | u5#7 | to-implement | Session `stop()` already preserves; conversation must state the policy at the gesture (`activity` line). |
| CO-11 | History recall ↑/↓ over **this task’s** submitted prompts (cursor-to-end, edit-does-not-corrupt, popup-first: picker open ⇒ arrows navigate picker) | u1#5 | to-implement | Cross-session history is a separate later decision; scopes must never silently mix. |
| CO-12 | Slash-command menu | u1#6 | deferred | Only for real registered commands (none exist yet). A menu without per-item descriptions is a discoverability failure (Zed evidence). |
| CO-13 | Ctrl+R history search (Esc/Ctrl+C restores pre-search draft exactly) | u1 flows 9–10 | deferred | Lands with/after CO-11 if history recall proves insufficient on real use. |

### Paste, drag-drop, attach (`@` + tray)

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| CO-14 | Text paste inserts normally while idle or busy; burst pastes never trigger submit/shortcuts | u1 flow 8; set4-06 | to-implement | Native textarea path + explicit burst guard where the platform needs it. |
| CO-15 | Large-paste placeholder (`[Pasted Content N chars]`) with expansion on submit/inspection and a no-leak rule (literal placeholder never reaches the model) | u1#7; set4-06 | deferred | Only ship with expansion + panic-free recall. Until then large text stays inline. |
| CO-16 | **Paste-while-busy fix:** clipboard *image/file* paste while busy (or anytime) produces a spoken capability refusal — never a silent drop. While busy, text pasting queues normally (CO-02) | set4-06 patterns 5–6, states catalog (“worst state”) | to-implement | Existing tree has no paste handler: pasted images vanish into the textarea default. Refusal must name the remedy and, for capability, offer focus to the model selector. |
| CO-17 | Clipboard image attach only with a modality decision (capability flags from the catalog); otherwise the CO-16 refusal. Never fake image chips from text | set4-06#5c; set4-05#1 | blocked | Needs backend modality fields (`vision`/`maxImages`) per set4-07 and a typed media ref in the session record (set4-05#1). Session/bridge-owned. |
| CO-18 | Drag-drop of project files onto the composer → same validation as `@` (root check, dedupe, cap) with spoken errors; folder drops refused or mapped explicitly, never silent | set4-06 flows 1, 5b | to-implement | No drop target exists today. Host validation stays `code_read_document`-class via bridge. |
| CO-19 | `@` picker anchored inline at the caret token: filter bound to the token, ↑/↓ + Enter/Tab pick, Esc dismisses only that token occurrence, insert at caret, focus/caret restored, IME suspends entirely | u1#3, flow 6; set4-06#5a | to-implement | Modal-finder behavior is the anti-pattern. Existing tree already inline — rebuild to this spec, do not transcribe it. |
| CO-20 | Picker exclusions + **one** `MAX_CONTEXT_FILES` constant (4) shared by picker, session, and tray; cap reached ⇒ spoken “4 of 4 included”, not a silently disabled button | set4-06#5d | to-implement | Today the cap is hard-coded in three places (session attach, storage validation, UI). Constant lives in bridge/session contract; conversation surfaces the reason. |
| CO-21 | Context tray: attached paths render as removable chips (× wired to session remove), append order, click opens file; tray is keyboard-reachable | set4-06 tray anatomy; u1 attachment rail | to-implement | Biggest visible gap: paths currently attach invisibly. New `ContextTray.tsx` (manifest). |
| CO-22 | Attach-while-busy policy stated in UI: attaching during a run takes effect on the next send (context is captured per run) | u1#3 | to-implement | Decision recorded here; session captures `contextPaths` at send. The alternative (forbid) must remove the affordance, not silently no-op. |
| CO-23 | Voice/dictation and external-editor escape hatches | u1#10 | deferred | Permission-heavy, no product need proven. If chat-ui dictation exists, port the affordance website-first, never a paid dependency. |

### Mode / approval-mode / model switching (u10 four axes)

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| CO-24 | Collaboration-mode select (Ask/Plan/Build) composer-adjacent, locked while busy/approval-pending/no folder, with locked reason in its title/description | u10 | to-implement | Frozen per run (captured at send); switching is next-turn only. Session owns the freeze; conversation owns the control. |
| CO-25 | Execution-permission select (stage-edits × run-checks) with per-option consequence descriptions, locked while busy; rendered in Build (in Ask/Plan it cannot take effect, so it is omitted there) | u10 | to-implement | Two booleans behind four labels; “always” grants widen only via approval outcomes (session). YOLO-equivalent stays honestly scoped to isolated commands. |
| CO-26 | Every switcher states its lifetime in its description (“this task”, “until reset on open”, reset-on-scope-change) — discoverable without reading the README | u10 (a) | to-implement | Resets (scope change, task open, approval recovery) are session-owned; the words live here. |
| CO-27 | Model select signals capability: options labelled with catalog facts already fetched (input budget, tool support), unavailable shown disabled **with reason**, not bare ids + tooltip | u10 gap (main) | to-implement | Needs catalog facts through the bridge/session `CodingModel` (additive). No new backend field invented here. |
| CO-28 | Reasoning-effort control | u10 | blocked | Backend exposes no effort field. When it does: per-model persisted default, expensive levels behind a warning step, never silent clamping. Effort ≠ visibility (CO-49). |
| CO-29 | Per-mode default models / plan-mode model routing / keyword-triggered modes | u10 “do not import” | deferred | Explicitly rejected for this client until the catalog carries effort and a backend Plan exists. |
| CO-30 | Mid-task switch semantics surfaced honestly: controls lock mid-run with reason; queued follow-ups keep the mode/model captured when queued; history/staged edits carry over | u10 flow | to-implement | Capture is session-owned (`RunKey`/`beginRun` freeze); conversation must not imply retroactive effect. |

### Timeline, steps, tool rows

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| CO-31 | Pure grouping `Turn[] → Step[]`: assistant turn absorbs following tool results by `toolId`; unmatched/orphan results preserved in order as tool-group steps; inputs never mutated | u5 anatomy; set1-06 | to-implement | Rebuild as pure functions with frozen `Turn` mirror types at the boundary. |
| CO-32 | “Exploring” grouping: consecutive read/list/search calls fold into one parent row (`Explored · N files`), failures break out and stay visible | u2#2 | to-implement | Grouping is presentation-only over CO-31 steps; `TracePane` (verification) reuses the same derivation. |
| CO-33 | Head+tail truncation counted in **display rows**: inline cap with explicit `… +N lines`, Show-all reachable, full text never destroyed | u2#1; set4-05 spill | to-implement | Long command output must not flood the trace. Omission is counted, ideally addressed (see review spill row). |
| CO-34 | Semantic disclosure labels (`+ Details` / `+ N output lines · Show less`); expand-on-row-click for mouse; rows with no body/output/card show no chevron | u2#3 | to-implement | Native `<details>` keyboard behavior preserved. |
| CO-35 | Collapsed summary is the file link when a single path exists (stops propagation so it does not toggle expansion); Open-file costs no expand | u2#4 | to-implement | Highest-frequency action; currently expand-only in the existing tree. |
| CO-36 | Tool-shaped expanded bodies: commands split stdout/stderr (stderr styled as error), reads link into the viewer, unknown tools fall back to generic input/output; arguments summarized collapsed, pretty JSON only expanded | u2#5 | to-implement | Never supplement a specialized card with raw duplicate text. |
| CO-37 | Intended-vs-applied diff presentation: pending edit shows intended diff, success swaps to applied (persisted) diff; malformed meta degrades to generic card, never throws | u2#5; set1-06; set4-05 | to-implement | Diff computation is the pure layer owned with review (`review/spec.md` RV-01); conversation renders the card slot. Journal `before/after` is the source of truth — no second diff store. |
| CO-38 | State honesty in text, not colour only: succeeded/failed/denied/skipped/interrupted/unknown distinct; error’s first line **replaces** the collapsed summary; duration shown for failed/interrupted too (dimmed); sr-only state text; orphan/unknown outcomes render as their own rows, never attached to an unrelated call | u2#8; u5 | to-implement | Exit codes are data, not verdicts (search exit 1 ≠ failure styling). |
| CO-39 | Live output for the running call (stdout/stderr streams) under the same caps as CO-33; running state has a non-motion fallback | u2 states; u3 | to-implement | Consumes session `liveTool`; conversation renders, session owns capture. |
| CO-40 | Prose/tool separation invariant: user text plain, assistant text via the shared renderer, tool output never concatenated into the prose document across a tool boundary | u3 (Zed interleaving bug); u3#4 | to-implement | One `messageId` = one markdown document. Renderer itself is website-first (CO-48). |

### Streaming, scroll, text rendering

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| CO-41 | Reader-attributed follow: track last programmatic `scrollTop` synchronously; only deviations >0.5px from it are reader moves and latch follow off | u3#1 | to-implement | Existing latch recomputes from geometry on every scroll event, including programmatic ones — any future anchor restore would fight it. |
| CO-42 | One documented follow threshold for the Code surface (48px), exported as a single constant; boundary-tested | u3#1 | to-implement | Main chat uses 120px, DeepSeek 24px — per-surface constants are fine if named and tested, not accidental. |
| CO-43 | Jump-to-latest chip when unfollowed during streaming; the reader’s own submission/steer force-scrolls (“own words must be visible”); Jump is instant, not smooth (smooth scroll events must not re-latch follow off) | u3#1; u5#6 | to-implement | Rebuild to spec; `prefers-reduced-motion` respected for any animated path. |
| CO-44 | Task switch resumes following at the latest message (`resetKey` actually wired by the root) | u3; u5 | to-implement | Root currently does not pass `resetKey`. |
| CO-45 | Semantic scroll anchors surviving prepends/history paging | u3; set1-15 | deferred | No paging surface exists yet. Revisit with history paging; CO-41’s ledger is the prerequisite. |
| CO-46 | **Freeze partial output on stop:** non-empty streaming text persists as a final assistant turn with an Interrupted marker *before* tool pairing settles; the row renders an “Interrupted” caption | u5#1; u3 states | to-implement | Today `finally` clears `streamingText` and the text the user was reading is erased. Persistence is session-owned; rendering/caption here. |
| CO-47 | Streaming prose is never an `aria-live` firehose: only the activity label is `role=status`; the streaming article keeps its accessible name | u3#8 | to-implement | Existing root streams the whole tail through `aria-live="polite"`. |
| CO-48 | Selection-survival test: streaming re-render must not destroy a user text selection or the image of the reader’s place | u3#5 | to-implement | Code-local test against step keying/stability. Renderer-internal freezing is CO-49. |
| CO-49 | Trailing-block freeze + deferred math typesetting in the shared markdown renderer | u3#5 | blocked | Website-first: `MarkdownContent` changes land in `../website/packages/chat-ui` then re-copy. This folder must not fork the renderer. |
| CO-50 | Reasoning display as its own collapsed disclosure (summary = first/latest line, expand = plain text, hidden-but-searchable when grouped) — **only** when the transcript gains a reasoning field | u3#3; u10 | blocked | `Turn` has no reasoning role today (backend-gated). Never append raw thinking to assistant content; visibility toggle stays separate from effort (CO-28). |
| CO-51 | Message actions, Code-local: Copy (assistant = raw source, user = plain) with the shared failure text; no promotion of chat-ui components without website-first export | u3#2 | to-implement | Copy targets the expanded body/full text, never the collapsed row alone. |
| CO-52 | Edit-and-resend for **turn-initial** user prompts only (idle, no recovered approval): text returns to draft, conversation-only rewind labelled as such (files untouched — journal flow unchanged), confirm before truncating; steered turns excluded | u5#5; u1 | to-implement | Depends on the steer marker (CO-54) to exclude steers. Truncation mechanics are session-owned (`editTask` seam). |
| CO-53 | Regenerate-last-answer button; fork semantics | u5#8 | deferred | CO-52 is the honest equivalent until fork exists. No fake regenerate. |
| CO-54 | Prompt TOC: user-prompt titles (derived summary) jump scroll-only to `code-step-{index}`; jump never coupled to revert | u5#6 | to-implement | Step ids are produced by CO-31 grouping. |
| CO-55 | Steer marker: admitted follow-ups render a “Steering” chip distinguishing them from plain user turns | u5#4 | to-implement | Additive optional marker on the turn at the bridge boundary (session-owned persistence, additive only — frozen shapes grow, never break). Prerequisite for CO-52 exclusions. |
| CO-56 | Empty/stopped/error finishes render explicit lines (“didn’t finish”, stopped marker), never an empty article; calls-only assistant turns still show their tools | u3 states | to-implement | Suppression of empty error attempts is session-owned; rendering honesty here. |
| CO-57 | Mermaid rendering | u3#6 | deferred | Does not exist locally. If ever introduced: completed fences only, bounded, theme-aware, notice + highlighted source on failure — website-first, behind a preference. |

### Approvals

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| CO-58 | Card shows prompt, detail, and command/tool name; option labels name the **scope** being granted (once / always-for-this-kind), never a bare vague “Always” | u2#7 | to-implement | Scope text comes from the bridge `ApprovalRequest` options; if the backend cannot name scope, the card says what it can verify and no more. |
| CO-59 | Keyboard-first: 1–4 select, focused first option makes Enter/Space adjudicate, hint line rendered from the same binding table; digits inside the reason field are text, not shortcuts; IME never adjudicates | u2#7; u1#9 | to-implement | Rebuild to spec. Number keys beyond the option count do nothing. |
| CO-60 | Reason flow keyed to the actual `no` choice (never a hard-coded index): choose No → reason textarea focused → Ctrl+Enter or Confirm decides with reason → Cancel returns focus to the No option | u2#7 | to-implement | `create_directory`-style 3-option sets map choices per index from the request, not by assumption. |
| CO-61 | Single-shot while submitting: controls disable on decide, **re-enable on failure** (wire the session busy state — the existing root passes `disabled={false}`) | u2#7 (DeepSeek panel) | to-implement | Double-decide must be impossible; failure must be recoverable without remount. |
| CO-62 | Anchored at its call site: the card renders inside the step whose call it answers (fallback: bottom only for recovered approvals); the row keeps its approval/shield state as the timeline record after decision | u5#2 | to-implement | Today it renders after all steps. Never modal-lock the trace: earlier rows stay expandable while pending (CO-63). |
| CO-63 | Pending approval never blocks inspection: scroll, expand, and file-open keep working behind/above the card | u2#7 (Codex defect class) | to-implement | Acceptance-tested in the checklist below. |
| CO-64 | Esc never answers an approval from inside the card; Esc meaning comes from the shell ladder (shell SH-18) | u5 states; u1 flow 10 | to-implement | Card handles no Esc by design; shell declares what Esc does instead (skip surface only). |
| CO-65 | Recovered-approval state (post-restart): “exact action was not executed” named, Approve-once / Discard both explicit, discard settles the dangling call with a synthetic skipped result | u5 states; set1-07 | to-implement | Session owns recovery detection; conversation owns the distinct recovered presentation (no auto-focus steal). |

Checklist totals: **65 tasks — 0 done–preserve, 51 to-implement, 10 deferred
(CO-04, CO-09, CO-12, CO-13, CO-15, CO-23, CO-29, CO-45, CO-53, CO-57),
4 blocked (CO-17, CO-28, CO-49, CO-50).** The `Turn` wire shape is a
bridge/session contract traced there, so this folder claims no
done–preserve items.

## File manifest and budgets

Budgets (`docs/file-size-guidelines/map.md`): component ≤250 target / >400
must-review; pure logic ≤300 / >500; hook ≤300, body ≤200; per-feature CSS ≤400.

| File | Responsibility | Current | Budget | Disposition |
|---|---|---|---|---|
| `features/conversation/ComposerNext.tsx` | Composer composition only (textarea, slots, seats) | 414 ✗ | ≤250 | Replace; stays ≤250 by construction below |
| `features/conversation/composerTypes.ts` | Public props contract | 125 | ≤400 (types) | Replace |
| `features/conversation/useComposerStateNext.ts` | Draft, gating, blockers, hints (CO-01/02/05/06/07/11) | 156 | ≤300 | Replace |
| `features/conversation/ComposerControlsNext.tsx` | Mode/execution selects (CO-24/25/26) | 210 | ≤250 | Replace |
| `features/conversation/useMentionPickerNext.ts` | `@` token/search/keyboard state (CO-19/20) | 270 | ≤300 | Replace |
| `features/conversation/MentionPickerNext.tsx` | Listbox presentation | 124 | ≤250 | Replace |
| `features/conversation/mentionToken.ts` | Pure caret-token finder | 38 | ≤300 | Replace |
| `features/conversation/ContextTray.tsx` | **New.** Attached-path chips (CO-21) | — | ≤250 | New |
| `features/conversation/Timeline.tsx` | Scroll owner: follow ledger, jump, reset (CO-41–44) | 128 | ≤250 | Replace |
| `features/conversation/stepsTypes.ts` | Step/turn mirror types | 131 | ≤400 | Replace |
| `features/conversation/steps.ts` | Pure grouping (CO-31) | 273 | ≤300 | Replace |
| `features/conversation/describers.ts` | Labels/kinds/status/durations (CO-36/38) | 139 | ≤300 | Replace |
| `features/conversation/StepRow.tsx` | Step + tool-row rendering (CO-32–39, 56) | 190 | ≤250 | Replace; Exploring group row may split to `ExploringGroup.tsx` (≤250) if it grows |
| `features/conversation/ApprovalCardNext.tsx` | Approval card incl. recovered variant slot (CO-58–65) | 266 | ≤250 target | Replace; split reason-flow subcomponent if needed to stay ≤400 |
| `styles/features/composer.css` | Composer + picker + tray styles | 419 ✗ | ≤400 | Replace; split picker/tray rules if needed |
| `styles/features/timeline.css` | Timeline + jump chip | 282 | ≤400 | Replace |
| `styles/features/approval.css` | Approval card | 229 | ≤400 | Replace |

Model select: designed as part of `ComposerControlsNext`’s sibling surface in
the rebuild (CO-27) — the existing root’s inline header `<select>` is not
carried over. Its catalog facts arrive via session/bridge (additive).

## Boundaries

- **Frozen contracts:** bridge `Turn{role, content, calls?, toolId?, failed?,
  trace?}`, `ToolCall{id, name, arguments}`, `ApprovalRequest` shapes —
  additive optional fields only (CO-55 marker); command names
  (`code_find_paths`, `code_prepare_tool`, `code_execute_tool`, `code_end_run`,
  `code_begin_run`, `code_cancel_local_turn`, …); IndexedDB/journal formats
  untouched; `packages/chat-ui/**` is website-first (CO-49/51).
- **Owned here:** all rendering/state-machine behavior above; the pure
  grouping/describer/token layers.
- **Not owned (consume seams only):** run admission & freeze semantics,
  queue persistence, steer persistence, partial-freeze persistence, editTask
  truncation (session, order 3 — must land its seams first); diff computation
  (review, order 6 — conversation renders CO-37’s slot against the agreed
  pure interface; sequence accordingly, no stub); terminal/browser/trace
  panes (verification); GPUI `desktop/` untouched.
- **Forbidden:** direct Tauri `invoke` (bridge only); owning session/draft
  persistence; faking multi-item queues, fork/regenerate, reasoning, effort,
  or image attach (blocked/deferred rows above); modal-locking the timeline
  behind an approval.

## Acceptance criteria (checkable)

Submit/queue/steer:

1. Idle Enter sends and clears with focus retained; busy Enter queues, clears,
   and shows the correctly-labelled preview; the queued text joins the next
   request after the in-flight tool result (steer) — verified in a scripted
   fixture run, not by reading code.
2. Empty busy draft shows Stop as the primary seat; typing swaps the primary
   seat to Queue (CO-05) — visual check.
3. Second busy-Enter replaces the queued text; Edit restores it to the draft
   with caret at the end; Remove discards (CO-08).
4. Stop mid-run: queued prompt remains with “sent when you continue” visible;
   partial streaming text remains as an Interrupted turn (CO-46), tool calls
   paired (none dangling).
5. IME: composition-closing Enter never submits (test with a composed
   candidate); held Enter sends exactly once.

Paste/attach:

6. Pasting a screenshot while busy shows the spoken refusal (CO-16) — the
   clipboard content is not silently lost; pasting text while busy queues.
7. `@` mid-sentence: picker filters bound to the token, arrows/Enter pick,
   Esc closes only that token (retyping reopens a *new* identical token);
   pick restores caret after the inserted path. At 4 attachments the spoken
   cap reason appears (CO-20) and the tray shows 4 removable chips (CO-21).

Timeline/steps/scroll:

8. A scripted transcript with paired calls, an orphan result, a failed call,
   and a denied call renders: correct grouping, error-first-line summaries,
   durations on failures, distinct state words (CO-38); consecutive reads fold
   into Exploring with the failure visible (CO-32).
9. Long command output shows head+tail with `… +N lines`; Show-all reveals the
   rest without layout jump of surrounding steps (CO-33).
10. Scroll: reader scrolls up mid-stream → stream continues without snapping,
    Jump-to-latest appears; jump lands at bottom and follow resumes; reader’s
    own new message force-scrolls (CO-41–43). Programmatic-scroll events never
    latch follow off (ledger test).
11. Selection made in a step survives subsequent streaming chunks (CO-48 test).

Approvals:

12. Approval card appears inside its step (CO-62); keys 1–4 adjudicate, digits
    in the reason box type text, No→reason→Ctrl+Enter decides with reason,
    Cancel refocuses No (CO-59/60); double-decide impossible, failure
    re-enables (CO-61); earlier tool rows expand while pending (CO-63);
    Esc never answers it (CO-64).
13. Recovered approval after a simulated restart shows the recovered variant
    and settles correctly on Discard (CO-65) — fixture-level, no live model.

Mode/model:

14. Mode/execution/model controls lock with reasons mid-run and mid-approval
    (CO-24/25/30); unavailable model option is disabled with its reason
    (CO-27); lifetime text present on every switcher (CO-26).

Visual checks (retained screenshots, per folder-end rule):

15. Composer at wide and narrow widths (action row wraps, context truncates,
    picker capped with internal scroll); queued-preview/Eval states; approval
    card + reason flow; timeline during streaming, unfollowed-with-jump-chip,
    and after stop; empty conversation and empty-finish states. Record
    implemented vs verified separately.

## Status

Spec complete. **65 tasks: 51 to-implement (greenfield), 10 deferred,
4 blocked, 0 done–preserve.** Blocked: CO-17 (modality fields + typed media
ref), CO-28 (effort field), CO-49 (website-first renderer freeze),
CO-50 (reasoning field). Implementation starts only after session seams
(order 3) and shell stack (order 4) land.
