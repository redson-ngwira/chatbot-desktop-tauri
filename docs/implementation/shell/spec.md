# Shell — greenfield spec

Status: **greenfield, docs only. No Code-mode code exists; nothing is ported.**
All task statuses are `to-implement` / `deferred` / `blocked` (done = N/A).
Root `src/code-mode/` is new; file names are by responsibility, not by any deleted tree.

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

22 tasks: 19 to-implement, 3 deferred, 0 blocked.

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
| S-11 | Reserve the composer-adjacent switcher slot; mode/model/permission controls lock while busy, approval-pending, or folder-not-ready, with the reason passed through | to-implement | U10 §Anatomy/§Transferable; U1 §Anatomy-10 |
| S-12 | Boot/account honesty in shell slots: skeleton not blank window, named pane-mount failures, account states name cause + working alternative (local entry) | to-implement | M15 §Activation-boot/§Transferable-boot-honesty |
| S-13 | Scoped status stack: simultaneous pane-local and cross-cutting notices; dismissing one never clears another or masquerades as a guard passing | to-implement | M15 §Transferable-derived-status; IDX2:53 (u9 summary) |
| S-14 | Rail collapses to a narrow icon rail at small widths from solver output, manually re-expandable | to-implement | M15 §Activation-resize; U6 §States |
| S-15 | Tabbed single-column inspector is the default and only layout in this slice; no free tiling imported | to-implement | U6 §Transferable-11 |
| S-16 | Pop-out/second window or zoomed inspector — only on a concrete user story | deferred | U6 §Transferable-11 |
| S-17 | Host mount of the Code surface (host currently mounts Chat only) — coordinator-owned host work, sequenced after this folder | deferred | `src/host/HostApp.tsx:12-15` platform contract; PLAY §Roles |
| S-18 | Focus-restore seam: helpers return focus + caret to the opener after dialogs/pickers/approvals close | to-implement | M15 §Transferable-precedence; U1 §Transferable-8 |
| S-19 | Light+dark tokens reskin the whole shell; theme change invalidates width-keyed caches | to-implement | M15 §Activation-theme; RED §6-P1 |
| S-20 | Drag `pointercancel`/`lostpointercapture` abandons uncommitted resize idempotently | to-implement | M15 §Failure-cancellation |
| S-21 | Task switch derives inspector closed (no stale details from prior task) while panes stay mounted | to-implement | M15 §Activation-session-switch |
| S-22 | Command palette mount slot reserved in chrome; binding table/rendering owned by the keyboard-focus spec, not this folder | deferred | RED §3.7; PLAY §Task-decomposition-2 |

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
