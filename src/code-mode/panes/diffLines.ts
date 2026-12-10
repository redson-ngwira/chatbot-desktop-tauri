// Line splitting + LCS diff for live ChangeView contents (extracted
// from projectScope.ts for the size ratchet; pure, no bridge calls).
import type { HunkLine } from './paneModel.ts';

export function splitContentLines(text: string | null): string[] {
  if (text === null || text === '') return [];
  const raw = text.split('\n');
  if (raw[raw.length - 1] === '') raw.pop();
  return raw;
}

const MAX_DIFF_CELLS = 1_000_001;

/**
 * Line diff (LCS) between full before/after contents. Oversized pairs
 * fall back to every before line deleted + every after line added
 * (counts stay truthful; context is not invented by a smarter merge).
 */
export function diffContentLines(before: string[], after: string[]): HunkLine[] {
  const n = before.length;
  const m = after.length;
  if ((n + 1) * (m + 1) > MAX_DIFF_CELLS) {
    return [
      ...before.map((text, i): HunkLine => ({ kind: 'del', text, oldNo: i + 1 })),
      ...after.map((text, i): HunkLine => ({ kind: 'add', text, newNo: i + 1 })),
    ];
  }
  const dp = new Uint32Array((n + 1) * (m + 1));
  const at = (i: number, j: number): number => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[at(i, j)] = before[i] === after[j]
        ? dp[at(i + 1, j + 1)] + 1
        : Math.max(dp[at(i + 1, j)], dp[at(i, j + 1)]);
    }
  }
  const lines: HunkLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      lines.push({ kind: 'ctx', text: before[i] as string, oldNo: i + 1, newNo: j + 1 });
      i += 1; j += 1;
    } else if (dp[at(i + 1, j)] >= dp[at(i, j + 1)]) {
      lines.push({ kind: 'del', text: before[i] as string, oldNo: i + 1 });
      i += 1;
    } else {
      lines.push({ kind: 'add', text: after[j] as string, newNo: j + 1 });
      j += 1;
    }
  }
  while (i < n) { lines.push({ kind: 'del', text: before[i] as string, oldNo: i + 1 }); i += 1; }
  while (j < m) { lines.push({ kind: 'add', text: after[j] as string, newNo: j + 1 }); j += 1; }
  return lines;
}
