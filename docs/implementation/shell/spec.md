# Shell — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.
Binding root (G-01): this folder creates `src/code-mode/shell/` only. PLAN §3.5/§6
`*Next.tsx` names under `src/code-next/` are superseded pending the coordinator's
PLAN reconciliation — do not create both trees; this spec's manifest is the
path/count authority for this folder until PLAN is regenerated from it.

## Purpose

Three-region Code workspace frame (activity/task rail, conversation, inspector) that
degrades by **concession, never by cliff**: derived widths shrink then close the
inspector while stored preferences stay untouched, hidden panes keep identity,
exactly one surface receives keys, and account/local + mode switching are
composer-adjacent, guarded, and lifetime-labelled. The shell mounts finished
features in slots; it owns no feature logic.

## Source maps

All paths verified to exist 2026-12-06. Codes are used in the checklist.

| Code | Exact path |
|---|---|
| M15 | `docs/reference-agent-map/15-ui-shell-interaction/map.md` |
| U6 | `docs/second-agent-map/u6-inspector-panels/map.md` |
| U10 | `docs/second-agent-map/u10-model-profile-switching/map.md` |
| U1 | `docs/second-agent-map/u1-composer-input/map.md` |
| RED | `docs/code-agent-redesign.md` |
| P0 | `docs/code-rewrite-p0.md` |
| PLAY | `docs/delegation-playbook.md` |
| IDX2 | `docs/second-agent-map/README.md` |

Platform contracts (read, not redesigned): `src/host/HostApp.tsx` (mounts Chat
only today; folder seam collapses cancel/error to `''`), `src/host/MenuBar.tsx:64`
(host shortcuts already guard `defaultPrevented`/`isComposing`/`repeat`).

## Greenfield file manifest

Folder: `src/code-mode/shell/`. Budgets: `.tsx` ≤300 lines, `.ts` ≤300, `.css` ≤400.

| Path | Responsibility |
|---|---|
| `src/code-mode/shell/CodeModeRoot.tsx` | Coordinator-owned composition root: wires store + region slots, contains no feature logic |
| `src/code-mode/shell/WorkspaceFrame.tsx` | Three-region frame; rail / conversation / inspector slot layout |
| `src/code-mode/shell/RegionLayout.ts` | Pure concession solver + layout record read/write (percent+px, back-compatible) |
| `src/code-mode/shell/SurfaceHost.tsx` | Inspector tab strip + mounted-but-hidden pane host + derived badge slot |
| `src/code-mode/shell/RegionDivider.tsx` | Keyboard-operable resize divider (arrows/Home/End, Shift step, frozen drag-start width) |
| `src/code-mode/shell/ProfileSwitch.tsx` | Account↔local switch control with visible guard reasons and lifetime label |
| `src/code-mode/shell/StatusStack.tsx` | Renders the scoped banner stack supplied by the errors seam; owns no error text |
| `src/code-mode/shell/theme-tokens.css` | Light+dark design tokens, spacing/radii/status colours |
| `src/code-mode/shell/workspace-frame.css` | Frame, rail, divider, narrow-view styles |

## Complete traced task checklist

26 tasks: 23 to-implement, 3 deferred, 0 blocked. (done = 0, greenfield)

