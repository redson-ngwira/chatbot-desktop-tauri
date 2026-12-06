# keyboard-focus — implementation spec (cross-cutting, greenfield)

Status: **spec rewritten greenfield, implementation not started.** Date: 2026-12-06.
Coordinator order: all prior Code-mode code is deleted; this folder is planned
**from scratch**, built against the finished `shell/` and `conversation/`
folder specs and the standing host (`src/host/*`) under its frozen contracts
only. No deleted file is a template or an audit baseline.

## Greenfield mandate (binding)

- Every file in the §File manifest is a **fresh create** (or, for the standing
  host files, a fresh replacement of contents in place). Patterns are
  reimplemented from this spec and the u7 map, never copied from deleted code.
- The only old-code-derived constraints are the frozen host contracts in
  §Boundaries (surface names, `HostAction` ids consumed by `chat-ui`, edit
  semantics, platform primary-modifier selection).
- Status below records the gap in today's **platform** host code (verified by
  direct read, §Platform baseline) or `CREATE` for the Code tree, which does
  not currently exist.

## Purpose

Keyboard is a contract (set-two index lesson 5): one named-action binding
table with contexts, hints rendered from that table so they can never drift
from the handlers, an ordered surface stack owning the next keystroke, a
declared Escape ladder, focus restoration to the opener, and approval keys —
so a keyboard user can do everything a pointer user can, and every gesture
the platform supplies silently is labelled in the UI.

## Sources (read in full before writing code in this folder)

- `docs/second-agent-map/u7-keyboard-focus/map.md` — primary: shortcut
  anatomy (20–34), interaction flows (38–50), focus-management patterns 1–6
  (54–59), transferable patterns (63–75).
- `docs/second-agent-map/u8-background-indicators/map.md` — only the
  Escape/interrupt intersections: stop reachability and the interrupt hint
  (15, 22, 52, 79). Full u8 behaviors are owned by errors-observability.
- `docs/second-agent-map/u9-states-onboarding/map.md` — dismissal semantics
  must be declared per surface (23); approval waiting is awaiting, not error
  (F6, 57); Escape declared per approval surface (107).
- `docs/engineering-deep-map/15-best-practices-large-agent/map.md` — one home
  per fact (catalog line 20); guidance duplication is anti-pattern 8 (89):
  the binding table is the single home, every other surface renders from it.
- `docs/multimodal-masscode-map/01-input-text-only/map.md` (UX) — the
  visibility bar: behavior the platform supplies silently must be labelled
  (79–83), applied to the `Shift+Enter`/`Ctrl+J` newline hints.
- `docs/multimodal-masscode-map/x3-mass-coding-big-companies/map.md` —
  measurement honesty applied to help text: a cheatsheet generated from the
  dispatch table is evidence; a hand-maintained list is an anecdote
  (ladder, 96–105). No shortcut-usage telemetry is introduced.
- `docs/delegation-playbook.md` — visual/manual checks are recorded honestly,
  including "not visually verified" (91–100, 153).
- Indexes: `docs/second-agent-map/README.md:33,52`.

## Platform baseline verified (standing host only)

Verified by direct read 2026-12-06:

- **Menu table/dispatch** (`src/host/menuItems.ts:4-15,17-53`;
  `MenuBar.tsx:9-23,63-81`): one static table (File/Edit/View/Help),
  `shortcut` strings (`N`, `Shift+N`, `,`, `/`), `surface` fields — **no
  `context` field**, and `HostSurface` is only `chat | temporary` (there is
  no Code surface yet; adding one is coordinated with the shell folder).
  Window `keydown` dispatch ignores composing/repeat/`defaultPrevented`,
  maps a few punctuation codes, special-cases `F11`, and fires regardless of
  which surface has focus — a chat chord can switch surface away from Code.
  Menu keyboard operation itself is genuine and is reimplemented, not
  inherited: arrows/`Home`/`End` move, Esc closes and refocuses the trigger
  (`MenuBar.tsx:106-122`).
- **Focus/caret substrate** (`src/host/editActions.ts:35-52`): `restore()`
  refocuses a captured field/editor and restores selection — the pattern K2
  builds on, reimplemented fresh. `selectModifier` (`:6`) picks ⌘ vs Ctrl+.
- **Host shell** (`src/host/HostApp.tsx:8-15,49-76`): surfaces are
  `chat|temporary` only; Code mode is absent and commented as deleted
  wholesale pending rebuild from these specs. No focus-stack concept exists.
