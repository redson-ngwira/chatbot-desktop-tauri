# Conversation timeline and steering — cross-product UI/UX map

## Sources

Prior maps read first: `00-web-research.md` (leads only), `README.md`,
`01-agent-loop/map.md` (single-flight loops, Codex mailbox phase, DeepSeek
next-step/next-turn inbox, archived OpenCode cancel) and
`15-ui-shell-interaction/map.md` (Codex `chatwidget`/`bottom_pane`, DeepSeek
queue store, OpenCode dialog ordering). Local source wins over web.

Local (static reading): Codex TUI/core in `/home/vincent/clones/references/codex/`
(`bottom_pane/pending_input_preview.rs`, `app_backtrack.rs`,
`status_indicator_widget.rs`, `keymap.rs`, `core/src/session/input_queue.rs`,
`turn_input.rs`); DeepSeek harness in `/home/vincent/clones/deepseek-harness/`
(`core/agent/src/inbox.ts`, `ui-conversation/.../input/{submission-policy,hub}.ts`,
`contract/records.ts`, `ui-chat/.../chat/*`); archived OpenCode Go TUI in
`/home/vincent/clones/references/opencode/internal/tui/` (`page/chat.go`,
`components/chat/{list,message}.go`); desktop-tauri `src/code/components/{CodeChat,ChatMessage,QueuedFollowUp,ToolActivity,ApprovalCard,Composer}.tsx`,
`taskSteering.ts`, `taskActivity.ts`, `hooks/useCodeSession.ts`.

Web (Tavily, 2026-12-06, official docs preferred): Claude Code
`code.claude.com/docs/en/{checkpointing,interactive-mode}`; Cursor
`cursor.com/docs/agent/overview` + Agents Window release notes; Windsurf
`docs.windsurf.com/plugins/cascade/cascade-overview`; Gemini CLI
`geminicli.com/docs/cli/checkpointing`, `/chat` commands, keybindings, issue
#17197; Cline `docs.cline.bot/core-workflows/{checkpoints,task-management}`,
issue #14922, one secondary SDK-build dissection (unverified); Zed
`zed.dev/docs/ai/agent-panel`, `.../all-actions`.

"DeepSeek"/"Codex" below mean the local reference harnesses, not hosted
products; archived Go OpenCode differs from the current TypeScript product.

## Anatomy

Every mature timeline separates four layers that naïve message lists conflate:

1. **Turn** — one user prompt that starts work, plus everything it causes.
   Crucially, several products let a turn contain *several* user messages
   (initial prompt + steers), so "turn" and "user message" are not synonyms.
2. **Step** — one model request inside a turn: optional reasoning/text, zero or
   more tool calls, their results, repeat. A turn ends when a step produces no
   tool calls. DeepSeek names these nodes (`turn`, `step` on
   `AssistantMessageNode`); Codex groups by turn with items in completion order.
3. **Item rows** — tool-call rows (name, arg summary, live output, elapsed,
   state), approval interruptions, plan cards, compaction markers,
   error/interrupted footers. Tool calls must always end paired with a real or
   synthetic result, even when interrupted, so the transcript never dangles.
4. **Live tail** — the currently streaming text/tool output, kept *separate*
   from committed history until the step settles (Codex committed
   `HistoryCell`s vs mutable `active_cell`; DeepSeek chunk-frozen prefix;
   desktop-tauri `streamingText` vs persisted `turns`).

Around the timeline sit three further surfaces, whose placement diverges:

- **Pending-input display**: (a) inline in the transcript, demoted until
  admitted (Claude queued messages grey); (b) a composer dock/preview (Codex
  `PendingInputPreview`, DeepSeek queue dock, Cursor tray, desktop-tauri
  `QueuedFollowUp`); or (c) invisible until admission, when a *steering node*
  is inserted mid-turn (DeepSeek `SteeringMessageNode`, same `messageId` as
  its queue row). Stable identity across admission lets a row be edited/
  deleted before, and rendered as a steering marker after.
- **Approval interruption**: bottom-pane stack top (Codex), inline card at the
  call site (desktop-tauri, Cline), or composer takeover (DeepSeek). While on
  top, steering/queue/Esc change meaning or suspend.
