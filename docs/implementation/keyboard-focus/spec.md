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
rule. 15a depends on: F3a and the shell spec's `SurfaceHost` mount contract (spec text only). 15a builds the K1/K2/K9 provider standalone against a keyboard-owned fixture harness manifested in this folder (§File manifest); F5 later mounts that provider — F5 code is not a 15a prerequisite. **Folder 15b — keyboard completion, after Folder 6:** K3 approval keys
against the real DecisionCard, K4 global chords + palette, K5 composer keys,
K7 cheatsheet, and the K8 remapping MVP sequenced in PLAN F21-T7 (after
K1 + K7 are stable; depends on the state folder's preferences storage and
the shell cheatsheet mount slot — see K8; PLAN F15-T2 sequences the K8
decision note in 15b and the remapping UI in F21),
and K10 (vim/emacs application modes **[REJECTED]**; platform text-editing
keys documented in the K7 cheatsheet). The K8/K10 design-and-rejection
decision note is filed complete in **Phase 0 via practices Folder 16a**
(P3), with an evidence addendum appended in the F21 PR. Conversation/files/
shell key criteria (C-15, C-16, S-08) are
**re-checked at the 15b integration gate**; F-02 is re-checked at F7 end
against the 15a/15b binding table (flow-fix F-11), not claimed at their own folder
ends (S-02). Status recount and the undefer closure table are in §Undefer
closure below (10 top-level tasks: 9 to-implement, 1 rejected, 0 blocked).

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
| K4 | Global Code chords, collision-checked against the host table before binding: ⌘/Ctrl+P quick-open (standalone opener over the same search the `@` combobox uses), ⌘/Ctrl+Shift+P command palette (new-task, model cycle, mode cycle, panel toggles), ⌘/Ctrl+/ model cycle (one chord, hinted from the table), `Shift+Tab` in the composer cycles Ask → Plan → Build (disabled while busy or while an approval is top-of-stack), and a surface-aware new-task chord — the K1 context field is exactly what makes ⌘N safe in Code. ⌘⇧P renders **`CommandPalette.tsx`** (created by this folder, manifest below; rendered groups projected from the K1 table, mounted via the shell S-22 slot). No event dispatch without a listener: every custom-event path is either wired (listener registered on mount, removed on unmount — the fresh-design MenuBar listener tasks in K1) or deleted; a dispatched event with no registered listener is a defect (acceptance 4). Binding OS-reserved chords a webview cannot reliably receive is **[REJECTED]**: the K1 table records such chords as unbound with the reason (u7 unverified OS-variance notes, 79–84), and K8 capture rejects them by the same recording — promising a swallowed gesture is worse than an honest unbound row in the cheatsheet. | u7 (70, 42); anatomy (24) | CREATE |
| K5 | Composer editing completeness: Enter = send-or-queue exactly as the conversation spec defines; **document** `Shift+Enter` and `Ctrl+J` as newline in placeholder/hint (platform-supplied behavior must be labelled); `Cmd/Ctrl+Enter` **is bound here as busy-steer** (Enter idle=send, busy=queue; the conversation PendingTray distinguishes queued vs steering, satisfying this spec's condition — V-04); busy **interrupt+send is [REJECTED]** permanently — it would submit while a stop is still settling, violating stop-settlement honesty (errors E14: never claim stopped before the run records it) and risking a second run over a not-yet-settled first; interrupt is the stop seat only (u8), and the safe alternative shipped here is the two-step sequence *stop → steer/send into the PendingTray*, fixture-asserted in acceptance 1/8 with a busy composer (stop requested, prompt preserved as steering, sent only after settlement); `Ctrl+R` opens prompt-history search (not `Ctrl+P/N` — P is quick-open, one chord one job); history is this task's **submitted prompts only**: `↑` at the first line (or on an empty buffer) recalls older, `↓` at the last line recalls newer / restores the draft echo, mid-buffer arrows keep caret editing, editing a recall never corrupts the stored entry, and picker-open `↑`/`↓` navigates the picker instead (X-12); Escape ladder in the textarea: open menu → close menu only; busy → stop (u8 interrupt hint stays visible); idle non-empty → **clear-to-draft-echo** (the cleared draft is *not* entered into submitted-prompt history; it is restorable from the draft echo only); empty → blur/leave pane. A composition-closing Enter (IME) neither submits nor picks; held-key repeat never machine-guns sends. | u7 (71, 42, 46, 50), focus pattern 6 (59); u8 (15, 79); set4-01 visibility (79–83) | CREATE |
| K6 | Pane focus grammar: focus-composer return key; inspector tab cycling (**⌘/Ctrl+1…6 is the binding**; the F6 walk remains the unmodified-key alternative, not a second binding — decided here, V-03, and the K1 table records exactly this one scheme before K7 generation); Esc from any pane returns to the composer; roving-tabindex arrow behaviour on tab lists (arrows/Home/End move focus, not just activation); arrow-key navigation in search/quick-open results. The separator (slider) key pattern — arrows, Shift for coarse steps, Home/End — is implemented fresh to the same contract. | u7 (73, 48), focus pattern 4 (57) | CREATE |
| K7 | Keyboard cheatsheet generated from the K1 table: Help → Keyboard Shortcuts renders the **active surface's** groups (Global/Composer/Approval/Panes) projected from the table **plus effective K8 overrides** (the rendered chord is the chord dispatch will actually use); triggered from the menu, never by a bare `?` keystroke, so `?` remains typeable in a draft. The cheatsheet also carries the K10 platform text-editing section (browser-supplied `Ctrl+A/E/K/U/W` etc., labelled platform-defined in a fixed section that is not projected from the table and is fixture-checked as a constant string). Drift between table+overrides and cheatsheet fails a test (acceptance 3). | u7 (74, 24); x3 honesty (96–105); map15 one-home (20) | CREATE |
| K8 | **Persisted remapping MVP — TO-IMPLEMENT sequenced in PLAN F21-T7** (depends K1 table in 15a + K7 cheatsheet in 15b, both earlier folders when F21 runs; storage producer: state task **ST-22** `keymapOverrides` preference via `preferenceAdapter.ts` (state folder, Folder 3a sequence — strictly earlier than F21-T7; checked at the PLAN F21-T7 gate; see closure table); mount dependency: shell hosts the cheatsheet surface — cross-folder request). Design, bounded deliberately: (1) *Storage format* — `keymapOverrides: Record<actionId, chord>` (single chord string in the K1 chord syntax, e.g. `ctrl+shift+k`) persisted through preferences storage, never in layout storage (whose frozen shape is untouched) and never in `menuItems.ts`; absent entry = default chord from the table. (2) *Dispatch* — K1 dispatch resolves action → override chord if present, else default; menu labels, hints and the K7 cheatsheet render the effective chord, so they cannot drift (acceptance 3 covers overrides). (3) *Rebind UI* — each remappable row in the cheatsheet (K7 surface) has a Rebind control: activate, then capture the next single chord (capture listener registered only while capturing, removed on commit/cancel/unmount; IME-composing keys ignored); `Esc` cancels capture without clearing the existing binding. (4) *Validation* (pure functions in `keymap.ts`, unit-tested): reserved strokes are never capturable or bindable — `Esc` (cancel/declared-dismiss rung), `Ctrl+C`/`Ctrl+D` (Codex reserved set, u7:25,34) — and binding a chord already bound to another action **in the same context** is rejected with the conflicting action named (same chord in a different context is allowed, per K1 contexts); OS-reserved undeliverable chords follow K4's unbound recording. (5) *Reset* — per-row reset restores the table default and removes the override; cheatsheet offers reset-all. **Multi-stroke/chord-sequence remapping is [REJECTED]** permanently inside this MVP: u7 pattern 5 makes sequences focus-state machines (timeout + HUD + cancel key), every current binding is a single chord, and sequence capture would double the validation surface — single-chord coverage is the shipped alternative. The K8/K10 design-and-rejection decision note is filed complete in Phase 0 via practices Folder 16a (P3), evidence addendum in the F21 PR. | u7 (75, 34, pattern 5:58); map15 executable anchors (78) | CREATE (PLAN F21-T7) |
| K9 | Focus-after-disappearance rule: when the focused element is removed or disabled, focus lands on a named successor (next sibling, owning pane, or composer) — never silently on `<body>`; a `<select>` disabled mid-interaction must not strand keyboard users. Every close/remove path in panes this folder touches implements the rule. | u7 (57), focus pattern 4 | CREATE |
| K10 | **Vim and emacs application editing modes — [REJECTED]** permanently. Rationale (u7:75): vim is an input layer independent of app actions (Claude Code lesson) — a NORMAL/operator/text-object mode over the plain textarea composer/editor is an editor-scale rewrite whose `Esc`=NORMAL first rung directly conflicts with the declared Esc ladder (u7:46, K2/K5), and an app emacs mode would duplicate keys the browser already supplies inconsistently per platform. Safe alternative to-implement: the K7 cheatsheet's fixed *Text editing (platform)* section documents the browser-supplied keys (`Ctrl+A` start, `Ctrl+E` end, `Ctrl+K`/`Ctrl+U` kill, `Ctrl+W` delete-word) as platform-defined and not guaranteed, and acceptance 8 proves the app does not intercept them in the composer (only K1-table chords dispatch there) and that no vim context exists in the K1 context enum. | u7 (75, 46); focus pattern 6 (59) | REJECTED (modes); documentation alternative in K7 (Folder 15b) |

## Undefer closure (2026-12-06 revision) and status recount

Every formerly parked item in this spec is closed below as to-implement in a
named phase or rejected permanently with rationale and a shipped alternative.

| Formerly parked item | Closure | Phase / task | Evidence |
|---|---|---|---|
| K8 persisted remapping "architected for", future data change | **TO-IMPLEMENT** bounded MVP: `keymapOverrides` in preferences storage, dispatch + cheatsheet render effective chords, pure validation (reserved strokes, same-context conflicts), per-row/reset-all | K8, PLAN F21-T7 (depends K1 15a, K7 15b, state task ST-22 `keymapOverrides` (state folder, Folder 3a sequence — strictly earlier than F21-T7; checked at PLAN F21-T7 gate) + shell mount slot — cross-folder requests below) | Acceptance 3/8 |
| K8 multi-stroke chord sequences (implied by remap completeness) | **[REJECTED]** permanently — sequences are focus-state machines (u7 pattern 5); all current bindings are single chords | Single-chord capture in K8, PLAN F21-T7 | Acceptance 8 |
| K8 vim mode "no textarea vim in v1" | **[REJECTED]** permanently — input-layer rewrite; `Esc`=NORMAL conflicts with the K2/K5 ladder | K10 rejection + K7 platform-keys section, Folder 15b | Acceptance 8 |
| K8 emacs mode / browser keys undocumented | **[REJECTED]** as an app mode; platform keys documented as platform-defined | K10 alternative in K7, Folder 15b | Acceptance 3/8 |
| K5 busy interrupt+send "returns when a chord is recorded" | **[REJECTED]** permanently — submits during unsettled stop (errors E14 honesty) | Stop → steer/send alternative in K5, Folder 15b | Acceptance 1/8 |
| K4 OS-reserved chords recorded as unbound | **[REJECTED]** permanently as bindings — webview cannot reliably receive them | Unbound-with-reason rows in K1 table + K8 capture rejection, Folders 15a/15b | Acceptance 1/8 |

**Status recount (top-level tasks K1–K10 = 10): 9 to-implement
(K1–K9), 1 rejected (K10, the editing modes themselves; its documentation
alternative is inside to-implement K7), 0 blocked.** Rejected sub-decisions
inside to-implement tasks (counted separately): interrupt+send (K5),
multi-stroke remapping (K8), binding OS-reserved chords (K4) = 3.
Cross-folder requests arising from this closure (not edited here): state task ST-22 (state folder, Folder 3a sequence) adds `keymapOverrides`
to the preferences schema via `preferenceAdapter.ts`, strictly earlier than
F21-T7; shell owner mounts the KeyboardCheatsheet surface and its Rebind
controls (Help-menu entry already in K7); conversation owner keeps the
PendingTray stop-then-steer sequence K5's alternative depends on; PLAN
owner updates F15-T2 and the Phase-0 K8 note line to K8/K10.

## File manifest (fresh creates / fresh replacements in standing host)

| File | Responsibility | Budget |
|---|---|---|
| `src/host/menuItems.ts` (replace) | K1 table: items + `context` + stable action ids; the single home for bindings | ≤300 lines |
| `src/host/MenuBar.tsx` (replace) | K1 context-aware dispatch as **fresh-design listener tasks** (register on mount / remove on unmount, named handlers, composing/repeat/`defaultPrevented`/IME guards as specified behaviour — reimplemented from this spec, not copied); menu keyboard operation reimplemented; no dispatch into the void | ≤250 |
| `src/host/editActions.ts` (replace) | K2/K9 substrate: capture/restore focus+caret helper, `selectModifier` | ≤300 |
| `src/code-mode/shell/keymap.ts` (create) | Code context enum, chord table, surface-stack types — the one Code inventory, consumed by K7's projection; K8 pure validation (reserved strokes, same-context chord conflicts) and `keymapOverrides` format/resolution | ≤300 |
| `src/code-mode/shell/SurfaceStack.tsx` (create) | K2 stack provider (keyboard-owned, X-05): top-surface key ownership, Escape ladder as data, focus/caret restore to opener; shell mounts it via `SurfaceHost` | ≤250 |
| `src/code-mode/shell/CommandPalette.tsx` (create) | K4 palette surface: ⌘⇧P groups projected from the K1 table (M-03); mounted via shell S-22 slot | ≤250 |
| `src/code-mode/shell/KeyboardCheatsheet.tsx` (create) | K7 cheatsheet (active-surface projection + effective K8 chords + fixed platform text-editing section) and K8 rebind capture rows; mounted by shell via its Help-menu slot | ≤250 |
| `src/code-mode/shell/KeyboardFixtureHarness.tsx` (create, counted) | 15a fixture harness (keyboard-owned test harness): throwaway fixture panes/surfaces against which the K1/K2/K9 provider is built and tested standalone in 15a — F5 code is not a prerequisite; shell F5 mounts the provider later via `SurfaceHost` | ≤250 |
| Inspector tab key behaviour (no file created by this folder) | K6 roving-tabindex / arrows / Home / End / ⌘1…6 contract implemented as props/handlers consumed by **shell's tab strip** — the `SurfaceHost.tsx` inspector tab strip in the shell manifest, which is the file-count authority for this component (X-06; PLAN §3.15's `InspectorTabs.tsx` name is the same strip under its planning name — shell owns tab content, this folder creates no tab component and no second strip file) | defined here, built there |
| Composer / approval / quick-open key contracts (no file created by this folder) | Implemented in the owning folders' named files — conversation `DecisionCard` (K3), `ComposeBox`/`SubmitPlanner` (K5), files `QuickOpen` (K4 quick-open) — this spec owns the contract text (K3–K6) and its acceptance fixtures (acceptance 1–5); `CommandPalette.tsx` (K4) and `KeyboardCheatsheet.tsx` (K7/K8) above are the new components this folder creates (M-09) | defined here, built there |
| `src/host/HostApp.tsx` (integration edit, shell folder owns) | Mount Code surface + stack provider — provider built standalone in 15a against this folder's fixture harness (no F5 prerequisite; shell F5 mounts it later via `SurfaceHost`); ownership transfer: 15a integration mount (keyboard) → F5 shell mount slot → F21 live mount (shell/coordinator, S-17) → F22 `FolderResult` migration (RP-U24 producer for M-19); K4's surface-aware chords go live when the `code` surface mounts and are re-checked at the 15b gate | no growth beyond mounting |
| Tests (create): table-driven dispatch per context; Esc-ladder cross-product matrix tests (acceptance 2); listener mount/unmount tests; focus-restore tests (opener refocus incl. caret, successor on removal); cheatsheet==table drift test (incl. K8 overrides + K10 platform section); K8 remap validation/capture/reset tests (acceptance 8) | K1/K2/K3/K7/K8/K9/K10 evidence | hand-authored oracles |

