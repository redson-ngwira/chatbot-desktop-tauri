// K1/K2/K9 pure core (keyboard-focus spec; PLAN F15-T1). Normative surface
// precedence lives ONLY here (X-05): shell mounts the provider from
// SurfaceStack.tsx and declares none. No DOM, no React — node-testable.
// K8 seed: overrides are validated/stored by the state folder's ST-22
// codec (store/preferences.ts, consumed here, never duplicated); this
// module only projects the K1 table into that validator's binding shape
// and resolves effective chords (override else table default).

import { bindingTable, type BindingContext, type BindingRow, type HostSurface } from '../../host/menuItems.ts';
import {
  isReservedChord,
  normalizeChord,
  type KeymapBindingLike,
  type KeymapOverrides,
} from '../store/preferences.ts';

export { bindingTable };
export type { BindingContext, BindingRow, HostSurface };

// --- K2 surface stack: order composer < mention/search < approval <
// --- recovered/plan-approval. Within a tier the most recently pushed
// --- surface is on top. Only the top surface receives keys.

export type SurfaceKind =
  | 'composer' | 'mention' | 'search' | 'approval' | 'recovered' | 'plan-approval';

export const SURFACE_RANK: Readonly<Record<SurfaceKind, number>> = {
  composer: 0,
  mention: 1,
  search: 1,
  approval: 2,
  recovered: 3,
  'plan-approval': 3,
};

export function rankOf(kind: SurfaceKind): number {
  return SURFACE_RANK[kind];
}

export interface SurfaceEntry {
  id: string;
  kind: SurfaceKind;
  /** Element id that opened this surface; focus+caret return there. */
  openerId?: string;
}

/** Immutable push; re-pushing an id moves it to the top with new data. */
export function pushSurface(
  stack: readonly SurfaceEntry[],
  entry: SurfaceEntry,
): readonly SurfaceEntry[] {
  return [...stack.filter((surface) => surface.id !== entry.id), entry];
}

/** Immutable removal by id; unknown ids return the same reference. */
export function popSurface(
  stack: readonly SurfaceEntry[],
  id: string,
): readonly SurfaceEntry[] {
  if (!stack.some((surface) => surface.id === id)) return stack;
  return stack.filter((surface) => surface.id !== id);
}

/** Highest-ranked surface; ties go to the most recently pushed entry. */
export function topSurface(stack: readonly SurfaceEntry[]): SurfaceEntry | null {
  let top: SurfaceEntry | null = null;
  for (const surface of stack) {
    if (top === null || rankOf(surface.kind) >= rankOf(top.kind)) top = surface;
  }
  return top;
}

/** Top-surface-only dispatch: true only for the surface owning keys. */
export function receivesKeys(stack: readonly SurfaceEntry[], id: string): boolean {
  return topSurface(stack)?.id === id;
}

// --- K2 Escape ladder as data (acceptance 2). Every surface declares its
// --- Escape meaning here; approval kinds are always the declared skip,
// --- never a silent decide/continue, and never fall through to stop.

export type EscapeOutcome =
  | 'close-menu' // an open menu closes only; nothing underneath is touched
  | 'close-surface' // finder/mention/search surface closes
  | 'skip-approval' // declared skip (approval / recovered / plan-approval)
  | 'stop-run' // busy composer top
  | 'clear-to-draft-echo' // idle non-empty composer top (draft -> echo only)
  | 'blur-composer' // idle empty composer top (leave pane)
  | 'none';

export interface EscapeContext {
  menuOpen: boolean;
  busy: boolean;
  composerEmpty: boolean;
}

export interface EscapeDecision {
  outcome: EscapeOutcome;
  surfaceId: string | null;
}

