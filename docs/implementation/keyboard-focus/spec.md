# keyboard-focus — implementation spec (folder 8, cross-cutting)

Status: **spec complete, implementation not started.** Date: 2026-12-06.
Folder order per `docs/implementation/README.md` step 8: built against the
finished `shell/` (4) and `conversation/` (5) folders and the host
(`src/host/*`). Sibling to `errors-observability/`; the two share the
composition roots but no files.

## Greenfield mandate (binding)

Implemented **fresh from the principles below**. The current tree
(`src/host/*`, `src/code-next/**`) is audited in §Current code verified
only as the replacement baseline. **No current file is copied or ported.**
Old code may be read only for the frozen contracts in §Boundaries
(coordinator order 2026-12-06; impl README rule 3). A `VERIFIED-PRESENT`
status below proves a behavior feasible in the old tree; it does not
close the task — fresh files in the §File manifest close tasks.

## Purpose

Keyboard is a contract (set-two index lesson 5): one named-action binding
table with contexts, rendered hints generated from that table, an ordered
surface stack owning the next keystroke, a declared Escape ladder, focus
restoration to the opener, and approval keys — so menu, cheatsheet,
placeholder hints, and handlers can never drift apart.

## Sources (read in full before writing this folder)

- `docs/second-agent-map/u7-keyboard-focus/map.md` — primary: shortcut
  anatomy (20–34), flows (38–50), focus patterns 1–6 (54–59),
  transferable patterns incl. the current-state audit (63–75).
- `docs/second-agent-map/u8-background-indicators/map.md` — only the
  Escape/interrupt intersections: Stop reachability and the interrupt
  hint (15, 52, 79). Full u8 behaviors are owned by the
  errors-observability/session folders, not this spec.
- `docs/second-agent-map/u9-states-onboarding/map.md` — dismissal
  semantics per surface (23), approval-as-awaiting-not-error (F6, 57),
  Esc declared per approval surface (107).