**Manifest count (updated for flow-audit F-01): 5 CREATE** (`keymap.ts`, `SurfaceStack.tsx`, `CommandPalette.tsx`, `KeyboardCheatsheet.tsx`, `KeyboardFixtureHarness.tsx`) **+ 4 MODIFY** (`menuItems.ts`, `MenuBar.tsx`, `editActions.ts`, `HostApp.tsx`) — the fixture harness is the +1 CREATE vs the prior 4-CREATE count; PLAN §6 F15 row/total must be amended by the coordinator/sibling to match. Task count unchanged (K1–K10 = 10).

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
- Vim/emacs application editing modes are **[REJECTED]** (K10 decision);
  remapping is in scope as the bounded K8 MVP (single chords only,
  multi-stroke sequences **[REJECTED]**), persisted via preferences storage
  — never by reshaping the frozen layout-storage shape.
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
   projection (plus effective K8 overrides when present) for the active
   surface, and its platform text-editing section equals the K10 constant
   string — any drift fails the build.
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
7. K8/K10 decision note filed complete via practices Folder 16a in Phase 0
   (single-chord MVP scope, reserved strokes, vim/emacs rejection), with its
   evidence addendum appended in the F21 PR before merge (S-07).
8. Remap + rejection proofs (PLAN F21-T7): override persists across remount
   via fixture preferences storage and dispatch/hints/cheatsheet all use the
   effective chord; capturing a reserved stroke (`Esc`/`Ctrl+C`/`Ctrl+D`)
   or a chord bound in the same context is rejected with the reason/conflict
   named, and `Esc` during capture cancels without clearing the existing
   binding; per-row and reset-all restore defaults; capture listener is
   removed on commit/cancel/unmount. Busy-composer fixture proves the K5
   alternative: stop requested, prompt kept as steering, sent only after
   settlement — no interrupt+send path exists. Composer fixture proves
   platform keys (`Ctrl+A/E/K/U/W`) are not intercepted by app dispatch and
   the K1 context enum contains no vim/editing-mode context (K10); every
   OS-reserved row in the table is recorded unbound with its reason (K4).
