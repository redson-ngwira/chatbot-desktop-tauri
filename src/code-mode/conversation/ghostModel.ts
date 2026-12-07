// Next-prompt ghost suggestion machine (C-52; producer seam
// session S2-18 suggestion provider). Pure: the provider seam is
// normalised structurally here so conversation codes against the
// spec'd shape while the producer lands — a direct value, a
// `{text, source, reason}` suggestion, a backing function, or an
// object with `suggest()`/`getSuggestion()`. Absent provider (or an
// explicit empty result) means NO ghost text, never a fabricated
// completion. Rendering/key policy (binding): grey ghost in the
// empty buffer, Tab/Right accept as editable buffer text, bare
// Enter NEVER accepts or sends the ghost, Esc clears it for that
// empty-buffer episode, typing real text replaces it instantly.

export interface GhostSuggestion {
  text: string;
  /** S2-18 provenance: which session-owned source produced it. */
  source?: string;
  reason?: string;
  kind?: string;
}

/** Landed S2-18 provider input (session/catalog/suggestionProvider.ts). */
export interface GhostProviderInput { buffer: string }

/**
 * Structural S2-18 provider seam. The landed producer returns a
 * `SuggestionResult` (`{status:'suggestion', suggestion}` |
 * `{status:'empty', reason}`), sync or async, from a provider
 * taking `{buffer, ...}`; direct values and zero-arg functions are
 * still accepted for host fixtures.
 */
export type GhostSuggestionSeam =
  | GhostSuggestion
  | string
  | ((input: GhostProviderInput) =>
      GhostSuggestion | string | { status: string; suggestion?: unknown } |
      null | undefined | Promise<unknown>)
  | { suggest(input?: GhostProviderInput): unknown }
  | { getSuggestion(input?: GhostProviderInput): unknown }
  | null
  | undefined;

function toSuggestion(raw: unknown): GhostSuggestion | null {
  if (typeof raw === 'string') return raw === '' ? null : { text: raw };
  if (raw !== null && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    // Landed SuggestionResult wrapper (S2-18): unwrap or honest-empty.
    if (rec.status === 'empty') return null;
    if (rec.status === 'suggestion') return toSuggestion(rec.suggestion);
    if (typeof rec.text === 'string' && rec.text !== '') {
      return {
        text: rec.text,
        ...(typeof rec.source === 'string' ? { source: rec.source } : {}),
        ...(typeof rec.reason === 'string' ? { reason: rec.reason } : {}),
        ...(typeof rec.kind === 'string' ? { kind: rec.kind } : {}),
      };
    }
  }
  return null;
}

function callSeam(seam: GhostSuggestionSeam, buffer: string): unknown {
  if (typeof seam === 'function') return seam({ buffer });
  if (seam !== null && typeof seam === 'object') {
    const rec = seam as Record<string, unknown>;
    if (typeof rec.suggest === 'function') {
      return (rec.suggest as (i: GhostProviderInput) => unknown)({ buffer });
    }
    if (typeof rec.getSuggestion === 'function') {
      return (rec.getSuggestion as (i: GhostProviderInput) => unknown)({ buffer });
    }
  }
  return seam;
}

function isPromiseLike(v: unknown): v is Promise<unknown> {
  return v !== null && typeof v === 'object' &&
    typeof (v as { then?: unknown }).then === 'function';
}

/**
 * Normalise any provider seam SYNCHRONOUSLY; async provider results
 * read as null here (use resolveGhostFromSeam for those). Absence
 * (or an explicit empty result) = null, never a fabrication.
 */
export function ghostFromSeam(
  seam: GhostSuggestionSeam, buffer = '',
): GhostSuggestion | null {
  if (seam === null || seam === undefined) return null;
  try {
    const raw = callSeam(seam, buffer);
    return isPromiseLike(raw) ? null : toSuggestion(raw);
  } catch { return null; }
}

/** Async-aware resolution for promise-returning S2-18 providers. */
export async function resolveGhostFromSeam(
  seam: GhostSuggestionSeam, buffer = '',
): Promise<GhostSuggestion | null> {
  if (seam === null || seam === undefined) return null;
  try {
    const raw = await callSeam(seam, buffer);
    return toSuggestion(raw);
  } catch { return null; }
}

/**
 * Ghost text for a draft: only the truly empty buffer shows one.
 * Any typed character replaces the ghost instantly (the caller
 * renders null from the first keystroke on).
 */
export function ghostTextForDraft(
  draft: string, suggestion: GhostSuggestion | null,
): string | null {
  if (draft !== '' || suggestion === null) return null;
  return suggestion.text === '' ? null : suggestion.text;
}

export type GhostKeyDecision =
  | { action: 'accept'; text: string }
  | { action: 'dismiss' }
  /** Enter and every other key fall through untouched: Enter never
   * accepts/sends a ghost (it submits the real — empty — buffer). */
  | { action: 'ignore' };

export function decideGhostKey(input: {
  key: string;
  ghost: string | null;
  /** Right-arrow accepts only at the buffer end (the empty buffer). */
  caretAtEnd?: boolean;
  repeat?: boolean;
  isComposing?: boolean;
}): GhostKeyDecision {
  if (input.repeat === true || input.isComposing === true) return { action: 'ignore' };
  if (input.ghost === null || input.ghost === '') return { action: 'ignore' };
  if (input.key === 'Tab') return { action: 'accept', text: input.ghost };
  if (input.key === 'ArrowRight' && input.caretAtEnd !== false) {
    return { action: 'accept', text: input.ghost };
  }
  if (input.key === 'Escape') return { action: 'dismiss' };
  return { action: 'ignore' };
}
