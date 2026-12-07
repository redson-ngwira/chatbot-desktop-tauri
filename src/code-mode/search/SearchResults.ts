// Pure search-result model (SE-01..04, SE-06..08, SE-15/16; F9-now
// literal core). Single UI source for the crate constants below —
// bridge shapes carry types only, no numeric pins — mirrored from
// crates/code-search/src/search.rs + filter.rs, which stay the
// authority. Later modes (SE-10/11/17) appear here only as honest
// capability labels until their F22 rust lands (RP-U19/U20/U21).

import type { LimitReason, SearchMatch, SearchPayload } from '../bridge/shapes/project.ts';

/* --- Crate-mirrored bounds (search.rs / filter.rs) --- */
export const MAX_LITERAL_QUERY_CHARS = 512;
export const MAX_REGEX_PATTERN_CHARS = 512;
export const MAX_EXCERPT_CHARS = 280;
export const RETAINED_PAGE_MAX = 250;
export const MAX_MATCHES_PER_FILE = 25;
export const MAX_ENTRIES = 64_000;
export const MAX_SEARCH_SECONDS = 10;
export const MAX_INCLUDE_PATTERNS = 32;
export const MAX_INCLUDE_PATTERN_CHARS = 256;

/** SE-04 semantics line, printed verbatim in the panel (V1). */
export const LITERAL_SEMANTICS_LINE =
  `Case-sensitive literal substring — regex metacharacters are literal, not regex. ` +
  `Excerpts up to ${MAX_EXCERPT_CHARS} chars; not fuzzy, not a path search.`;

/** SE-08 exclusion policy, always stated so zero hits ≠ absent (V1/B4). */
export const EXCLUSION_POLICY_LINE =
  `Never searched: hidden, credential, generated and .gitignore-d paths; ` +
  `entry/byte/time caps apply (${MAX_ENTRIES.toLocaleString()} entries, ` +
  `${MAX_MATCHES_PER_FILE} matches per file, ${MAX_SEARCH_SECONDS} s). ` +
  `Zero hits can mean filtered, not absent from disk.`;

/** SE-01 scope wording: overlay searched only when a task is bound. */
export function scopeLabel(taskBound: boolean): string {
  return taskBound ? 'disk + task proposals' : 'disk only';
}

/* --- Mode capability (SE-10/11/17 sequencing) ---
 * Ruling (spec conflict, see folder report): spec SE-10 names a
 * Literal|Regex segmented control, but PLAN F9-T4 ships F9
 * literal-only and the crate returns RegexUnavailable until
 * RP-U20/F22. So Regex is rendered disabled-with-reason at F9 —
 * present, labelled, never selectable, never a silent literal
 * fallback. Structural (SE-11) appears only when the backend
 * advertises the pinned grammar: no advertisement exists in the
 * bridge shapes, so it is absent. BM25 (SE-17) likewise absent
 * until RP-U19 proves out. Flipping a state here is the F22 change. */
export type SearchModeId = 'literal' | 'regex' | 'structural' | 'bm25';
export type ModeState = 'available' | 'unavailable' | 'absent';

export interface ModeCapability {
  id: SearchModeId;
  label: string;
  state: ModeState;
  /** Why, when not available (shown in the panel, not tooltip-only). */
  reason?: string;
}

export const SEARCH_MODE_CAPABILITIES: ModeCapability[] = [
  { id: 'literal', label: 'Literal', state: 'available' },
  {
    id: 'regex', label: 'Regex', state: 'unavailable',
    reason: 'Regex unavailable in this build — sequenced to F22 (RP-U20). Literal search only; no silent fallback.',
  },
  { id: 'structural', label: 'Structural', state: 'absent' },
  { id: 'bm25', label: 'Ranked', state: 'absent' },
];

/** Modes the switch may render: available + unavailable-labelled, never absent. */
export function visibleModes(caps: readonly ModeCapability[] = SEARCH_MODE_CAPABILITIES): ModeCapability[] {
  return caps.filter((c) => c.state !== 'absent');
}

export function modeCapability(id: SearchModeId): ModeCapability {
  return SEARCH_MODE_CAPABILITIES.find((c) => c.id === id) ?? SEARCH_MODE_CAPABILITIES[0]!;
}

/* --- Query validation (crate validate_literal mirror; host re-checks) --- */
export function validateLiteralQuery(query: string): string | null {
  if (query === '') return 'Query is empty.';
  if ([...query].length > MAX_LITERAL_QUERY_CHARS) {
    return `Query too long: ${[...query].length} > ${MAX_LITERAL_QUERY_CHARS} chars.`;
  }
  if (query.includes('\n') || query.includes('\r')) {
    return 'Line breaks cannot match within a line.';
  }
  return null;
}

/* --- Include filter input (SE-06; crate IncludeFilter mirror) --- */
export interface ParsedInclude {
  patterns: string[];
  error: string | null;
}

/** Comma-separated UI text → patterns. Empty entries are dropped here;
 * the host filter remains the authority on every pattern. */