export function decideEscape(
  stack: readonly SurfaceEntry[],
  context: EscapeContext,
): EscapeDecision {
  const top = topSurface(stack);
  if (context.menuOpen) return { outcome: 'close-menu', surfaceId: top?.id ?? null };
  if (top === null) return { outcome: 'none', surfaceId: null };
  switch (top.kind) {
    case 'mention':
    case 'search':
      return { outcome: 'close-surface', surfaceId: top.id };
    case 'approval':
    case 'recovered':
    case 'plan-approval':
      return { outcome: 'skip-approval', surfaceId: top.id };
    case 'composer':
      if (context.busy) return { outcome: 'stop-run', surfaceId: top.id };
      return {
        outcome: context.composerEmpty ? 'blur-composer' : 'clear-to-draft-echo',
        surfaceId: top.id,
      };
  }
}

// --- K9 focus-after-disappearance (pure successor choice). Candidates are
// --- in DOM order and may still include the removed element; disabled or
// --- disconnected candidates are skipped. Order: next sibling, previous
// --- sibling, then the caller's named fallback (owning pane/composer) —
// --- the fallback is returned verbatim, so focus never lands on <body>
// --- by construction when the caller names a real successor surface.

export interface FocusCandidate {
  id: string;
  disabled?: boolean;
  connected?: boolean;
}

export function successorFocusId(
  removedId: string,
  candidates: readonly FocusCandidate[],
  fallbackId: string,
): string {
  const usable = (candidate: FocusCandidate): boolean =>
    candidate.connected !== false && !candidate.disabled && candidate.id !== removedId;
  const removedAt = candidates.findIndex((candidate) => candidate.id === removedId);
  if (removedAt >= 0) {
    const after = candidates.slice(removedAt + 1).find(usable);
    if (after) return after.id;
    const before = candidates.slice(0, removedAt).reverse().find(usable);
    if (before) return before.id;
    return fallbackId;
  }
  return candidates.find(usable)?.id ?? fallbackId;
}

// --- Binding-table -> chord projection (K1/K8 seed). The host table uses
// --- primary-modifier suffix syntax ('N', 'Shift+P'); the ST-22 validator
// --- consumes canonical single chords ('ctrl+shift+k'), so projection is
// --- platform-parameterized instead of reading navigator state here.

export type PrimaryModifier = 'ctrl' | 'meta';

/** Default chord for one row under a primary modifier; null = no chord
 * (shortcut-less rows and recorded-unbound OS rows). */
export function defaultChordFor(row: BindingRow, primary: PrimaryModifier): string | null {
  if (row.unboundReason) return null;
  if (row.chord) return normalizeChord(row.chord);
  if (!row.shortcut) return null;
  if (row.shortcut === 'F11') return 'f11';
  return normalizeChord(`${primary}+${row.shortcut}`);
}

/** ST-22 validator input: every bindable row with its default chord. */
export function keymapBindingsForValidation(
  primary: PrimaryModifier,
): KeymapBindingLike[] {
  const bindings: KeymapBindingLike[] = [];
  for (const row of bindingTable) {
    const chord = defaultChordFor(row, primary);
    if (chord !== null) bindings.push({ actionId: row.id, chord, context: row.context });
  }
  return bindings;
}

/** Effective chord dispatch/rendering must use: a valid, non-reserved
 * ST-22 override wins; anything else falls back to the table default. */
export function resolveEffectiveChord(
  row: BindingRow,
  overrides: KeymapOverrides,
  primary: PrimaryModifier,
): string | null {
  const override = overrides[row.id];
  if (override !== undefined) {
    const normalized = normalizeChord(override);
    if (normalized !== null && !isReservedChord(normalized)) return normalized;
  }
  return defaultChordFor(row, primary);
}

