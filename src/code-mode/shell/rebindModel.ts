// K8 rebind pure model: capture-commit validation through the
// landed ST-22 codec (store/preferences.ts validateKeymapOverrides
// + normalizeChord) against the K1 binding table projected by
// keymap.ts (keymapBindingsForValidation). Reserved strokes
// (Esc, Ctrl+C, Ctrl+D) and same-context conflicts are rejected
// with the conflicting action NAMED; the same chord in a different
// context is allowed (K1 contexts). Persistence itself rides the
// store's preferenceAdapter (ST-22) via the host's
// onKeymapOverridesChange seam — this model only decides.

import {
  normalizeChord, validateKeymapOverrides,
  type KeymapBindingLike, type KeymapOverrides,
} from '../store/preferences.ts';
import { formatChord } from './keymap.ts';

export interface RebindAttempt {
  ok: boolean;
  /** Validated next overrides (unchanged input on failure). */
  overrides: Record<string, string>;
  chord: string | null;
  error?: string;
  conflictingActionId?: string;
  reason?: 'reserved-chord' | 'conflict' | 'invalid-chord';
}

export function attemptRebind(input: {
  bindings: readonly KeymapBindingLike[];
  overrides: KeymapOverrides;
  actionId: string;
  chord: unknown;
  /** actionId → display label, for naming conflicts inline. */
  labels?: Readonly<Record<string, string>>;
}): RebindAttempt {
  const fail = (error: string, extra: Partial<RebindAttempt> = {}): RebindAttempt => ({
    ok: false, overrides: { ...input.overrides }, chord: normalizeChord(input.chord),
    error, ...extra,
  });
  const chord = normalizeChord(input.chord);
  if (chord === null) {
    return fail('That isn’t a single chord — press one chord, or Esc to cancel.',
      { reason: 'invalid-chord' });
  }
  const candidate = { ...input.overrides, [input.actionId]: chord };
  const { overrides, dropped } = validateKeymapOverrides(candidate, input.bindings);
  const drop = dropped.find((d) => d.actionId === input.actionId);
  if (drop !== undefined) {
    if (drop.reason === 'reserved-chord') {
      return fail(`“${formatChord(chord)}” is reserved and can’t be bound.`,
        { reason: 'reserved-chord' });
    }
    if (drop.reason === 'conflict') {
      const other = drop.conflictingActionId ?? 'another action';
      const label = input.labels?.[other] ?? other;
      return fail(
        `“${formatChord(chord)}” is already bound to ${label} in this context.`,
        { reason: 'conflict', conflictingActionId: other },
      );
    }
    return fail('That chord isn’t bindable.', { reason: 'invalid-chord' });
  }
  return { ok: true, overrides, chord };
}

/** Per-row reset: remove one override (table default returns). */
export function removeOverride(
  overrides: KeymapOverrides, actionId: string,
): Record<string, string> {
  const next = { ...overrides };
  delete next[actionId];
  return next;
}

export function hasOverride(overrides: KeymapOverrides, actionId: string): boolean {
  return actionId in overrides;
}
