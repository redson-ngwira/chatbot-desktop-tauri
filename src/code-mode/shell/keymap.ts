// K1/K2/K9 pure core (keyboard-focus spec; PLAN F15-T1). Normative surface
// precedence lives ONLY here (X-05): shell mounts the provider from
// SurfaceStack.tsx and declares none. No DOM, no React — node-testable.
// K8 seed: overrides are validated/stored by the state folder's ST-22
// codec (store/preferences.ts, consumed here, never duplicated); this
// module only projects the K1 table into that validator's binding shape
// and resolves effective chords (override else table default).

import { bindingTable, type BindingContext, type BindingRow } from '../../host/menuItems.ts';
import {
  isReservedChord,
  normalizeChord,
  type KeymapBindingLike,
  type KeymapOverrides,
} from '../store/preferences.ts';

export { bindingTable };
export type { BindingContext, BindingRow };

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
