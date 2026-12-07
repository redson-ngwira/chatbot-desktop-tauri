// Pure walkthrough derivations (A-07): text-first changed /
// verified / remaining sections linking evidence refs. No
// screenshot dependency — captures, when present, are F20 slots.

import type { EvidenceMediaRef } from './mediaModel.ts';

export interface WalkthroughEntry {
  text: string;
  /** Evidence ref id this entry links to (rendered as a ref chip). */
  ref?: string;
  path?: string;
}

export interface WalkthroughPayload {
  changed?: readonly (WalkthroughEntry | string)[];
  verified?: readonly (WalkthroughEntry | string)[];
  remaining?: readonly (WalkthroughEntry | string)[];
  /** A-10 capture slots (F20 capture half); storage rules in mediaModel. */
  screenshots?: readonly EvidenceMediaRef[];
}

export interface WalkthroughSection {
  key: 'changed' | 'verified' | 'remaining';
  label: string;
  entries: WalkthroughEntry[];
}

export function normalizeWalkthroughEntries(
  entries: readonly (WalkthroughEntry | string)[] | undefined,
): WalkthroughEntry[] {
  if (entries === undefined) return [];
  return entries.map((e) => (typeof e === 'string' ? { text: e } : e)).filter((e) => e.text !== '');
}

/** Sections in fixed changed → verified → remaining order; empty sections stay listed as empty. */
export function walkthroughSections(payload: WalkthroughPayload): WalkthroughSection[] {
  return [
    { key: 'changed', label: 'Changed', entries: normalizeWalkthroughEntries(payload.changed) },
    { key: 'verified', label: 'Verified', entries: normalizeWalkthroughEntries(payload.verified) },
    { key: 'remaining', label: 'Remaining', entries: normalizeWalkthroughEntries(payload.remaining) },
  ];
}
