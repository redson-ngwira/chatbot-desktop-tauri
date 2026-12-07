// Pure quick-open ranking + path-search provider (F-02, F-11; PLAN
// 6-pre provider slice — landed here in Folder 7, no pre-existing
// 6-pre file was on disk). Ranking is pinned: exact basename >
// basename prefix > basename contains > path contains; a fuzzy
// subsequence tier sits below all pinned tiers. The bridge
// (`code_find_paths`) owns the result cap; this model only re-ranks
// what it returned and never invents omitted rows.

import type { FindPathsPayload } from '../bridge/shapes/project.ts';

export type BridgeFindPaths = (args: {
  root: string;
  query: string;
  include?: string[];
}) => Promise<FindPathsPayload>;

/** Exclusion policy stated with results (F-11). */
export const PATH_EXCLUSION_NOTE =
  'Excluded and credential paths are not listed (host fence).';

export function baseName(path: string): string {
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return slash >= 0 ? path.slice(slash + 1) : path;
}

export interface RankedPath {
  path: string;
  label: string;
  /** 0 exact · 1 basename prefix · 2 basename contains · 3 path contains · 4 fuzzy subsequence. */
  tier: number;
}

function isSubsequence(needle: string, haystack: string): boolean {
  let i = 0;
  for (const ch of haystack) {
    if (ch === needle[i]) i += 1;
    if (i === needle.length) return true;
  }
  return i === needle.length;
}

/** Pinned tier for one path against a normalized (trimmed, lowered) query. */
export function pathTier(path: string, query: string): number {
  const q = query.trim().toLowerCase();
  if (q === '') return 0;
  const name = baseName(path).toLowerCase();
  const full = path.toLowerCase();
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  if (name.includes(q)) return 2;
  if (full.includes(q)) return 3;
  if (isSubsequence(q, name)) return 4;
  return -1;
}

/**
 * Rank bridge paths for `query`. Empty query preserves bridge order
 * (tier 0, stable). `cap` slices after ranking when the caller pins
 * one (the bridge cap is the default authority — pass none to keep
 * the full payload).
 */
export function rankPaths(
  paths: readonly string[],
  query: string,
  cap?: number,
): RankedPath[] {
  if (query.trim() === '') {
    const all = paths.map((path) => ({ path, label: baseName(path), tier: 0 }));
    return cap !== undefined ? all.slice(0, Math.max(0, cap)) : all;
  }
  const ranked: Array<RankedPath & { index: number }> = [];
  paths.forEach((path, index) => {
    const tier = pathTier(path, query);
    if (tier >= 0) ranked.push({ path, label: baseName(path), tier, index });
  });
  ranked.sort((a, b) =>
    a.tier - b.tier ||
    a.path.length - b.path.length ||
    (a.path < b.path ? -1 : a.path > b.path ? 1 : 0) ||
    a.index - b.index,
  );
  const out = ranked.map(({ path, label, tier }) => ({ path, label, tier }));
  return cap !== undefined ? out.slice(0, Math.max(0, cap)) : out;
}

export interface ParsedQuickOpenQuery {
  /** Query text forwarded to the bridge (trailing slash stripped). */
  text: string;
  /** True when the query ends with `/`: the picker is drilling a folder. */
  folderDrill: boolean;
  /** Directory prefix the drill stays under ('' = project root). */
  dirPrefix: string;
}

/** `/` drills deeper; a trailing slash names the folder being drilled. */
export function parseQuickOpenQuery(query: string): ParsedQuickOpenQuery {
  const trimmed = query.trim();
  if (!trimmed.endsWith('/')) return { text: trimmed, folderDrill: false, dirPrefix: '' };
  const dirPrefix = trimmed.slice(0, -1);
  const slash = dirPrefix.lastIndexOf('/');
  return {
    text: dirPrefix.slice(slash + 1),
    folderDrill: true,
    dirPrefix: slash >= 0 ? dirPrefix.slice(0, slash + 1) : '',
  };
}

export interface PathSearchResult {
  items: RankedPath[];
  limited: boolean;
  omittedCount: number;
  limitReasons: readonly string[];
  exclusionNote: string;
}

export type PathSearchProvider = (query: string) => Promise<PathSearchResult>;

/**
 * F-11 provider over the bridge: the conversation `@` picker owns
 * the UI; this owns the search. A folder drill (`src/`) forwards the
 * last segment and keeps only results under the drilled prefix —
 * never a second walk, never rows the host fenced out.
 */
export function createPathSearchProvider(deps: {
  root: string;
  findPaths: BridgeFindPaths;
  include?: string[];
}): PathSearchProvider {
  return async (query: string): Promise<PathSearchResult> => {
    const parsed = parseQuickOpenQuery(query);
    const payload = await deps.findPaths({
      root: deps.root,
      query: parsed.text,
      ...(deps.include !== undefined ? { include: deps.include } : {}),
    });
    const under = parsed.folderDrill && parsed.dirPrefix !== ''
      ? payload.paths.filter((p) => p.startsWith(parsed.dirPrefix))
      : payload.paths;
    return {
      items: rankPaths(under, parsed.text),
      limited: payload.limited,
      omittedCount: payload.omittedCount,
      limitReasons: payload.limitReasons,
      exclusionNote: PATH_EXCLUSION_NOTE,
    };
  };
}
