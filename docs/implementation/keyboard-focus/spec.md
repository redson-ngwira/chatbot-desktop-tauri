# keyboard-focus — implementation spec (cross-cutting, greenfield)

Status: **spec rewritten greenfield, implementation not started.** Date: 2026-12-06.
Coordinator order: all prior Code-mode code is deleted; this folder is planned
**from scratch**, planned against the `shell/` and `conversation/` folder
specs and the standing host (`src/host/*`) under its frozen contracts only —
but seam-first, not last (see Sequencing). No deleted file is a template or
an audit baseline.

## Sequencing / dependency (binding for the PLAN owner)

This folder is **consumed early**: conversation (C-15/C-16), files (F-02) and
shell (S-08) acceptance criteria cite its contracts, so it cannot sit after
them. **Folder 15a — keyboard seam, between Folder 3 and Folder 5:** K1
binding table with contexts + stable action ids in `menuItems.ts`, K2
surface-stack provider + Esc-ladder-as-data, K9 focus-after-disappearance
rule. **Folder 15b — keyboard completion, after Folder 6:** K3 approval keys
against the real DecisionCard, K4 global chords + palette, K5 composer keys,
K7 cheatsheet, K8 deferral note (seed filed in Phase 0 via practices Folder
16a). Conversation/files/shell key criteria (C-15, C-16, F-02, S-08) are
**re-checked at the 15b integration gate**, not claimed at their own folder
ends (S-02).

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
| K1 | One binding table with contexts: add `context` (`global\|chat\|code\|composer\|approval\|list\|editor`) and stable action ids to the host table; the single dispatch consults the active surface + context before firing; menu labels, placeholder hints, and the cheatsheet all **render from this table** — no second hand-kept list anywhere. The MenuBar listeners are **fresh-design tasks, not copies** of the baseline dispatch: register on mount, remove on unmount, one named handler per binding, guards for composing/repeat/`defaultPrevented`/IME kept as specified behaviour, and the handler consults active surface + context (K1) before firing — baseline MenuBar behaviour is reimplemented from this spec, never copied from deleted code. | u7 (67); map15 one-home (20), anti-pattern 8 (89); x3 honesty (96–105) | ABSENT — no context field (baseline above) |
| K2 | Ordered surface stack — **provider owned by this folder (K1/K2/K9), mounted by shell** (shell owns only the `SurfaceHost` mount slot; no second precedence list, no shell-local restore helpers — X-05; shell S-08/S-18 are consumption tasks by cross-folder amendment) with normative order (`composer < mention/search < approval < recovered/plan-approval`): only the top surface receives keys; each surface declares its Escape meaning (finder: close; approval: declared skip — never "continue"); closing any surface restores focus **and caret** to its opener. Inline `@` triggers keep textarea focus (combobox model: arrows move a virtual highlight, Enter/Tab pick, Esc dismisses); standalone pickers (quick-open) may hold focus with their own filter — pick deliberately per surface, never leave a hybrid unnamed. | u7 (68, 72), flows (40, 46), focus patterns 1–3 (54–56); u9 dismissal (23) | CREATE |
| K3 | Approval keys: autofocus the first option when an approval appears; `↑/↓` and `1–4` move/select (digits **select**, they do not confirm — jump-and-confirm misfires with a reason field present); Enter submits; Esc is the stack's declared skip (K2), never an accidental decide. Inside the rejection-reason text field, printable keys and digits type text (text-field exception); only modified/function keys dispatch. | u7 (69, 44), focus pattern 1 (54); u9 F6 (57) | CREATE |
| K4 | Global Code chords, collision-checked against the host table before binding: ⌘/Ctrl+P quick-open (standalone opener over the same search the `@` combobox uses), ⌘/Ctrl+Shift+P command palette (new-task, model cycle, mode cycle, panel toggles), ⌘/Ctrl+/ model cycle (one chord, hinted from the table), `Shift+Tab` in the composer cycles Ask → Plan → Build (disabled while busy or while an approval is top-of-stack), and a surface-aware new-task chord — the K1 context field is exactly what makes ⌘N safe in Code. ⌘⇧P renders **`CommandPalette.tsx`** (created by this folder, manifest below; rendered groups projected from the K1 table, mounted via the shell S-22 slot). No event dispatch without a listener: every custom-event path is either wired (listener registered on mount, removed on unmount — the fresh-design MenuBar listener tasks in K1) or deleted; a dispatched event with no registered listener is a defect (acceptance 4). | u7 (70, 42); anatomy (24) | CREATE |
| K5 | Composer editing completeness: Enter = send-or-queue exactly as the conversation spec defines; **document** `Shift+Enter` and `Ctrl+J` as newline in placeholder/hint (platform-supplied behavior must be labelled); `Cmd/Ctrl+Enter` **is bound here as busy-steer** (Enter idle=send, busy=queue; the conversation PendingTray distinguishes queued vs steering, satisfying this spec's condition — V-04); busy interrupt+send is **[not built]** — interrupt is the stop seat only, and interrupt+send returns only when a named chord is recorded in the K1 table; `Ctrl+R` opens prompt-history search (not `Ctrl+P/N` — P is quick-open, one chord one job); history is this task's **submitted prompts only**: `↑` at the first line (or on an empty buffer) recalls older, `↓` at the last line recalls newer / restores the draft echo, mid-buffer arrows keep caret editing, editing a recall never corrupts the stored entry, and picker-open `↑`/`↓` navigates the picker instead (X-12); Escape ladder in the textarea: open menu → close menu only; busy → stop (u8 interrupt hint stays visible); idle non-empty → **clear-to-draft-echo** (the cleared draft is *not* entered into submitted-prompt history; it is restorable from the draft echo only); empty → blur/leave pane. A composition-closing Enter (IME) neither submits nor picks; held-key repeat never machine-guns sends. | u7 (71, 42, 46, 50), focus pattern 6 (59); u8 (15, 79); set4-01 visibility (79–83) | CREATE |
| K6 | Pane focus grammar: focus-composer return key; inspector tab cycling (**⌘/Ctrl+1…6 is the binding**; the F6 walk remains the unmodified-key alternative, not a second binding — decided here, V-03, and the K1 table records exactly this one scheme before K7 generation); Esc from any pane returns to the composer; roving-tabindex arrow behaviour on tab lists (arrows/Home/End move focus, not just activation); arrow-key navigation in search/quick-open results. The separator (slider) key pattern — arrows, Shift for coarse steps, Home/End — is implemented fresh to the same contract. | u7 (73, 48), focus pattern 4 (57) | CREATE |
| K7 | Keyboard cheatsheet generated from the K1 table: Help → Keyboard Shortcuts renders the **active surface's** groups (Global/Composer/Approval/Panes) projected from the table; triggered from the menu, never by a bare `?` keystroke, so `?` remains typeable in a draft. Drift between table and cheatsheet fails a test (acceptance 3). | u7 (74, 24); x3 honesty (96–105); map15 one-home (20) | CREATE |
| K8 | Remapping and vim/emacs **deferred deliberately, architected for**: stable action ids now, so a future persisted remap is a data change, not a rewrite; reserved strokes recorded in the table's docs (Esc = cancel/declared-dismiss is never rebindable in a future remap UI); no textarea vim in v1 (vim is an input layer independent of app actions); browser-supplied emacs-ish keys are documented as platform-defined. The deferral itself is recorded via a practices-docs decision note — seed filed in **Phase 0 via practices Folder 16a**, completed before merge (S-07), never held for Folder 16b. Status vocabulary: K8 is *deferred-internal* (unblock = a recorded remap decision), not PLAN-[BLOCKED] on any §2 entry (BL-11). | u7 (75); map15 executable anchors (78) | ABSENT by recorded deferral |
| K9 | Focus-after-disappearance rule: when the focused element is removed or disabled, focus lands on a named successor (next sibling, owning pane, or composer) — never silently on `<body>`; a `<select>` disabled mid-interaction must not strand keyboard users. Every close/remove path in panes this folder touches implements the rule. | u7 (57), focus pattern 4 | CREATE |

## File manifest (fresh creates / fresh replacements in standing host)

| File | Responsibility | Budget |
|---|---|---|
| `src/host/menuItems.ts` (replace) | K1 table: items + `context` + stable action ids; the single home for bindings | ≤300 lines |
| `src/host/MenuBar.tsx` (replace) | K1 context-aware dispatch as **fresh-design listener tasks** (register on mount / remove on unmount, named handlers, composing/repeat/`defaultPrevented`/IME guards as specified behaviour — reimplemented from this spec, not copied); menu keyboard operation reimplemented; no dispatch into the void | ≤250 |
| `src/host/editActions.ts` (replace) | K2/K9 substrate: capture/restore focus+caret helper, `selectModifier` | ≤300 |
| `src/code-mode/shell/keymap.ts` (create) | Code context enum, chord table, surface-stack types — the one Code inventory, consumed by K7's projection | ≤300 |
| `src/code-mode/shell/SurfaceStack.tsx` (create) | K2 stack provider (keyboard-owned, X-05): top-surface key ownership, Escape ladder as data, focus/caret restore to opener; shell mounts it via `SurfaceHost` | ≤250 |
| `src/code-mode/shell/CommandPalette.tsx` (create) | K4 palette surface: ⌘⇧P groups projected from the K1 table (M-03); mounted via shell S-22 slot | ≤250 |
| Inspector tab key behaviour (no file created by this folder) | K6 roving-tabindex / arrows / Home / End / ⌘1…6 contract implemented as props/handlers consumed by **shell's** `InspectorTabs.tsx` (shell owns tab content and creates the file — X-06); this folder creates no tab component | defined here, built there |
| Composer / approval / quick-open key contracts (no file created by this folder) | Implemented in the owning folders' named files — conversation `DecisionCard` (K3), `ComposeBox`/`SubmitPlanner` (K5), files `QuickOpen` (K4 quick-open) — this spec owns the contract text (K3–K6) and its acceptance fixtures (acceptance 1–5); `CommandPalette.tsx` above is the one new component this folder creates for K4 (M-09) | defined here, built there |
| `src/host/HostApp.tsx` (integration edit, shell folder owns) | Mount Code surface + stack provider; stack provider mounted in 15a against fixture panes; K4's surface-aware chords go live when the `code` surface mounts and are re-checked at the 15b gate | no growth beyond mounting |
| Tests (create): table-driven dispatch per context; Esc-ladder cross-product matrix tests (acceptance 2); listener mount/unmount tests; focus-restore tests (opener refocus incl. caret, successor on removal); cheatsheet==table drift test | K1/K2/K3/K7/K9 evidence | hand-authored oracles |

## Boundaries

- **Frozen:** host surface names (`chat | temporary`, plus `code` when the
  shell folder adds it), `HostAction` ids consumed by `chat-ui`
  (`dispatchHostAction`), edit-action semantics, ⌘/Ctrl primary-modifier
  selection. Tauri command names are untouched — this folder is pure
  frontend, no Rust changes.
- `packages/chat-ui/**` untouched (website-first): any cheatsheet rendering
  that belongs to shared UI goes to `../website` first, then `ui:sync`.
- **Surface-stack single ownership (X-05, identical rule in shell):**
  keyboard-focus owns the provider, the Esc-ladder data, and focus/caret
  restore semantics (K1/K2/K9). Shell owns only the mount slot
  (`SurfaceHost`) and consumes the provider; shell S-08/S-18 are amended to
  consumption tasks (no second precedence list, no shell-local restore
  helpers). Normative order is K2's: `composer < mention/search < approval <
  recovered/plan-approval`. Component budgets are the file-size map's
  (`.tsx` ≤250 target; >250 needs a dated watch-zone baseline in
  `scripts/check-file-sizes.mjs` — M-11).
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
   approval reason field insert text. Cmd/Ctrl+Enter in a busy composer
   steers (PendingTray shows steering, K5); Esc at approval-top skips and
   never falls through to interrupt.
2. Esc-ladder cross-product matrix, expected outcome enumerated per cell in
   the fixture table: **menu-open × {approval-top, composer-top} × {busy,
   idle} × {empty, non-empty}** — menu-open closes the menu only; approval →
   declared skip (never a silent decide); busy composer → stop requested;
   idle non-empty → clear-to-draft-echo (draft not in submitted history);
   idle empty → blur/leave pane; any modal close → focus **and caret**
   restored to the exact opener (mention pick included). A linear
   happy-path sequence does not satisfy this criterion (V-04).
3. Cheatsheet drift test: generated cheatsheet equals the K1 table
   projection for the active surface — drift fails the build.
4. Dead-dispatch audit (concrete counts, named in the folder-end report):
   grep every custom-event dispatch site and every `addEventListener`
   registration in `src/host/**` + `src/code-mode/shell/**` — dispatch sites
   with no registered listener = **0**; mount/unmount test proves listeners
   registered on mount are removed on unmount (no listener survives its
   component).
5. Focus-disappearance test: removing/disabling the focused element lands
   focus on the named successor, never `<body>` (K9); IME composition-closing
   Enter neither submits nor picks (K5).
6. `npm run build` passes; a manual keyboard pass is recorded **with the
   K7 cheatsheet revision it exercised**. "Not visually verified" is
   permitted only as a *recorded limitation that keeps the folder at
   implemented-unverified* — it does not satisfy this criterion (V-03). K6
   scheme is decided in K6 (⌘/Ctrl+1…6 binding, F6 walk alternative) and the
   K1 table records exactly one scheme before K7 generation.
7. K8 deferral recorded as a decision note via practices Folder 16a — seed
   filed in Phase 0, completed before merge (S-07).
