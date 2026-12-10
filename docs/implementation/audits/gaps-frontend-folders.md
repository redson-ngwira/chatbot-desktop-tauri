# Audit — frontend-folder plan gaps vs researched md corpus (docs-only)

Date: 2026-12-06. Scope: `docs/implementation/PLAN.md` + the ten frontend folder
specs (`shell`, `conversation`, `files`, `review`, `search`, `tasks`,
`verification`, `artifacts`, `multimodal`, `keyboard-focus`) judged **only**
against the 28 researched source maps listed in §Verified-complete. No code was
read; no git history was read; Code-mode code is deleted from the tree by
design (PLAN §0). This file is the only file modified.

Severity: **Critical** = PLAN/spec contradiction, or a missing rule whose
absence loses user data, silently rewrites history, or breaks a trust
boundary. **Major** = a concrete interaction/state/acceptance detail present in
a source map but absent or too vague in the spec to implement or verify.
**Minor** = nuance, an unnamed deferral/rejection, or wording that will drift.
Counts count gap entries (G-xx); sub-bullets inside an entry share its severity.

## Gaps

### G-01 — PLAN manifest tree/root disagrees with every folder spec (Critical · affected: all frontend folders)
- **Source:** `docs/implementation/PLAN.md` §3.5–§3.15, §6, §8 vs folder specs.
- **Missing/wrong in:** PLAN §6 claims counts were "summed folder-by-folder from
  each folder spec's manifest section" (§8), but PLAN creates
  `src/code-next/**` files named `*Next.tsx`/`use*Next.ts` while every folder
  spec creates `src/code-mode/**` files with responsibility names
  (e.g. review spec `ProposalReview.tsx` vs PLAN `ProposedChangesNext.tsx`;
  verification spec `TerminalSurface.tsx` vs PLAN `TerminalPaneNext.tsx` +
  `TerminalSessionNext.tsx`; keyboard-focus spec `src/code-next/shell/keymap.ts`
  vs shell spec's `src/code-mode/shell/` root). PLAN §0 rec. 4 harmonises only
  the multimodal root, implying the others agree — they do not.
- **Add exactly:** one binding root statement in PLAN §0/§6 and each spec
  header choosing either `src/code-mode/` (specs) or `src/code-next/` (PLAN),
  a corrected §6 manifest regenerated from the spec manifests (same paths, same
  counts, incl. keyboard-focus `InspectorTabs.tsx` which PLAN §6 omits), and a
  §8 note recording the reconciliation. Until then an implementer cannot tell
  which tree to create.

### G-02 — Artifacts closed union in PLAN has no spec tasks: browser-inspection and PR-handoff cards (Major · affected: artifacts)
- **Source:** `docs/implementation/PLAN.md` §3.12 (F12-T1 closed union
  `diff-bundle/plan/check/browser-inspection/pr-handoff`, F12-T3
  walkthrough/browser-inspection/PR-handoff cards);
  `docs/multimodal-masscode-map/05-agent-output-files-media/map.md`
  §Transferable-2/3 (media home, Outputs surface).
- **Missing in:** `docs/implementation/artifacts/spec.md`
  ## Greenfield file manifest + checklist A-01…A-14 — registry kinds are
  `diff/plan/check/todo/walkthrough/media`; there is no browser-inspection card
  (from verification `PreviewReport`) and no PR-handoff card (from review
  `PullRequestPanel` pinned branch+SHA), although PLAN requires both.
- **Add exactly:** either A-tasks `BrowserInspectionArtifact` (bounded report
  ref + "send report" provenance, text-first) and `PrHandoffArtifact` (pinned
  branch+commit SHA+remote, disabled reasons off-branch, no invented polling),
  or a recorded PLAN amendment deleting the two kinds from the F12 union.

### G-03 — Element-pick contradiction: PLAN requires it, verification spec forbids it (Critical · affected: verification, conversation, artifacts)
- **Source:** PLAN §3.11 F11-T2 ("element pick → pending composer context
  labelled user-selected"); `docs/second-agent-map/u6-inspector-panels/map.md`
  §Transferable-8 (Send element inserts `@`-mention selector/text/screenshot
  ref); `docs/engineering-deep-map/12b-browser-control-tiers/map.md`
  §Recommendation-1 (user-selected element → composer as pending context,
  provenance labelled user-authored vs agent-harvested).
- **Wrong in:** `docs/implementation/verification/spec.md` V-11 ("inserts the
  already-bounded text report as pending context — … no element picker,
  screenshot, or DOM return") and ## Boundaries. The two governing docs give
  opposite build orders.
- **Add exactly:** one decision recorded identically in PLAN F11-T2 and
  verification V-11: either (a) pick-to-context ships with the 12b field set
  (tag/selector-path/rect/first-N-chars text, user-selected label, sent only on
  the user's next message) and images stay out, or (b) picker is explicitly
  deferred and PLAN F11-T2 is amended to report-only. Silence is the defect.

### G-04 — No context-usage surface anywhere: exact vs heuristic tokens, breakdown tray (Major · affected: shell, conversation)
- **Source:** `docs/reference-agent-map/15-ui-shell-interaction/map.md`
  §Context management + §Transferable-derived-status ("keep exact token counts
  visually distinct from heuristic values"); `docs/second-agent-map/p2-cursor/map.md`
  §UI/UX (context ring by the input, click → breakdown tray
  System/Tools/Rules/Skills/MCP/Subagents/Summarized/Conversation with hover
  cross-highlight ring↔row); `docs/second-agent-map/u6-inspector-panels/map.md`
  §Transferable-10 (width-gated derived Context mini-pane: environment,
  instructions, changes count, context usage); `docs/second-agent-map/u3-text-rendering/map.md`
  §Transferable-7 (per-message model/duration/output tokens, exact counts
  locale-grouped, never invent a cost field).
- **Missing in:** shell spec (no meter/tray task in S-01…S-22), conversation
  spec (ModeModelControls C-35 is locks only), verification TraceLedger V-13.
  PLAN mentions `budgetStatus` (F4) but no frontend folder owns rendering it.
- **Add exactly:** one task naming the surface (composer-adjacent readout +
  breakdown tray or Trace-tab Context section, solver-width-gated, never stored
  truth), the exact-vs-heuristic labelling rule, locale-grouped exact counts,
  and acceptance: "provider-exact % drives the bar; heuristic breakdown is
  labelled estimate; no cost figure is shown without a backend cost field."

### G-05 — Loaded-instructions surface is count-only; exact sent context and loaded scopes missing (Major · affected: files)
- **Source:** `docs/second-agent-map/p4-gemini-cli/map.md` §Transferable-4
  (footer loaded-count + "show exactly what will be sent" inspector printing
  the concatenated context, `@path` import fragments); `docs/second-agent-map/p3-windsurf-devin/map.md`
  §Transferable-7 (session loaded rules/skills/MCP/hooks by scope with
  auth/error states in place, "Needs authentication" state);
  `docs/second-agent-map/p5-cline-vscode/map.md` §Component map Rules
  (per-file toggles, conditional `paths:` globs, "Conditional rules applied"
  toast, workspace-over-global).
- **Missing/vague in:** `docs/implementation/files/spec.md` F-09 ("list
  instruction sources in precedence order with a loaded count; read-only") —
  sourced only to an index summary line. No exact-sent-text view, no
  skills/MCP/hooks/auth states, no activation notice, no toggle-or-reject
  decision for conditional rules.
- **Add exactly:** expand F-09 (or add F-17) with: sources grouped by scope
  (global/workspace/task) with per-source state (loaded/skipped/auth-needed/
  failed), a "what will be sent" exact-text view, conditional-rule activation
  notice, and a stated decision on per-file toggles (task or explicitly
  deferred).

### G-06 — Composer postures inert/blocked/ready/busy undefined; satisfying control must stay live (Major · affected: conversation, shell)
- **Source:** `docs/second-agent-map/u9-states-onboarding/map.md` §Anatomy-2 +
  §Transferable-composer-postures ("inert is a prop… blocked ≠ disabled because
  choosing a model is how the user clears it"; inert placeholder names the
  prerequisite and the satisfying control — Open folder — stays live; blocked
  keeps model seat + Refresh models live); `docs/second-agent-map/u1-composer-input/map.md`
  §States-error/blocked (blocked states keep draft readable, refuse submission,
  state the reason inline).
- **Missing in:** conversation ## Complete traced task checklist (C-35 locks
  selectors only; no inert/blocked posture tasks, no placeholder-reason task,
  no "satisfying control stays live" rule) and shell S-11 (slot reservation +
  lock reasons passed through, no posture model).
- **Add exactly:** posture tasks in conversation: inert (no folder/account:
  placeholder names prerequisite, Open-folder/folder control live, buffer
  preserved), blocked (no model/catalogue: reason inline, model selector +
  refresh live, Send disabled with spoken reason), ready, busy; acceptance
  "disabled Send always shows why in text, never tooltip-only" per posture.

### G-07 — Empty/session-settling states missing: hero, settling, blocked-retry posture (Major · affected: conversation, shell)
- **Source:** `docs/second-agent-map/u9-states-onboarding/map.md` §Anatomy-5,
  §Interaction flows F3/F4 (resident composer; hero mounts around it; replay
  unsettled → composer hidden "settling" with blank-summary exemption, never
  hero↔docked flash), §Anatomy-3/F5 (retry spinner: reason + attempt x/y +
  countdown, cause named from attempt 1, tips suppressed).
- **Missing in:** conversation checklist (no empty-conversation, settling, or
  retrying-posture tasks; C-02 covers live tail only) and shell S-12 (boot
  skeleton only).
- **Add exactly:** tasks for (a) blank-session hero around the resident
  composer (same textarea node, prerequisite flips inert→ready without
  remount), (b) settling state during session replay (composer hidden unless
  summary proves blank), (c) retrying activity posture (cause class + attempt
  count + countdown in the activity line, draft preserved).

### G-08 — Pane empty states absent in files/review; triad rule not applied per pane (Major · affected: files, review, verification)
- **Source:** `docs/second-agent-map/u9-states-onboarding/map.md`
  §Transferable-empty-panes ("why + one action" everywhere: Files pairs "Open a
  project file" with Open folder when `!root`; Changes pairs "No proposed
  edits" with what creates one; Trace splits no-calls-yet vs no-match;
  loading/error/empty triad per pane; errors `role=alert`, loading
  `role=status`).
- **Missing in:** files spec F-01…F-16 (no empty-tree/no-file-open task),
  review spec R-01…R-16 (no empty-proposals / clean-git task, no aria-role
  task in R-08/R-09), verification spec (empty trace task absent; only V-15
  terminal restart honesty).
- **Add exactly:** one empty-state task per pane file (files, review-proposals,
  review-git, trace) with the why-text + single primary action named, the
  filtered-empty vs truly-empty distinction (review), and the
  alert/status role rule in acceptance.

### G-09 — Boot/account honesty vague: cause classes, attempt count, pane retry (Minor · affected: shell)
- **Source:** `docs/second-agent-map/u9-states-onboarding/map.md`
  §Transferable-account ("Add cause class + attempt count to Try again
  (network vs account vs catalogue)") and §Transferable-pane-boot (pane title
  + named failure + retry inside the pane, shell intact, never blank
  inspector); §Transferable-loading (do not upgrade "Checking your account…"
  to a skeleton implying content when signed-out is likely).
- **Vague in:** shell S-12 ("named pane-mount failures, account states name
  cause + working alternative") — no cause-class list, no attempt count, no
  in-pane retry action, no skeleton restraint rule.
- **Add exactly:** enumerate cause classes (network/account/catalogue/
  folder), attempt count on retry, per-pane retry control, and "skeleton only
  where content is expected; checking state stays plain text" in S-12/B4.

### G-10 — Task lifecycle interactions missing: rename, archive/delete, duplicate (Major · affected: tasks)
- **Source:** `docs/second-agent-map/p6-zed-acp/map.md` §Threads (titles
  auto-generated, click-to-edit, regenerable, disable-able; archive reversible
  vs trash permanent delete; running threads unarchivable);
  `docs/second-agent-map/p3-windsurf-devin/map.md` §Transferable-9 (sidebar
  rename/duplicate/group as cheap wins); `docs/second-agent-map/p5-cline-vscode/map.md`
  §Transferable-6 (favorites protect from deletion).
- **Missing in:** `docs/implementation/tasks/spec.md` T-01…T-12 — derived
  titles and new-task only; no rename, no archive/delete (with running-task
  guard), no duplicate/fork, no favorite/star. PLAN F10 likewise silent.
- **Add exactly:** lifecycle tasks or explicit deferrals: rename (click-to-edit
  title, persisted), archive vs delete as distinct verbs (delete confirms;
  archive reversible; running task cannot be archived/deleted), duplicate/
  fork if session seam supports it, and star/favorite protecting from
  deletion — each with its session-seam prerequisite named.

### G-11 — Done-unseen, stopping, and stale-no-output states not specified (Major · affected: tasks, conversation)
- **Source:** `docs/second-agent-map/u8-background-indicators/map.md`
  §Per-product-DeepSeek (precedence pending > running > **completed-unread**
  cleared by viewing) + §Transferable-4/5/7 (done-unseen dot; Stop label tracks
  settlement "`Stop` → `Stopping…` → gone; never claim killed on request";
  stale = "Running · no output for 12s" past a threshold, stating silence,
  never "hung").
- **Missing/vague in:** tasks T-02 precedence merges done-unseen into
  done/failed (`action-required > running > idle/done/failed/unknown`), T-03
  has no unseen-clearing rule; conversation C-10 seat swap has no stopping
  state; no spec names a no-output threshold or surface. B3 greps out "hung"
  but nothing replaces it.
- **Add exactly:** `done-unseen` as a derived rail/inbox state cleared on open;
  a `stopping` posture (button disabled-labelled "Stopping…", busy kept until
  the run records settlement); a no-output duration readout on running tool
  rows past a named threshold (e.g. >30 s without chunks) with Stop emphasised.

### G-12 — Notification policy unnamed: badge-first, OS opt-in, approval ≠ finished (Major · affected: shell, tasks)
- **Source:** `docs/second-agent-map/u8-background-indicators/map.md`
  §Transferable-6 (default in-app badge only; OS notification gated on window
  unfocused + permission; never reuse "finished" for "needs approval";
  expose `silent|notify`, not a boolean bell) and §Anatomy-7 (three separable
  channels to model / in-app / OS); `docs/second-agent-map/p3-windsurf-devin/map.md`
  §UI/UX-background (one opt-in OS notification per session end/need, off by
  default); `docs/second-agent-map/u5-conversation-steering/map.md`
  §States-approval-waiting (approval is the signal that must survive).
- **Missing in:** shell, tasks, and conversation specs — no task, deferral, or
  rejection for OS notifications/sound anywhere in the frontend folders.
- **Add exactly:** a policy task or recorded deferral in shell/tasks:
  in-app badge is the default and only v1 channel; OS notification (if ever)
  is opt-in, unfocused-only, approval-needed distinct from finished; or
  "OS notifications rejected in v1" with rationale.

### G-13 — Quit/Ctrl+C layering and double-press confirm unnamed at the host seam (Minor · affected: shell, keyboard-focus)
- **Source:** `docs/reference-agent-map/15-ui-shell-interaction/map.md`
  §Activation-interrupt/quit (1 s double-press `QUIT_SHORTCUT_TIMEOUT`,
  layered Ctrl+C) and §Failure (Ctrl+C: view → history-search cancel →
  interrupt/double-quit); `docs/second-agent-map/u1-composer-input/map.md`
  §Details-Claude (Ctrl+C interrupt → clear draft → second press exits; cleared
  draft recoverable with Up).
- **Missing in:** shell S-08/S-22 and keyboard-focus K5 (Esc ladder only; no
  Ctrl+C semantics, no quit-confirm, no statement that quit chord is host-owned).
- **Add exactly:** a boundary line in keyboard-focus: Ctrl+C in composer =
  copy selection when selected, else interrupt-when-busy / clear-to-history-
  when-idle (recoverable by recall), never exit; quit double-press is
  host-owned and named, or explicitly out of scope.

### G-14 — Failed send must retain draft + attachments; detached echo retirement unspecified (Critical · affected: conversation)
- **Source:** `docs/second-agent-map/u1-composer-input/map.md` §Details-DeepSeek
  ("failed sends restore draft+images with a notice, never silently") and
  §States-error/blocked; `docs/reference-agent-map/15-ui-shell-interaction/map.md`
  §End-to-end-3 (submission echo registered before serialising, retires
  atomically when the durable node carries the same `rpcId`).
- **Missing in:** conversation C-09…C-12 (submit outcomes, queue edit-back) —
  no failed-send retention task; SubmitPlanner manifest line mentions
  "draft echo/restore" but no checklist task or acceptance covers send-failure
  or echo retirement. A failed send today can lose the user's typed draft and
  staged attachments.
- **Add exactly:** task + acceptance: on send/admission failure the draft text
  and all tray attachments are restored intact with an inline notice naming
  the cause; the optimistic user-turn echo retires atomically on durable-node
  arrival (same id), never duplicated, never left as a phantom turn on failure.

### G-15 — Ctrl+R history search: chord bound, surface and restore semantics unowned (Major · affected: conversation, keyboard-focus)
- **Source:** `docs/second-agent-map/u1-composer-input/map.md` §Interaction
  flows-9 (Ctrl+R footer search: typing/pasting edits query, matches preview
  in composer, Enter accepts, **Esc/Ctrl+C restores the pre-search draft
  exactly**); `docs/second-agent-map/u7-keyboard-focus/map.md` §History
  (Tab/Esc accept-to-edit, Enter execute, Ctrl+C cancel-restore).
- **Missing in:** keyboard-focus K5 binds `Ctrl+R` ("opens prompt-history
  search") but conversation checklist has only ↑/↓ recall (C-20) and no
  HistorySearch component/task in its manifest; restore-draft semantics appear
  nowhere.
- **Add exactly:** a conversation task owning history-search surface (query
  editing incl. paste, preview-in-composer, Enter accept-to-edit vs execute
  decision, Esc/Ctrl+C exact restore) with acceptance mirroring C-16 picker
  precedence.

### G-16 — Draft survival across reload/restart unowned (Major · affected: conversation)
- **Source:** `docs/second-agent-map/u1-composer-input/map.md` §Per-product
  table Cursor row ("Drafts >100k chars survive reload"); §Details (typing
  never lost to a remount; resident textarea DOM survives transitions).
- **Missing in:** conversation spec — mounted identity is shell S-04 (pane/tab
  switches) but no task/acceptance states draft (incl. attachments/tokens)
  persistence across webview reload or app restart, nor a size bound.
- **Add exactly:** task naming the owner seam (session storage per task) and
  acceptance: "kill/reload mid-draft with >100k chars, with mentions and
  attachments: draft, caret-end focus, and tray restored; no silent truncation
  without a named limit."

### G-17 — Files-only send and intake-in-flight send gating unstated (Major · affected: conversation, multimodal)
- **Source:** `docs/multimodal-masscode-map/06-file-attach-ux/map.md` §Flow-5
  ("Send with files but empty text is allowed (button enables on
  `files.length`)"), §Progress (while queued/uploading/transcribing,
  `reading=true` **disables send**, remove/reorder/retry); `docs/second-agent-map/u1-composer-input/map.md`
  §States-empty (Enter on empty is a no-op except where overloaded).
- **Missing/vague in:** conversation C-09/C-10 (empty draft ⇒ Stop) never
  states files-only send; multimodal M-06/M-08 never state send gating while
  intake is in flight. The two sources pull opposite ways on empty-buffer
  Enter and the specs pick neither explicitly.
- **Add exactly:** rule + acceptance: empty buffer with validated attachments
  sends (button enabled, Enter semantics named); while any attachment is
  queued/uploading/transcribing, Send/Queue/Steer refuse with the intake
  reason spoken, and remove/replace stay governed by M-06/M-07 states.

### G-18 — Attachment cancel/retry/reorder/remaining-count incomplete (Major · affected: multimodal)
- **Source:** `docs/multimodal-masscode-map/06-file-attach-ux/map.md`
  §Progress-cancel-retry (cancel aborts → cancelled tile persists, retry
  **re-validates** count/byte/image admission; cancel ≠ remove ≠ dismiss,
  three labels), §States (no percent; batch-rejected vs per-file-rejected),
  §Transferable-5d (single `MAX_CONTEXT_FILES` constant; remaining count in
  aria: "4 of 4 included" — cap-disable must speak its reason);
  `docs/second-agent-map/u1-composer-input/map.md` §Anatomy-4 (attachment rail
  count cap + "+k hidden" overflow).
- **Missing/vague in:** multimodal M-03/M-06/M-08 (re-gate at retry, order
  "preserved and shown") — no cancel-upload state, no retry-revalidation
  wording, no reorder affordance decision, no overflow "+k hidden", no
  spoken remaining-count, no named cap constant shared with conversation.
- **Add exactly:** tasks for in-flight cancel (abort → cancelled tile with
  Retry/Dismiss, distinct labels), retry-as-re-admission against current
  caps/model, reorder-or-reject decision with labelled trigger ("More actions
  for {name}"), overflow summary, and one cap constant whose exhausted state
  announces "N of N included" in the tray live region.

### G-19 — Steer rejection bucket and two delivery classes unlabelled (Major · affected: conversation)
- **Source:** `docs/second-agent-map/u5-conversation-steering/map.md`
  §Interaction flows-steer ("if that window is closed it degrades to queue
  and the preview says so"; Codex rejected-steer bucket pre-labelled
  "submitted at end of turn") and §Details-Claude ("plain messages steer at
  next tool boundary, slash/`!` commands wait for turn end — same queue, two
  delivery classes the UI must label").
- **Missing in:** conversation C-12/C-34 (label truthful to run state;
  admitted steers chip) and V2 (two labels only) — no rejected-steer relabel
  task, no slash/`!` delivery-class label.
- **Add exactly:** pending-row states `queued → steering → rejected-to-end-of-
  turn` with the end-of-turn label text, and a rule that command-prefixed
  follow-ups always carry the turn-end class label even when queued from the
  steer gesture.

### G-20 — Interrupt+send fate of pending steers vs parked queue unstated (Major · affected: conversation)
- **Source:** `docs/second-agent-map/u5-conversation-steering/map.md`
  §Interaction flows-4 (Esc stops; "pending steers then send immediately,
  queued messages send next") vs §Flow-stop (queue fate is a visible policy:
  send-now / preserve-parked / auto-drain / discard) and §Transferable-7
  (desktop policy = park, stated at the gesture moment).
- **Missing in:** conversation C-09 (interrupt+send "a distinct gesture"),
  C-23 (stop preserves parked queue) — neither states what happens to
  admitted-but-undelivered **steers** on interrupt+send, nor that queued
  items do not auto-fire after interrupt.
- **Add exactly:** one policy sentence-set in C-09/C-23 + acceptance: interrupt
  sends pending steers now ( labelled), parked queue stays parked with
  "when you continue" label, nothing auto-fires into the aborted run.

### G-21 — Stop mid-tool: synthetic result and already-made edits must stay visible (Major · affected: conversation, review)
- **Source:** `docs/second-agent-map/u5-conversation-steering/map.md`
  §States-stop-mid-tool ("a mid-tool call needs a synthetic result and its
  already-made edits need a checkpoint affordance"; Zed shows Restore even
  when interrupted mid-edit) and §Anatomy-3 (tool calls always end paired with
  a real or synthetic result).
- **Missing in:** conversation C-22/B5 (mid-stream text freeze) — no mid-tool
  acceptance; review R-15 covers partial apply outcomes but is not linked
  from the stop gesture.
- **Add exactly:** acceptance: stop during a tool call pairs the row with a
  synthetic interrupted result at settle, the row reads interrupted (not
  stuck running), and any edits already landed appear in Review as
  applied/partial — never silently discarded or claimed rolled back.

### G-22 — Compaction boundary row, fold-at-turn-end, New-from-Summary missing (Major · affected: conversation)
- **Source:** `docs/second-agent-map/u5-conversation-steering/map.md`
  §Details-DeepSeek (compaction marker at its log position, shadowed history
  stays visible above; "process rows fold at `turn/end` (closed = summary +
  answer)"); `docs/second-agent-map/p6-zed-acp/map.md` §Multi-model
  (expandable Context Compacted entry in-thread; `/compact` manual; <80k
  banner offers Start New Thread / **New From Summary**); `docs/second-agent-map/p1-claude-code/map.md`
  §Transferable-1/3 (compaction emits a boundary row).
- **Missing in:** conversation C-01/C-02 (grouped steps, live tail) — no
  compaction-marker row task, no fold-at-turn-end rule beyond default
  collapse, no New-from-Summary affordance or deferral.
- **Add exactly:** timeline task rendering the compaction entity in place
  (expandable summary, shadowed rows remain scrollable above it), fold rule
  at turn end, and either a New-from-Summary task/deferral or an explicit
  rejection with rationale.

### G-23 — Question surface missing; decline vs skip vs stop semantics conflated (Major · affected: conversation)
- **Source:** `docs/second-agent-map/p1-claude-code/map.md` §Questions/approvals
  (`AskUserQuestion`: numbered choices + Other text, waits indefinitely unless
  an auto-continue countdown is set; permission card `Tab` adds a comment on
  Yes/No delivered to the model; "No alone stops turn from main");
  `docs/second-agent-map/p2-cursor/map.md` §Steering (clarification questions
  are non-blocking: agent keeps working, answer incorporates on arrival);
  `docs/second-agent-map/u5-conversation-steering/map.md` §States-approval
  (Esc on approval "must never be interpreted as continue without answering").
- **Missing in:** conversation C-14/C-15 (approval DecisionCard only) — no
  question-card variant (choices + Other free text), no non-blocking
  clarification semantics, no distinction among Decline-tool / Skip-via-Esc /
  Stop-turn, no comment-on-approve delivery rule.
- **Add exactly:** question task (numbered + Other, blocking vs non-blocking
  labelled, auto-continue only if a countdown is set and shown) and a
  semantics table in C-15: Decline = tool denied, model continues; Esc = skip
  (declared, no answer recorded); Stop = turn ends; optional comment on any
  choice is delivered with the decision.

### G-24 — Approval card lacks instrument features: edit-before-approve, MCP scope axes, cancelled answer, re-ask on target change, risk gate (Major · affected: conversation)
- **Source:** `docs/second-agent-map/p3-windsurf-devin/map.md` §UI/UX-tool-call
  + §Transferable-4 (run once/session/permanent, **click-to-edit command
  first**, prose-rewrite previewed, keyboard hints on buttons; MCP
  tool-vs-server × session-vs-permanent); `docs/second-agent-map/p6-zed-acp/map.md`
  §ACP-permissions (kinds allow_once/allow_always/reject_once/reject_always,
  `cancelled` first-class and mandatory on cancel, full command/path shown,
  **never auto-approve from title alone, re-ask if target changes**);
  `docs/second-agent-map/u10-model-profile-switching/map.md` §Change-approval
  (full-access/YOLO pick requires explicit risk acknowledgement; relaxation
  label always visible); `docs/second-agent-map/p4-gemini-cli/map.md`
  §Transferable-2 (grants propagate upward-only `plan < default < autoEdit <
  yolo`; a Plan-mode grant is a deliberate global and must say so).
- **Missing in:** conversation C-15 (scope named, keys 1–4+Enter, Esc skip,
  decline reason, disable-while-submitting) — no edit-command affordance, no
  MCP two-axis scope, no cancelled-vs-skip distinction, no target-change
  re-ask rule, no risk-ack or propagation wording.
- **Add exactly:** C-15 additions: editable command/path field whose edit
  invalidates the ticket (re-ask), scope axes rendered per kind (tool/server ×
  session/permanent where MCP), `cancelled` recorded distinctly from skip,
  full command/path always visible, YOLO/full-access risk acknowledgement at
  pick time, and grant-propagation consequence text ("applies in Plan and
  above") when granting from a stricter mode.

### G-25 — Mode/model/permission picker content missing: capability signalling, lifetimes, future-turns announcement (Major · affected: conversation, shell)
- **Source:** `docs/second-agent-map/u10-model-profile-switching/map.md`
  §Anatomy-capability ("why a model can or cannot be chosen": descriptions,
  current marked, provider disambiguation; effort nested in model choice,
  expensive levels behind second step + usage warning, never silently clamp)
  §Anatomy-lifetimes ("Accepted for future turns" / "only this session"
  labels) §Interaction flows (validate against live catalogue, error with
  available list; in-flight work untouched; queued follow-ups keep captured
  mode) §States (unavailable model = disabled option with reason, fallback
  named) §Transferable-model-select (label options with budget/tool facts,
  surface unavailable with reason).
- **Missing in:** conversation C-35 (controls lock + frozen per run) and shell
  S-11 (slot + lock reason) — neither tasks picker option labelling, lifetime
  labels, validation errors, or the future-turns announcement. Session folder
  owns the resolver (PLAN F4-T7) but no frontend spec owns its rendering.
- **Add exactly:** ModeModelControls tasks: each option shows id + capability/
  budget facts already fetched, unavailable = disabled-with-reason option,
  current choice marked, effort levels listed only when supported (advanced
  behind explicit step with cost warning, unsupported never clamped silently),
  every successful switch labelled with its lifetime ("future turns" /
  "this session only"), and busy-switch attempts refuse with that text
  (not silent disable).

### G-26 — ToolRow failure semantics: error replaces summary, search-exit-1 ≠ failure, orphan results (Major · affected: conversation)
- **Source:** `docs/second-agent-map/u2-toolcall-rendering/map.md`
  §Per-product-DeepSeek + §Transferable-5 ("Errors must replace, not append
  to, the collapsed summary (first error line)"), §States (Codex search exit 1
  shown dimmed, "not a failure"; exit codes are data, not verdicts; orphan
  `exec_end` renders as its own entry, "treated as signal, not swallowed";
  unknown outcomes "never attached to an unrelated row").
- **Missing in:** conversation C-03 (verb+object summary), C-04 (tool-shaped
  bodies), C-08 (states textually distinct) — no error-summary replacement
  rule, no exit-code-is-data rule, no orphan-result rendering task.
- **Add exactly:** tasks/acceptance: failed rows show first error line as the
  collapsed summary (arg summary moves to expanded body); search/list
  non-zero exits render dimmed informational, never as terminal failure;
  a result with no matching call renders as its own labelled row and is never
  merged into a neighbouring call.

### G-27 — Expand-all transcript toggle and semantic disclosure labels missing (Major · affected: conversation, keyboard-focus)
- **Source:** `docs/second-agent-map/u2-toolcall-rendering/map.md`
  §Interaction-expand (global transcript toggle expanding *everything* —
  Claude `Ctrl+O`, Codex `Ctrl+T` — hint printed in the ellipsis line;
  semantic labels `+ Show details` vs `+ N output lines`; expand-on-row-click
  keeping native keyboard behaviour).
- **Missing in:** conversation C-03/C-05 (chevron computed, ellipsis hint) —
  no expand-all mechanism/chord, no semantic label wording; keyboard-focus
  K4/K6 bind no transcript-expand chord.
- **Add exactly:** task owning expand-all (chord named in keyboard-focus,
  hint in the ellipsis line from the same binding table), semantic disclosure
  labels (`+ Details` / `+ N output lines · Show less`), and row-click expand
  coexisting with the C-07 file-link stopPropagation rule.

### G-28 — Blocked shared-renderer task (C-26) omits most of its required content (Major · affected: conversation)
- **Source:** `docs/second-agent-map/u3-text-rendering/map.md` §States-wide-content
  (tables in focusable `role=region` scroll area, sticky header,
  `overscroll-behavior-inline: contain`; CSV/TSV actions disabled while
  streaming; formula escaping on export; >100k chars drops highlighting;
  wrap toggle `aria-pressed`), §States-interleaved-tools (tool card between
  chunks of one `messageId` splits the document — never concatenate across
  tool boundaries into one markdown document), §Transferable-5 (selection-
  survival **test**, defer math to settle, keep >100k plain fallback and
  8192-char math-to-source), §Transferable-8 (streaming article keeps
  `aria-label="Streaming response"`; copy failure text "Select code to copy";
  copy disabled while streaming, 1 s check swap, re-clicks ignored),
  §Transferable-2 note in `docs/second-agent-map/u3-text-rendering` flows-3.
- **Missing in:** conversation C-26 names only "tail-block freeze, math
  defer-to-settle"; C-24/C-25/C-27 gesture at scroll/selection/copy without
  the table regions, interleave rule, aria-label, copy-guard timings, or the
  named selection-survival test.
- **Add exactly:** expand C-26 into an enumerated website-first checklist
  (block freeze incl. 2-block instability for setext/table-forming paragraphs
  and settle self-heal; math defer + caps; table region contract; code-fence
  streaming guards; interleave document-split rule; aria-label + live-region
  discipline; selection-survival test as the acceptance gate), each item
  tagged blocked-B-UI until synced.

### G-29 — Ghost suggestion, `!` shell prefix, side questions: neither built nor rejected (Minor · affected: conversation, keyboard-focus)
- **Source:** `docs/second-agent-map/p1-claude-code/map.md` §UI/UX-composer
  (grey next-prompt suggestion: Tab/Right accepts editable, bare Enter won't
  send it; `!` shell mode output joins context; `/btw` side-question overlay
  bypasses transcript); `docs/second-agent-map/u1-composer-input/map.md`
  §Details (typed leading `!` enters shell mode with menus closed; paste-
  revealed `!` stays literal).
- **Missing in:** conversation checklist — no suggestion row, no `!` prefix
  semantics, no side-question surface or deferral. A user typing `!cmd`
  today would send it as a prompt with no stated intent.
- **Add exactly:** explicit decisions: suggestion deferred (with Tab/Right
  acceptance rule recorded for when it lands) or rejected; `!` prefix =
  literal prompt text in v1 (stated in placeholder/hint) or shell-mode task
  owned by session; `/btw` deferred/rejected named.

### G-30 — IME/repeat guards lack the specified exact mechanisms (Minor · affected: conversation, keyboard-focus)
- **Source:** `docs/second-agent-map/u1-composer-input/map.md` §States-IME
  (guards: `isComposing`, keyCode 229, short post-`compositionend` window for
  Safari's late Enter); `docs/second-agent-map/u7-keyboard-focus/map.md`
  §Focus-6 (composition-closing Enter must neither submit nor pick).
- **Vague in:** conversation C-11 and keyboard-focus K5 ("composition-closing
  Enter never submits") — no keyCode-229/late-keydown rule, no post-end window.
- **Add exactly:** name all three guards in C-11/K5 acceptance: composition
  Enter, `keyCode === 229`, and the short post-`compositionend` swallow window.

### G-31 — Per-message facts chrome neither tasked nor rejected (Minor · affected: conversation)
- **Source:** `docs/second-agent-map/u3-text-rendering/map.md` §Transferable-7
  (if per-message facts are ever shown, reuse a details pattern: model,
  duration, output tokens, exact counts locale-grouped; no cost field exists —
  do not invent one) and §Per-product-DeepSeek (per-message clock + `Ran for ·
  TTFT · tok/s`).
- **Missing in:** conversation MessageActions C-27 (copy only) — silent on
  whether Code turns ever show timing/model/token facts.
- **Add exactly:** a one-line decision in conversation Boundaries: per-message
  facts deferred to the trace/artifact surfaces in v1 (no footer chrome, no
  invented cost), or a details-disclosure task per u3.

### G-32 — Code-local PDF surface unspecified: filmstrip, page-scope ask, honest states (Major · affected: files, multimodal)
- **Source:** `docs/multimodal-masscode-map/03-input-pdf-documents/map.md`
  §UI/UX + §Activation occasions 2–3 (thumbnails/filmstrip lazy-rendered — "a
  600-page PDF must not rasterise at open"; selectable text layer; "ask about
  selection" takes text + page/bbox as the cheapest precise scope; ask-about-
  page(s) from the viewer as scope) and §UI/UX-honest-states (encrypted PDFs
  refused; scanned = "no text layer — OCR/vision needed"; downgrades labelled
  "sent as extracted text; charts not included"; extraction/OCR progress
  cancellable in the viewer).
- **Missing in:** files F-14 ("viewer can show derived-text parts… PDF/page
  rendering stays with the shared library seam") and F-05 (code viewer
  go-to-line) — no filmstrip/lazy rule, no page/selection scope gesture, no
  encrypted/scanned/downgrade/cancel states for a workspace PDF opened in Code.
- **Add exactly:** files tasks defining the Code PDF surface contract against
  the shared seam: lazy page rendering bound, filmstrip with arrow navigation,
  page-selection and selection-text as composer scope, keyboard go-to/zoom
  parity with the presentation viewer, and the four honest states above with
  remedies and a cancellable progress affordance.

### G-33 — Non-image/PDF file-type pipelines absent from multimodal spec (Major · affected: multimodal, files)
- **Source:** `docs/multimodal-masscode-map/04-input-other-files/map.md`
  §Per-type pipelines + §Transferable rules 3–9: spreadsheets profile-then-
  ranged reads (inventory/dimensions/header/formula-map/stats, coordinate
  ranges with header repeated, formula+saved-value pairs, **never dump**,
  never evaluate; derived-unit warnings "Sheets: 3 · rows sent: 500 of
  1,048,576 · formulas: 214"); PPTX notes opt-in default-off persisted in the
  attachment record, `has_notes_slide` check — never the creating accessor;
  DOCX ordered blocks with comments/footnotes gated like notes; notebooks
  linearised, per-cell output caps, `text/plain` first, HTML/JS→text,
  **never execute**, execution-count gaps surfaced as staleness; archives
  manifest-first with four caps + ratio + nesting depth, reject any
  traversal/link/absolute entry (Windows grammar incl.), extract selected
  texts only through the Code pipeline, office files never via generic unzip;
  datasets profile + targeted ranges (binary datasets need sandbox query +
  result, never byte-dumped as text); audio transcription-first, video
  transcript-first with frames only for cited intervals.
- **Missing in:** `docs/implementation/multimodal/spec.md` — M-12 (PDF) and
  M-13 (images) only; spreadsheets/PPTX/DOCX/notebooks/archives/datasets have
  no tasks at all (M-20 covers audio/video refusal only). Files F-13 gives a
  type notice, not a pipeline.
- **Add exactly:** one task per type (or one manifest task enumerating them)
  stating extraction, model payload, caps, opt-in toggles persisted in the
  attachment record, never-execute/never-evaluate rules, and derived-unit
  size warnings — each tagged blocked where it needs the backend extractor
  (M-16) so the frontend contract exists before the endpoint does.

### G-34 — Attachment manifest, revision, secrets screen, untrusted labelling missing (Major · affected: multimodal, conversation)
- **Source:** `docs/multimodal-masscode-map/04-input-other-files/map.md`
  §Transferable-1 (manifest `{revision, kind, extractorVersion, truncated,
  counts, includeNotes, formulasMode}` riding with the turn; old histories
  stay loadable), §UI/UX (preview payload = model payload, same ranges/toggles/
  truncation expanded from the chip; truncation visible at send + machine-
  readable history flag), §Transferable-8/9 (extracted text untrusted at the
  tool boundary; `excluded()`-equivalent secrets screen on the attachment
  path; attachments carry `revision` — today's object omits it), §Security
  (rendered-vs-extracted hidden-text check queued as hardening, not claimed);
  `docs/multimodal-masscode-map/03-input-pdf-documents/map.md` §UI/UX
  (scope chips legible as **untrusted document content**, not instructions).
- **Missing in:** multimodal M-06/M-15 (tray labels uploads vs referenced;
  derived-text provenance) — no manifest fields, no revision, no preview=
  payload parity rule, no secrets screen, no untrusted-content labelling, no
  hidden-text hardening deferral.
- **Add exactly:** manifest task (fields above, additive/optional), chip
  expansion showing the same manifest the model receives, `truncated` flag
  persisted with the turn, untrusted-content chip styling/copy, secrets-screen
  task-or-deferral, and hidden-text check recorded as queued hardening.

### G-35 — Citation/grounding contract absent: jumps, bbox highlight, quote verification (Major · affected: multimodal, files)
- **Source:** `docs/multimodal-masscode-map/03-input-pdf-documents/map.md`
  §Citation/grounding (cite `[file · p.N]` by 1-indexed logical page,
  disambiguated from printed folio "p. 42 of the PDF, printed p. 38";
  coordinates kept with quotes so the UI highlights the cited bbox; verify
  quotes against extracted text before showing; name the layer honestly —
  text layer vs page image/OCR) and §Transferable-5 (any claim carries
  `[file · p.N]`, citation click jumps and highlights).
- **Missing in:** multimodal M-15 (filename/method/page-range/truncation
  beside the original) and files F-14 — no clickable citation, no bbox
  highlight, no logical-vs-printed disambiguation, no quote-verification or
  layer-honesty labelling rule.
- **Add exactly:** derived-text/citation tasks: citation chip format, click →
  viewer opens at page N with bbox highlighted, logical+printed page both
  shown when they differ, unverifiable quotes flagged, and OCR/vision-derived
  text labelled with its uncertainty.

### G-36 — Attach-time PDF probe/routing and page-scope constitution missing (Major · affected: multimodal)
- **Source:** `docs/multimodal-masscode-map/03-input-pdf-documents/map.md`
  §Activation-detection ("a cheap probe (page count, byte size, extracted-
  chars-per-page sample) decides routing… the probe… should never itself cost
  a model call"), §Transferable-3/4 (never whole-PDF-native by default;
  show pages × est. tokens, default ranges/chunks; route visibly and record
  routing in provenance), §Citation-retrieval (beyond a few hundred pages,
  chunk-and-retrieve over stuffing).
- **Missing in:** multimodal M-12/M-14 (capability gate + token estimate) — no
  probe task, no visible routing record, no whole-file confirm threshold
  (source suggests confirm above ~50 pages with "these pages only" offered),
  no retrieval-over-stuffing deferral.
- **Add exactly:** probe task (local sampling, no model call), routing label
  recorded in DerivedText provenance per part (extracted/native/vision),
  whole-file confirm above a named page/token threshold offering page ranges,
  and a recorded deferral for chunk-retrieval on large files.

### G-37 — Generated-PDF provenance and semantic version diff absent (Major · affected: artifacts, files, review)
- **Source:** `docs/multimodal-masscode-map/03-input-pdf-documents/map.md`
  §Transferable-9 (agent-generated PDFs: author Markdown/HTML/code source,
  generate from it, store source alongside the artifact, render-verify pages,
  re-open through the read path) and §Transferable-10 (never bytewise diff:
  per-page extracted-text diff, table diff, side-by-side thumbnails, per-page
  text hash so "pages 12 and 19 changed" is answerable).
- **Missing in:** artifacts A-03/A-08/A-14 (diff bundle, media card,
  project-bound copy) and review R-14 (binary rows by name/size/type) — no
  source-beside-artifact rule, no render-verify step, no semantic PDF diff.
- **Add exactly:** artifact task for generated documents (source ref stored
  with the artifact, render-verify status shown, re-read path offered) and a
  review/files task for semantic document diff (per-page changed list via
  text hash + thumbnail compare) or an explicit deferral naming the backend
  read path as its prerequisite.

### G-38 — Tree orientation aids decision unnamed: sticky ancestors, single-child folding (Minor · affected: files)
- **Source:** `docs/second-agent-map/u6-inspector-panels/map.md` §Transferable-5
  (auto-reveal/scroll + honour line, already F-04; "add sticky ancestor rows
  only if tree depth makes orientation a real problem — measure first") and
  §Per-product-Zed (single-child directory folding, compare-two-marked-files).
- **Missing in:** files F-01/F-04 — auto-reveal present, but no measure-first
  deferral recorded for sticky rows or folding, so the omission reads as
  oversight rather than decision.
- **Add exactly:** one deferred line in files Boundaries/checklist: sticky
  ancestors + single-child folding deferred pending a depth/orientation
  measurement on real trees.

### G-39 — Selection-to-composer and editor keyboard contract unowned (Major · affected: files, verification, keyboard-focus, review)
- **Source:** `docs/second-agent-map/u6-inspector-panels/map.md`
  §Transferable-7 (Devin `Cmd/Ctrl+L`: send terminal selection to composer as
  attachment); `docs/second-agent-map/p6-zed-acp/map.md` §Composer
  (selection-to-thread `cmd->`/`ctrl->` or `+`→Selection); `docs/second-agent-map/p3-windsurf-devin/map.md`
  §Terminal (selection-to-agent `Cmd/Ctrl+L`, `@`-mention terminal);
  `docs/second-agent-map/p5-cline-vscode/map.md` §Composer (right-click
  Add/Fix/Explain selection, terminal output to agent, Generate Commit
  Message from staged diff); `docs/second-agent-map/u7-keyboard-focus/map.md`
  §Transferable-pane-grammar.
- **Missing in:** verification (no send-selection task), files (DocumentEditor
  F-06 has Stage button only — no editor chord contract despite keyboard-focus
  K1 declaring an `editor` context), review R-08 (commit message is manual
  input; no generate-from-diff task or deferral), keyboard-focus K4/K6 (no
  selection-to-context chord).
- **Add exactly:** tasks naming (a) chords: selection→composer (editor +
  terminal), terminal-mention, (b) editor bindings (Stage chord, dirty-close
  prompt keys) filling the declared `editor` context, (c) generate-commit-
  message from staged diff or its explicit deferral, each with focus-return
  to the source surface per K2.

### G-40 — Rename/move/delete file-change presentation and rename-origin freezing missing (Major · affected: review, artifacts)
- **Source:** `docs/reference-agent-map/06-diff-review-undo/map.md`
  §End-to-end-3 (move writes destination first, then removes source; failure
  mid-move "correctly reports only the committed destination half"),
  §End-to-end-6 (tracker "tracks rename origins… Display roots freeze on
  first sight per environment so a steer cannot rebase published paths");
  §Activation-patch-end (empty diff clears a shown one).
- **Missing in:** review R-01/R-02/R-05 (hunks, net per file, intended/applied)
  — no Add/Delete/Move row semantics, no rename-origin carrying, no
  display-root freeze, no empty-net-diff disappearance rule.
- **Add exactly:** tasks: created/deleted/moved files render as distinct row
  kinds (move shows origin→destination, mid-move failure shows the committed
  half only); published paths never rebase mid-turn; a proposal whose net
  diff becomes empty drops its row instead of rendering empty hunks.

### G-41 — Exactness flag semantics for partial apply missing (Major · affected: review, artifacts)
- **Source:** `docs/reference-agent-map/06-diff-review-undo/map.md`
  §State-model (`AppliedPatchDelta {changes, exact}`, exactness monotone) +
  §Failure-partial ("marks the delta inexact on failed writes,
  unreadable/binary overwritten targets, or symlink destinations… the UI turn
  diff disappears… rather than lying") + §Transferable-two-phase ("sequential
  per-hunk application with an exactness flag… is the honest semantics").
- **Missing in:** review R-15 (per-edit outcomes listed, no rollback claimed)
  and PLAN F12-T2 (serial apply, exact per-file outcomes) — neither spec
  defines the `exact=false` invalidation UI: bundle/turn diff must clear or
  mark itself inexact rather than present a trustworthy net diff.
- **Add exactly:** exactness rule in review + artifacts: any failed write,
  unreadable/binary/symlink overwritten target flips the bundle to inexact;
  inexact bundles are labelled as such (or the net diff clears) and partial
  per-file outcomes remain individually listed.

### G-42 — Worktree setup/cleanup warnings missing; creation still blocked without a path (Major · affected: review)
- **Source:** `docs/second-agent-map/p2-cursor/map.md` §Agents-Window-worktrees
  (setup commands via `worktrees.json`, `$ROOT_WORKTREE_PATH` copies e.g.
  `.env`; cleanup "does not read git status, so uncommitted/unpushed work…
  is deleted. Copy the warning, not the policy"); `docs/second-agent-map/p3-windsurf-devin/map.md`
  §Subagents-worktrees (chosen at session start only, immovable; Merge button;
  "warn on relative-path build breakage; pick one explicit cleanup regime").
- **Missing/vague in:** review R-09/R-10 (switch guarded; creation blocked —
  no create command in frozen list) and PLAN F8-T4 (creation-time only,
  explicit cleanup). No setup-step surface, no dirty-default cleanup warning,
  no relative-path breakage warning in any frontend spec.
- **Add exactly:** tasks/deferrals: creation blocked-on-contract stays, but
  the panel must state the cleanup regime it will use (never delete
  uncommitted/unpushed work silently — dirty check first), the
  relative-path breakage warning text, and where setup commands/env copies
  will surface when creation unblocks.

### G-43 — Checkpoint rows, Compare, and three-axis restore neither tasked nor rejected (Major · affected: conversation, review)
- **Source:** `docs/second-agent-map/p2-cursor/map.md` §Transferable-6
  (checkpoints tied to timeline messages, files-only restore, preview-before-
  restore, honestly labelled local-not-git); `docs/second-agent-map/p5-cline-vscode/map.md`
  §UI/UX-checkpoint-row (bookmark row: Compare in native diff; Restore Files /
  Restore Task Only / Restore Files & Task; message-edit-with-restore) +
  §Transferable-2 (add transcript semantics, not shadow Git — our journal is
  stronger).
- **Missing in:** conversation (no checkpoint row in timeline; C-28 is
  conversation-only edit) and review (journal apply/undo only; no Compare
  surface for applied proposals, no statement that journalled proposals *are*
  the checkpoint surface and shadow checkpoints are rejected).
- **Add exactly:** an explicit architecture line in conversation+review
  Boundaries (journal proposals in Review are the only restore surface;
  timeline checkpoint bookmarks deferred/rejected with rationale) or tasks
  for checkpoint rows + Compare + three-axis restore when a longitudinal
  snapshot surface is adopted.

### G-44 — Hunk rendering fidelity: syntax/intraline emphasis and render bound unnamed (Minor · affected: review)
- **Source:** `docs/reference-agent-map/06-diff-review-undo/map.md`
  §End-to-end-5 (TUI diffs syntax-highlighted with intraline segments) and
  §Context (rendering capped at 100 ms, "invalidates rather than stall").
- **Missing in:** review HunkDiff manifest ("pure 3-context hunk computation +
  capped unified rendering") — no syntax-highlight/intraline requirement, no
  time bound.
- **Add exactly:** one line in R-01: hunks render through the files viewer
  highlighting pipeline (no second highlighter), intraline emphasis optional/
  deferred named, and rendering is line-capped (already) with no stall —
  measured by the B1 500-line acceptance.

### G-45 — Model-tool search guidance not owned by any frontend spec (Minor · affected: search)
- **Source:** `docs/reference-agent-map/10-search-navigation-lsp/map.md`
  §Transferable-guidance ("Guidance text is part of the tool… steering the
  model away from shell `grep`/`rg`/`find`… including the literal-substring
  (not regex) semantics") and `docs/engineering-deep-map/05-code-search-deep/map.md`
  §Transferable-4 (state literal semantics in tool descriptions).
- **Missing in:** search SE-04 publishes semantics **in the panel** only;
  search Boundaries never names the session-owned tool-description consumer.
- **Add exactly:** one Boundaries line in search spec: model-facing literal-
  semantics + no-shell-search steering text is owned by the session folder;
  this panel's SE-04 line is the user-facing twin — or a task if search owns it.

### G-46 — Stale-root scope rejection and partial-files listing vague in search UI (Minor · affected: search)
- **Source:** `docs/reference-agent-map/10-search-navigation-lsp/map.md`
  §Transferable-LSP (desktop root check rejecting a stale `project_root` is
  the workspace-key idea) and §State-model (`partialFiles` in the UI type);
  `docs/engineering-deep-map/05-code-search-deep/map.md` §Ranking (partial
  files truncate at last newline "and are listed").
- **Vague in:** search SE-02 ("limitation reasons distinguished (… partial
  files)"), SE-05 (generation counter) — no task binds results to the
  project/task scope they were queried under, and no UI line lists partial
  files distinctly from omitted matches.
- **Add exactly:** scope-binding rule (results render only under the
  root+task they were queried for; a scope change mid-search discards them
  with a labelled stale state) and a partial-files footer line distinct from
  `omittedCount`.

### G-47 — Derived activity line (elapsed + interrupt hint, truncation priority) unowned in audited specs (Major · affected: conversation, shell)
- **Source:** `docs/second-agent-map/u8-background-indicators/map.md`
  §Anatomy-2/3 (derived verb phrase, never hand-set strings; `Working (1m 05s
  • esc to interrupt)` with elapsed/interrupt pinned first) §Anatomy-truncation
  ("interrupt hint and elapsed first, background summary second, hook text
  last") §Transferable-2 (derive from `(busy, liveTool.state, approvals)` in
  one place; 1 s tick only while busy; keep `role=status`).
- **Missing in:** conversation (C-25 activity label mentioned only as an
  aria rule), shell StatusStack S-13 (notices, not the busy line), tasks
  T-02/T-03 (rail derivation). PLAN assigns `RunActivityLine.tsx` to the
  errors-observability folder (F14), which is outside this audit's ten specs
  — so within the audited set the surface has no task, format, or tick rule.
- **Add exactly:** cross-reference task in conversation or shell naming the
  owner file, the derived-text inputs, the pinned `(elapsed • interrupt-hint)`
  segment and truncation priority, and the busy-only 1 s tick.

### G-48 — TodoStrip presentation rules missing beyond "counts only" (Major · affected: artifacts, tasks)
- **Source:** `docs/second-agent-map/u4-todo-plan-ui/map.md` §Per-product-DeepSeek
  (inline row `{done}/{total} complete · {first active} +{extra}`, parallel
  count in a **non-truncating** span; dock header counts with **zero segments
  omitted**) §States (finished list kept visible at turn end, retired next
  turn; counts-not-percent because totals change between whole-list writes)
  §Transferable-checklist (last-snapshot-wins derivation; keep finished list
  until next user turn, then retire — "state this lifecycle in code").
- **Missing/vague in:** artifacts A-06 ("counts only, read-only… empty snapshot
  renders nothing") and tasks T-06 — no inline-row format, no zero-omission,
  no non-truncating active count, no finished-list lifecycle, no snapshot-
  derivation rule.
- **Add exactly:** presentation spec for TodoStrip: inline format string,
  dock header zero-omission, glyph+text status, last-snapshot-wins derivation
  walking turns, finished-list-kept-until-next-user-turn lifecycle, and the
  whole-list-replacement caveat (which is also why no % and no click-to-jump
  — items have no stable ids).

### G-49 — Plan loop: Keep-planning, editable plan text, awaiting-review state, guard list (Major · affected: artifacts, tasks, conversation)
- **Source:** `docs/second-agent-map/u4-todo-plan-ui/map.md` §Interaction-plan-review
  (review blocks the turn; session row amber "Plan awaiting review"; "dismissal
  (`Esc`, 'user wants to speak') ≠ rejection — returns to conversation, stays
  in plan mode") §Transferable-plan (Keep planning button beside
  Approve-and-build; keep all disabled guards — busy, recovered approval,
  queued follow-up "must never count as approval"; editable plan text: Edit →
  textarea seeded from stored text, save writes back **unapproved**, length-
  capped/re-validated, approval refers to text shown; quote stored text as
  untrusted when re-sent; title block from plan's first heading).
- **Missing in:** artifacts A-04 (feedback box → queued follow-up; approve
  dispatches with revision; states drafting→awaiting-review→approved) —
  no Keep-planning affordance, no editable-plan task, no Esc≠reject rule, no
  guard list, and tasks spec has no "Plan awaiting review" precedence/badge
  (T-02 precedence would bury it under running).
- **Add exactly:** A-04 additions (Keep planning focuses composer, leaves plan
  unapproved, typed feedback supersedes; Edit-plan textarea seeded/saved-
  unapproved/capped; Esc = return-to-conversation, never reject), the guard
  list verbatim, untrusted-quote labelling on re-send, first-heading title,
  and a tasks T-02 amendment giving `plan-awaiting-review` action-required
  precedence with its own label in rail + inbox.

### G-50 — Goal surface unnamed: neither deferred nor rejected (Minor · affected: tasks, artifacts)
- **Source:** `docs/second-agent-map/u4-todo-plan-ui/map.md` §Anatomy-goal +
  §Transferable-goal ("only if ever": durable `{objective, phase, revision}`,
  activation never persisted, load disarmed, explicit Resume re-arms, cap as
  `Round n/max` text, no % bar; completed renders nothing).
- **Missing in:** tasks and artifacts specs — goals appear in PLAN traceability
  (rows 13/29) but no frontend spec records a deferral or rejection, the
  persistence split, or the no-auto-resume rule.
- **Add exactly:** one deferred/rejected line in tasks Boundaries: goal rounds
  out of v1; if adopted, phase persists but activation never does (load
  disarmed, human Resume re-arms), cap shown as `Round n/max`, no %.

### G-51 — T2 browser gate list not enumerated in verification spec; presence/budgets/fixtures missing (Major · affected: verification)
- **Source:** `docs/engineering-deep-map/12b-browser-control-tiers/map.md`
  §Recommendation-prerequisites 1–7 (separate browser process behind closed
  action enum, no model-supplied JS string, `evaluate` default-off/separately
  approved; Rust origin+action-class policy rechecked every navigation/
  redirect/popup with hard escalation for submit/pay/upload/delete and
  credential fields, login/CAPTCHA = pause-for-human; tab ownership — agent
  tabs only, never close user tabs, visible agent cursor/badge, global stop,
  per-run action/time/token budgets; isolated-by-default profile policy with
  wipe affordance, never copy the user's Chrome profile; observation budget +
  injection test fixtures in CI; sandboxed process, downloads denied, upload
  allowlist, idle reaping, audit log) and §Activation (Devin agent cursor +
  favicon swap, user clicks pass through); §Security (per-run budgets with
  hard stop "independent of the model").
- **Missing in:** verification V-12 ("blocked behind the recorded prerequisite
  gate") — the seven prerequisites, presence rules, budgets, and fixtures are
  nowhere in the spec (PLAN §3.11 only says "gate list recorded").
- **Add exactly:** V-12 expanded to enumerate all seven prerequisites as
  acceptance gates, plus: no T2 claim without the injection fixtures (hidden-
  text page, redirect-to-evil-origin page, fake login page) passing, and a
  hard per-run stop independent of model output.

### G-52 — Preview report invalidation, inspect race, and admission edges missing (Major · affected: verification)
- **Source:** `docs/engineering-deep-map/12a-browser-preview-link/map.md`
  §Activation-resize ("the inspection report is remounted… so stale
  measurements cannot pose as current"), §Activation-observe-ordering
  ("'Inspect the current page again' path is a designed outcome"), §Transferable-5
  (admit `0.0.0.0`/`[::]` dev-server binds as loopback-class; never silently
  normalise `0.0.0.0:3000` ≡ `localhost:3000`), §Security-1 (bare
  `localhost:3000` accepted by prefixing `http://`).
- **Missing in:** verification V-07/V-09/B4 — no report-invalidation on
  resize/preset, no page-changed-mid-inspect error state, no `0.0.0.0`/`[::]`
  admission decision, no scheme-less address handling.
- **Add exactly:** tasks/acceptance: resizing or changing preset invalidates
  the shown report (remount/re-inspect prompt); navigation during inspect →
  named "page changed — inspect again" error, never a report about the wrong
  URL; `0.0.0.0`/`[::]` admitted-or-refused decision recorded with the
  distinct-origin note; scheme-less `host:port` entry accepted with prefixing
  or refused with teaching text.

### G-53 — Acceptance overclaims: origin lock absoluteness and devtools absence (Major · affected: verification)
- **Source:** `docs/engineering-deep-map/12a-browser-preview-link/map.md`
  §Security-residual ("The origin lock governs *top-level navigation*, not
  the network… subframe behaviour is [unverified]"), §Open questions 1–2
  (`devtools(false)` in debug builds unverified per platform; subframe
  `on_navigation` firing unverified across engines).
- **Wrong in:** verification B3 ("the preview never leaves its origin") and
  ## Boundaries ("devtools on the preview" forbidden as if guaranteed) —
  both state as fact what the source map leaves unverified.
- **Add exactly:** qualify B3 to top-level navigation ("top-level navigation
  never leaves the origin; subresources/subframes follow web rules — policy
  unverified per engine, do not claim otherwise") and Boundaries to "devtools
  disabled via builder flag; debug-build/per-platform proof is a verification
  task, not an assumption."

### G-54 — Deferred agent-PTY design incomplete: authority freeze, SIGINT-vs-close, readiness honesty (Major · affected: verification)
- **Source:** `docs/engineering-deep-map/11-terminals-deep/map.md`
  §Lifecycle-approval (freeze authority at spawn; reject mode changes while
  sessions open) §Lifecycle-close (send-cancel `SIGINT`s the verified
  foreground group and **keeps the session**; closing destroys it) §Lifecycle-
  background (readiness = parsed candidates **confirmed** by TCP/HTTP probe +
  liveness; `timeout`/`inferred_idle` never claimed as exit);
  `docs/reference-agent-map/09-terminal-exec/map.md` §Failure ("Timeout ≠
  failure, and ≠ exit").
- **Missing in:** verification V-06 (handle, probe-based readiness, restart
  sequence) — no freeze/reject-mode-change rule, no interrupt-foreground vs
  close distinction, no readiness-reason honesty rule.
- **Add exactly:** V-06 additions: authority frozen at spawn (mode/permission
  change while an agent session is open is refused), interrupt-foreground
  (SIGINT fg group, session survives) distinct from close, and readiness
  reasons (`timeout`/`inferred_idle`) never rendered as exited/ready.

### G-55 — Model-bound terminal/trace output sanitisation and secret redaction missing (Major · affected: verification, conversation)
- **Source:** `docs/engineering-deep-map/11-terminals-deep/map.md`
  §Output-handling (sanitisation is a parser problem: drop OSC payloads —
  "OSC 52 clipboard = injection into user clipboard *and* model context";
  redact secrets pre-model/pre-log; force `TERM=dumb, NO_COLOR, PAGER=cat`
  for agent one-shots so output is textual).
- **Missing in:** verification V-13/V-17 (trace expansion, evidence bounded
  IO) and conversation ToolRow bodies C-04 — bounded, but never sanitised or
  redacted by any frontend task; OSC 52 in particular reaches both clipboard
  and context untouched.
- **Add exactly:** sanitisation task for every model-bound or log-bound
  terminal/command rendering owned by these folders: boundary-aware escape
  stripping (OSC payloads dropped, OSC 8 label kept/target validated), secret
  redaction before trace/evidence display, and the dumb-env rule stated for
  agent one-shot bodies (rust-owned production, frontend-owned display contract).

### G-56 — Trace ledger: record inspector, fold-by-default, bounded window missing (Major · affected: verification)
- **Source:** `docs/second-agent-map/u6-inspector-panels/map.md`
  §Transferable-9 (search text; **fold command output by default** with
  expand-per-record; record inspector click-row → Input/Output/timing detail
  *inside* TracePane replacing ToolActivity expansion; "Cap rendered rows
  with the same bounded-window discipline Trajectory uses for long ledgers").
- **Missing/vague in:** verification V-13 ("rows expand with larger caps") —
  no fold-by-default rule, no in-pane record inspector, no row/window cap for
  long tasks.
- **Add exactly:** V-13 additions: output folded by default per record,
  inspector detail surface inside the pane (same card components, larger
  caps), and a named rendered-row bound with an omitted-count line for long
  ledgers.

### G-57 — Background job-card anatomy absent from deferred/blocked tasks (Major · affected: verification, tasks)
- **Source:** `docs/second-agent-map/u8-background-indicators/map.md`
  §Transferable-5 (card = kind+label, id, elapsed ticking, output tail at the
  8 KB live cap, Stop label tracking settlement `Stop → Stopping… → gone`,
  `reported`/unread marker; TracePane "Background" filter as host surface);
  `docs/second-agent-map/p4-gemini-cli/map.md` §Transferable-13 (owner + id +
  visibility toggle + list + kill in composer grammar).
- **Missing in:** verification V-06 (deferred agent PTY/dev-server) and tasks
  T-10 (blocked registry) — both one-liners with no card anatomy, no
  settlement labelling, no unread/reported rule, no list/kill grammar.
- **Add exactly:** job-card anatomy paragraph in V-06/T-10 so the deferred
  surfaces are implementable later without re-research: anatomy fields,
  settlement-tracked stop, reported-once completion marker, output-tail cap.

### G-58 — Terminal close grace and input-suspension UI state missing (Minor · affected: verification)
- **Source:** `docs/reference-agent-map/09-terminal-exec/map.md`
  §Transferable-7 (await quiescence, TERM→KILL grace default 3 s, delete id
  after reader confirms; suspend input, await close) and
  `docs/engineering-deep-map/11-terminals-deep/map.md` §Lifecycle-close
  (idempotent, tree-scoped, ~3 s grace before force-kill).
- **Vague in:** verification V-02 (lifecycle names `closing`) and B2 (exactly
  one exit state) — no client-visible closing behaviour (input suspended,
  tab labelled closing, close idempotent on double-click).
- **Add exactly:** closing-state UI rule: input suspends on close, tab shows
  closing until the single Exit event, repeat close is a no-op, and a forced
  kill after grace is labelled as such.

### G-59 — Browser report / generated media entering composer lacks untrusted labelling and URL allowlist (Major · affected: verification, conversation, artifacts)
- **Source:** `docs/engineering-deep-map/12b-browser-control-tiers/map.md`
  §Security-injection (observations are "a separate untrusted channel (never
  merged into system/user instructions)"; fresh approval when origin/action/
  target changes); `docs/multimodal-masscode-map/05-agent-output-files-media/map.md`
  §Rendering-Redchats (markdown image gate verbatim: only
  `/api/uploads/<32-hex>(/thumbnail)?` or credential-free public HTTPS ≤4096
  chars, no IP/localhost/internal hosts — else text placeholder).
- **Missing in:** verification V-11 (report inserts as pending context — no
  untrusted label), conversation ComposeBox/PendingTray (no provenance class
  for page-derived text), artifacts A-08 (media ref shape — no URL allowlist
  for agent/markdown images in Code surfaces).
- **Add exactly:** provenance labelling task (page-derived/report context
  chips marked untrusted-data, visually distinct from typed text, removable),
  and the InlineImage allowlist quoted verbatim as the Code image gate with
  placeholder fallback — or an explicit deferral to the shared renderer
  naming this rule as required content (see G-28).

### G-60 — Multi-file deliverables: bundle, preview tabs, line-suggest, placeholder states unnamed (Major · affected: artifacts, conversation, review)
- **Source:** `docs/multimodal-masscode-map/05-agent-output-files-media/map.md`
  §Activation-4 (bundle-as-zip "Download all" for >1 file; nine download icons
  are neither honest answer), §Rendering-website (preview tabs across one
  response's files with Arrow/Home/End; line-level suggest-a-change into the
  next draft for ≤1500-line sources; placeholder ≠ artifact — streaming fence
  shows "Preparing a downloadable file…"/"File generation did not finish"),
  §Transferable-7 (sync debt stated, not reimplemented).
- **Missing in:** artifacts A-02/A-08 (card shell, media) — no bundle task or
  sync deferral, no multi-file tab strip, no line-suggest for generated
  sources (review R-12 covers proposal hunks only), no placeholder states.
- **Add exactly:** decisions/tasks: bundle-as-zip deferred to website sync
  (named, with the >1-file trigger), preview-tab strip deferred likewise or
  tasked, line-suggest extended-or-deferred for generated files, and the two
  placeholder states (preparing / generation-failed) for in-flight files.

### G-61 — Generated-media placement timing, video cards, version regimes incomplete (Minor · affected: artifacts)
- **Source:** `docs/multimodal-masscode-map/05-agent-output-files-media/map.md`
  §Activation-2 (Codex holds completed images until turn end, then places them
  after the answer), §Persistence-versions ("chat attachments version with
  the message, workspace files with git/the journal, published pages with the
  URL — and the UI must say which"), §Rendering (no video branch in cards).
- **Vague in:** artifacts A-08 ("placeable after the turn's prose"), A-13
  (versioning label — parenthetical covers only the workspace regime).
- **Add exactly:** hold-until-turn-end placement rule, video/audio output
  card kinds with controls (or deferral), and A-13 expanded to name all three
  version regimes with per-regime UI wording.

### G-62 — Unknown update/enum preservation rule missing (Major · affected: artifacts, conversation)
- **Source:** `docs/second-agent-map/p6-zed-acp/map.md` §ACP-components
  (unknown update variants "SHOULD be preserved raw in stored history and
  shown generically; unknown enum values must not be coerced to nearest
  known") + §Transferable-2 (graceful absence; generic rendering with raw
  payload preserved).
- **Missing in:** artifacts A-01 (unknown kinds render generic card, never
  throw) and conversation C-04 (unknown tools generic fallback) — neither
  requires raw-payload preservation in history nor forbids enum coercion
  (e.g. an unknown tool status silently becoming `failed`).
- **Add exactly:** preservation rule in both: unknown kinds/statuses persist
  their raw payload, render as a labelled generic row, and are never coerced
  to a nearest known value; acceptance fixture with an unknown-kind +
  unknown-status artifact/tool row.

### G-63 — Keyboard lists incomplete: transcript navigation, thread switching, palette contents, unnamed chords (Major · affected: keyboard-focus)
- **Source:** `docs/second-agent-map/u7-keyboard-focus/map.md` §Transferable-pane-grammar
  (focus-composer return key — unnamed in source too, spec must pick one;
  inspector cycling `⌘/Ctrl+1…6` **or** F6 walk — spec must pick one);
  `docs/second-agent-map/p6-zed-acp/map.md` §Keyboard (switch threads
  `ctrl-tab`, thread search, archive `shift-backspace`, review
  `shift-ctrl-r`, add-selection `cmd->`, expand editor `shift-alt-escape`;
  every action palette-discoverable); `docs/second-agent-map/u5-conversation-steering/map.md`
  §Per-product-Zed (keyboard message/prompt-to-prompt navigation, pane and
  editor focus); `docs/second-agent-map/u7-keyboard-focus/map.md` §Pane-switching
  (Gemini warns before leaving a shell input — a trap with exit announcement
  where the unfocused pane shows no caret).
- **Missing/vague in:** keyboard-focus K4 (palette contents listed: new-task,
  model cycle, mode cycle, panel toggles — no thread switch/archive/review/
  selection/expand-editor), K6 ("focus-composer return key" and
  "⌘/Ctrl+1…6 or F6" left as alternatives, no transcript prompt-navigation
  chords), no terminal focus-loss announcement.
- **Add exactly:** named chords (pick one per alternative), palette inventory
  completed from the p6 list or explicitly deferred items named, prompt-to-
  prompt navigation binding, and a terminal focus-loss warning rule (visible
  "terminal focused — Esc returns to composer" affordance while xterm owns
  keys).

### G-64 — Shell/conversation switcher ownership duplicated and vague (Major · affected: shell, conversation)
- **Source:** `docs/second-agent-map/u10-model-profile-switching/map.md`
  §Anatomy-placements (composer for current session, settings for defaults —
  two placements deliberately); `docs/implementation/shell/spec.md` S-11 vs
  `docs/implementation/conversation/spec.md` C-35/manifest `ModeModelControls.tsx`.
- **Vague in:** shell S-11 ("Reserve the composer-adjacent switcher slot;
  mode/model/permission controls lock…") while conversation owns
  ModeModelControls and shell owns ProfileSwitch — which folder renders
  mode/model/permission vs profile, and who owns lock-reason text, is
  inferable only by reading both manifests together; neither Boundaries
  section names the split.
- **Add exactly:** ownership sentence in both specs: shell renders frame +
  profile switch + slot; conversation renders mode/model/permission controls
  and lock reasons inside the slot; session owns the underlying state.

### G-65 — Speech/voice strip phases and dictation landing rule unnamed (Minor · affected: conversation)
- **Source:** `docs/second-agent-map/u1-composer-input/map.md` §Interaction-11
  (voice strip Connecting → Active with live/muted indicator; recognised
  speech appends as ordinary text at the caret through normal token/undo,
  editable before sending; mute/stop are visible controls).
- **Vague in:** conversation C-32 ("port an affordance only if the shared UI
  already has one") — no phase states, no caret-landing rule, no visible
  stop/mute requirement recorded for when it lands.
- **Add exactly:** deferral detail in C-32: if dictation ever ships, strip
  phases connecting/active/muted without displacing the buffer, text lands
  at caret as ordinary editable text, mute/stop visible controls.

### G-66 — PyMuPDF/AGPL rejection not stated in frontend specs (Minor · affected: multimodal, files)
- **Source:** `docs/multimodal-masscode-map/03-input-pdf-documents/map.md`
  §Tavily-supplement-3 (distributed desktop app ⇒ AGPL obligations reach the
  conveying work; "default decision: do not adopt PyMuPDF for a closed-source
  desktop build" — pdf.js or MIT pdfplumber/pdfminer instead).
- **Missing in:** multimodal Boundaries and files F-15 (highlighting only) —
  PLAN traceability row 58 records "PyMuPDF-AGPL no" but no folder spec an
  implementer reads carries the prohibition.
- **Add exactly:** one Boundaries line in multimodal (and files if it ever
  extracts): PyMuPDF rejected for this distribution (AGPL); extraction
  frontends must not assume it; any future server extractor choice is a
  recorded decision.

### G-67 — Rail filter deferral (T-11) and shell pop-out deferral (S-16) lack triggers/choices (Minor · affected: tasks, shell)
- **Source:** `docs/second-agent-map/u6-inspector-panels/map.md`
  §Transferable-11 ("offer exactly one escape hatch… pop-out/second window
  for Review or Browser **or** Zed-style zoom… Until a user story demands
  diff-beside-terminal, tabbed-with-mounted-identity is the correct budget");
  `docs/second-agent-map/p5-cline-vscode/map.md` §Task-list (history fuzzy
  search across prompts/responses/code/filenames, sorts, favorites — the
  volume-justified rail features named concretely).
- **Vague in:** tasks T-11 ("when list volume justifies it" — no threshold, no
  feature list) and shell S-16 (pop-out *or* zoom lumped, no chosen hatch).
- **Add exactly:** T-11 trigger metric (e.g. task count at which title/status
  filter activates) + the p5 feature list as the deferred bundle; S-16 pick
  the single hatch (name it) with its concrete-user-story trigger.

## Verified-complete (per source file)

Completeness below means the plan/spec carries the source's transferable
frontend detail with a task or acceptance an implementer can verify. Partial
coverage is in Gaps above, cross-referenced by the gap that owns the remainder.

- **`docs/reference-agent-map/06-diff-review-undo/map.md`** — net diff from
  journalled before/after (review R-01/R-02), UI-only render caps with stored
  text intact (R-01/B1), conflict via Discard/Forget never recomputed
  (R-04/B2), proposal-vs-git separation (R-06), intended→applied swap with
  fallback (R-05), viewer proposed/original toggle (files F-05), AI review
  deferred with defensive parsing (R-13), per-edit partial outcomes (R-15),
  refetch-not-invent phases (R-16). Remainder: G-40, G-41, G-44.
- **`docs/reference-agent-map/09-terminal-exec/map.md`** — user-only PTY,
  model never calls terminal write (verification V-05/B7), explicit lifecycle
  + Rust-minted owner-bound ids + unknown-id surfacing (V-02), hidden-but-live
  with re-fit (V-01), confirm-or-preserve scope change with detach≠close≠scope
  (V-03), retained-transcript replay + honest restart loss (V-15), single
  resize contract (V-16). Remainder: G-54, G-55, G-58.
- **`docs/reference-agent-map/10-search-navigation-lsp/map.md`** — proposed
  flag preserved end-to-end or disk-only labelled (search SE-01/B1),
  collection-vs-retention split with omitted count (SE-02), one retention
  pass + per-file cap + round-robin (SE-03), literal semantics published
  (SE-04/B5), UI cancellation + generation guard (SE-05/B3), spill locator
  (SE-07/B2), exclusion footer (SE-08/B4), finder separated from content
  search (SE-09), fixtures before claims (SE-14/B6). Remainder: G-45, G-46.
- **`docs/reference-agent-map/15-ui-shell-interaction/map.md`** — concession
  solver with untouched preference (shell S-01/B2), percent+px layout
  back-compatible (S-02), mounted-but-hidden identity (S-04/B1), one-view
  entered from derived-closed (S-05), precedence-as-data stack with declared
  Esc (S-08/B3), derived per-tab badges (S-07), boot honesty (S-12), scoped
  status stack (S-13/B5), pointercancel abandon (S-20/B6), task-switch
  derives closed (S-21), theme reskin + cache invalidation (S-19). Remainder:
  G-04, G-13.
- **`docs/second-agent-map/u1-composer-input/map.md`** — four-outcome submit
  plane (conversation C-09/B1), seat swap by draft content (C-10), IME/repeat
  guards (C-11/B2, exact mechanisms G-30), honest single-slot queue with
  edit-back and replace-or-append (C-12), multi-item queue deferred honestly
  (C-13), anchored inline `@` picker with per-token Esc (C-16/B4), atomic
  tokens (C-17), paste placeholder no-leak rule (C-18/B3), busy paste refusal
  spoken (C-19/B3), per-task ↑/↓ history (C-20), cross-session history
  deferred unmixed (C-21), narrow wrapping (C-33), slash deferred to real
  commands only (C-31), voice/editor deferred (C-32, detail G-65).
  Remainder: G-14, G-15, G-16, G-17, G-29.
- **`docs/second-agent-map/u2-toolcall-rendering/map.md`** — row anatomy
  (glyph + sr text + verb/object + computed chevron, C-03), tool-shaped
  bodies with unknown fallback (C-04), head+tail with omission count (C-05),
  Exploring grouping broken by failure (C-06), summary-as-file-link (C-07),
  seven textual states + dimmed failed durations (C-08), approval keys +
  inspection-open-while-pending (C-15/B7), copy-expanded-body (C-27), trace
  as larger-cap details surface (verification V-13, remainder G-56).
  Remainder: G-26, G-27.
- **`docs/second-agent-map/u3-text-rendering/map.md`** — committed blocks
  immutable / live tail only (conversation C-02/C-25), reader-attributed
  scroll with one threshold + jump chip + prepend anchors (C-24/B6),
  prose out of live regions (C-25), copy raw-vs-plain with inline failures
  (C-27), turn-initial edit-and-resend conversation-only (C-28), prompt TOC
  scroll-only (C-29), reasoning row deferred behind a backend field with
  effort≠visibility (C-30), mermaid completed-fences-only deferred (C-36),
  shared-renderer work correctly blocked website-first (C-26, scope G-28).
  Remainder: G-28, G-31.
- **`docs/second-agent-map/u4-todo-plan-ui/map.md`** — counts never % and no
  check-off (artifacts A-06, tasks T-06/B3), read-only agent-owned checklist
  (A-06), plan feedback-as-follow-up + approve-with-revision client-side loop
  (A-04/B2), server Plan honestly blocked (A-09), plan≠todo≠goal separation
  in purposes. Remainder: G-48, G-49, G-50.
- **`docs/second-agent-map/u5-conversation-steering/map.md`** — grouped
  turn/step timeline (conversation C-01), separate live tail (C-02), approval
  anchored at call site with recovered fallback (C-14), freeze partial on
  stop with Interrupted caption (C-22/B5), park-queue-on-stop stated at the
  gesture (C-23), steering chip + provenance (C-34), delivery labels
  (C-12/V2), edit-and-resend restrictions (C-28), TOC/jump-to-latest (C-29,
  C-24), restart recovery of rail/inbox (tasks T-07/B1). Remainder: G-19,
  G-20, G-21, G-22.
- **`docs/second-agent-map/u6-inspector-panels/map.md`** — concession solver
  before the cliff (shell S-01), percent persistence + frozen drag-start +
  resize hint (S-02/S-03), hidden identity for every pane (S-04), per-tab
  derived badges (S-07), narrow icon rail (S-14), tabbed-only default with
  pop-out deferred (S-15/S-16, choice G-67), preview-tab semantics +
  auto-reveal honouring line (files F-03/F-04), proposal/git seam labelled
  + line comments as queued follow-ups (review R-06/R-12/B6), trace filters
  + outputs section (verification V-13/V-14). Remainder: G-04, G-32–G-39,
  G-54–G-57, G-67.
- **`docs/second-agent-map/u7-keyboard-focus/map.md`** — one binding table
  with contexts rendering hints/menus/cheatsheet (keyboard-focus K1/K7 +
  drift test), ordered stack with declared Esc (K2), approval keys with
  digits-select-not-confirm + text-field exception (K3), collision-checked
  global chords incl. ⌘P/⌘⇧P/⌘/ and Shift+Tab mode cycle with busy/approval
  disable (K4), composer newline labelling + Esc ladder + IME/repeat (K5),
  pane grammar + roving tabindex + slider pattern (K6), remap/vim deferred
  architected via stable ids (K8), focus-after-disappearance successor rule
  (K9). Remainder: G-15, G-27, G-39, G-63.
- **`docs/second-agent-map/u8-background-indicators/map.md`** — action-required
  > running precedence (tasks T-02), status as text+dot never colour-only
  (T-03/V1), reduced-motion fallback (T-02), derived-not-stored status
  (T-05), never "hung" grep-verifiable + elapsed only when real (B3),
  done-unseen named in PLAN F10-T2 (spec remainder G-11). Remainder: G-11,
  G-12, G-47, G-57.
- **`docs/second-agent-map/u9-states-onboarding/map.md`** — scoped banner
  stack, dismissal never masquerades as guard-pass (shell S-13/B5),
  account screens name cause + working alternative (S-12), guard refusals
  spoken in visible text (S-09/B4, profile switch), approval-waiting is
  awaiting via inbox precedence (tasks T-04), pane-local errors stay in
  panes (S-13). Remainder: G-06–G-09.
- **`docs/second-agent-map/u10-model-profile-switching/map.md`** — composer-
  adjacent controls locked while busy/approval/folder-unready with reasons
  (conversation C-35, shell S-11), mode frozen per run, UI never rewrites a
  running turn (C-35), profile-switch guard reasons visible + lifetime label
  "this workspace" + inspector reset (shell S-09/B4), persisted profile
  *choice* via session seam (S-10), replaced-by-design reset behaviour
  documented in PLAN. Remainder: G-24 (risk/propagation), G-25, G-64.
- **`docs/second-agent-map/p1-claude-code/map.md`** — visible single-flight
  with grey queued take-back (conversation C-12), resume≠rerun honesty in
  rail recovery (tasks T-07: interrupted reads interrupted, never running),
  scoped don't-ask-again named in words (C-15), plan≠todo surfaces kept
  separate (artifacts A-04/A-06), collapsed one-line tool summaries with
  transcript escape (C-01–C-08), diagnostics deferred to checks/LSP gate
  (search SE-13). Remainder: G-22, G-23, G-29.
- **`docs/second-agent-map/p2-cursor/map.md`** — two-channel steering
  queue-vs-steer-at-next-tool-call with hard stop distinct (conversation
  C-09/B1), plan as reviewable artifact with separate build action (artifacts
  A-04), worktree creation-time-only + guarded switch (review R-09), mode
  lock UI while busy (C-35; dispatcher enforcement is session/rust-owned).
  Remainder: G-04, G-42, G-43.
- **`docs/second-agent-map/p3-windsurf-devin/map.md`** — editable/deletable
  queued steering (conversation C-12), worktree immovable-from-creation
  (review R-09/PLAN F8-T4), preview send-to-composer one-way (verification
  V-11), permission scope naming (C-15, instruments remainder G-24),
  localhost-first preview admission (V-07). Remainder: G-24, G-39, G-54.
- **`docs/second-agent-map/p4-gemini-cli/map.md`** — conflict fix routes
  through Discard/Forget with no recomputed diff (review R-04, files F-07 —
  the re-propose-never-reapply *intent* for journal conflicts), todo
  one-active/counts presentation intent (artifacts A-06, detail G-48),
  loaded-count legibility (files F-09, remainder G-05), discard-trailing-
  unanswered pairing via freeze/synthetic settle (conversation C-22).
  Remainder: G-05, G-24, G-48.
- **`docs/second-agent-map/p5-cline-vscode/map.md`** — Plan/Act as tool gate
  reflected in composer locks + frozen-per-run mode (conversation C-35;
  enforcement session-owned), conversation-only rewind explicitly labelled
  with files untouched (C-28 — the deliberate non-Cline choice, documented),
  per-category scope named at approval (C-15, remainder G-24), living
  checklist kept read-only single-store (A-06, avoiding the two-store flaw).
  Remainder: G-05, G-39, G-43.
- **`docs/second-agent-map/p6-zed-acp/map.md`** — tool-card anatomy
  substantially in conversation C-03/C-04 (title/summary, kind bodies,
  status lifecycle), typed permission options with named scope (C-15,
  remainder G-24), honest queueing editable/per-message (C-12), plans as
  revisioned replaceable artifacts (artifacts A-04), unknown-kind generic
  rendering never throwing (A-01/C-04, preservation remainder G-62),
  keyboard-first binding-table architecture (keyboard-focus K1/K4,
  remainder G-63). Remainder: G-22, G-62, G-63.
- **`docs/engineering-deep-map/05-code-search-deep/map.md`** — all nine
  transferable items have search-spec tasks: proposed decision (SE-01),
  collection/retention split + omittedCount (SE-02), shared retention +
  fairness (SE-03), literal semantics + regex deferred (SE-04/SE-10),
  reachable cancellation (SE-05), include filter (SE-06), spill locator
  (SE-07), exclusion statement (SE-08), no server index without recorded
  decision (SE-12), LSP deferred closed-set (SE-13), fixtures (SE-14).
  Remainder: G-45, G-46.
- **`docs/engineering-deep-map/11-terminals-deep/map.md`** — hardened user
  PTY (verification V-01/V-02/V-16), explicit lifecycle incl. unpublished/
  closing states (V-02), scope confirm-or-preserve (V-03), shell-profile
  legibility seam (V-04), verified user/agent separation (V-05/B7), agent
  PTY + dev-server deferred with probe-confirmed readiness (V-06, remainder
  G-54/G-57), transcript replay on remount (V-15). Remainder: G-55, G-58.
- **`docs/engineering-deep-map/12a-browser-preview-link/map.md`** — three-
  rights boundary restated (verification Boundaries), loopback admission +
  origin lock with teaching message (V-07/B3, qualification G-53), blocked-
  reason categories without URL echo (V-08), honest overflow totals +
  host/page size cross-check + no text/ids in report (V-09/B4), pull-only
  errors-only console ring (V-10/B5), presets named as window widths with
  custom-width option + DPR in every report (V-07), user-pressed send-report
  (V-11). Remainder: G-51–G-53, G-59.
- **`docs/engineering-deep-map/12b-browser-control-tiers/map.md`** — stay
  T0/T1-lite (V-12), T3 rejected on free-tier cost (V-12), no CDP parity
  claimed (V-12/B7), forged console entries are diagnostics never decisions
  (V-10). Remainder: G-03, G-51, G-59.
- **`docs/multimodal-masscode-map/03-input-pdf-documents/map.md`** — hybrid
  routing intent + never whole-PDF-native claim without catalog field
  (multimodal M-12), provenance-labelled derived text beside originals
  (M-15, citation remainder G-35), pre-send estimates with basis (M-14),
  native pipelines honestly blocked (M-16), pdf.js viewer stays shared seam
  never a second previewer (files F-14). Remainder: G-32, G-34–G-37, G-66.
- **`docs/multimodal-masscode-map/04-input-other-files/map.md`** — two file
  worlds labelled distinctly (multimodal M-06 referenced-vs-uploaded chips,
  files Boundaries), truncation disclosed on derived parts (M-15), never
  dump/silent-truncate principle present in artifacts A-11 for outputs.
  Remainder: G-33, G-34.
- **`docs/multimodal-masscode-map/05-agent-output-files-media/map.md`** —
  typed media home before cards, never faked from text (artifacts A-08),
  collapsed one-line / expanded evidence with no surface drift (A-02),
  binary files as named rows never fake-diffed (A-03, review R-14),
  spill-with-locator everywhere (A-11/B4), non-evaluating safety posture
  incl. `sandbox=""` download-to-run (A-12/B3), versioning label (A-13),
  preview-only vs project-bound copy lifecycle with `-v2` default (A-14/B5),
  Outputs surface in trace (verification V-14). Remainder: G-37, G-59–G-62.
- **`docs/multimodal-masscode-map/06-file-attach-ux/map.md`** — tri-state
  gate at every door, fail-closed with remedy + selector action (multimodal
  M-01/M-02/B1), re-gate at send/retry/switch/resume with explicit removal
  only (M-03/B4), DataTransfer-first clipboard seam inside the gesture, no
  polling (M-04), spoken busy refusal (M-05/B2), two-grammar tray with
  remove/replace-after-validate (M-06/M-07/B5), real-percent-or-indeterminate
  progress (M-08), one partial-batch summary live region + success announced
  (M-09/B3), device-door dedupe + library re-validation (M-10), one source
  list for accept/detection with HEIC/GIF remedy wording (M-11/B6), folder
  drop refused with guidance (M-17), folder-seam cancel/error blocked on host
  contract (M-19), audio/video gated refusal-only deferral (M-20).
  Remainder: G-17, G-18.

## Counts by severity

- Critical: **3** — G-01, G-03, G-14
- Major: **49** — G-02, G-04–G-08, G-10–G-12, G-15–G-28, G-32–G-37, G-39–G-43,
  G-47–G-49, G-51–G-57, G-59, G-60, G-62–G-64
- Minor: **15** — G-09, G-13, G-29, G-30, G-31, G-38, G-44, G-45, G-46, G-50,
  G-58, G-61, G-65, G-66, G-67
- Total gap entries: **67** (G-01…G-67)
