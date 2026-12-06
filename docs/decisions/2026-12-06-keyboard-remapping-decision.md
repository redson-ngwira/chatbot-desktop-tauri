# Keyboard remapping (K8) and editing-mode rejections (K10)

Date: 2026-12-06
Status: accepted
Supersedes: —
Superseded by: —
Evidence tier: recorded design decision; K8 implementation sequenced in PLAN F21-T7, not yet verified

## Context

Keyboard-focus K8/K10 (spec `docs/implementation/keyboard-focus/spec.md`):
whether users can remap chords, and whether vim/emacs application modes
exist. PLAN §3.0 requires this decision recorded in Phase 0 via Folder
16a, with an evidence addendum appended in the F21 PR. The K1 binding
table (stable action ids, contexts) is the single home all rendering
derives from; this note does not restate that table.

## Decision

**K8 — single-chord remapping MVP, accepted as designed:**

- Storage: `keymapOverrides: Record<actionId, chord>` (one chord string
  in K1 syntax, e.g. `ctrl+shift+k`) via state task ST-22 through
  `preferenceAdapter.ts` preference storage — never layout storage
  (frozen shape untouched), never `menuItems.ts`. Absent = table default.
- Dispatch and rendering resolve the effective chord (override else
  default); menu labels, hints, and the K7 cheatsheet render the
  effective chord so they cannot drift from dispatch.
- Rebind UI in the cheatsheet: capture the next single chord with a
  listener registered only while capturing (removed on
  commit/cancel/unmount; IME-composing keys ignored); `Esc` cancels
  capture without clearing the existing binding.
- Validation (pure, in `keymap.ts`): reserved strokes `Esc`,
  `Ctrl+C`, `Ctrl+D` are never capturable/bindable; a chord already
  bound to another action **in the same context** is rejected with the
  conflict named (different context is allowed); OS-reserved
  undeliverable chords are recorded unbound per K4. Per-row reset
  restores the default; reset-all clears every override.
- Sequencing: decision now (16a); implementation PLAN F21-T7, after K1
  (15a), K7 (15b), and ST-22 (state, Folder 3a sequence).

## Alternatives considered

- **Vim application mode (K10)** — **[REJECTED]** permanently: an
  input layer independent of app actions; NORMAL/operator/text-object
  over a plain textarea is an editor-scale rewrite, and `Esc`=NORMAL
  directly conflicts with the declared Esc ladder (K2/K5). Shipped
  alternative: K7's fixed *Text editing (platform)* section documents
  browser-supplied keys as platform-defined, not guaranteed.
- **Emacs application mode (K10)** — **[REJECTED]** as an app mode: it
  would duplicate keys the browser already supplies inconsistently per
  platform. Same shipped alternative as vim (documented platform keys,
  explicitly not modelled as an app mode or K1 context).
- **Busy interrupt+send chord (K5)** — **[REJECTED]** permanently: it
  submits while a stop is still settling, violating stop-settlement
  honesty (errors E14) and risking a second run over an unsettled
  first. Shipped alternative: two-step stop → steer/send into the
  PendingTray, sent only after settlement; interrupt is the stop seat
  only.
- **Multi-stroke / chord-sequence remapping (K8)** — **[REJECTED]**
  permanently inside this MVP: sequences are focus-state machines
  (timeout + HUD + cancel key, u7 pattern 5) and every current binding
  is a single chord; sequence capture would double the validation
  surface. Shipped alternative: single-chord capture above.

## Consequences

- No vim/emacs context exists in the K1 context enum, and the app does
  not intercept platform text-editing keys in the composer (acceptance
  proofs in the keyboard spec). Any future revisit needs a superseding
  note — these rejections are permanent in this plan, not v1 deferrals.
- Dead dispatch is a defect under this decision: every custom-event
  path is wired (listener on mount, removed on unmount) or deleted.
- This note records the design; F21-T7 appends the evidence addendum
  (override persistence, reserved-stroke and conflict rejection,
  reset, cheatsheet==table drift including overrides) before merge.
