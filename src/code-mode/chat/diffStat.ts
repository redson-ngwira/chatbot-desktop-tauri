// Diff-stat parsing for ToolRow. The stat string arrives pre-rendered
// in the shared data contract (e.g. "+88", "+12 -3"); we only split it
// into add/del spans for coloring and pass the numbers through,
// never recomputing them from the diff body.

export interface ParsedStat {
  add: string | null;
  del: string | null;
  /** Original string, verbatim, for pass-through assertions/a11y. */
  raw: string;
}

export interface StatTotals {
  add: number;
  del: number;
  /**
   * False when any file stat is absent or carries no +N/−N numbers:
   * the sums then cover only the parseable files, so callers must not
   * present them as turn totals (degrade honestly, show nothing).
   */
  complete: boolean;
}

/**
 * Sum per-file `stat` strings ("+88", "+6 -5") into turn totals for
 * the Files Changed card. Returns null when no file stat parses at
 * all (nothing quantitative to show).
 */
export function sumFileStats(
  files: readonly { stat?: string | null }[],
): StatTotals | null {
  let add = 0;
  let del = 0;
  let seen = false;
  let complete = true;
  for (const file of files) {
    const parsed = parseStat(file.stat);
    if (!parsed || (parsed.add === null && parsed.del === null)) {
      complete = false;
      continue;
    }
    seen = true;
    if (parsed.add !== null) add += Number.parseInt(parsed.add.slice(1), 10);
    if (parsed.del !== null) del += Number.parseInt(parsed.del.slice(1), 10);
  }
  return seen ? { add, del, complete } : null;
}

export function parseStat(stat: string | undefined | null): ParsedStat | null {
  if (!stat) return null;
  const raw = stat.trim();
  if (!raw) return null;
  const addMatch = raw.match(/\+\d+/);
  const delMatch = raw.match(/-\d+/);
  return {
    add: addMatch ? addMatch[0] : null,
    del: delMatch ? delMatch[0] : null,
    raw: stat,
  };
}

/** Count only complete previews. An absent preview has no known totals. */
export function countDiffStat(lines: readonly { kind: 'add' | 'del' | 'ctx' }[] | undefined): string | undefined {
  if (!lines?.length) return;
  let added = 0;
  let removed = 0;
  for (const line of lines) {
    if (line.kind === 'add') added += 1;
    else if (line.kind === 'del') removed += 1;
  }
  return [added ? `+${added}` : '', removed ? `-${removed}` : ''].filter(Boolean).join(' ') || undefined;
}
