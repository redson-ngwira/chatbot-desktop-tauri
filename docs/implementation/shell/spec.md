# shell — implementation spec (folder 4: three-region shell)

Status: **spec complete; implementation not started.** Written 2026-12-06.
Folder order per `docs/implementation/README.md`: rust-platform (1) → bridge (2) →
state+session (3) → **shell (4)** → conversation (5) → files/review/search/tasks/
verification (6) → artifacts (7) → errors-observability/keyboard-focus (8) →
practices-docs (9). This folder is built only against finished bridge/state/session
seams; it mounts finished features into slots and owns no feature behavior.

> **Greenfield mandate (binding).** Everything in this folder is designed new from
> the principles and acceptance criteria below, themselves traced to the
> researched maps. The current `src/code-next/shell/` components, `shell-bridge.css`,
> and the old `src/code/**` tree are **existing tree (to be replaced
> folder-by-folder, NOT copied)**. The named anti-pattern — the previous frontend
> rewrite that ported old behavior slice-by-slice and produced a port of the old
> UI with integration debt — must not recur (`docs/implementation/README.md`,
> “Why this exists”). No task below is justified by “match current file X”.
> The only legitimate reads of existing code are the **frozen contracts**:
> Tauri command names/shapes, the layout storage key and record shape, journal
> format, and error strings pinned by tests (`docs/code-rewrite-p0.md`).

Status vocabulary used in every checklist in this folder set:

- `done — preserve` — a frozen contract already satisfied by the tree; the
  greenfield rebuild must keep it byte-compatible. This is **not** folder
  completion.
- `to-implement` — absent, partial, or present only as a copy-port in the
  existing tree. Must be (re)built greenfield from the cited principle.
- `deferred` — consciously out of this folder/phase, with reason and revisit trigger.
- `blocked` — cannot start until the named external decision/dependency lands.

“Done” anywhere never means live-verified. Per the implementation README,
folders are `implemented-unverified` until build + visual checks are run.
A green build is never proof of live behavior.

## Purpose

Own the Code workspace frame: the three-region layout (left activity/task rail,
center conversation, right inspector), the toolbar, the inspector tab strip, the
resizable inspector divider, layout persistence *consumption*, narrow-width
degradation, mounted-but-hidden pane identity, derived badges/status, and the
shell-level input-precedence/Esc stack. The shell decides “which surface is
visible and who receives keys”; feature folders decide what each surface does.

Design intent (from the convergence in `docs/code-agent-redesign.md` §1–§4):
task/agent list left, conversation center, inspectable evidence right; panes
resizable, collapsible, layout persisted per profile; no silent state loss when
a pane is hidden or a tab switches; layout degrades by concession, not by cliff.

## Source maps (exact paths; read before writing any code here)

Read at large (indexes + governing docs):

- `docs/reference-agent-map/README.md` — set-one index; map 15 headline.
- `docs/second-agent-map/README.md` — set-two index; u6/u10 headlines.
- `docs/engineering-deep-map/README.md` — set-three index; 05/11/12a headlines.
- `docs/multimodal-masscode-map/README.md` — set-four index; 05/06 headlines.
- `docs/delegation-playbook.md` — one writer per folder, seam-first, ≤~600-line
  slices, combined-tree gates.
- `docs/code-rewrite-p0.md` — frozen contracts (34 commands, IndexedDB,
  journal `VERSION=1`, layout key), phase gates P1–P7.
- `docs/code-agent-redesign.md` — three-region target IA (§4), shell proposal (§5),
  P1 exit criteria (§6), open decisions (§7: theme, profile persistence).
- `docs/implementation/README.md` — folder order and definition of done.
- `docs/file-size-guidelines/map.md` — budgets used in the manifest below.

Read in full (the transferable items traced in the checklist):

- `docs/reference-agent-map/15-ui-shell-interaction/map.md` — derived width
  concession solver, mounted-but-hidden identity, precedence-as-data stack,
  derived status, boot honesty.
- `docs/second-agent-map/u6-inspector-panels/map.md` — concession order,
  percent-persisted width, hidden-identity-for-every-pane, per-tab derived
  badges, `Ctrl+\`` focused-pane semantics, width-gated context pane,
  pop-out/zoom escape hatch.
