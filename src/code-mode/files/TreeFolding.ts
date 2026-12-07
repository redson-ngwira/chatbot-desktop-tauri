// Pure tree-orientation model (F-23 + F-24 marks; F-04 reveal math).
// No React/DOM/storage: given the lazily loaded children map, derive
// visible rows with single-child directory chains folded into one
// row, the expanded set needed to reveal a target, and the sticky
// ancestors of the first visible row. The component owns loading
// and focus; this owns the shape.

export interface TreeEntryLike {
  path: string;
  kind: 'file' | 'directory';
  sizeBytes?: number;
}

export function baseName(path: string): string {
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return slash >= 0 ? path.slice(slash + 1) : path;
}

export function parentPath(path: string): string {
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return slash >= 0 ? path.slice(0, slash) : '';
}

/** Ancestor directory paths of `path`, root-first, excluding `path`. */
export function ancestorPaths(path: string): string[] {
  const out: string[] = [];
  let current = parentPath(path);
  while (current !== '') {
    out.unshift(current);
    current = parentPath(current);
  }
  return out;
}

function isAncestorOf(candidate: string, path: string): boolean {
  return path.startsWith(`${candidate}/`);
}

/** Expanded set (new Set) that makes `targetPath` visible. */
export function expandedForReveal(
  expanded: ReadonlySet<string>,
  targetPath: string,
): Set<string> {
  const next = new Set(expanded);
  for (const ancestor of ancestorPaths(targetPath)) next.add(ancestor);
  return next;
}

export interface TreeRow {
  /** Row identity: first segment path for a folded chain, else the entry path. */
  path: string;
  kind: 'file' | 'directory';
  depth: number;
  expanded: boolean;
  /** True for a folded single-child chain row (F-23a). */
  folded: boolean;
  /** Chain segment paths (first..deepest) for folded rows; [path] otherwise. */
  segments: readonly string[];
  /** Deepest directory the row controls (expansion target). */
  entryPath: string;
  label: string;
  sizeBytes?: number;
}

export type ChildrenMap = Readonly<Record<string, readonly TreeEntryLike[]>>;

/**
 * Detect a single-child directory chain starting at `startPath`
 * over the loaded children map: while a directory has exactly one
 * child and it is a directory, the chain continues. Returns the
 * segment paths [start, ..., deepest] when the chain has ≥2
 * segments, else null. Unloaded levels stop the chain honestly —
 * the component probes loads before calling.
 */
export function detectFoldChain(
  children: ChildrenMap,
  startPath: string,
): string[] | null {
  const segments = [startPath];
  let current = startPath;
  for (;;) {
    const kids = children[current];
    if (kids === undefined || kids.length !== 1) break;
    const only = kids[0];
    if (only === undefined || only.kind !== 'directory') break;
    segments.push(only.path);
    current = only.path;
  }
  return segments.length > 1 ? segments : null;
}

/**
 * Flatten the loaded map into visible rows. `folds` maps a chain's
 * first segment path to its segment paths; a folded row renders
 * once at the chain's depth, and expanding it reveals the deepest
 * directory's children at depth+1 (intermediate segments never
 * render as rows while folded).
 */
export function flattenTree(
  children: ChildrenMap,
  expanded: ReadonlySet<string>,
  folds: ReadonlyMap<string, readonly string[]> = new Map(),
): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (dirPath: string, depth: number): void => {
    const entries = children[dirPath];
    if (entries === undefined) return;
    for (const entry of entries) {
      if (entry.kind === 'directory') {
        const chain = folds.get(entry.path);
        if (chain !== undefined && chain.length > 1) {
          const deepest = chain[chain.length - 1] as string;
          const isOpen = expanded.has(deepest);
          rows.push({
            path: entry.path, kind: 'directory', depth, expanded: isOpen,
            folded: true, segments: chain, entryPath: deepest,
            label: chain.map((s) => baseName(s)).join('/'),
          });
          if (isOpen) walk(deepest, depth + 1);
          continue;
        }
        const isOpen = expanded.has(entry.path);
        rows.push({
          path: entry.path, kind: 'directory', depth, expanded: isOpen,
          folded: false, segments: [entry.path], entryPath: entry.path,
          label: baseName(entry.path),
        });
        if (isOpen) walk(entry.path, depth + 1);
      } else {
        rows.push({
          path: entry.path, kind: 'file', depth, expanded: false,
          folded: false, segments: [entry.path], entryPath: entry.path,
          label: baseName(entry.path),
          ...(entry.sizeBytes !== undefined ? { sizeBytes: entry.sizeBytes } : {}),
        });
      }
    }
  };
  walk('', 0);
  return rows;
}

/**
 * Sticky ancestors (F-23b): rows that are ancestors of the first
 * visible row, in row order, excluding the row itself. A folded
 * chain row counts as an ancestor when any segment is an ancestor
 * of (or equal to the parent chain of) the target.
 */
export function stickyAncestors(
  rows: readonly TreeRow[],
  firstVisibleIndex: number,
): TreeRow[] {
  if (firstVisibleIndex < 0 || firstVisibleIndex >= rows.length) return [];
  const target = rows[firstVisibleIndex];
  if (target === undefined) return [];
  const out: TreeRow[] = [];
  rows.forEach((row, index) => {
    if (index >= firstVisibleIndex) return;
    const represents = row.folded ? row.segments : [row.path];
    if (represents.some((segment) => isAncestorOf(segment, target.path))) {
      out.push(row);
    }
  });
  return out;
}

/**
 * Index of the visible row containing `path`, or -1. Exact rows
 * win first (a file inside an expanded folded chain is its own
 * row); a folded row contains its segment paths; a directory row
 * contains descendants when no exact row is visible.
 */
export function revealRowIndex(rows: readonly TreeRow[], path: string): number {
  const exact = rows.findIndex((row) => row.path === path || row.segments.includes(path));
  if (exact >= 0) return exact;
  return rows.findIndex((row) =>
    row.kind === 'directory' && row.expanded && isAncestorOf(row.entryPath, path));
}

/** Directories first, then paths A→Z (host order, kept stable client-side). */
export function compareTreeEntries(a: TreeEntryLike, b: TreeEntryLike): number {
  const rank = (e: TreeEntryLike) => (e.kind === 'directory' ? 0 : 1);
  return rank(a) - rank(b) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

/** Row path that represents `path` (itself, a fold segment, or the fold's deepest). */
export function representativeOf(rows: readonly TreeRow[], path: string): string {
  const row = rows.find((r) => r.path === path || r.segments.includes(path) || r.entryPath === path);
  return row?.path ?? path;
}

export function formatBytes(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KiB`;
}

// --- F-24 marks: per-task UI state, max two, third replaces oldest ---

export const MAX_TREE_MARKS = 2;

/**
 * Toggle a mark. Marking a third file replaces the oldest mark and
 * reports it (the caller speaks the notice). Unmarking removes.
 * Pure + immutable; the host owns the per-task marks state.
 */
export function applyMark(
  marks: readonly string[],
  path: string,
): { marks: string[]; replaced: string | null } {
  if (marks.includes(path)) {
    return { marks: marks.filter((m) => m !== path), replaced: null };
  }
  if (marks.length >= MAX_TREE_MARKS) {
    const [oldest, ...rest] = marks;
    return { marks: [...rest, path], replaced: oldest ?? null };
  }
  return { marks: [...marks, path], replaced: null };
}