- **Navigation chrome**: prompt TOC/jump, checkpoint rows inside steps, and a
  follow-tail scroll latch.

Keep three admission verbs distinct in UI copy: **queue** (after the turn),
**steer** (next safe boundary inside the turn, after the in-flight tool
result, before the next request), **interrupt-and-send** (abort now, then
submit). Products differ mainly in which one a keypress performs; the same
key means different things across products.

## Per-product behavior

| Product | While busy: queue / steer / interrupt-send | Stop & partial output | Edit previous / fork | Checkpoints & jump | Approval in timeline | Scroll |
|---|---|---|---|---|---|---|
| Claude Code | Enter queues (grey, in-transcript); delivered after running tools finish, same turn; leftover queue auto-sends at turn end. Ctrl+Enter send-now (backgroundable work keeps running in background, else interrupt). Esc interrupts and sends queue immediately | Esc/Ctrl+C interrupt; work done so far kept; draft unsubmitted | Up takes queued back into composer. Rewind restores prompt into input to edit/resend | `/rewind` or double-Esc (empty prompt): restore code+conversation, conversation-only, or code-only; checkpoint per turn-starting prompt; mid-turn messages have none | Permission prompt pauses turn (details unverified) | Not verified |
| Cursor | Enter queues below active task, drag-reorder, sequential after finish. Double-Enter / "Send now" steers at next tool call; CLI: Enter steers, Enter again interrupts. Tab queues (steer section) | Stop button; release notes: "Stop now fully takes back turns" (wording unclear) | No edit-resend documented; side chats are separate threads | Checkpoint per significant change-set in timeline; click to preview files, Restore = files only, messages kept | While approval waits, new messages queue as follow-ups (release notes) | PgUp/PgDn/Home/End; End while replying resumes following |
| Windsurf Cascade | Enter queues in order, runs after task completes; delete before sent. Enter again on empty box sends immediately (boundary unverified) | Cancel work-in-progress (pre-queue blog: cancel then send) | No documented edit-resend | Hover prompt → revert arrow, or revert from table of contents; all code to that step; irreversible | Accept/auto-execute modes gate tools (details unverified) | TOC is the jump surface |
| Gemini CLI | Tab queues prompt to run after current task; no mid-turn steer documented (inject requested in issue #17197) | Ctrl+C cancels (layered; details unverified) | No prompt edit documented | Opt-in file checkpoints via `/restore <timestamp-file-tool>`; `/chat save/resume` named conversation checkpoints | Approval of file-modifying tool creates checkpoint | Unverified |
| Cline | Reported (SDK build): soft steer at boundary vs queued prompts panel; per-row × cancels one item | Esc on own turn keeps queue; Esc on queue-initiated turn discards rest (reported); abort-drains debate in #14922 | Edit previous message + "Restore All" restores files to its checkpoint, then resubmits edited text | Official docs: shadow-git snapshot after each tool use (SDK reportedly: one per user turn) | Every action needs approval (official overview) | Unverified |
| Zed (Zed Agent) | Sent while generating queues by default; end of generation unless per-message "Steer" toggle → delivered between tool call and response. Only Zed Agent, not external agents | Stop button interrupts immediately; double-Enter "Send Now" on a queued message also interrupts | Any sent message editable: click card, adjust, resubmit | "Restore Checkpoint" at top of each edit message; present even after mid-edit interruption; code-only framing | Thread pauses for confirmation; sleep-hold ends while waiting (official) | Scroll arrows (latest prompt / thread start); PgUp/Dn, Home/End, Shift+PgUp/Dn between messages; editor chords jump between prompts |
| Codex TUI (local) | Composer input during turn = steer (drained before next model call) or queued follow-up; preview shows pending steers, rejected steers (end-of-turn), queued — each truncated to 3 lines. Esc with pending steers interrupts and sends now | Esc (`chat.interrupt_turn`, remappable) interrupts; status row "Working (1s • esc to interrupt)"; interrupted turn settles | Backtrack: Esc prime, Esc again opens transcript preview, navigate prompts, Enter reverts before that turn and restores prompt to composer. Only turn-initial prompt editable; a steer "cannot be edited independently"; in-progress turn rejected | Backtrack is the turn-granular jump/edit; no separate file-checkpoint TOC found | `ApprovalOverlay` on bottom-pane view stack; only top view gets keys; dismissal restores composer focus | TranscriptView `Latest` vs `Reading(anchor)`; anchors survive prepends; Ctrl+T overlay = committed + live tail |
| DeepSeek harness (local) | Two durable inboxes: `next-step` (steer) and `next-turn` (queue), replayed from `agent/inbox/spliced`. Busy-Enter preference queue↔steer, Cmd/Ctrl chord flips; closed-window steer degrades to queue. Queue dock rows `queued|steering|context`, per-row steer/delete/edit | Cancel preserves pending queue (separate explicit `clear()`); aborted stream persists frozen prefix marked stopped | Queue rows replaceable in place (`Inbox.replace`); admitted history is append-only log | Compaction marker at its log position, shadowed history stays visible above; turn-navigator rail | Composer takeover while request pending (fallback composer stays mounted beneath) | To-bottom slot; reader position survives process folding |
| OpenCode TUI, archived Go (local) | None: `Run` rejects while session busy (`ErrSessionBusy`); custom commands while busy warn "wait". Typing is a draft, not a queue | Esc on chat page → `CoderAgent.Cancel(session)`; assistant marked `FinishReasonCanceled`, remaining tool results filled "Tool execution canceled by user"; persisted partial message stays | None found | None found (sidebar diff-stat only); summary marker at `SummaryMessageID` | Permission dialog via flag-ordered dialogs; Esc/dismiss semantics depend on topmost dialog | `GotoBottom` only on create or update-to-latest message; PgUp/Dn, Ctrl+U/D half-page; no TOC |

Details worth keeping:

- **Claude Code**: richest queue semantics — plain messages steer at the next
  tool boundary, slash/`!` commands wait for turn end (same queue, two delivery
  classes the UI must label). `Up` takes *all* queued entries back into the
  composer for edit-as-one or clear-to-drop. Its rewind taxonomy is clearest:
  code+conversation / conversation-only / code-only / summarize-from/to-here,
  restoring the prompt for editing. Mid-turn messages show "No code restore…
  has no checkpoint of its own" — undoing them means rewinding the whole turn.
- **Cursor** deliberately separates file checkpoints from conversation:
  preview-then-restore, files only, messages remain. Immediate-send is
  described two ways in current docs; exact admission is version-dependent.
- **Windsurf**: TOC doubles as revert surface, but reverts are irreversible,
  so jump and revert need distinct confirms. "Type `continue`" after the
  25-tool-call limit counts as a new prompt — continue as ordinary input.
- **Gemini CLI**: two checkpoint systems users confuse — opt-in automatic
  *file* checkpoints (shadow git + conversation + pending tool call, restored
  and re-proposed to run/modify/ignore: closest to tool-level retry) and
  manual named `/chat save` tags, project-scoped.
- **Cline** (official docs): edit message + "Restore All" restores files to
  that checkpoint and resubmits — fixes prompt and consequences together.
  Queue-cancel semantics are contested (#14922: drain vs park vs drop); pick
  one, label it, and give a parked queue a send affordance. SDK-build claims
  flagged unverified below.
- **Zed** is explicit that steering is unavailable for external agents whose
  turn boundaries the host cannot see. Its keyboard jump (message-to-message
  and prompt-to-prompt, pane and editor focus) is the richest verified here.
- **Codex (local)**: only source-verified case of a steer being *rejected*
  (turn closing, review/compact, budget, `expectedTurnId` mismatch), with the
  UI pre-labelling that bucket ("submitted at end of turn") separately from
  next-tool-call steers. Shift+Left/Alt+Up pops the last queued message back
  to the composer.
- **DeepSeek (local)**: queue/steer is a durable replayable projection, not
  component state; nodes keep provenance (`steering`/`user`/`context`),
  interrupted prefixes are frozen and marked "Stopped", synthetic tool
  follow-ups preserve pairing, compaction markers don't hide shadowed rows,
  and process rows fold at `turn/end` (closed = summary + answer).
- **Archived OpenCode**: cautionary baseline — Esc-cancel only, no queue, raw
  per-message rendering, auto-scroll only for the latest message.

No product read documents a true "regenerate last answer" button. The
equivalents are: rewind/backtrack + edited resend (Claude, Codex), edit +
resubmit (Zed, Cline), restore-and-re-propose the tool call (Gemini), and
Continue (Windsurf, all loops at round/tool limits).

## Interaction flows

**Type while busy (queue).** Submitting creates a pending row (dock or grey
inline) with a delivery label, without touching the running step; it stays
editable/removable until admission, then migrates to a timeline node
(possibly flagged steering). Claude/Cursor/Zed/Windsurf/DeepSeek/Codex do
this; archived OpenCode has no queue, Gemini queues via Tab.

**Type while busy (steer).** Same row, delivery at the next step boundary:
in-flight tool finishes, result recorded, steering text joins the next
request (Codex drains all pending steers together; DeepSeek claims the whole
`next-step` batch plus at most one queued turn). If the window closed (turn
ending, review/compact, budget), the row degrades to queued — labelled, never
silently dropped (DeepSeek converges silently on
`steer-unavailable`/`queue-item-not-found`; Codex rejected-steer bucket).

**Stop.** Esc (Codex, Claude, archived OpenCode), stop button (Cursor, Zed,
desktop-tauri), or layered Ctrl+C (Claude; Gemini unverified). Correct
settling: abort at the boundary, freeze partial text with an
interrupted/stopped marker (DeepSeek) or keep completed work, discarding only
the in-flight step (Claude), and pair every started tool call with a real or
synthetic result. The queue's fate on stop is a visible policy choice:
send-now (Claude Esc), preserve parked (DeepSeek, desktop-tauri today),
auto-drain (Cline reported), or discard (Cline queue-initiated turn, reported).

**Continue / retry.** Queued rows auto-send at natural turn end (Claude
leftover queue; DeepSeek next-turn claim). At a round/tool *limit*, Continue
surfaces as input (Windsurf `continue`) or button (desktop-tauri
`canContinue`). True tool retry exists only as Gemini restore→re-propose and
Claude/Codex rewind→resend-edited; a failed step is never overwritten — retry
is a new step below it.

**Edit + resend.** Idle only: select a previous prompt → text returns to the
composer (Claude, Codex, Zed, Cline) → optional file restore → resubmit
truncates/forks. Restrictions matter: Codex refuses mid-turn steers and
in-progress turns; Claude mid-turn messages have no code checkpoint;
Cursor/Zed restore files *without* removing messages, so their "edit" does not
fork. State which of files/conversation/both is rewound.

**Jump to checkpoint.** Checkpoint row or TOC entry → preview (Cursor) or
bare revert (Windsurf, irreversible) → confirm → files (and possibly
conversation) revert, prompt optionally restored (Claude; Gemini re-proposed
tool call). Zed's per-edit button (even after mid-edit interruption) keeps
checkpoints discoverable in-flow. Jump (scroll) and restore (mutate) are
separate gestures with separate confirmations.

## States and edge cases

- **Approval waiting** freezes admission semantics: Codex hides the
  edit-queued hint while questions are present; Cursor queues messages sent
  during approval as follow-ups rather than steering; DeepSeek keeps the
  default composer mounted beneath a takeover. Esc on an approval surface must
  never be interpreted as "continue without answering".
- **Steer rejected at a closing boundary** is normal, not an error: relabel
  the row to end-of-turn delivery (Codex) or queue (DeepSeek). Losing the text
  or delivering it twice (race between snapshot and host) are the failure
  modes; DeepSeek's queue row ids and silent convergence exist for this.
- **Double-gesture collisions**: double-Enter means steer (Cursor), send
  immediately (Windsurf empty-box, Zed Send Now), or interrupt (Cursor CLI
  second Enter). Esc means interrupt (running), send steers now (Codex with
  pending steers), backtrack prime (Codex idle), rewind menu (Claude double-Esc
  on empty prompt), or cancel (OpenCode). Meaning must be derived from
  (busy?, overlay on top?, pending steers?, empty draft?) and the hint rendered
  from that same derivation.
- **Stop mid-tool vs mid-generation**: mid-generation partial text should be
  frozen and marked; a mid-tool call needs a synthetic result and its
  already-made edits need a checkpoint affordance (Zed shows Restore even when
  interrupted mid-edit). Discarding partial text silently (desktop-tauri today)
  loses the only record of what the user reacted to.
- **Queue at limits**: a queued row surviving a round-limit error must remain
  visible with "sent when you continue" labelling, not auto-fire into a
  finished/aborted run (Cline #14609/#14922 class of bug: queue starting a run
  in a torn-down or aborted session).
- **Editing a steer** is generally impossible (Codex bail, Claude no
  checkpoint): the steer is fused into its turn. UIs must disable that path
  with a reason, and offer the turn-initial prompt instead.
- **Scroll while streaming**: follow-tail must latch off when the reader
  scrolls up and resume on explicit End/jump-to-bottom (Cursor End-keeps-
  following; Codex Reading anchor; DeepSeek to-bottom slot); updates to older
  messages must not yank the viewport (archived OpenCode's latest-only rule).
- **Multiple queues, one slot**: many UIs limit pending rows (preview
  truncation, desktop-tauri single slot). Truncation (Codex 3-line preview +
  ellipsis) is display-only; the second submission needs an explicit
  replace/append affordance, not a silently disabled button.
- **Restart recovery**: pending approvals and `next-step` rows must reappear
  in their pre-restart buckets (DeepSeek inbox replay; recovered-approval
  cards elsewhere), and a turn interrupted by restart settles tool pairing
  with synthetic results rather than hanging rows.

## Transferable patterns for desktop-tauri (src/code/components/{CodeChat,ChatMessage,QueuedFollowUp}.tsx, taskSteering.ts)

Current state, verified: `taskActivity` already groups steps (assistant turn +
following tool results → `TaskStep[]`), `CodeChat` renders steps + a separate
uncommitted `streamingText` live tail, `ToolActivity` rows carry
preparing/approval/running/queued/succeeded/failed/skipped/interrupted states
with live stdout/stderr, `QueuedFollowUp` is a single removable card labelled
"Sent before the next model step" / "Sent when you continue this task",
`taskSteering.addFollowUp` appends the queued prompt as a plain user turn at
the top of the next `runLoop` round (honest next-step semantics), `stop()`
aborts + resolves approval as skip but preserves `queuedPrompt`, and scroll
has a 48px follow latch. Gaps, in priority order:

1. **Freeze partial output on stop** (`useCodeSession`, `CodeChat`): today the
   streaming preview is cleared in `finally` and never persisted, so stopping
   mid-generation erases the text the user was reading. Persist non-empty
   `streamingText` as a final assistant turn with an interrupted marker (the
   DeepSeek pattern) *before* `settleInterruptedTurns` pairs the tool calls.
   `ChatMessage` gets an "Interrupted" caption for such turns.
2. **Anchor the approval at its call site** (`CodeChat`, `ApprovalCard`):
   approvals currently render after all steps (only `approvals[0]`), detached
   from the `ToolActivity` row that is in `approval` state. Render the card
   inside the step whose action `call.id` matches (fallback: bottom, for
   recovered approvals), keeping the row's shield state as the timeline record
   after the decision. Declare Esc per surface per the 15-map rule.
3. **Make the single queue slot editable, not just removable**
   (`QueuedFollowUp.tsx`, `taskSteering.ts`, `Composer.tsx`): Remove already
   restores the draft — expose it as "Edit" (pop back, DeepSeek/codex-style),
   and let a second busy-Enter *replace or append-to* the queued prompt
   instead of being disabled by `hasQueuedFollowUp`. Add a pure helper in
   `taskSteering.ts` (e.g. next-step admission returning the steered turns +
   clearing the slot atomically) so validation (20k bound) lives in one place.
   Keep the delivery label truthful: "before the next model step" only while a
   run is active; "when you continue" after stop.
4. **Tag steers in the timeline** (`taskSteering.addFollowUp`, `ChatMessage`):
   admission currently appends an indistinguishable user turn. Add an additive
   marker on that turn (folded into the existing task record; no new storage
   key, no journal/command changes) and render a "Steering" chip like
   DeepSeek's `steering` node. This is also the prerequisite for pattern 5:
   steered turns must be excluded from edit targets (Codex/Claude rule).
5. **Edit-and-resend for turn-initial prompts, files untouched by default**
   (`ChatMessage`): add a hover/focus "Edit and resend" action on user turns
   when idle (not busy, no recovered approval), starting turns only: restore
   text into the draft, truncate `turns` after it via the existing `editTask`
   path, and label it explicitly as conversation-only rewind (Claude's middle
   option) — file proposals remain in the review flow, so never imply code was
   restored. Confirm before truncating; keep the truncated tail recoverable
   only if a future fork feature exists (do not invent one silently).
6. **Prompt TOC + jump-to-latest** (`CodeChat`): steps are already indexed;
   give each step wrapper an id (`code-step-{index}`) and add a minimal TOC —
   user-prompt titles (the header already derives a 42-char title) with
   `scrollIntoView` — plus a "Jump to latest" chip shown when the follow latch
   is off and work is streaming (Zed scroll arrows / DeepSeek to-bottom slot).
   Jump must be scroll-only; do not couple it to any revert.
7. **Keep run-end queue policy = park, and say so** (`QueuedFollowUp`):
   stopping preserves the queued prompt for Continue — the DeepSeek policy,
   and the opposite of Claude's Esc-sends-queue and Cline's reported
   abort-drains. The card's "Sent when you continue this task" already states
   it; also surface it at the moment of stopping (`activity` line) so the
   policy is learned at the gesture, not discovered later.
8. **No regenerate button yet**: patterns 5+6 give the rewind-and-resend
   equivalent; a standalone Regenerate should wait until fork semantics exist.
   Retry of a failed tool outcome is already Continue task.

Explicitly not ported: Codex/DeepSeek protocol shapes, per-product key chords
(double-Enter/Tab/Esc collisions), and any file-checkpoint restore — the
journalled proposal flow remains the file-undo story here.

## Unverified claims

- Claude Code: grey queued-margin rendering details, `/btw` side-question
  behaviour, and approval-prompt interaction with the queue beyond the
  extracted docs; scroll-follow behaviour not checked.
- Cursor: exact admission for Cmd+Enter (two doc descriptions conflict);
  "Stop now fully takes back turns" release-note wording not interpreted;
  edit-resend/fork existence; scroll bugs are forum reports.
- Windsurf: whether "send immediately" steers at a tool boundary or interrupts;
  whether revert truncates conversation or files only; TOC contents beyond
  prompts; anything post-Windsurf/Devin transition beyond the current docs.
- Gemini CLI: Enter-while-busy behaviour; Ctrl+C layering and partial-output
  fate; reports of an Esc-twice `/rewind` dialog (possible newer-version drift
  vs the `/restore` checkpointing docs read here); whether Tab queue is
  single or multi-row.
- Cline: everything about the SDK/"Next" build (steer vs queue split, Esc
  queue-discard rule, per-user-turn checkpoints under `refs/cline/checkpoints/`,
  `QueuedPrompts` panel) rests on one secondary dissection and GitHub issue
  discussion, not on official docs or source read here; official docs still
  describe a shadow repo after each tool use. Legacy/Next split unconfirmed.
- Zed: conversation consequences of editing a sent message (truncate vs fork);
  checkpoint granularity beyond "every edit"; external-agent queue editing.
- Codex graphical app (Inbox, `/app` handoff) remains web-only — absent from
  the local repo, per the reference README. Codex TUI claims rest on the
  sources cited; the "interrupts then merges steers into one new turn" line
  is from a secondary comparison, not local source.
- DeepSeek harness: turn-navigator interaction details (rail verified by CSS/
  structure only); approval takeover internals; Electron shell not read.
- Archived OpenCode is *not* the current OpenCode product; no claim here
  describes the current TUI's queue/steer (web leads in `00-web-research.md`
  about SSE/`session.idle` belong to that other codebase).
- No live model call, build, screenshot or interactive session of any product
  above was exercised; all claims are static source/docs reading, and
  version drift (especially Cursor, Cline, Gemini) is expected.
