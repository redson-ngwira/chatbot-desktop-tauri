// Pure hunk derivation (R-01, X-17): the SINGLE derivation from
// journalled `before`/`after` text to hunks. Files (CompareView) and
// artifacts (F12 diff-bundle) consume this model — they derive
// refs/kinds, never hunks. Git patches are a distinct derivation and
// are never substituted for these hunks. Stored text is never
// truncated here; rendering caps are UI-side only (undo depends on
// the full stored texts). Malformed input falls back to a
// whole-file/generic diff and never throws.

export type HunkLineKind = 'context' | 'add' | 'del';

/** One rendered line; the inapplicable line number is null (insertions/deletions). */
export interface HunkLine {
  kind: HunkLineKind;
  text: string;
  oldLineNo: number | null;
  newLineNo: number | null;
  /** Changed-span char range inside `text` (intraline emphasis, R-01). */
  emphasis?: { start: number; end: number };
}

export interface Hunk {
  index: number;
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  lines: HunkLine[];
}

export interface HunkDerivation {
  hunks: Hunk[];
  /** Either side carries a NUL byte — never render a fake text diff (R-14). */
  binary: boolean;
  /** Net texts are identical (after line-ending normalisation). */
  empty: boolean;
  /** Input was not string|null; a whole-file fallback was used. */
  malformed: boolean;
  /** Whole-file fallback replaced line derivation (malformed or huge). */
  fallback: 'whole-file' | null;
  /** Emphasis was requested but dropped first under budget (R-01). */
  emphasisDropped: boolean;
  addedLines: number;
  deletedLines: number;
  totalLines: number;
}

export interface DeriveHunksOptions {
  contextLines?: number;
  emphasis?: boolean;
  /** Paired changed lines above which emphasis is dropped first. */
  maxEmphasisPairs?: number;
  /** LCS cell budget; above it the whole-file fallback applies. */
  maxDiffCells?: number;
}

export const DEFAULT_CONTEXT_LINES = 3;
/** B1 acceptance bound: rendering/emphasis degrade past 500 lines. */
export const HUNK_RENDER_LINE_CAP = 500;
export const DEFAULT_MAX_EMPHASIS_PAIRS = 200;
export const DEFAULT_MAX_DIFF_CELLS = 1_000_000;

type Op =
  | { type: 'eq'; oldIndex: number; newIndex: number }
  | { type: 'del'; oldIndex: number }
  | { type: 'add'; newIndex: number };

function safeSide(value: unknown): { text: string | null; malformed: boolean } {
  if (value === null || value === undefined) return { text: null, malformed: value === undefined };
  if (typeof value === 'string') return { text: value, malformed: false };
  return { text: String(value), malformed: true };
}

/** Split on LF; a trailing CR (CRLF files) is display-normalised away. */
export function splitLines(text: string): string[] {
  if (text === '') return [];
  const parts = text.split('\n');
  // A final newline terminates the last line; it does not add an empty one.
  if (parts[parts.length - 1] === '') parts.pop();
  return parts.map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));
}

function wholeFileHunks(oldLines: string[], newLines: string[]): Hunk[] {
  if (oldLines.length === 0 && newLines.length === 0) return [];
  const lines: HunkLine[] = [
    ...oldLines.map((text, i) => ({ kind: 'del' as const, text, oldLineNo: i + 1, newLineNo: null })),
    ...newLines.map((text, i) => ({ kind: 'add' as const, text, oldLineNo: null, newLineNo: i + 1 })),
  ];
  return [{ index: 0, oldStart: 1, oldCount: oldLines.length, newStart: 1, newCount: newLines.length, lines }];
}

function emphasisSpan(a: string, b: string): { start: number; end: number } {
  const min = Math.min(a.length, b.length);
  let start = 0;
  while (start < min && a[start] === b[start]) start += 1;
  let aEnd = a.length;
  let bEnd = b.length;
  while (aEnd > start && bEnd > start && a[aEnd - 1] === b[bEnd - 1]) {
    aEnd -= 1;
    bEnd -= 1;
  }
  return { start, end: Math.max(start + 1, aEnd) };
}

