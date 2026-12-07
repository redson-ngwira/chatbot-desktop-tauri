// Pure search-mode model (SE-10/11/17; F22 activation). Capability
// derivation only — no fake enabled states: regex is selectable now
// (RP-U20 sibling), structural appears only when the backend
// advertises the one pinned grammar (RP-U21), BM25 only when the
// RP-U19 experiment passed and is advertised; otherwise modes stay
// absent exactly as the F9 literal-only state. Advertisement field
// spellings are assumed for RP-U19/U21 reconciliation (bridge
// `SearchModeAdvertisement` in shapes/project.ts).
import type { SearchModeAdvertisement } from '../bridge/shapes/project.ts';
import {
  LITERAL_SEMANTICS_LINE,
  MAX_LITERAL_QUERY_CHARS,
  MAX_REGEX_PATTERN_CHARS,
  validateLiteralQuery,
  type ModeCapability,
  type SearchModeId,
} from './SearchResults.ts';

/** Structural/BM25 query bound mirrors the regex pattern bound (512). */
export const MAX_STRUCTURAL_QUERY_CHARS = MAX_REGEX_PATTERN_CHARS;
export const MAX_BM25_QUERY_CHARS = MAX_REGEX_PATTERN_CHARS;

export const REGEX_UNAVAILABLE_REASON =
  'Regex unavailable — the backend did not advertise it (RP-U20). Literal search only; no silent fallback.';

/**
 * Derive switch capabilities from the backend advertisement (latest
 * payload). No advertisement (pre-search / F9 host): literal +
 * regex available (RP-U20 landed), structural/BM25 absent. An
 * explicit `regex: false` downgrades regex to unavailable-labelled.
 */
export function deriveModeCapabilities(
  advertised: SearchModeAdvertisement | null | undefined,
): ModeCapability[] {
  const caps: ModeCapability[] = [
    { id: 'literal', label: 'Literal', state: 'available' },
    advertised?.regex === false
      ? { id: 'regex', label: 'Regex', state: 'unavailable', reason: REGEX_UNAVAILABLE_REASON }
      : { id: 'regex', label: 'Regex', state: 'available' },
  ];
  const grammar = advertised?.structuralGrammar;
  caps.push(
    grammar !== undefined && grammar !== ''
      ? { id: 'structural', label: `Structural (${grammar})`, state: 'available', reason: `Grammar: ${grammar}` }
      : { id: 'structural', label: 'Structural', state: 'absent' },
  );
  caps.push(
    advertised?.bm25 === true
      ? { id: 'bm25', label: 'Ranked', state: 'available' }
      : { id: 'bm25', label: 'Ranked', state: 'absent' },
  );
  return caps;
}

export function capabilityOf(
  caps: readonly ModeCapability[],
  id: SearchModeId,
): ModeCapability {
  return (
    caps.find((c) => c.id === id) ??
    ({ id, label: id, state: 'absent' } as ModeCapability)
  );
}

/**
 * Per-mode query validation. Literal mirrors the crate validator;
 * regex/structural/BM25 bound length + line breaks client-side —
 * pattern compilation is host-side (Rust regex / tree-sitter), so an
 * invalid pattern reaches the panel as the host's named error state,
 * never a silent literal fallback (SE-10/SE-11).
 */
export function validateModeQuery(mode: SearchModeId, query: string): string | null {
  if (mode === 'literal') return validateLiteralQuery(query);
  if (query === '') return 'Query is empty.';
  const chars = [...query].length;
  const max = mode === 'regex'
    ? MAX_REGEX_PATTERN_CHARS
    : mode === 'structural'
      ? MAX_STRUCTURAL_QUERY_CHARS
      : MAX_BM25_QUERY_CHARS;
  if (chars > max) {
    const what = mode === 'bm25' ? 'Query' : mode === 'structural' ? 'Pattern' : 'Regex pattern';
    return `${what} too long: ${chars} > ${max} chars.`;
  }
  if (query.includes('\n') || query.includes('\r')) {
    return 'Line breaks cannot match within a line.';
  }
  return null;
}

/** Panel semantics line per mode (SE-04 twin, updates per mode SE-10). */
export function semanticsLineForMode(
  mode: SearchModeId,
  caps: readonly ModeCapability[],
): string {
  switch (mode) {
    case 'literal':
      return LITERAL_SEMANTICS_LINE;
    case 'regex':
      return 'Regex (in-process, linear-time) — invalid patterns are named errors, never literal fallback. Exclusion policy unchanged.';
    case 'structural': {
      const cap = capabilityOf(caps, 'structural');
      const grammar = cap.reason?.startsWith('Grammar: ')
        ? cap.reason.slice('Grammar: '.length)
        : 'pinned grammar';
      return `Structural patterns for ${grammar} — parsed host-side; unsupported syntax is a named error, never a fake result.`;
    }
    case 'bm25':
      return 'Ranked candidates from the local index — leads to verify by exact search, never proof. Index stays on this device.';
  }
}

/** Literal bound re-exported for panel reuse (single numeric home). */
export { MAX_LITERAL_QUERY_CHARS };