| ID | Task | Status | Source |
|---|---|---|---|
| S-01 | Pure concession solver over `(viewport, storedWidth, inspectorOpen)`: preferred fit → shrink inspector to 320 floor → derive closed with preference untouched → centre absorbs last; widening auto-restores | to-implement | M15 §Transferable-derived-width; U6 §Transferable-1 |
| S-02 | Layout record: keep existing px width range, add optional percent field, back-compatible read; restore exact px only at the viewport width it was saved for | to-implement | U6 §Transferable-2; M15 §State-model |
| S-03 | Divider resize hint in `aria-label`/title (keys + Shift step); freeze drag-start rendered width, no compounded deltas | to-implement | U6 §Transferable-2; M15 §Activation-resize |
| S-04 | Mounted-but-hidden identity for **every** inspector pane: scroll, drafts, filters, subscriptions survive tab and task switches; hidden panes keep updating so badges stay honest | to-implement | M15 §What-it-does-2/Transferable; U6 §Transferable-3 |
| S-05 | Below the cliff, one-view-at-a-time is entered from the derived-closed state; rendered view and layout record never disagree; no stacked full-height regions | to-implement | U6 §States-concession; RED §2-weaknesses |
| S-06 | Three-region frame (rail/conversation/inspector), resizable + collapsible, persisted per profile under the frozen layout key | to-implement | RED §4/§6-P1; P0 §Persistence-layout |
| S-07 | Per-tab derived badges: pending changes, trace failures, running terminal, browser ready/loading — derived from seam state, never hand-kept booleans | to-implement | U6 §Transferable-4; M15 §Derived-status |
| S-08 | Precedence-as-data surface stack (composer < mention picker < decision < plan-approval): only top surface gets keys, dismissal restores focus to opener, Esc declared per surface and never approves/continues | to-implement | M15 §Transferable-precedence/§Failure; U1 §Anatomy-9 |
| S-09 | Profile switch guard reasons are visible/spoken (busy, opening, staging, mutating, dirty editor block it); switch resets inspector to its default surface; control labels lifetime ("this workspace") | to-implement | U10 §Profile-switch/§Transferable |
| S-10 | Persist the profile *choice* itself via the session seam (not remount-reset state), scoped by identity; shell only renders it | to-implement | U10 §Transferable-profile |
| S-11 | Reserve the composer-adjacent switcher slot; mode/model/permission controls lock while busy, approval-pending, or folder-not-ready, with the reason passed through. Ownership (G-64): shell renders frame + ProfileSwitch + this slot only; conversation renders mode/model/permission controls and lock-reason text inside the slot; session owns the underlying state. The slot also carries composer posture (G-06): in the *inert* posture the placeholder names the prerequisite and the satisfying control (Open folder, shell-owned) stays live; in *blocked* the model seat + Refresh models (conversation-owned) stay live | to-implement | U10 §Anatomy-placements/§Transferable (composer for current session, settings for defaults); U1 §Anatomy-10; U9 §Anatomy-2 |
| S-12 | Boot/account honesty in shell slots: skeleton not blank window, named pane-mount failures rendered **inside the pane** (pane title + named failure + retry inside the pane, shell intact, never a blank inspector), account states name cause class + attempt count on Try again (network / account / catalogue / folder) + working alternative (local entry); skeleton restraint: skeleton only where content is expected — "Checking your account…" stays plain text, never upgraded to a skeleton implying content when signed-out is likely. Triad roles (G-08): errors `role=alert`, loading `role=status` | to-implement | M15 §Activation-boot/§Transferable-boot-honesty; U9 §Transferable-account/§Transferable-pane-boot/§Transferable-loading/§Transferable-empty-panes |
| S-13 | Scoped status stack: simultaneous pane-local and cross-cutting notices; dismissing one never clears another or masquerades as a guard passing | to-implement | M15 §Transferable-derived-status; IDX2:53 (u9 summary) |
| S-14 | Rail collapses to a narrow icon rail at small widths from solver output, manually re-expandable | to-implement | M15 §Activation-resize; U6 §States |
| S-15 | Tabbed single-column inspector is the default and only layout in this slice; no free tiling imported | to-implement | U6 §Transferable-11 |
| S-16 | Exactly one escape hatch is chosen (G-67): **pop-out/second window for Review** (not zoom, not free tiling, not both). Trigger: a concrete user story demanding diff-beside-terminal (U6 §Transferable-11 verbatim trigger). Until that story exists, tabbed-with-mounted-identity is the correct budget; zoom is rejected as the hatch | deferred | U6 §Transferable-11 |
| S-17 | Host mount of the Code surface (host currently mounts Chat only) — coordinator-owned host work, sequenced after this folder | deferred | `src/host/HostApp.tsx:12-15` platform contract; PLAY §Roles |
| S-18 | Focus-restore seam: helpers return focus + caret to the opener after dialogs/pickers/approvals close | to-implement | M15 §Transferable-precedence; U1 §Transferable-8 |
| S-19 | Light+dark tokens reskin the whole shell; theme change invalidates width-keyed caches | to-implement | M15 §Activation-theme; RED §6-P1 |
| S-20 | Drag `pointercancel`/`lostpointercapture` abandons uncommitted resize idempotently | to-implement | M15 §Failure-cancellation |
| S-21 | Task switch derives inspector closed (no stale details from prior task) while panes stay mounted | to-implement | M15 §Activation-session-switch |
| S-22 | Command palette mount slot reserved in chrome; binding table/rendering owned by the keyboard-focus spec, not this folder | deferred | RED §3.7; PLAY §Task-decomposition-2 |
| S-23 | Context-usage mount slot (G-04): reserve the composer-adjacent context slot and the solver-width-gated Trace-tab Context section mount; rendering owned by conversation (C-37), data by session seam (`budgetStatus`) — this folder owns placement/gating only, never stored truth. Labelling rule carried at the seam: provider-exact % drives the bar; heuristic breakdown is labelled estimate | to-implement | M15 §Context-management (exact vs heuristic must stay visually distinct); U2-cursor §UI/UX context ring; U6 §Transferable-10 |
| S-24 | Notification policy (G-12): in-app badge/dot is the default and **only v1 channel**; OS notifications are rejected in v1. If ever added: opt-in only, gated on window unfocused + permission, never reusing the "finished" signal for "needs approval" (approval ≠ finished), exposed as `silent\|notify`, not a boolean bell; three separable channels modelled distinctly (to model / in-app / to OS) | to-implement | U8 §Transferable-6/§Anatomy-7; U3-windsurf §UI/UX-background (one opt-in OS notification per session end/need, off by default) |
| S-25 | Quit/Ctrl+C host seam (G-13): quit double-press is host-owned (1 s double-press window, `QUIT_SHORTCUT_TIMEOUT`, hint "Press again to quit") and named here as host-owned, out of this folder's key handling; shell asserts no Code chord claims quit. Ctrl+C layering (view → history-search cancel → interrupt/double-quit) is owned by keyboard-focus K5/conversation C-41 — shell only guarantees the stack (S-08) never lets Ctrl+C exit from a surface that declares a shallower meaning | to-implement | M15 §Activation-interrupt/quit/§Failure (Ctrl+C layering); U1 §Details-Claude (Ctrl+C interrupt → clear draft → second press exits; cleared draft recoverable with Up) |
| S-26 | Derived activity-line slot (G-47): reserve the pinned busy-line slot in the frame/status area; rendering owned by errors-observability (`RunActivityLine.tsx`, PLAN F14) per the conversation Boundaries activity-line contract — shell renders the slot at the fixed position so the `(elapsed • interrupt-hint)` segment can never be displaced by background summaries | to-implement | U8 §Anatomy-2/3/§Transferable-2 (derive from `(busy, liveTool.state, approvals)`, 1 s tick only while busy, `role=status`) |

