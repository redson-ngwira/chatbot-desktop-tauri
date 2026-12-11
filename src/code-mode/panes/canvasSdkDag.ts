// DAG layout math for canvases (pure; rendering is the caller's job).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyProps = Record<string, any>;

// ---- DAG layout (pure math; rendering is the caller's job) ----


export interface DagNode { id: string }
export function computeDAGLayout(options: AnyProps = {}) {
  const nodes: DagNode[] = options.nodes ?? [];
  const edges: { from: string; to: string }[] = options.edges ?? [];
  const nodeWidth = options.nodeWidth ?? 160, nodeHeight = options.nodeHeight ?? 40;
  const rankGap = options.rankGap ?? 64, nodeGap = options.nodeGap ?? 48, padding = options.padding ?? 24;
  const vertical = options.direction !== 'horizontal';
  const ids = new Set(nodes.map((n) => n.id));
  const rank = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  const backEdges = new Set<string>();
  // Longest-path ranking with DFS cycle guard (bounded passes).
  for (let pass = 0; pass < nodes.length + 1; pass++) {
    let changed = false;
    for (const e of edges) {
      if (!ids.has(e.from) || !ids.has(e.to)) continue;
      const want = (rank.get(e.from) ?? 0) + 1;
      if (want > (rank.get(e.to) ?? 0)) {
        if (pass >= nodes.length) { backEdges.add(`${e.from}->${e.to}`); continue; }
        rank.set(e.to, want); changed = true;
      }
    }
    if (!changed) break;
  }
  const byRank = new Map<number, string[]>();
  for (const n of nodes) {
    const r = rank.get(n.id) ?? 0;
    byRank.set(r, [...(byRank.get(r) ?? []), n.id]);
  }
  const ranks = [...byRank.entries()].sort((a, b) => a[0] - b[0]);
  const positioned = new Map<string, { x: number; y: number; rank: number; order: number }>();
  const rankBoxes: { rank: number; x: number; y: number; width: number; height: number }[] = [];
  ranks.forEach(([r, members], ri) => {
    members.forEach((id, oi) => {
      const along = ri * (nodeWidth + rankGap) + padding;
      const across = oi * (nodeHeight + nodeGap) + padding;
      positioned.set(id, vertical
        ? { x: across, y: along, rank: r, order: oi }
        : { x: along, y: across, rank: r, order: oi });
    });
    const acrossSpan = members.length ? members.length * (nodeHeight + nodeGap) - nodeGap : 0;
    const alongSpan = nodeWidth;
    rankBoxes.push(vertical
      ? { rank: r, x: padding, y: padding + ri * (nodeWidth + rankGap), width: acrossSpan, height: alongSpan }
      : { rank: r, x: padding + ri * (nodeWidth + rankGap), y: padding, width: alongSpan, height: acrossSpan });
  });
  const anchor = (id: string, outgoing: boolean) => {
    const p = positioned.get(id) ?? { x: padding, y: padding, rank: 0, order: 0 };
    return vertical
      ? { x: p.x + nodeHeight / 2, y: outgoing ? p.y + nodeWidth : p.y }
      : { x: outgoing ? p.x + nodeHeight : p.x, y: p.y + nodeWidth / 2 };
  };
  const layoutEdges = edges.filter((e) => ids.has(e.from) && ids.has(e.to)).map((e) => {
    const s = anchor(e.from, true), t = anchor(e.to, false);
    return { from: e.from, to: e.to, sourceX: s.x, sourceY: s.y, targetX: t.x, targetY: t.y, isBackEdge: backEdges.has(`${e.from}->${e.to}`) };
  });
  const maxRankSpan = Math.max(1, ...ranks.map(([, m]) => m.length)) * (nodeHeight + nodeGap);
  return {
    nodes: nodes.map((n) => ({ id: n.id, ...(positioned.get(n.id) ?? { x: padding, y: padding, rank: 0, order: 0 }) })),
    edges: layoutEdges, ranks: rankBoxes,
    width: (vertical ? maxRankSpan : (ranks.length * (nodeWidth + rankGap) + padding * 2)) ,
    height: (vertical ? (ranks.length * (nodeWidth + rankGap) + padding * 2) : maxRankSpan),
  };
}