- `docs/second-agent-map/u10-model-profile-switching/map.md` — profile switch
  as heavyweight workspace switch; lifetime must be named in the control.
- `docs/engineering-deep-map/11-terminals-deep/map.md` — detach ≠ close;
  scope-change is preserve-vs-confirmed-close; agent terminal deferred until
  REPL need is proven; retained transcript replay needs a Rust buffer.
- `docs/engineering-deep-map/12a-browser-preview-link/map.md` — preview tier =
  three rights (human drives / host fixed actions only / bounded validated
  return); origin lock; no-IPC label gate; in-tier improvements list.
- `docs/reference-agent-map/10-search-navigation-lsp/map.md` and
  `docs/engineering-deep-map/05-code-search-deep/map.md` — only for the Search
  tab slot at this boundary (search behavior itself is traced in `files/spec.md`).

## Current code verified — existing tree (to be replaced folder-by-folder, NOT copied)

Measured 2026-12-06 (`wc -l`); inventory exists to prevent accidental duplication
and to name frozen contracts — not as evidence that any behavior is finished:

| Path | Lines | What the existing tree contains (do not copy) |
|---|---|---|
| `src/code-next/shell/CodeShell.tsx` | 103 | Three-region grid via `data-view`/`data-tasks-open`/`data-inspector-open` + `--cn-inspector-width` (clamped 320–760). Divider rendered only when inspector slot + resize handler + open. No concession solver: stored px width is used directly. |
| `src/code-next/shell/InspectorDivider.tsx` | 96 | Pointer drag freezing start width, `pointercancel`/`lostpointercapture` abandon, keyboard arrows/Home/End (Shift = 64), full aria separator semantics. No hint text in the label. |
| `src/code-next/shell/InspectorTabs.tsx` | 58 | Six tabs (Files/Search/Review/Trace/Terminal/Browser, `aria-pressed` buttons). Only the Review pending badge exists. |
| `src/code-next/shell/WorkspaceToolbar.tsx` | 89 | Wide-only rail/inspector toggles; narrow-only Tasks/Task/Inspect view switch; project name. No profile control (that lives in the composition root). |
| `src/code-next/CodeWorkspaceNext.tsx` (composition root, coordinator-owned) | 426 | Wires everything. Mounting gaps vs the maps: Files/Search/Review/Trace panes are conditionally rendered per tab (unmount on switch); Terminal/Browser are lazy-visited then kept mounted `hidden`; both are `key={scope}`-remounted on scope change (silent teardown); a single `error` string is the only shared status channel; `session.activity`/`storageError` are never rendered; profile switch already guards on busy/dirty (see SH-29). |
| `src/code-next/shell-bridge.css` | 83 | Temporary bridge between two class contracts (`.cn-shell-rail` etc. vs `.cn-rail` in `styles/index.css`); ≤900px one-view CSS lives here, not derived from layout state. File itself says: fold in once the contract is frozen. |
| `src/code-next/styles/index.css` + `tokens.css` | 406 + 129 | Token-based light/dark base layer, focus ring, base controls/badges. Dark tokens exist (`[data-theme='dark']`) but nothing in `code-next` sets `data-theme` (host wiring unverified). |
| `src/code-next/state/layoutStorage.ts` + `state/store.tsx` (state folder, consumed here) | 60 + 390 | Frozen key `redchats:code-layout:v1:<profile>`, shape `{width, inspector, tasks}`, tolerant reads, profile-isolated writes. No percent field, no solver. |

Verified absences in the existing tree: no `Ctrl+\`` handler, no global Esc
ladder, no command palette, no concession solver, no per-tab badges beyond
Review, no rendered derived status line.

## Principles (each traced; these — not old files — justify the work)

1. **Greenfield from principles.** Every component is designed from its
   acceptance criteria; existing/copy-ported components are replaced, never
   transcribed (implementation README rules 1–4; delegation playbook
   “interface before implementation”).
2. **Concession, not cliff.** Narrowing derives widths from
   `(viewport, preferences)`: shrink inspector to its 320px floor, then derive
   it closed with the stored preference untouched, widening auto-restores
   (set1-15 transferable; u6 anatomy/persistence).