- **Code tree:** does not exist. All Code-side key handling below is a create.
  Known reference behaviors to implement (not code to copy): u7's audited
  gaps — no context model, no approval keys, no `Ctrl+P`/palette chords —
  are the starting checklist (`map.md:63-75`).

## Complete traced task checklist

| # | Task (fresh implementation) | Source trace | Gap today |
|---|---|---|---|
| K1 | One binding table with contexts: add `context` (`global\|chat\|code\|composer\|approval\|list\|editor`) and stable action ids to the host table; the single dispatch consults the active surface + context before firing; menu labels, placeholder hints, and the cheatsheet all **render from this table** — no second hand-kept list anywhere. | u7 (67); map15 one-home (20), anti-pattern 8 (89); x3 honesty (96–105) | ABSENT — no context field (baseline above) |
| K2 | Ordered surface stack in the new shell (`composer < mention/search < approval < recovered/plan-approval`): only the top surface receives keys; each surface declares its Escape meaning (finder: close; approval: declared skip — never "continue"); closing any surface restores focus **and caret** to its opener. Inline `@` triggers keep textarea focus (combobox model: arrows move a virtual highlight, Enter/Tab pick, Esc dismisses); standalone pickers (quick-open) may hold focus with their own filter — pick deliberately per surface, never leave a hybrid unnamed. | u7 (68, 72), flows (40, 46), focus patterns 1–3 (54–56); u9 dismissal (23) | CREATE |
| K3 | Approval keys: autofocus the first option when an approval appears; `↑/↓` and `1–4` move/select (digits **select**, they do not confirm — jump-and-confirm misfires with a reason field present); Enter submits; Esc is the stack's declared skip (K2), never an accidental decide. Inside the rejection-reason text field, printable keys and digits type text (text-field exception); only modified/function keys dispatch. | u7 (69, 44), focus pattern 1 (54); u9 F6 (57) | CREATE |
| K4 | Global Code chords, collision-checked against the host table before binding: ⌘/Ctrl+P quick-open (standalone opener over the same search the `@` combobox uses), ⌘/Ctrl+Shift+P command palette (new-task, model cycle, mode cycle, panel toggles), ⌘/Ctrl+/ model cycle (one chord, hinted from the table), `Shift+Tab` in the composer cycles Ask → Plan → Build (disabled while busy or while an approval is top-of-stack), and a surface-aware new-task chord — the K1 context field is exactly what makes ⌘N safe in Code. No event dispatch without a listener: every custom-event path is either wired or deleted. | u7 (70, 42); anatomy (24) | CREATE |
| K5 | Composer editing completeness: Enter = send-or-queue exactly as the conversation spec defines; **document** `Shift+Enter` and `Ctrl+J` as newline in placeholder/hint (platform-supplied behavior must be labelled); `Cmd/Ctrl+Enter` is bound only if the queue UI distinguishes it, otherwise left deliberately unbound; `Ctrl+R` opens prompt-history search (not `Ctrl+P/N` — P is quick-open, one chord one job); `↑` at first line / `↓` at last line walks history so multiline drafts keep arrow editing; Escape ladder in the textarea: open menu → close menu only; busy → stop (u8 interrupt hint stays visible); idle non-empty → clear-to-history; empty → blur/leave pane. A composition-closing Enter (IME) neither submits nor picks; held-key repeat never machine-guns sends. | u7 (71, 42, 46, 50), focus pattern 6 (59); u8 (15, 79); set4-01 visibility (79–83) | CREATE |
| K6 | Pane focus grammar: focus-composer return key; inspector tab cycling (⌘/Ctrl+1…6 or F6 walk); Esc from any pane returns to the composer; roving-tabindex arrow behaviour on tab lists (arrows/Home/End move focus, not just activation); arrow-key navigation in search/quick-open results. The separator (slider) key pattern — arrows, Shift for coarse steps, Home/End — is implemented fresh to the same contract. | u7 (73, 48), focus pattern 4 (57) | CREATE |
| K7 | Keyboard cheatsheet generated from the K1 table: Help → Keyboard Shortcuts renders the **active surface's** groups (Global/Composer/Approval/Panes) projected from the table; triggered from the menu, never by a bare `?` keystroke, so `?` remains typeable in a draft. Drift between table and cheatsheet fails a test (acceptance 3). | u7 (74, 24); x3 honesty (96–105); map15 one-home (20) | CREATE |
| K8 | Remapping and vim/emacs **deferred deliberately, architected for**: stable action ids now, so a future persisted remap is a data change, not a rewrite; reserved strokes recorded in the table's docs (Esc = cancel/declared-dismiss is never rebindable in a future remap UI); no textarea vim in v1 (vim is an input layer independent of app actions); browser-supplied emacs-ish keys are documented as platform-defined. The deferral itself is recorded via a practices-docs decision note. | u7 (75); map15 executable anchors (78) | ABSENT by recorded deferral |
| K9 | Focus-after-disappearance rule: when the focused element is removed or disabled, focus lands on a named successor (next sibling, owning pane, or composer) — never silently on `<body>`; a `<select>` disabled mid-interaction must not strand keyboard users. Every close/remove path in panes this folder touches implements the rule. | u7 (57), focus pattern 4 | CREATE |