## Boundaries

- **P0 frozen contracts only** (`docs/code-rewrite-p0.md`): layout key
  `redchats:code-layout:v1:<profile>`; no new/renamed Tauri commands from this
  folder; no IndexedDB or journal changes. P0's deleted-tree path decision is
  superseded by the coordinator greenfield order; its contract pins remain binding.
- External seams, consumed not redesigned: session/store (bridge folder),
  errors banner stack (errors-observability folder), binding table
  (keyboard-focus folder), host mount + menus (`src/host/`, coordinator-owned).
- Forbidden: editing `packages/chat-ui/**` (website-first, then re-copy),
  GPUI `desktop/`, exposing session cookies to webview JS, feature logic in
  `CodeModeRoot.tsx`, a second storage key for layout, free-tiling pane manager.
- Switcher ownership (G-64, binding): shell renders frame + `ProfileSwitch` +
  the reserved slots (S-11/S-23/S-26); conversation renders mode/model/
  permission controls, lock reasons, and the context-usage readout inside
  those slots; session owns the underlying state. Neither folder renders the
  other's control.
- Notifications (G-12): OS notifications/sound are rejected in v1 (S-24
  rationale: badge-first, approval signal distinct from finished); no shell
  task may imply otherwise.
- Slice discipline (PLAY): one writer for this folder, manifest paths only,
  coordinator reviews the diff, serial integration.

## Acceptance criteria

Visual:
- V1. At desktop width all three regions show; narrowing shrinks the inspector to its floor, then closes it (conversation unobstructed), then widening restores it at the stored preference — at no width is a control hidden by a CSS cliff or a pane stacked full-height.
- V2. Rail collapses to icon rail at narrow width and re-expands manually; divider shows resize hint; focus ring visible on divider and every shell control.
- V3. Light and dark themes both render legibly; switching theme reskins shell + mounted panes with no stale-width layout.

Behavioural:
- B1. Hide/show each inspector tab and switch tasks: scroll positions, filters, and drafts in every pane are byte-identical to before; a background-updated hidden pane shows correct derived badge on return.
- B2. Close the inspector by concession, resize wider: inspector reopens at preferred width without any click; the stored layout record still holds the pre-concession preference.
- B3. Open a picker/approval over the composer, press Esc: only that surface closes, focus + caret return to the opener, the underlying run is not interrupted and no approval is answered.
- B4. Attempt profile switch while an editor is dirty or a run is active: switch refuses and the control states the blocking reason (visible text, not tooltip-only).
- B5. Dismiss one scoped notice: other notices and their retry actions remain; dismissing a guard-related notice does not enable the guarded action.
- B6. Start a divider drag, cancel via `pointercancel`: width returns to drag-start value, no partial delta applied.
- B7. `npm run build` passes; no file outside the manifest is created; no `chat-ui` path is modified.
- B8. Boot failure in any pane: pane shows title + named failure + in-pane retry with cause class + attempt count; account retry names network/account/catalogue/folder; signed-out checking state is plain text (no skeleton). Pane errors carry `role=alert`, loading `role=status`.
- B9. No OS-notification/sound code path exists in this folder (grep); the only completion channel is the in-app derived badge.