// --- 15b pure dispatch (K1/K4/K5/K6): one decision for both DOM seams
// (MenuBar host rows, HostApp code rows); editor/plain typing never dispatch.
export interface KeyChordEvent { key: string; code?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean; isComposing?: boolean; repeat?: boolean; defaultPrevented?: boolean }
export function detectPrimary(platform: string | undefined): PrimaryModifier { return /mac|iphone|ipad/i.test(platform ?? '') ? 'meta' : 'ctrl'; }
const KEY_TOKENS: Record<string, string> = { escape: 'escape', esc: 'escape', ' ': 'space', spacebar: 'space', tab: 'tab', enter: 'enter', return: 'enter', arrowup: 'arrowup', arrowdown: 'arrowdown', arrowleft: 'arrowleft', arrowright: 'arrowright',
  home: 'home', end: 'end', pageup: 'pageup', pagedown: 'pagedown', delete: 'delete', backspace: 'backspace' };
const CODE_TOKENS: Record<string, string> = { BracketLeft: '[', BracketRight: ']', Equal: '=', Minus: '-', Slash: '/', Comma: ',', Period: '.', Semicolon: ';', Quote: "'", Backslash: '\\',
  Digit0: '0', Digit1: '1', Digit2: '2', Digit3: '3', Digit4: '4', Digit5: '5', Digit6: '6', Digit7: '7', Digit8: '8', Digit9: '9' };
