// Context-usage formatting (C-37; pure). Acceptance rule verbatim:
// "provider-exact % drives the bar; heuristic breakdown is labelled
// estimate; no cost figure is shown without a backend cost field."
// This module therefore has no cost field at all: exact counts are
// locale-grouped and visually distinct from heuristic estimates,
// and per-message facts never appear here.

export const CONTEXT_SECTIONS = [
  'System', 'Tools', 'Rules', 'Skills', 'MCP', 'Subagents',
  'Summarized', 'Conversation',
] as const;
export type ContextSection = (typeof CONTEXT_SECTIONS)[number];

export interface ContextUsageInput {
  /** Provider-exact tokens used, when the backend states them. */
  exactTokensUsed?: number;
  /** Provider window the exact figure is a share of. */
  exactWindowTokens?: number;
  /** Heuristic per-section estimates (labelled estimate). */
  breakdown?: Partial<Record<ContextSection, number>>;
  /** Heuristic window for an estimated share when no exact % exists. */
  heuristicWindowTokens?: number;
}

export interface ContextUsageRow {
  section: ContextSection;
  tokens: number;
  formatted: string;
  basis: 'exact' | 'estimate';
}

export interface ContextUsageView {
  /** 0–100 share driving the bar/ring. */
  barPercent: number;
  percentLabel: string | null;
  percentBasis: 'exact' | 'estimate' | 'none';
  rows: ContextUsageRow[];
  totalTokens: number | null;
  totalFormatted: string | null;
  totalBasis: 'exact' | 'estimate' | 'none';
  note: string;
}

export function formatTokenCount(n: number, locale?: string): string {
  const value = Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
  return new Intl.NumberFormat(locale).format(value);
}

export function formatPercent(p: number): string {
  const clamped = Math.min(100, Math.max(0, p));
  const rounded = Math.round(clamped * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

function positive(n: number | undefined): number | undefined {
  return n !== undefined && Number.isFinite(n) && n > 0 ? n : undefined;
}

export function formatContextUsage(
  input: ContextUsageInput, locale?: string,
): ContextUsageView {
  const rows: ContextUsageRow[] = [];
  let heuristicTotal = 0;
  for (const section of CONTEXT_SECTIONS) {
    const tokens = input.breakdown?.[section];
    if (tokens === undefined || !Number.isFinite(tokens) || tokens < 0) continue;
    heuristicTotal += tokens;
    rows.push({
      section, tokens: Math.round(tokens),
      formatted: formatTokenCount(tokens, locale), basis: 'estimate',
    });
  }
  const exactUsed = positive(input.exactTokensUsed);
  const exactWindow = positive(input.exactWindowTokens);
  const heuristicWindow = positive(input.heuristicWindowTokens);

  let barPercent = 0;
  let percentLabel: string | null = null;
  let percentBasis: ContextUsageView['percentBasis'] = 'none';
  let note = 'Context usage is unavailable for this session yet.';
  if (exactUsed !== undefined && exactWindow !== undefined) {
    barPercent = (exactUsed / exactWindow) * 100;
    percentLabel = formatPercent(barPercent);
    percentBasis = 'exact';
    note = 'Percentage from provider-exact counts; breakdown below is an estimate.';
  } else if (heuristicTotal > 0 && heuristicWindow !== undefined) {
    barPercent = (heuristicTotal / heuristicWindow) * 100;
    percentLabel = formatPercent(barPercent);
    percentBasis = 'estimate';
    note = 'Estimated usage — the provider has not reported exact counts.';
  } else if (heuristicTotal > 0) {
    note = 'Breakdown is an estimate; no window size is available for a percentage.';
  } else if (exactUsed !== undefined) {
    note = 'Provider-exact count below; no window size is available for a percentage.';
  }

  const totalTokens = exactUsed !== undefined
    ? Math.round(exactUsed)
    : heuristicTotal > 0 ? heuristicTotal : null;
  return {
    barPercent: Math.min(100, Math.max(0, barPercent)),
    percentLabel, percentBasis, rows,
    totalTokens,
    totalFormatted: totalTokens !== null ? formatTokenCount(totalTokens, locale) : null,
    totalBasis: exactUsed !== undefined ? 'exact' : heuristicTotal > 0 ? 'estimate' : 'none',
    note,
  };
}

export interface DonutSegment {
  section: ContextSection;
  /** Share of the window (0–1) this section occupies. */
  fractionOfWindow: number;
  /** Share of the used total (0–1), for legend widths. */
  fractionOfUsed: number;
}

/** Segment fractions for the context ring (C-37 tray cross-highlight). */
export function donutSegments(
  rows: readonly ContextUsageRow[], windowTokens: number | undefined,
): DonutSegment[] {
  const total = rows.reduce((sum, r) => sum + r.tokens, 0);
  const win = positive(windowTokens);
  return rows.map((r) => ({
    section: r.section,
    fractionOfWindow: win !== undefined ? r.tokens / win : 0,
    fractionOfUsed: total > 0 ? r.tokens / total : 0,
  }));
}
