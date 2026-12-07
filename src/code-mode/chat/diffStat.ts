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