function applyEmphasis(hunks: Hunk[], oldLines: string[], newLines: string[]): number {
  let pairs = 0;
  for (const hunk of hunks) {
    let i = 0;
    while (i < hunk.lines.length) {
      if (hunk.lines[i]?.kind !== 'del') { i += 1; continue; }
      const dels: HunkLine[] = [];
      while (hunk.lines[i]?.kind === 'del') { dels.push(hunk.lines[i] as HunkLine); i += 1; }
      const adds: HunkLine[] = [];
      while (hunk.lines[i]?.kind === 'add') { adds.push(hunk.lines[i] as HunkLine); i += 1; }
      const paired = Math.min(dels.length, adds.length);
      for (let p = 0; p < paired; p += 1) {
        const del = dels[p] as HunkLine;
        const add = adds[p] as HunkLine;
        const oldText = del.oldLineNo === null ? '' : (oldLines[del.oldLineNo - 1] ?? '');
        const newText = add.newLineNo === null ? '' : (newLines[add.newLineNo - 1] ?? '');
        del.emphasis = emphasisSpan(oldText, newText);
        add.emphasis = emphasisSpan(newText, oldText);
        pairs += 1;
      }
    }
  }
  return pairs;
}

/**
 * Derive capped-context hunks from journalled before/after texts.
 * `null` is a create (before) or delete (after) side. Never throws.
 */
export function deriveHunks(
  before: string | null,
  after: string | null,
  options: DeriveHunksOptions = {},
): HunkDerivation {
  const context = Math.max(0, options.contextLines ?? DEFAULT_CONTEXT_LINES);
  const wantEmphasis = options.emphasis !== false;
  const maxPairs = options.maxEmphasisPairs ?? DEFAULT_MAX_EMPHASIS_PAIRS;
  const maxCells = options.maxDiffCells ?? DEFAULT_MAX_DIFF_CELLS;
  let malformed = false;
  try {
    const b = safeSide(before);
    const a = safeSide(after);
    malformed = b.malformed || a.malformed;
    if (b.text !== null && b.text.includes('\0') || a.text !== null && a.text.includes('\0')) {
      return { hunks: [], binary: true, empty: false, malformed, fallback: null, emphasisDropped: false, addedLines: 0, deletedLines: 0, totalLines: 0 };
    }
    const oldLines = b.text === null ? [] : splitLines(b.text);
    const newLines = a.text === null ? [] : splitLines(a.text);
    const same = oldLines.length === newLines.length
      && oldLines.every((line, i) => line === newLines[i]);
    if (same) {
      return { hunks: [], binary: false, empty: true, malformed, fallback: null, emphasisDropped: false, addedLines: 0, deletedLines: 0, totalLines: oldLines.length };
    }
    const cells = (oldLines.length + 1) * (newLines.length + 1);
    if (malformed || cells > maxCells) {
      const hunks = wholeFileHunks(oldLines, newLines);
      return {
        hunks, binary: false, empty: false, malformed, fallback: 'whole-file',
        emphasisDropped: false,
        addedLines: newLines.length, deletedLines: oldLines.length,
        totalLines: oldLines.length + newLines.length,
      };
    }
    // LCS table (bounded by maxCells above) → op stream.
    const n = oldLines.length;
    const m = newLines.length;
    const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        dp[i]![j] = oldLines[i] === newLines[j]
          ? (dp[i + 1]![j + 1] ?? 0) + 1
          : Math.max(dp[i + 1]![j] ?? 0, dp[i]![j + 1] ?? 0);
      }
    }
    const ops: Op[] = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (oldLines[i] === newLines[j]) { ops.push({ type: 'eq', oldIndex: i, newIndex: j }); i += 1; j += 1; } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) { ops.push({ type: 'del', oldIndex: i }); i += 1; } else { ops.push({ type: 'add', newIndex: j }); j += 1; }
    }
    while (i < n) { ops.push({ type: 'del', oldIndex: i }); i += 1; }
    while (j < m) { ops.push({ type: 'add', newIndex: j }); j += 1; }

    // Group ops with `context` equal lines around each change cluster.
    const hunks: Hunk[] = [];
    let added = 0;
    let deleted = 0;
    const changeIdx = ops.map((op, idx) => (op.type === 'eq' ? -1 : idx)).filter((v) => v >= 0);
    if (changeIdx.length > 0) {
      const ranges: Array<[number, number]> = [];
      let start = Math.max(0, (changeIdx[0] as number) - context);
      let prev = changeIdx[0] as number;
      for (const idx of changeIdx.slice(1)) {
        if (idx - prev - 1 > context * 2) {
          ranges.push([start, prev + context + 1]);
          start = Math.max(0, idx - context);
        }
        prev = idx;
      }
      ranges.push([start, Math.min(ops.length, prev + context + 1)]);
      ranges.forEach(([lo, hi], hunkIndex) => {
        const lines: HunkLine[] = [];
        let oldStart = 0;
        let newStart = 0;
        let oldCount = 0;
        let newCount = 0;
        for (let k = lo; k < hi; k += 1) {
          const op = ops[k] as Op;
          if (op.type === 'eq') {
            if (lines.length === 0) { oldStart = op.oldIndex + 1; newStart = op.newIndex + 1; }
            lines.push({
              kind: 'context', text: oldLines[op.oldIndex] ?? '',
              oldLineNo: op.oldIndex + 1, newLineNo: op.newIndex + 1,
            });
            oldCount += 1; newCount += 1;
          } else if (op.type === 'del') {
            if (lines.length === 0) { oldStart = op.oldIndex + 1; newStart = (ops[k - 1]?.type === 'eq' ? (ops[k - 1] as { newIndex: number }).newIndex + 2 : 1); }
            lines.push({ kind: 'del', text: oldLines[op.oldIndex] ?? '', oldLineNo: op.oldIndex + 1, newLineNo: null });
            oldCount += 1; deleted += 1;
          } else {
            if (lines.length === 0) { oldStart = (ops[k - 1]?.type === 'eq' ? (ops[k - 1] as { oldIndex: number }).oldIndex + 2 : 1); newStart = op.newIndex + 1; }
            lines.push({ kind: 'add', text: newLines[op.newIndex] ?? '', oldLineNo: null, newLineNo: op.newIndex + 1 });
            newCount += 1; added += 1;
          }
        }
        hunks.push({ index: hunkIndex, oldStart, oldCount, newStart, newCount, lines });
      });
    }
    let emphasisDropped = false;
    if (wantEmphasis && added > 0 && deleted > 0) {
      const pairs = applyEmphasis(hunks, oldLines, newLines);
      if (pairs > maxPairs || ops.length > HUNK_RENDER_LINE_CAP * 4) {
        for (const hunk of hunks) for (const line of hunk.lines) line.emphasis = undefined;
        emphasisDropped = true;
      }
    }
    return {
      hunks, binary: false, empty: hunks.length === 0, malformed, fallback: null,
      emphasisDropped, addedLines: added, deletedLines: deleted,
      totalLines: oldLines.length + newLines.length,
    };
  } catch {
    // Never throw on malformed derivation inputs (R-01): generic fallback.
    return { hunks: [], binary: false, empty: false, malformed: true, fallback: 'whole-file', emphasisDropped: false, addedLines: 0, deletedLines: 0, totalLines: 0 };
  }
}