## File manifest (fresh creates / fresh replacements in standing host)

| File | Responsibility | Budget |
|---|---|---|
| `src/host/menuItems.ts` (replace) | K1 table: items + `context` + stable action ids; the single home for bindings | ≤300 lines |
| `src/host/MenuBar.tsx` (replace) | K1 context-aware dispatch (composing/repeat/`defaultPrevented` guards kept as behavior); menu keyboard operation reimplemented; no dispatch into the void | ≤300 |
| `src/host/editActions.ts` (replace) | K2/K9 substrate: capture/restore focus+caret helper, `selectModifier` | ≤300 |
| `src/code-next/shell/keymap.ts` (create) | Code context enum, chord table, surface-stack types — the one Code inventory, consumed by K7's projection | ≤300 |
| `src/code-next/shell/SurfaceStack.tsx` (create) | K2 stack provider: top-surface key ownership, Escape ladder, focus/caret restore to opener | ≤300 |
| `src/code-next/shell/InspectorTabs.tsx` (create) | K6 roving-tabindex tab list (coordinate with shell folder, which owns tab content; this folder owns key behavior) | ≤300 |
| Composer / approval / quick-open key contracts (create in owning conversation/files slices) | K3 approval keys, K5 composer keys/hints/Esc rungs, K4 quick-open & palette surfaces — this spec defines the contract; owning folder specs create the components against it | defined here, built there |
| `src/host/HostApp.tsx` (integration edit, shell folder owns) | Mount Code surface + stack provider; K4's surface-aware chords depend on the `code` surface existing — sequenced after shell folder, not before | no growth beyond mounting |
| Tests (create): table-driven dispatch per context; Esc-ladder sequence tests; focus-restore tests (opener refocus incl. caret, successor on removal); cheatsheet==table drift test | K1/K2/K3/K7/K9 evidence | hand-authored oracles |

## Boundaries

- **Frozen:** host surface names (`chat | temporary`, plus `code` when the
  shell folder adds it), `HostAction` ids consumed by `chat-ui`
  (`dispatchHostAction`), edit-action semantics, ⌘/Ctrl primary-modifier
  selection. Tauri command names are untouched — this folder is pure
  frontend, no Rust changes.
- `packages/chat-ui/**` untouched (website-first): any cheatsheet rendering
  that belongs to shared UI goes to `../website` first, then `ui:sync`.
- No new dependencies (inspect-before-adding rule); no telemetry on shortcut
  use.
- Vim/emacs editing modes out of scope (K8 deferral is the decision).
- Chords that cannot be delivered reliably in a webview (OS-reserved
  combinations) are not bound; the table records them as unbound rather than
  promising gestures the platform will swallow (u7 unverified notes on
  terminal/OS variance, 79–84).

## Acceptance criteria (checkable; folder end)

1. Dispatch tests: every table row fires only in its declared context;
   ⌘N in Code never triggers the chat action; digits typed inside the
   approval reason field insert text.
2. Esc-ladder test sequence: menu-open → closes menu only; approval →
   declared skip (never a silent decide); busy composer → stop requested;
   idle non-empty → clear-to-history; any modal close → focus **and caret**
   restored to the exact opener (mention pick included).
3. Cheatsheet drift test: generated cheatsheet equals the K1 table
   projection for the active surface — drift fails the build.
4. Dead-dispatch audit: grep proof that no custom event is dispatched
   without a registered listener.
5. Focus-disappearance test: removing/disabling the focused element lands
   focus on the named successor, never `<body>` (K9); IME composition-closing
   Enter neither submits nor picks (K5).
6. `npm run build` passes; manual keyboard pass recorded honestly
   ("not visually verified" if not done — delegation playbook).
7. K8 deferral recorded as a decision note via practices-docs before merge.