export function chordFromKeyEvent(event: KeyChordEvent): string | null {
  const raw = event.key.toLowerCase();
  if (['control', 'meta', 'shift', 'alt'].includes(raw)) return null;
  const token = CODE_TOKENS[event.code ?? ''] ?? KEY_TOKENS[raw] ?? (/^f\d{1,2}$/.test(raw) ? raw : raw.length === 1 ? raw : null);
  if (token === null) return null;
  const mods = [event.ctrlKey ? 'ctrl' : null, event.altKey ? 'alt' : null, event.shiftKey ? 'shift' : null, event.metaKey ? 'meta' : null].filter(Boolean);
  return normalizeChord([...mods, token].join('+'));
}
export interface DispatchContext { surface: HostSurface; context: BindingContext; approvalTop?: boolean; busy?: boolean; inTextField?: boolean }
const SPECIFICITY: Record<BindingContext, number> = { approval: 5, composer: 4, list: 3, code: 2, chat: 2, editor: 1, global: 0 };
function dispatchEligible(row: BindingRow, ctx: DispatchContext): boolean {
  if (row.context === 'editor' || row.unboundReason !== undefined) return false;
  if (ctx.approvalTop === true && row.context !== 'global') return false;
  if (row.id === 'composer.mode-cycle' && ctx.busy === true) return false;
  if (row.context === 'global') return true;
  if (row.context === 'chat') return ctx.surface === 'chat' || ctx.surface === 'temporary';
  if (row.context === 'composer') return ctx.surface === 'code' && ctx.context === 'composer';
  if (row.context === 'approval') return ctx.surface === 'code' && ctx.context === 'approval';
  if (row.context === 'list') return ctx.surface === 'code' && ctx.context !== 'approval';
  return ctx.surface === 'code';
}
export function decideDispatch(event: KeyChordEvent, ctx: DispatchContext,
  opts: { overrides?: KeymapOverrides; primary?: PrimaryModifier; rows?: readonly BindingRow[] } = {},
): { actionId: string; row: BindingRow; chord: string } | null {
  if (event.defaultPrevented === true || event.isComposing === true || event.repeat === true) return null;
  const chord = chordFromKeyEvent(event);
  if (chord === null || chord === 'escape' || (!chord.includes('+') && chord !== 'f11')) return null;
  const matches = (opts.rows ?? bindingTable).filter((row) => dispatchEligible(row, ctx) && resolveEffectiveChord(row, opts.overrides ?? {}, opts.primary ?? 'ctrl') === chord);
  matches.sort((a, b) => SPECIFICITY[b.context] - SPECIFICITY[a.context]);
  const row = matches[0];
  return row !== undefined ? { actionId: row.id, row, chord } : null;
}
// DOM-edge target classification (structural, node-testable).
export interface KeyTargetLike { tagName?: string; isContentEditable?: boolean; closest?(selector: string): { getAttribute?(name: string): string | null } | null }
const BINDING_CONTEXTS: readonly BindingContext[] = ['global', 'chat', 'code', 'composer', 'approval', 'list', 'editor'];
export function isTextFieldTarget(t: KeyTargetLike | null | undefined): boolean { const tag = t?.tagName?.toUpperCase(); return tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || t?.isContentEditable === true; }
export function bindingContextForTarget(t: KeyTargetLike | null | undefined, surface: HostSurface): BindingContext {
  const declared = t?.closest?.('[data-binding-context]')?.getAttribute?.('data-binding-context');
  if (declared && BINDING_CONTEXTS.includes(declared as BindingContext)) return declared as BindingContext;
  if (t?.closest?.('[role="tablist"]')) return surface === 'code' ? 'list' : 'chat';
  const tag = t?.tagName?.toUpperCase();
  if (tag === 'TEXTAREA') return surface === 'code' ? 'composer' : 'chat';
  if (tag === 'INPUT' || tag === 'SELECT' || t?.isContentEditable === true) return surface === 'code' ? 'editor' : 'chat';
  return surface === 'code' ? 'code' : 'chat';
}
// K3 approval keys: pure mirror of DecisionCard's onKeyDown (card executes).
export type ApprovalKeyDecision = { type: 'none' | 'type' | 'skip' } | { type: 'move' | 'select' | 'submit'; index: number };
export function decideApprovalKey(event: KeyChordEvent & { keyCode?: number }, ctx: { inTextField: boolean; optionCount: number; selected: number }): ApprovalKeyDecision {
  if (event.defaultPrevented === true || event.isComposing === true || event.repeat === true || event.keyCode === 229) return { type: 'none' };
  if (event.key === 'Escape') return { type: 'skip' };
  if (ctx.inTextField) return { type: 'type' };
  const count = Math.max(1, ctx.optionCount); const sel = Math.min(count - 1, Math.max(0, ctx.selected));
  if (event.key === 'ArrowDown') return { type: 'move', index: Math.min(count - 1, sel + 1) };
  if (event.key === 'ArrowUp') return { type: 'move', index: Math.max(0, sel - 1) };
  if (/^[1-4]$/.test(event.key)) return { type: 'select', index: Math.min(count - 1, Number(event.key) - 1) };
  return event.key === 'Enter' ? { type: 'submit', index: sel } : { type: 'none' };
}
export function cycleNext<T extends string>(current: string | undefined, options: readonly T[]): T | undefined { return options.length === 0 ? undefined : options[(options.indexOf(current as T) + 1) % options.length]; }
export function paneTabIndex(actionId: string): number | null { const m = /^pane\.tab\.(\d)$/.exec(actionId); if (m === null) return null; const n = Number(m[1]); return n >= 1 && n <= 6 ? n - 1 : null; }
const CHORD_NAMES: Record<string, string> = { ctrl: 'Ctrl', meta: 'Cmd', alt: 'Alt', shift: 'Shift', escape: 'Esc', enter: 'Enter', tab: 'Tab', space: 'Space' }; export function formatChord(chord: string): string { return chord.split('+').map((p) => CHORD_NAMES[p] ?? (p.startsWith('arrow') ? p[5].toUpperCase() + p.slice(6) : p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1))).join('+'); }
// K4 palette projection + query (component is the thin DOM edge).
export interface PaletteEntry { id: string; label: string; context: BindingContext; chord: string | null; displayChord: string }
export function paletteEntries(primary: PrimaryModifier, overrides: KeymapOverrides = {}, surface: HostSurface = 'code'): PaletteEntry[] {
  const ctx: BindingContext = surface === 'code' ? 'composer' : 'chat';
  return bindingTable.filter((row) => dispatchEligible(row, { surface, context: ctx })).map((row) => { const chord = resolveEffectiveChord(row, overrides, primary); return { id: row.id, label: row.label, context: row.context, chord, displayChord: chord !== null ? formatChord(chord) : '' }; });
}
function subsequence(needle: string, haystack: string): boolean { let i = 0; for (const ch of haystack) { if (ch === needle[i]) i += 1; if (i === needle.length) return true; } return i === needle.length; }
export function filterPaletteCommands(query: string, entries: readonly PaletteEntry[]): PaletteEntry[] {
  const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean); if (tokens.length === 0) return [...entries];
  const score = (e: PaletteEntry, t: string): number => { const l = e.label.toLowerCase(); return l.startsWith(t) ? 4 : l.includes(t) ? 3 : e.id.toLowerCase().includes(t) || e.context.includes(t) || e.displayChord.toLowerCase().includes(t) ? 2 : subsequence(t, l) ? 1 : -1; };
  return entries.map((e, i) => ({ e, i, ok: tokens.every((t) => score(e, t) >= 0), s: tokens.reduce((a, t) => a + score(e, t), 0) })).filter((h) => h.ok).sort((a, b) => b.s - a.s || a.i - b.i).map((h) => h.e);
}
export function movePaletteSelection(index: number, key: string, count: number): number {
  if (!(count > 0)) return 0; const cur = Math.min(count - 1, Math.max(0, index));
  return key === 'ArrowDown' ? (cur + 1) % count : key === 'ArrowUp' ? (cur - 1 + count) % count : key === 'Home' ? 0 : key === 'End' ? count - 1 : cur;
}
// K7 cheatsheet projection (component renders this, never a second list).
export interface CheatsheetRow { id: string; label: string; context: BindingContext; chord: string | null; displayChord: string; unboundReason?: string }
export interface CheatsheetGroup { context: BindingContext; label: string; rows: CheatsheetRow[] }
export const CONTEXT_GROUP_LABELS: Record<BindingContext, string> = { global: 'Global', chat: 'Chat', code: 'Code', composer: 'Composer', approval: 'Approval', list: 'Panes', editor: 'Editor' };
const GROUP_ORDER: readonly BindingContext[] = ['global', 'code', 'composer', 'approval', 'list', 'chat', 'editor'];
export function buildCheatsheetGroups(primary: PrimaryModifier, overrides: KeymapOverrides = {}, surface: HostSurface = 'code'): CheatsheetGroup[] {
  const rows = bindingTable.filter((row) => surface === 'code' ? row.context !== 'chat' : row.context === 'global' || row.context === 'chat' || row.context === 'editor'); const groups: CheatsheetGroup[] = [];
  for (const row of rows) { const chord = row.unboundReason !== undefined ? null : resolveEffectiveChord(row, overrides, primary); const projected: CheatsheetRow = { id: row.id, label: row.label, context: row.context, chord, displayChord: chord !== null ? formatChord(chord) : '', ...(row.unboundReason !== undefined ? { unboundReason: row.unboundReason } : {}) };
    let group = groups.find((g) => g.context === row.context); if (group === undefined) { group = { context: row.context, label: CONTEXT_GROUP_LABELS[row.context], rows: [] }; groups.push(group); } group.rows.push(projected); }
  return groups.sort((a, b) => GROUP_ORDER.indexOf(a.context) - GROUP_ORDER.indexOf(b.context));
}
/** K10 fixed section: platform-supplied keys, fixture-checked verbatim. */
export const PLATFORM_TEXT_SECTION = 'Text editing (platform-defined, not guaranteed):\nCtrl+A start of line · Ctrl+E end of line · Ctrl+K kill to end of line · Ctrl+U kill to start of line · Ctrl+W delete word\nShift+Enter new line in the composer · Ctrl+J new line in the composer\nThese keys are supplied by the platform/webview and are not intercepted by the app. No vim or emacs application editing mode exists.\n';