export interface CappedHunks {
  hunks: Hunk[];
  renderedLines: number;
  droppedLines: number;
  droppedHunks: number;
  capped: boolean;
}

/** UI-side render cap only; the derivation (and stored text) stays whole. */
export function capHunksForRender(hunks: readonly Hunk[], maxLines = HUNK_RENDER_LINE_CAP): CappedHunks {
  const cap = Math.max(0, maxLines);
  const kept: Hunk[] = [];
  let rendered = 0;
  let droppedLines = 0;
  let droppedHunks = 0;
  for (const hunk of hunks) {
    if (rendered >= cap) {
      droppedLines += hunk.lines.length;
      droppedHunks += 1;
      continue;
    }
    const room = cap - rendered;
    if (hunk.lines.length <= room) {
      kept.push(hunk);
      rendered += hunk.lines.length;
    } else {
      kept.push({ ...hunk, lines: hunk.lines.slice(0, room) });
      droppedLines += hunk.lines.length - room;
      rendered += room;
    }
  }
  return { hunks: kept, renderedLines: rendered, droppedLines, droppedHunks, capped: droppedLines > 0 };
}

/** One-line summary for seam consumers (e.g. CompareView `diffSummary`). */
export function summarizeHunks(derivation: HunkDerivation): string {
  if (derivation.binary) return 'binary — no text diff';
  if (derivation.empty) return 'no line changes';
  const hunkCount = derivation.hunks.length;
  const base = `+${derivation.addedLines} −${derivation.deletedLines} in ${hunkCount} hunk${hunkCount === 1 ? '' : 's'}`;
  return derivation.fallback === 'whole-file' ? `${base} (whole-file fallback)` : base;
}