export function parseIncludeInput(text: string): ParsedInclude {
  const patterns = text.split(',').map((p) => p.trim()).filter((p) => p !== '');
  if (patterns.length > MAX_INCLUDE_PATTERNS) {
    return { patterns: [], error: `Too many include patterns: ${patterns.length} > ${MAX_INCLUDE_PATTERNS}.` };
  }
  for (const p of patterns) {
    if ([...p].length > MAX_INCLUDE_PATTERN_CHARS) {
      return { patterns: [], error: `Include pattern too long: ${[...p].length} > ${MAX_INCLUDE_PATTERN_CHARS} chars.` };
    }
    if (/[\0\n\r]/.test(p)) return { patterns: [], error: 'Include pattern has control characters.' };
    if (p.includes('\\')) return { patterns: [], error: `Invalid include pattern "${p}": backslash is not a separator; use "/".` };
    if (p.startsWith('/')) return { patterns: [], error: `Invalid include pattern "${p}": pattern must be project-relative.` };
    if (p.split('/').includes('..')) return { patterns: [], error: `Invalid include pattern "${p}": ".." segments are not allowed.` };
  }
  return { patterns, error: null };
}

/* --- Grouping + retained-page pagination (SE-02/SE-03 display) --- */
export interface FileHitGroup {
  path: string;
  matches: SearchMatch[];
  /** True when any hit in the file carries the host overlay flag. */
  proposed: boolean;
}

/** Group by file in first-seen order; hits sorted by line, then column. */
export function groupMatchesByFile(matches: readonly SearchMatch[]): FileHitGroup[] {
  const byPath = new Map<string, FileHitGroup>();
  for (const m of matches) {
    let g = byPath.get(m.path);
    if (g === undefined) {
      g = { path: m.path, matches: [], proposed: false };
      byPath.set(m.path, g);
    }
    g.matches.push(m);
    if (m.proposed) g.proposed = true;
  }
  for (const g of byPath.values()) {
    g.matches.sort((a, b) => a.line - b.line || a.column - b.column);
  }
  return [...byPath.values()];
}

export interface LimitedGroups {
  groups: FileHitGroup[];
  shown: number;
  retained: number;
  hasMore: boolean;
}

/** Local render paging over the host retained page (≤250): never
 * invents rows beyond what the payload retained. */
export function limitGroupedHits(groups: readonly FileHitGroup[], limit: number): LimitedGroups {
  const retained = groups.reduce((n, g) => n + g.matches.length, 0);
  const cap = Math.max(0, limit);
  const out: FileHitGroup[] = [];
  let shown = 0;
  for (const g of groups) {
    if (shown >= cap) break;
    const take = g.matches.slice(0, cap - shown);
    out.push({ ...g, matches: take });
    shown += take.length;
  }
  return { groups: out, shown, retained, hasMore: shown < retained };
}

/* --- Honest footers (SE-02/SE-16: every cause distinct) --- */
const LIMIT_REASON_TEXT: Record<LimitReason, string> = {
  'entry-cap': `entry cap reached (${MAX_ENTRIES.toLocaleString()} entries)`,
  'total-bytes-cap': 'total-bytes cap reached (192 MiB read)',
  'file-bytes-cap': 'file-bytes cap reached (4 MiB per file)',
  'per-file-cap': `per-file cap reached (${MAX_MATCHES_PER_FILE} matches per file)`,
  'retained-page': `retained page full (${RETAINED_PAGE_MAX} matches)`,
  'timeout': `search timed out (${MAX_SEARCH_SECONDS} s) — results may be a prefix`,
  'partial-files': 'some files were searched only in part',
};

/** Payload plus the only spill shape SE-07 allows: a path the backend
 * actually supplied. The current bridge payload has no spill field,
 * so spillLine stays null at F9 — never invented. */
export type FooterPayload = Pick<
  SearchPayload, 'matches' | 'omittedCount' | 'totalMatches' | 'limited' | 'limitReasons' | 'partialFiles'
> & { spillPath?: string | null };

export interface SearchFooters {
  retained: number;
  total: number;
  omitted: number;
  anyProposed: boolean;
  summaryLine: string;
  omittedLine: string | null;
  limitedLine: string | null;
  /** SE-16: partial files named distinctly, never folded into omitted. */
  partialLine: string | null;
  partialFiles: string[];
  spillLine: string | null;
  spillPath: string | null;
}

export function deriveFooters(payload: FooterPayload): SearchFooters {
  const retained = payload.matches.length;
  const omitted = Math.max(0, payload.omittedCount);
  const total = payload.totalMatches;
  // 'partial-files' gets its own line below; listing it again here would
  // fold the two distinct causes back together.
  const reasons = payload.limitReasons.filter((r) => r !== 'partial-files');
  const limitedLine = payload.limited && reasons.length > 0
    ? `Limited: ${reasons.map((r) => LIMIT_REASON_TEXT[r] ?? r).join('; ')}.`
    : null;
  const partialFiles = [...payload.partialFiles];
  const partialLine = partialFiles.length > 0
    ? `Partial files (searched only to the last complete line; later hits not searched): ${partialFiles.join(', ')}.`
    : null;
  const spillPath = payload.spillPath ?? null;
  const spillLine = spillPath !== null && spillPath !== '' && omitted > 0
    ? `Full result stored at ${spillPath} — ${omitted} more match${omitted === 1 ? '' : 'es'}.`
    : null;
  return {
    retained, total, omitted,
    anyProposed: payload.matches.some((m) => m.proposed),
    summaryLine: `${retained} shown · ${total} total matches`,
    omittedLine: omitted > 0
      ? `${omitted} more match${omitted === 1 ? '' : 'es'} beyond the retained page — narrow the query or add an include filter to recover them.`
      : null,
    limitedLine, partialLine, partialFiles, spillLine, spillPath,
  };
}
