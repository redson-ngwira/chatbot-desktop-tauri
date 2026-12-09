/**
 * Dummy fixtures + pure chart math for the Canvas demo pane.
 *
 * Mirrors the Cursor "Dummy Data Demo" canvas in the user screenshots
 * (docs/ui-references/cursor-user/): a fabricated storefront snapshot.
 * Demo-only: CanvasPane's default view lists real discovered canvases;
 * this data backs only the explicitly opened Dummy Data Demo preview.
 * Pure data only — no fetching, no Date, so it is node-testable.
 */

export type KpiTone = 'green' | 'dark' | 'orange';

export interface Kpi {
  id: string;
  label: string;
  value: string;
  tone: KpiTone;
}

export const KPIS: readonly Kpi[] = [
  { id: 'gross-revenue', label: 'Gross revenue', value: '$48.2k', tone: 'green' },
  { id: 'orders', label: 'Orders', value: '1,284', tone: 'dark' },
  { id: 'refund-rate', label: 'Refund rate', value: '2.4%', tone: 'orange' },
  { id: 'uptime', label: 'Uptime', value: '99.94%', tone: 'green' },
];

export const REVENUE_DAYS: readonly string[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Daily revenue by channel ($) for the current Mon–Sun week. */
export const REVENUE_SUBSCRIPTIONS: readonly number[] = [4200, 4400, 4050, 4800, 5100, 3900, 3550];
export const REVENUE_ONE_TIME: readonly number[] = [1750, 2050, 1900, 2300, 2700, 3100, 2800];
export const REVENUE_MAX = 6000;

export type RegionTone = 'green' | 'blue' | 'purple' | 'orange';

export interface TrafficRegion {
  label: string;
  pct: number;
  tone: RegionTone;
}

export const TRAFFIC_REGIONS: readonly TrafficRegion[] = [
  { label: 'North America', pct: 42, tone: 'green' },
  { label: 'Europe', pct: 31, tone: 'blue' },
  { label: 'Asia Pacific', pct: 19, tone: 'purple' },
  { label: 'Other', pct: 8, tone: 'orange' },
];

export interface LatencyGroup {
  label: string;
  p50: number;
  p95: number;
}

/** Synthetic p50/p95 samples (ms) across six windows of a 24-hour span. */
export const LATENCY_GROUPS: readonly LatencyGroup[] = [
  { label: '00:00', p50: 45, p95: 110 },
  { label: '04:00', p50: 40, p95: 98 },
  { label: '08:00', p50: 58, p95: 148 },
  { label: '12:00', p50: 72, p95: 188 },
  { label: '16:00', p50: 65, p95: 168 },
  { label: '20:00', p50: 48, p95: 132 },
];
export const LATENCY_SLO_MS = 150;
export const LATENCY_MAX_MS = 200;

export interface Point {
  x: number;
  y: number;
}

const round2 = (n: number): number => {
  const v = Math.round(n * 100) / 100;
  return v === 0 ? 0 : v; // normalise -0 (from negated zero offsets)
};

/**
 * Scale a series into a width×height plot box (y grows downward, baseline
 * at `height`). Values are clamped to [0, maxValue]; a single point is
 * centred horizontally.
 */
export function linePoints(
  series: readonly number[],
  width: number,
  height: number,
  maxValue: number,
): Point[] {
  if (series.length === 0 || width <= 0 || height <= 0) return [];
  const denom = maxValue > 0 ? maxValue : 1;
  return series.map((value, i) => {
    const x = series.length === 1 ? width / 2 : (i * width) / (series.length - 1);
    const frac = Math.min(Math.max(value, 0), denom) / denom;
    return { x: round2(x), y: round2(height - frac * height) };
  });
}

/** SVG path for a polyline through `points` (e.g. "M0,10 L20,30 …"). */
export function linePath(points: readonly Point[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
}

/** Closed area path under the polyline down to `baselineY`. */
export function areaPath(points: readonly Point[], baselineY: number): string {
  if (points.length === 0) return '';
  const first = points[0];
  const last = points[points.length - 1];
  return `${linePath(points)} L${last.x},${baselineY} L${first.x},${baselineY} Z`;
}

export interface DonutSegment {
  label: string;
  pct: number;
  /** Full circumference for the ring radius. */
  circumference: number;
  /** Arc length covered by this segment. */
  dash: number;
  /** stroke-dashoffset that starts this segment after the previous ones. */
  offset: number;
}

/**
 * stroke-dasharray/offset math for a donut ring. Segments are laid end to
 * end in input order starting at angle zero (rotate the SVG -90deg to
 * start at the top). Percentages are normalised by their sum.
 */
export function donutSegments(
  regions: readonly { label: string; pct: number }[],
  radius: number,
): DonutSegment[] {
  const circumference = round2(2 * Math.PI * radius);
  const total = regions.reduce((sum, r) => sum + Math.max(r.pct, 0), 0);
  if (radius <= 0 || total <= 0) return [];
  let cursor = 0;
  return regions.map((r) => {
    const dash = round2((Math.max(r.pct, 0) / total) * circumference);
    const segment: DonutSegment = {
      label: r.label, pct: r.pct, circumference, dash, offset: round2(-cursor),
    };
    cursor += dash;
    return segment;
  });
}

/** One table row for the canvas kit Table (canvasUi.tsx). */
export type CanvasRow = Record<string, string | number | boolean | null | undefined>;

/** Case-insensitive substring filter over every cell of `rows`. */
export function filterRows(rows: readonly CanvasRow[], query: string): CanvasRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...rows];
  return rows.filter((row) =>
    Object.values(row).some((v) => String(v ?? '').toLowerCase().includes(q)));
}

/**
 * Stable sort by one column: numbers compare numerically, everything
 * else as strings; null/undefined sort as empty. Input is not mutated.
 */
export function sortRows(
  rows: readonly CanvasRow[],
  key: string,
  dir: 'asc' | 'desc' = 'asc',
): CanvasRow[] {
  const sign = dir === 'desc' ? -1 : 1;
  const cmp = (a: CanvasRow[string], b: CanvasRow[string]): number => {
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    const sa = String(a ?? '');
    const sb = String(b ?? '');
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  };
  return [...rows].sort((x, y) => sign * cmp(x[key], y[key]));
}

/** `count + 1` descending axis ticks from `maxValue` down to 0. */
export function chartTicks(maxValue: number, count = 4): number[] {
  if (!(maxValue > 0) || count <= 0) return [0];
  return Array.from({ length: count + 1 }, (_, i) => round2((maxValue * (count - i)) / count));
}

/**
 * Bar heights scaled so `maxValue` maps to `height` (same units). Values
 * clamp to [0, height]; a non-positive max yields all-zero heights.
 */
export function barHeights(
  values: readonly number[],
  maxValue: number,
  height: number,
): number[] {
  if (height <= 0) return values.map(() => 0);
  if (maxValue <= 0) return values.map(() => 0);
  return values.map((v) => round2((Math.min(Math.max(v, 0), maxValue) / maxValue) * height));
}
