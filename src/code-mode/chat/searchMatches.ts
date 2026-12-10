const SEARCH_TOOLS = new Set(['search_files', 'project_matches']);

/** Split the bounded tool reply into navigable coordinates and status text. */
export function searchToolRows(name: string | undefined, detail: string) {
  if (!name || !SEARCH_TOOLS.has(name)) return null;
  const rows = detail.split('\n').filter(Boolean).map((text) => {
    const hit = /^([^:\r\n]+):([1-9]\d*):([1-9]\d*): (.*)$/.exec(text);
    if (!hit) return { text };
    const line = Number(hit[2]);
    const column = Number(hit[3]);
    if (!Number.isSafeInteger(line) || !Number.isSafeInteger(column)) return { text };
    return { text, hit: { path: hit[1], line, column, excerpt: hit[4] } };
  });
  return rows.some((row) => row.hit) ? rows : null;
}