3. **Mounted-but-hidden identity.** Hiding a pane, collapsing a region, or
   switching inspector tabs never destroys scroll, drafts, filters, PTY or
   subscriptions; hidden ≠ frozen. Detach (hide) ≠ close (kill) ≠
   scope-change (confirm-or-preserve) — three distinct acts (set1-15; u6#3;
   set3-11 lifecycle).
4. **Precedence as data.** Exactly one surface receives keys, by an ordered
   stack declared in the shell (composer < mention picker < approval <
   plan-approval). Dismissal restores focus/caret to the opener; Esc is
   declared per surface and never answers an approval (set1-15; u1 focus
   arbitration; u5 approval states).
5. **Derived, never hand-kept, status.** Badges and busy/status are computed
   from hook state at the composition root, never stored booleans (set1-15
   “derived status”; u6#4). Exact token counts stay visually distinct from
   heuristic values if ever shown.
6. **Preview pane ≠ control tier.** The shell mounts the Browser pane as a
   human-driven, link-in preview only: the three rights of set3-12a are a
   shell-level contract, not a pane nicety. No slot in this folder may grow
   an agent/page return channel.
7. **Profile is a workspace switch.** Account↔local changes identity-scoped
   state wholesale; it requires an idle, clean workspace and must say so in
   the control (u10 profile switching).

## Complete task checklist

Traceability: every transferable item from the cited maps that belongs to this
folder appears once below. Items owned by other folders are cross-referenced,
not duplicated.

### Layout, sizing, persistence consumption

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| SH-01 | Pure concession solver `(viewportWidth, storedWidth, inspectorOpen) → {inspectorWidth, inspectorDerivedClosed}`: fit → shrink to 320 floor → derive closed (preference untouched) → restore on widen | set1-15; u6#1 | to-implement | Today only a 320–760 clamp (`InspectorDivider.clampInspectorWidth`) + ≤900px one-view CSS. New pure function in `shell/concession.ts`; unit-test the concession order. |
| SH-02 | Narrow (≤880px) one-view switch is entered from the derived-closed state so `view` and the grid can never disagree | u6#1; set1-15 | to-implement | Current ≤900px rules live in `shell-bridge.css` purely in CSS. Solver output drives `data-view`/`data-inspector-open`. |
| SH-03 | Inspector width persisted as percent alongside px (back-compatible read); exact px restored only at the saved viewport class | u6#2 | to-implement | Depends on state folder adding optional percent to the frozen record additively. Shell consumes; state folder owns storage. Never rewrite the frozen key/shape incompatibly. |
| SH-04 | Divider drag freezes start width; `pointercancel`/`lostpointercapture` abandon uncommitted drag idempotently | u6#2; set1-15 | to-implement | Behavior exists in the copy-ported divider; rebuild greenfield to this spec and keep the semantics. |
| SH-05 | Divider keyboard resize (arrows/Home/End, Shift larger step) with `role=separator`, valuenow/min/max, `aria-controls` | u6#2 | to-implement | Rebuild to spec; semantics as listed. |
| SH-06 | Divider accessible name carries the hint (“Resize · ←/→ · Shift”) rendered from the same binding table that handles keys | u6#2 | to-implement | Existing label is plain “Resize project inspector”. |
| SH-07 | Frozen layout contract preserved: key `redchats:code-layout:v1:<profile>`, shape `{width, inspector, tasks}`, tolerant malformed reads, profile-isolated writes | code-rewrite-p0; set1-15 | done — preserve | Verified in `state/layoutStorage.ts`/`store.tsx`. Additive percent (SH-03) only. |
| SH-08 | Single shell class contract: fold `shell-bridge.css` into the base stylesheet once frozen; delete the bridge; no feature styles in the base layer | u6#1–2 (persistence split); file-size guidelines | to-implement | Two contracts currently coexist (`.cn-shell-*` vs `.cn-rail`). Freeze one; visual parity check at wide + narrow before deleting the bridge. |

### Mounted identity and inspector tabs

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| SH-09 | Every inspector pane (Files, Search, Review, Trace) stays mounted with `hidden`/zero-size like Terminal/Browser; scroll, filters, drafts, subscriptions survive tab switches | set1-15; u6#3 | to-implement | Existing composition root unmounts these four on tab switch (only Terminal/Browser use visited+hidden). Shell owns the mount rule; feature folders own pane state. |
| SH-10 | Trace pane identity across task switch: preserve filter/scroll, reset only the actions list; no `key={taskId}` remount | u6#3 | to-implement | Dep: verification folder exposes actions/filter as props. Shell states the rule; verification implements it. |
| SH-11 | Terminal pane: hiding never unmounts a session, disposes xterm, or closes a shell; re-show refits | set3-11; u6#7 | to-implement | Semantics exist in the existing verification pane; shell task is the mounting contract (visited-once, `visible` prop). Rust/session lifecycle traced in SH-31..33. |
| SH-12 | Browser pane: hiding the pane ≠ closing the native preview window; preview lifetime ends only on explicit close, scope/profile switch, or main-window destroy | set3-12a | to-implement | Today `key={scope}` remount + hook cleanup close it. Shell contract: pane mount state and window lifetime are separate axes. |
| SH-13 | Close inspector details on task/session switch (DeepSeek behavior) | set1-15 | deferred | Rejected for now: hooks here are scope-keyed, so no stale content can surface, and Files/Review identity (SH-09) is worth more. Revisit only if the visual check finds cross-task leakage. |
| SH-14 | Review tab pending-changes badge (derived count, spoken label) | u6#4 | to-implement | Exists in copy-port; rebuild derived from the changes hook at the composition root. |
| SH-15 | Derived badges for other tabs: Trace failure count, Terminal running indicator, Browser ready/loading dot | u6#4 | to-implement | Only Review has a badge today. Dep: verification folder must lift running/failure state to the composition root (props, no new store). |
| SH-16 | No hand-kept `show*`/badge booleans anywhere in shell state; all tab chrome is derived | set1-15; u6#4 | to-implement | Architectural rule for the rebuild; reviewable in code inspection at folder end. |

### Focus, keyboard, precedence

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| SH-17 | One ordered surface stack declared in `shell/` (composer < mention picker < approval < plan-approval); only the top receives keys; chords invalidated on surface change | set1-15; u1 focus arbitration; u5 | to-implement | Today precedence is scattered across composer/approval guards. New `shell/surfaceStack.ts` (or equivalent) owned here; conversation surfaces register into it. |
| SH-18 | Esc ladder declared per surface (close picker → clear transient → stop task), rendered hints derived from the same table; Esc never silently answers an approval | set1-15; u1 flow 10; u5 states | to-implement | No global Esc handler exists. Approval card deliberately handles no Esc (correct); the ladder above it is missing. |
| SH-19 | `Ctrl+\`` toggles Terminal with focused-pane semantics: if Terminal is focused-and-open it closes the inspector; otherwise it opens/switches to Terminal. Tab click still switches tabs | u6#7; set3-11 | to-implement | No handler exists in the existing tree. |
| SH-20 | Command palette | redesign §3.7 | deferred | Owned by the `keyboard-focus/` folder (order 8). Shell reserves no palette slot until that spec lands; quick-open chord defined there, finder UI in files. |
| SH-21 | Focus restoration: after any pane/dialog/picker closes, focus returns to the opener (composer caret where applicable), never to `<body>` silently | set1-15; u1#8 | to-implement | Partial precedents exist (review-focus after staging). Generalize through SH-17/18; approval→composer restoration is conversation-owned, declared here. |
| SH-22 | Approval surface is top-of-stack while pending; its number-key hint is rendered by the conversation card from the same binding concept the shell declares | set1-15; u2#7 | to-implement | Card mechanics traced in `conversation/spec.md`; shell owns only stack position and Esc meaning. |

### Status, boot, theme

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| SH-23 | One derived busy/status surface (spinner/activity + scoped errors) replacing the single global error-string funnel; scoped per-pane errors stay in their panes | set1-15; u6 (states) | to-implement | Existing root funnels five hook errors into one banner and never renders `session.activity`. Dep: errors-observability folder (order 8) owns the cross-cutting piece; shell provides the status slot now. |
| SH-24 | Boot honesty: account checking/error states named (existing) extended to pane-mount failures rendered in place, never a half-mounted shell | set1-15 | to-implement | Account screen part exists in the composition root; pane-failure part absent. |
| SH-25 | Light + dark token themes with one focus treatment; host sets `data-theme`; both themes visually checked | redesign P1/P7 theme decision; set1-15 | to-implement | Tokens exist in the existing tree; nothing sets `data-theme`. Verify host wiring or wire it; contract is “either theme renders correctly”, choice of default is a product decision recorded at folder end. |
| SH-26 | Narrow toolbar (Tasks / Task / Inspect) switches the single visible region without unmounting any of them | set1-15; u6#1 | to-implement | Exists in copy-port (`WorkspaceToolbar` + `data-view`); rebuild against SH-02 derivation. |
| SH-27 | Width-gated derived Context/Details mini-pane (environment, instructions, changes count, context usage) | u6#10 | deferred | Ingredients are scattered across files/verification folders. Revisit after those folders finish; a seventh tab only if it can stay empty-state-honest. |
| SH-28 | Exactly one simultaneity escape hatch if ever needed (pop-out second window for Review/Browser, or inspector zoom) | u6#11 | deferred | No user story yet demands diff-beside-terminal. Tabbed + mounted-identity is the accepted complexity budget. |

### Profile switching (shell surface)

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| SH-29 | Account↔local profile switch is a heavyweight, guarded workspace switch (idle + no dirty editor required), resets inspector to Files, and scope-keys all downstream state | u10 | to-implement | Guard semantics exist in the existing composition root (`canSwitchFolder`/`canChangeFolder`); rebuild greenfield at the root against this spec. Owns no session logic. |
| SH-30 | Persist the profile *choice* itself beyond remount; button tooltip names the lifetime and the blocking reason (busy/dirty) | u10 | to-implement | Existing choice is remount-reset React state and the disabled reason is silent. Storage shape is a state-folder decision (additive only). |

### Verification-pane boundary: terminal lifecycle + browser tier (shell contracts)

These rows trace set3-11 and set3-12a items that materialize at the shell
mounting boundary. Pane/Rust internals belong to the verification folder and
`rust-platform/`; the shell rows below are the contracts this folder must not
break. Full traced lists live in the verification folder’s future spec.

| ID | Task | Source | Status | Evidence / next step |
|---|---|---|---|---|
| SH-31 | Scope change for Terminal is preserve-vs-confirmed-close, never silent destruction of up to four shells | set3-11 (lifecycle) | to-implement | Existing root remounts `TerminalPaneNext` by `key={scope}`; cleanup closes sessions silently. Dep: verification pane status lifting (SH-15). |
| SH-32 | Agent-owned terminal as a separate namespace (owner `(account, project, run)`, frozen authority, ticketed entry only) | set3-11 plan #4 | deferred | Only if interactive/REPL need is proven. User terminal stays user-only; the model has no terminal tool (verified separation, set3-11). |
| SH-33 | Retained transcript in Rust replayed on remount (webview reload must not lose history) | set3-11 plan #6 | blocked | Needs a retained-buffer design in `rust-platform/` (session store + replay). xterm scrollback alone is the only history today; a daemon for cross-restart persistence is explicitly out of scope. |
| SH-34 | Browser preview tier preserved at the slot: human drives; host runs only fixed actions; return is bounded+validated; no agent/page channel, no element picker in the shell | set3-12a (three rights) | done — preserve | Security contract verified statically in Rust: loopback-only admission (`preview/address.rs`), origin lock in `on_navigation`, six-variant closed `PreviewAction`, bounded strict-schema inspection (`preview/inspection.rs`), non-`main` invoke rejection (`lib.rs` label gate). Rebuild must not weaken any layer. |
| SH-35 | Blocked-navigation reason categories (`OffOrigin`/`NonLocal`/`BadScheme`), categories only — never the attempted URL | set3-12a improvement 6 | to-implement | `PreviewEvent::Blocked` is a unit variant today (`bridge/types-preview.ts`). Rust-owned change; shell only renders the taught message. |
| SH-36 | Honest overflow accounting: `overflowTotal ≤ 750` counted in the fixed inspect script; report can say “12 shown of 87” | set3-12a improvement 2 | to-implement | `inspect.js` currently stops collecting at 12 without counting the rest. Rust-owned. |
| SH-37 | Host-measured window size in the report (`windowWidth`/`sizeMismatch`) so CSS-viewport divergence is a named diagnostic | set3-12a improvement 3 | to-implement | Rust-owned additive field; pane today shows page `clientWidth` and Rust window size side by side with no cross-check. |
| SH-38 | Viewport presets named as window widths (not device emulation); optional bounded custom width 320–2560 via the same `set_size` path; DPR reported in every inspection | set3-12a improvement 4 | to-implement | Labels today say Phone/Tablet/Desktop while UA/DPR/touch stay host-native. No half-emulation. |
| SH-39 | Admit `0.0.0.0`/`[::]` dev-server binds as loopback-class hosts (credentials still banned; origins never silently normalized) | set3-12a improvement 5 | to-implement | `preview/address.rs` rejects them today — a common “works in VS Code, refused here” failure. Rust-owned. |
| SH-40 | Pull-only console/error ring buffer in inspection (errors only, origin-gated init script, Rust-validated) | set3-12a improvement 1 | deferred | In-tier but needs `initialization_script` + schema work in `rust-platform/`. Sequence after SH-36/37; never a live stream, never `console.log`. |
| SH-41 | No-IPC hardening test: assert no capability ever lists a `code-preview-*` label or remote URL; survives a dispatcher refactor | set3-12a improvement 7 | to-implement | The label gate is load-bearing and invisible-until-catastrophic. Test owned with rust-platform. |
| SH-42 | Table unit tests for preview admission (`address::parse`) and report semantic bounds with stubbed payloads | set3-12a improvement 8 | to-implement | `preview/` has no tests today; these pure functions are the security core. |
| SH-43 | Verify `devtools(false)` actually holds per platform (WebView2/WKWebView/WebKitGTK, incl. debug builds) | set3-12a open Q1 | blocked | Needs live runs on Windows/macOS. Do not claim “no devtools” absolutely until checked per platform. |

Checklist totals: **43 tasks — 2 done–preserve, 33 to-implement, 6 deferred
(SH-13, SH-20, SH-27, SH-28, SH-32, SH-40), 2 blocked (SH-33, SH-43).**

## File manifest and budgets

Budgets per `docs/file-size-guidelines/map.md`: component ≤250 target /
250–400 watch / >400 must-review; pure logic ≤300 / 500; hook ≤300;
CSS base ≤450, per-feature ≤400. “Replace” = greenfield rebuild in place;
paths are the frozen homes from redesign §5.

| File | Responsibility | Current | Budget | Disposition |
|---|---|---|---|---|
| `src/code-next/shell/CodeShell.tsx` | Three-region frame; data-attrs + CSS var contract | 103 | ≤250 | Replace |
| `src/code-next/shell/WorkspaceToolbar.tsx` | Toolbar: toggles, narrow view switch, project name | 89 | ≤250 | Replace |
| `src/code-next/shell/InspectorTabs.tsx` | Six-tab strip; derived badges via props (SH-14/15/16) | 58 | ≤250 | Replace |
| `src/code-next/shell/InspectorDivider.tsx` | Resize handle: drag + keyboard (SH-04/05/06) | 96 | ≤250 | Replace |
| `src/code-next/shell/concession.ts` | **New.** Pure concession solver (SH-01/02) + tests | — | ≤300 | New |
| `src/code-next/shell/surfaceStack.ts` | **New.** Precedence/Esc declaration consumed by conversation surfaces (SH-17/18) | — | ≤300 | New |
| `src/code-next/shell-bridge.css` | Temporary class-contract bridge | 83 | — | **Delete** after SH-08 parity check |
| `src/code-next/styles/index.css` | Shell/base layer only (regions, toolbar, base controls) | 406 | ≤450 | Replace (absorbs bridge) |
| `src/code-next/styles/tokens.css` | Theme-invariant + light/dark tokens | 129 | ≤450 | Replace |
| `src/code-next/CodeWorkspaceNext.tsx` | Composition root (coordinator-owned interface): wires finished folders, owns SH-09/23/29 mounting+status derivation | 426 | ≤400 target* | Replace; extract embedded helpers if the rebuild grows it |

\* The composition root is legitimately an aggregator; growth past ~450
requires extracting a wiring helper with a recorded reason, per the size
guidelines’ aggregator rule.

Explicitly **not** in this folder: `state/` (folder 3 owns layout storage and
the store), every `features/*` pane, `bridge/` (folder 2). The shell imports
their finished surfaces only.

## Boundaries

- **Frozen contracts (never break):** 34 Tauri command names/shapes;
  `redchats:code-layout:v1:<profile>` key and `{width, inspector, tasks}`
  record (percent field additive only, SH-03); IndexedDB database/store/scope
  prefix; review journal `VERSION=1` + `scope_digest`; session cookies stay
  in Rust; only the `main` webview may invoke commands (SH-34).
- **Forbidden dependencies:** shell must not import feature internals (only
  finished pane components + their props), must not call Tauri commands
  directly (bridge only, and in practice almost never), must not own session,
  draft, terminal, preview, git, or search state.
- **Sequencing:** consumes bridge (2) and state/session (3) seams landed
  first (delegation playbook rule 3). Conversation (5) registers surfaces
  into SH-17 after this folder; panes (6) mount under SH-09 after this folder.
  No stubs for unfinished folders — sequence instead (implementation README).
- **One writer:** coordinator or exactly one assigned agent for this folder;
  the composition root is coordinator-owned when pane folders land against it.

## Acceptance criteria (checkable; all must pass before this folder is complete)

Layout & persistence:

1. Solver unit tests pass for: preferred fit, shrink-to-floor, derived-closed
   with preference untouched, restore on widen, both-panes-closed combination.
2. Persisted layout from the previous tree (same profile key) loads unchanged;
   a percent-written record reopens at the correct width after a window resize.
3. At ≤880px exactly one region is visible; widening restores the derived
   (not CSS-forced) layout with no pane state loss.

Mounted identity (visual + interaction checks):

4. Type in the editor, set a tree filter, open a diff, run a trace filter;
   switch inspector tabs away and back — scroll positions, filter text, dirty
   draft, and expanded diffs are intact. Same for task rail collapse/expand.
5. Terminal: start a shell, run a long-lived command, switch tabs and collapse
   the inspector — the shell keeps running, output continues, re-show refits
   with no lost or duplicated lines.
6. Browser: open a preview, hide the pane — native window stays; close only
   via Close/scope-switch/main-close (SH-12).

Badges & status:

7. Review badge equals the pending count at all times; Trace/Terminal/Browser
   badges appear/disappear from derived state during a scripted run (failure
   injected, shell started, page loaded) with correct spoken labels.
8. A failing git load and a failing file load show in their own panes; the
   shell status slot shows derived busy/activity without masking them.

Focus & keyboard:

9. With the mention picker open, approval pending, and a run active (one at a
   time): keys reach only the top surface; Esc ladder behaves per SH-18 and
   never decides an approval; closing each surface returns focus to its opener.
10. `Ctrl+\`` from Files opens Terminal; pressed again while Terminal is
   focused-and-open, it closes the inspector (SH-19).
11. Divider: full keyboard-only resize (arrows/Home/End/Shift) moves the
   inspector with correct `aria-valuenow`; a cancelled pointer drag changes
   nothing.

Browser tier (contract checks, with rust-platform):

12. Off-origin navigation is blocked with a category message (SH-35);
    `0.0.0.0` dev-server address opens (SH-39); report states overflow totals
    and any size mismatch (SH-36/37); building the app and invoking from the
    preview webview still gets “no access” (SH-41 test green).

Visual checks (screenshots retained as evidence, per folder-end rule):

13. Wide (≥1280px), medium (~1000px), and narrow (≤880px) layouts in light
    **and** dark themes; empty workspace (no folder), account screen, running
    task with approval pending, inspector at floor width and derived-closed.
    Compare against the P0 baseline checklist in `docs/code-rewrite-p0.md`;
    record “implemented” vs “verified” honestly — a build alone verifies none
    of the above.

## Status

Spec complete. **0 of 43 tasks complete** (2 frozen contracts to preserve,
33 to-implement greenfield, 6 deferred, 2 blocked). Next step per folder
order: bridge (2) and state+session (3) seams, then this folder’s rebuild.
