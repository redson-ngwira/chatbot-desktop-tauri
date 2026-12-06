/**
 * Line diff between two document strings, rendered as added / removed /
 * context rows with line numbers.
 *
 * Algorithm (pure TS, no dependencies): trim the common prefix and suffix,
 * then run an LCS dynamic program over the remaining middle lines and
 * backtrack it into add/remove/context ops (removals win ties, so a changed
 * block renders as one removed block followed by one added block).
 *
 * Limits (see `MAX_DIFF_CELLS`): the LCS table is capped. When the middle
 * section exceeds the cap the diff degrades to a full replacement (all
 * removed lines, then all added lines) and `LineDiff.capped` is set so the
 * view can say so — the result is still a faithful before/after listing,
 * just without minimal-edit pairing. Rendering is separately capped at
 * `MAX_RENDERED_LINES` rows and long unchanged runs collapse to a single
 * "N unchanged lines" row (expandable via "Show all").
 *
 * This is a *display* diff only: it is not a unified-diff/patch format,
 * does canonicalisation of neither whitespace nor line endings beyond
 * splitting on `\n`, and must not be fed back into git/staging logic
 * (git file patches are rendered verbatim by `PatchView` below).
 */

export type DiffLineKind = 'context' | 'add' | 'remove';

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
  /** 1-based line number in the `before` text; absent for added lines. */
  oldLineNo?: number;
  /** 1-based line number in the `after` text; absent for removed lines. */
  newLineNo?: number;
}

export interface LineDiff {
  lines: DiffLine[];
  /** True when the middle section exceeded `MAX_DIFF_CELLS` and fell back
   *  to a full-replacement listing instead of a minimal LCS diff. */
  capped: boolean;
  additions: number;
  deletions: number;
}

/** Maximum LCS table cells for the middle section (≈ 500×500 lines). */
export const MAX_DIFF_CELLS = 250_000;

/** Maximum rows rendered by `DiffView` / `PatchView` before truncation. */
export const MAX_RENDERED_LINES = 2_000;

/**
 * Split into lines without a phantom final line: `''` → `[]`,
 * `'a\n'` → `['a']`, `'\n'` → `['']`, `'a\n\n'` → `['a', '']`.
 * `\r\n` is not normalised — a trailing `\r` stays in the line text.
 */
export function splitLines(text: string): string[] {
  if (text === '') return [];
  const lines = text.split('\n');
  if (text.endsWith('\n')) lines.pop();
  return lines;
}

/** Compute the line diff between `before` and `after` (see module doc). */
export function diffLines(before: string, after: string): LineDiff {
  const oldLines = splitLines(before);
  const newLines = splitLines(after);

  // Common prefix / suffix — the expensive part only sees the middle.
  let start = 0;
  const shortest = Math.min(oldLines.length, newLines.length);
  while (start < shortest && oldLines[start] === newLines[start]) start++;
  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (
    oldEnd > start &&
    newEnd > start &&
    oldLines[oldEnd - 1] === newLines[newEnd - 1]
  ) {
    oldEnd--;
    newEnd--;
  }

  const lines: DiffLine[] = [];
  let additions = 0;
  let deletions = 0;
  const context = (oldIndex: number, newIndex: number) => {
    lines.push({
      kind: 'context',
      text: oldLines[oldIndex] as string,
      oldLineNo: oldIndex + 1,
      newLineNo: newIndex + 1,
    });
  };
  const remove = (index: number) => {
    lines.push({ kind: 'remove', text: oldLines[index] as string, oldLineNo: index + 1 });
    deletions++;
  };
  const add = (index: number) => {
    lines.push({ kind: 'add', text: newLines[index] as string, newLineNo: index + 1 });
    additions++;
  };

  for (let i = 0; i < start; i++) context(i, i);

  const oldCount = oldEnd - start;
  const newCount = newEnd - start;
  let capped = false;
  if (oldCount === 0 || newCount === 0 || oldCount * newCount > MAX_DIFF_CELLS) {
    capped = oldCount > 0 && newCount > 0;
    for (let i = start; i < oldEnd; i++) remove(i);
    for (let j = start; j < newEnd; j++) add(j);
  } else {
    // dp[i * width + j] = LCS length of oldMid[i:] and newMid[j:].
    const width = newCount + 1;
    const dp = new Uint32Array((oldCount + 1) * width);
    for (let i = oldCount - 1; i >= 0; i--) {
      const oldText = oldLines[start + i];
      for (let j = newCount - 1; j >= 0; j--) {
        dp[i * width + j] =
          oldText === newLines[start + j]
            ? dp[(i + 1) * width + j + 1] + 1
            : Math.max(dp[(i + 1) * width + j] ?? 0, dp[i * width + j + 1] ?? 0);
      }
    }
    let i = 0;
    let j = 0;
    while (i < oldCount && j < newCount) {
      if (oldLines[start + i] === newLines[start + j]) {
        context(start + i, start + j);
        i++;
        j++;
      } else if ((dp[(i + 1) * width + j] ?? 0) >= (dp[i * width + j + 1] ?? 0)) {
        remove(start + i);
        i++;
      } else {
        add(start + j);
        j++;
      }
    }
    while (i < oldCount) remove(start + i++);
    while (j < newCount) add(start + j++);
  }

  const suffixDelta = newLines.length - oldLines.length;
  for (let i = oldEnd; i < oldLines.length; i++) context(i, i + suffixDelta);

  return { lines, capped, additions, deletions };
}
