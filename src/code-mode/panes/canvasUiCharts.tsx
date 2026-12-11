// Canvas kit charts (W5, split from canvasUi.tsx): hand-rolled SVG
// line/bar/donut charts sized to container via viewBox. BarChart
// supports a dashed SLO threshold line. Echoes the demo screenshot
// (teal/green lines, orange bars, dashed red SLO).

import {
  areaPath, barHeights, chartTicks, donutSegments, linePath, linePoints,
} from './canvasData.ts';
import {
  ChartFrame, Legend, VB_H, VB_W, baseline, colorFor, fmt, plotH, plotW, PAD, FAINT, MUTED, TONES,
} from './canvasUiCore.tsx';

// ---- line chart ----

export interface LineSeries { label?: string; name?: string; values: readonly number[]; color?: string }
export interface LineChartProps {
  title?: string; source?: string; series: readonly LineChartSeries[]; labels?: readonly string[];
  maxValue?: number; formatValue?: (v: number) => string;
  /** Dashed target/SLO marker lines (Cursor `referenceLines`). */
  referenceLines?: readonly { value: number; label?: string }[];
}
export type LineChartSeries = LineSeries;

export function LineChart({ title, source, series, labels, maxValue, formatValue = fmt, referenceLines }: LineChartProps) {
  const max = maxValue ?? Math.max(1, ...series.flatMap((s) => [...s.values]), ...(referenceLines ?? []).map((r) => r.value));
  const ticks = chartTicks(max, 3);
  const tickY = (v: number) => baseline - (v / max) * plotH;
  const drawn = series.map((s, si) => ({
    ...s,
    color: colorFor(s.color, si),
    pts: linePoints(s.values, plotW, plotH, max).map((p) => ({ x: p.x + PAD.l, y: p.y + PAD.t })),
  }));
  const legend = series.some((s) => s.label || s.name)
    ? <Legend items={drawn.map((s) => ({ label: s.label ?? s.name ?? '', color: s.color }))} />
    : undefined;
  return (
    <ChartFrame title={title} source={source} legend={legend}>
      <svg viewBox={`0 0 ${VB_W} ${VB_H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img"
        aria-label={title ?? 'Line chart'} preserveAspectRatio="xMidYMid meet">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={VB_W - PAD.r} y1={tickY(v)} y2={tickY(v)} stroke="var(--cvp-border, #e6e6e3)" />
            <text x={PAD.l - 7} y={tickY(v) + 3.5} textAnchor="end" fontSize={11} fill={FAINT}>{formatValue(v)}</text>
          </g>
        ))}
        {drawn.map((s) => (
          <g key={s.label ?? s.name ?? s.color}>
            <path d={areaPath(s.pts, baseline)} fill={s.color} opacity={0.12} />
            <path d={linePath(s.pts)} fill="none" stroke={s.color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
            {s.pts.map((p) => <circle key={`${p.x}-${p.y}`} cx={p.x} cy={p.y} r={2.6} fill={s.color} />)}
          </g>
        ))}
        {(referenceLines ?? []).map((ref, ri) => {
          const y = tickY(Math.min(Math.max(ref.value, 0), max));
          return (
            <g key={`${ref.label ?? 'ref'}-${ri}`}>
              <line x1={PAD.l} x2={VB_W - PAD.r} y1={y} y2={y} stroke="#e5484d" strokeDasharray="5 4" />
              {ref.label ? <text x={VB_W - PAD.r - 2} y={y - 4} textAnchor="end" fontSize={10.5} fontWeight={600} fill="#e5484d">{ref.label}</text> : null}
            </g>
          );
        })}
        {labels?.map((d, i) => drawn[0] ? (
          <text key={d} x={drawn[0].pts[i]?.x} y={VB_H - 8} textAnchor="middle" fontSize={11} fill={FAINT}>{d}</text>) : null)}
      </svg>
    </ChartFrame>
  );
}

// ---- bar chart (optional dashed SLO/threshold line) ----

export interface BarSeries { label?: string; name?: string; values: readonly number[]; color?: string }
export interface BarChartProps {
  title?: string; source?: string; labels: readonly string[]; series: readonly BarSeries[];
  maxValue?: number; slo?: number; sloLabel?: string; formatValue?: (v: number) => string;
  /** Stack series cumulatively per category (Cursor `stacked`). */
  stacked?: boolean;
  /** 100%-stacked share mode (implies stacked; Cursor `normalized`). */
  normalized?: boolean;
}

export function BarChart({ title, source, labels, series: rawSeries, maxValue, slo, sloLabel = 'SLO', formatValue = fmt, stacked, normalized }: BarChartProps) {
  const series = normalized
    ? rawSeries.map((s) => ({
        ...s,
        values: labels.map((_, gi) => {
          const total = rawSeries.reduce((sum, x) => sum + Math.max(0, x.values[gi] ?? 0), 0);
          return total > 0 ? (Math.max(0, s.values[gi] ?? 0) / total) * 100 : 0;
        }),
      }))
    : rawSeries;
  const categoryMax = (vals: readonly BarSeries[]) => Math.max(1, ...vals.flatMap((s) => [...s.values]));
  const stackedMax = Math.max(1, ...labels.map((_, gi) => series.reduce((sum, s) => sum + Math.max(0, s.values[gi] ?? 0), 0)));
  const max = maxValue ?? Math.max(slo ?? 0, stacked || normalized ? stackedMax : categoryMax(series));
  const ticks = chartTicks(max, 3);
  const tickY = (v: number) => baseline - (v / max) * plotH;
  const slot = labels.length ? plotW / labels.length : plotW;
  const barW = Math.max(6, Math.min(26, (slot * 0.7) / Math.max(1, series.length)));
  const legend = series.some((s) => s.label || s.name)
    ? <Legend items={series.map((s, i) => ({ label: s.label ?? s.name ?? '', color: colorFor(s.color, i) }))} />
    : undefined;
  const sloY = slo != null && slo > 0 ? tickY(Math.min(slo, max)) : undefined;
  return (
    <ChartFrame title={title} source={source} legend={legend}>
      <svg viewBox={`0 0 ${VB_W} ${VB_H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img"
        aria-label={title ?? 'Bar chart'} preserveAspectRatio="xMidYMid meet">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={VB_W - PAD.r} y1={tickY(v)} y2={tickY(v)} stroke="var(--cvp-border, #e6e6e3)" />
            <text x={PAD.l - 7} y={tickY(v) + 3.5} textAnchor="end" fontSize={11} fill={FAINT}>{formatValue(v)}</text>
          </g>
        ))}
        {labels.map((lab, gi) => {
          const centre = PAD.l + slot * gi + slot / 2;
          let depth = 0;
          const startX = stacked || normalized
            ? centre - Math.max(6, Math.min(30, slot * 0.6)) / 2
            : centre - (barW * series.length) / 2;
          return (
            <g key={lab}>
              {series.map((s, si) => {
                const raw = Math.max(0, s.values[gi] ?? 0);
                const h = barHeights([raw], max, plotH)[0] ?? 0;
                const y = baseline - depth - h;
                if (stacked || normalized) depth += h;
                return <rect key={si} x={stacked || normalized ? startX : startX + si * barW} y={y}
                  width={Math.max(2, (stacked || normalized ? Math.max(6, Math.min(30, slot * 0.6)) : barW) - 3)} height={h}
                  rx={3} fill={colorFor(s.color, si)} />;
              })}
              <text x={centre} y={VB_H - 8} textAnchor="middle" fontSize={11} fill={FAINT}>{lab}</text>
            </g>
          );
        })}
        {sloY !== undefined ? (
          <g>
            <line x1={PAD.l} x2={VB_W - PAD.r} y1={sloY} y2={sloY} stroke="#e5484d" strokeDasharray="5 4" />
            <text x={VB_W - PAD.r - 2} y={sloY - 4} textAnchor="end" fontSize={10.5} fontWeight={600} fill="#e5484d">{sloLabel}</text>
          </g>
        ) : null}
      </svg>
    </ChartFrame>
  );
}