- `docs/engineering-deep-map/10-efficiency-memory/map.md` — nothing
  normative for bindings; cited only for the "documented gesture" rule:
  an undocumented `Shift+Enter` newline is invisible economics (ptext-only
  map's visibility bar, below). No efficiency claim is made from keyboard
  work.
- `docs/engineering-deep-map/15-best-practices-large-agent/map.md` —
  "one home per fact" (line 20): the binding table is the single home;
  every other surface links/renders from it (anti-pattern 8, line 89).
- `docs/multimodal-masscode-map/01-input-text-only/map.md` UX parts —
  the visibility bar: behavior the platform supplies silently must be
  labeled in UI (lines 79–83), applied to `Shift+Enter`/`Ctrl+J` hints.
- `docs/multimodal-masscode-map/x3-mass-coding-big-companies/map.md` —
  measurement honesty applied to help: a cheatsheet generated from the
  dispatch table is evidence; a hand-maintained list is an anecdote
  (ladder, 96–105). No shortcut-usage telemetry is introduced.
- Indexes: `docs/second-agent-map/README.md:33,52` (u7 headline/lessons).

## Current code verified — existing tree (to be replaced folder-by-folder, NOT copied)

Verified by direct read 2026-12-06. The map's `src/code/**` paths are the
deleted predecessor tree; `src/code-next/**` equivalents are cited.

**Host (`src/host/`).** `menuItems.ts:7-54`: one static table
(File/Edit/View/Help), `shortcut` strings (`N`, `Shift+N`, `,`, `/`),
`surface` fields, **no `context` field**. `MenuBar.tsx:12-18,65-83`:
window `keydown` dispatch ignoring composing/repeat/defaultPrevented,
punctuation code mapping, `F11` special case; fires regardless of active
surface focus (a chat ⌘N switches surface away from Code). Menu keyboard
operation is genuine: arrows/Home/End move, Esc closes + refocuses the
trigger (`:108-140`). `editActions.ts:35-52`: `restore()` caret/selection
restore + `focus({preventScroll:true})` — the in-repo exemplar helper.
`selectModifier` (`:6`) picks ⌘ vs Ctrl+. `HostApp.tsx:51-91`: surface
state `chat|temporary|code`, no focus-stack concept.

**Code (`src/code-next/`).** `CodeWorkspaceNext.tsx`: **no capture-phase
chord handler at all** — the old tree's `Ctrl+\`` toggle and the
`redchats:code-search` / `redchats:code-toggle-tasks` custom events are
gone (grep-verified: zero listeners; `MenuBar.tsx:45-46` still dispatches
them into the void in Code surface). `ComposerNext.tsx:184-205`: Enter
send/queue, Shift+Enter = native browser newline (**undocumented in UI**),
IME guard (`isComposing`/229), held-Enter repeat suppressed. No Escape
handling, no history recall, no pane chords. `useMentionPickerNext.ts:
211-252`: inline `@` combobox — arrows/Enter-pick/Tab-pick/Esc-dismiss,
textarea keeps focus, caret restored on pick (`:187-201`). This is the
DeepSeek split done right; keep the *pattern*, rewrite the file.
`ApprovalCardNext.tsx:77-84,115-142`: first option autofocuses (VERIFIED —
the old map's "no autofocus" gap is already fixed in this tree's
successor), digits 1–4 decide (not select-then-confirm), reason textarea
has the text-field exception + Ctrl/Cmd+Enter confirm, Esc deliberately
**not handled** (`:20-22` comment: "the shell owns the Esc precedence
stack") — but no shell stack exists, so Esc on an approval currently does
nothing. `InspectorDivider.tsx:66-93`: arrows/Shift/Home/End separator —
exemplar, no change needed beyond reimplementation. `InspectorTabs.tsx`:
plain buttons, `aria-pressed`, **no roving tabindex / arrow keys**.
`TerminalPaneNext.tsx:144-154`: roving tablist arrows/Home/End — exemplar.
`ProjectSearchNext.tsx:39-48`: outcome line + Tab-only results, no arrows.
`DocumentEditorNext.tsx:77-82`: ⌘/Ctrl+S stages (local handler, not in any
table). Help → Keyboard Shortcuts is `surface:'chat'` (`menuItems.ts:50`)
— in Code surface it advertises a chat cheatsheet.

## Complete traced task checklist

| # | Task (fresh implementation) | Source trace | Status today |
|---|---|---|---|
| K1 | Add `context` (`global\|chat\|code\|composer\|approval\|list\|editor`) to the binding table; single dispatch consults active surface stack; menu, hints, cheatsheet all render **from the table** | u7:67; map15 one-home (20,89); x3 honesty | ABSENT — no context field |
| K2 | Ordered surface stack in shell (`composer < mention < approval < recovered/plan`): only top surface receives keys; each declares its Escape meaning (finder: close; approval: skip — never "continue"); close restores focus to opener (reuse `editActions.restore()` pattern, reimplemented) | u7:68,46,54–58; u9:23,107 | ABSENT — precedence scattered; ApprovalCard comment promises a stack that doesn't exist |
| K3 | Approval keys: autofocus first option (pattern exists — reimplement), ↑/↓+1–4 move/select, Enter submit, Esc = declared skip via K2 stack (never accidental decide); digits stay text inside reason field (text-field exception) | u7:69,44; u9 F6 (57) | PARTIAL — autofocus+digits done; Esc/↑↓ absent |
| K4 | Global Code chords, collision-checked vs host table: ⌘/Ctrl+P quick-open (standalone opener reusing mention search), ⌘/Ctrl+Shift+P palette (new-task/model/mode/panel toggles), ⌘/Ctrl+/ model cycle (pick one, hint it), Shift+Tab mode cycle in composer (disabled busy/approval, plan-skip rule), surface-aware ⌘N (context field buys this). Restore the dead `redchats:code-search` wiring or remove it — no dispatching into void. | u7:70,42; MenuBar:45-46 (dead path verified) | ABSENT — no Code chords; two dead dispatches |
| K5 | Composer editing completeness: Enter send-or-queue (keep), **document** Shift+Enter + Ctrl+J newline in placeholder/hint, Cmd/Ctrl+Enter bound only if queue UI distinguishes it, `Ctrl+R` history search (not Ctrl+P/N — P is quick-open), ↑/↓ at first/last line walks history, Escape ladder rung order (menu→stop→clear-to-history→blur) | u7:71,42,46,50; set4-01 visibility (79–83) | PARTIAL — IME/repeat correct; hints/history/Esc ABSENT |
| K6 | Pane focus grammar: extend K4 handler — focus-composer return, inspector tab cycling (⌘/Ctrl+1…6 or F6), Esc from any pane back to composer; roving-tabindex arrows in InspectorTabs (TerminalPane pattern); arrow nav in ProjectSearch results | u7:73,48; exemplars verified above | PARTIAL — TerminalPane exemplar only |
| K7 | Cheatsheet from the table: Help → Keyboard Shortcuts in Code surface opens Code groups (Global/Composer/Approval/Panes) generated from K1 table; `?` stays typeable (menu-triggered, not bare-key) | u7:74,24 | ABSENT — chat-only item |
| K8 | Remapping/vims: defer deliberately; stable action ids now so persisted remap later is data, not rewrite; reserved strokes (Esc=cancel) spec'd in table docs. No textarea vim in v1; browser emacs keys documented as platform-defined. | u7:75 | ABSENT (deferred by design — record the deferral) |
| K9 | Focus-after-disappearance rule: deleted/disabled focused element lands on a named successor (close-tab refocus pattern); `<select>` disabled mid-interaction must not drop focus to `<body>` silently | u7:57 | PARTIAL — pattern exists in TerminalPane close-tab only |

## File manifest (fresh files; governed homes, new contents)

| File | Responsibility | Budget |
|---|---|---|
| `src/host/menuItems.ts` (rewrite) | K1 table: items + `context` + stable action ids; single home for bindings | ≤300 (extend ratchet walk, see errors spec) |
| `src/host/MenuBar.tsx` (rewrite) | K1 dispatch consulting surface+context; dead Code dispatches wired to K4 or deleted; menu keyboard ops preserved by reimplementation | ≤300 |
| `src/host/editActions.ts` (rewrite) | Focus/caret restore helper (K2/K9 substrate), `selectModifier` | ≤300 |
| `src/code-next/shell/keymap.ts` (new) | Code context enum, chord table, stack types — the one inventory | ≤300 |
| `src/code-next/shell/SurfaceStack.tsx` (new) | K2 stack provider: top-surface key ownership, Escape ladder, focus restore | ≤300 |
| `src/code-next/CodeWorkspaceNext.tsx` (edit) | Mount K4 chords + stack; focus-composer return | exception baseline must not grow |
| `src/code-next/features/conversation/ComposerNext.tsx` + `useMentionPickerNext.ts` (rewrite) | K5 hints/history/Esc rungs; combobox pattern reimplemented | ≤300 each (ComposerNext currently 414-line exception — fresh file must be ≤300 or re-baselined with dated reason) |
| `src/code-next/features/conversation/ApprovalCardNext.tsx` (rewrite) | K3 keys incl. ↑/↓ + Esc-via-stack | ≤300 |
| `src/code-next/shell/InspectorTabs.tsx` (rewrite) | K6 roving tabindex arrows | ≤300 |
| `src/code-next/features/search/ProjectSearchNext.tsx` (rewrite) | K6 result arrow nav | ≤300 |
| Tests (new): table-driven dispatch tests per context; Esc-ladder sequence tests; focus-restore tests (opener refocus, successor on removal) | K1/K2/K3/K9 evidence | hand-authored oracles |

## Boundaries

- **Frozen:** host menu surface names (`chat|temporary|code`), `HostAction`
  ids consumed by `chat-ui` (`dispatchHostAction`), edit-action semantics,
  ⌘/Ctrl primary-modifier selection. Tauri command names untouched — this
  folder is pure frontend; no Rust changes.
- `packages/chat-ui/**` untouched (website-first): cheatsheet rendering
  that belongs to shared UI goes to `../website` first, then `ui:sync`.
- No new dependencies (inspect-before-adding rule); no telemetry on
  shortcut use (x3 honesty: ungenerated-from-table help is anecdote).
- Vim/emacs editing modes out of scope (K8 deferral is the decision).

## Acceptance criteria (checkable; folder end)

1. Dispatch tests: every table row fires only in its declared context;
   ⌘N in Code never triggers the chat action; digits in approval reason
   field type text.
2. Esc-ladder test: menu-open→close only; approval→declared skip (never
   decide); busy composer→stop; idle non-empty→clear-to-history; modals
   restore focus to the exact opener incl. caret (mention pick).
3. Cheatsheet diff test: generated cheatsheet == table projection (drift
   fails the build) — the x3/map15 honesty gate for help text.
4. Dead-dispatch audit: grep proves no `dispatchEvent` without a listener.
5. `npm run build` + `check:sizes`; visual/keyboard manual pass recorded
   honestly ("not visually verified" if not done — delegation playbook).
6. K8 deferral recorded as a decision note via practices-docs (folder 9).