// ---- donut chart ----

export interface DonutSlice { label: string; value?: number; pct?: number; color?: string; tone?: string }
export interface DonutChartProps {
  title?: string; source?: string; data: readonly DonutSlice[]; centerValue?: string; centerLabel?: string;
}

export function DonutChart({ title, source, data, centerValue, centerLabel }: DonutChartProps) {
  const slices = data.map((d, i) => ({
    label: d.label,
    v: Math.max(0, d.value ?? d.pct ?? 0),
    color: d.color ?? (d.tone ? TONES[d.tone] : undefined) ?? colorFor(undefined, i),
  }));
  const total = slices.reduce((s, x) => s + x.v, 0);
  const segments = donutSegments(slices.map((s) => ({ label: s.label, pct: s.v })), 62);
  const legend = (
    <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
      {slices.map((s) => (
        <li key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: MUTED }}>
          <i style={{ width: 7, height: 7, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.label}</span>
          <span style={{ color: 'var(--cvp-fg, #141412)', fontVariantNumeric: 'tabular-nums' }}>
            {total > 0 ? `${Math.round((s.v / total) * 100)}%` : '—'}
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <ChartFrame title={title} source={source} legend={legend}>
      <div style={{ position: 'relative', width: 168, height: 168, margin: '2px auto 4px', flexShrink: 0 }}>
        <svg viewBox="0 0 160 160" style={{ width: '100%', height: '100%', display: 'block' }} role="img"
          aria-label={title ?? `Donut chart: ${slices.map((s) => `${s.label} ${s.v}`).join(', ')}`}>
          <g transform="rotate(-90 80 80)">
            {segments.map((s, i) => (
              <circle key={s.label} cx={80} cy={80} r={62} fill="none" stroke={slices[i]?.color} strokeWidth={26}
                strokeDasharray={`${s.dash} ${s.circumference - s.dash}`} strokeDashoffset={s.offset} />
            ))}
          </g>
        </svg>
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
          <span style={{ fontSize: 16, fontWeight: 700 }}>{centerValue ?? fmt(total)}</span>
          <span style={{ fontSize: 11, color: MUTED }}>{centerLabel ?? 'Total'}</span>
        </div>
      </div>
    </ChartFrame>
  );
}
export const PieChart = DonutChart;

