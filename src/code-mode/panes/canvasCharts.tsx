// Demo-canvas charts extracted from CanvasPane (size budget): the
// revenue line, traffic donut, and latency bars over the pure
// fixtures/math in canvasData.ts. Fixture-only rendering — used by
// the non-Tauri demo, never for discovered canvases.

import {
  LATENCY_GROUPS, LATENCY_MAX_MS, LATENCY_SLO_MS, REVENUE_DAYS, REVENUE_MAX,
  REVENUE_ONE_TIME, REVENUE_SUBSCRIPTIONS, TRAFFIC_REGIONS,
  areaPath, barHeights, donutSegments, linePath, linePoints,
} from './canvasData.ts';

// Revenue chart geometry inside its 560×210 viewBox.
const REV = { w: 560, h: 210, padL: 34, padR: 10, padT: 12, padB: 30 };
const REV_TICKS = [6000, 4000, 2000, 0];

export function RevenueChart() {
  const plotW = REV.w - REV.padL - REV.padR;
  const plotH = REV.h - REV.padT - REV.padB;
  const subs = linePoints(REVENUE_SUBSCRIPTIONS, plotW, plotH, REVENUE_MAX)
    .map((p) => ({ x: p.x + REV.padL, y: p.y + REV.padT }));
  const oneTime = linePoints(REVENUE_ONE_TIME, plotW, plotH, REVENUE_MAX)
    .map((p) => ({ x: p.x + REV.padL, y: p.y + REV.padT }));
  const baseline = REV.padT + plotH;
  const tickY = (v: number) => REV.padT + plotH - (v / REVENUE_MAX) * plotH;
  return (
    <svg className="cvp-rev-svg" viewBox={`0 0 ${REV.w} ${REV.h}`} role="img"
      aria-label="Daily revenue by channel: Subscriptions above One-time sales, Monday to Sunday">
      {REV_TICKS.map((v) => (
        <g key={v}>
          <line x1={REV.padL} x2={REV.w - REV.padR} y1={tickY(v)} y2={tickY(v)} className="cvp-grid" />
          <text x={REV.padL - 7} y={tickY(v) + 3.5} textAnchor="end" className="cvp-axis">
            {v === 0 ? '$0' : `$${v / 1000}K`}
          </text>
        </g>
      ))}
      <path d={areaPath(subs, baseline)} className="cvp-area cvp-area--subs" />
      <path d={areaPath(oneTime, baseline)} className="cvp-area cvp-area--one" />
      <path d={linePath(oneTime)} className="cvp-line cvp-line--one" />
      <path d={linePath(subs)} className="cvp-line cvp-line--subs" />
      {oneTime.map((p) => <circle key={`o${p.x}`} cx={p.x} cy={p.y} r={2.6} className="cvp-dot cvp-dot--one" />)}
      {subs.map((p) => <circle key={`s${p.x}`} cx={p.x} cy={p.y} r={2.6} className="cvp-dot cvp-dot--subs" />)}
      {REVENUE_DAYS.map((d, i) => (
        <text key={d} x={subs[i].x} y={REV.h - 8} textAnchor="middle" className="cvp-axis">{d}</text>
      ))}
    </svg>
  );
}

export function DonutChart() {
  const radius = 62;
  const segments = donutSegments(TRAFFIC_REGIONS, radius);
  return (
    <div className="cvp-donut">
      <svg viewBox="0 0 160 160" role="img"
        aria-label={`Traffic by region: ${TRAFFIC_REGIONS.map((r) => `${r.label} ${r.pct}%`).join(', ')}`}>
        <g transform="rotate(-90 80 80)">
          {segments.map((s, i) => (
            <circle key={s.label} cx={80} cy={80} r={radius} fill="none"
              className={`cvp-seg cvp-seg--${TRAFFIC_REGIONS[i].tone}`}
              strokeDasharray={`${s.dash} ${s.circumference - s.dash}`}
              strokeDashoffset={s.offset} />
          ))}
        </g>
      </svg>
      <div className="cvp-donut-centre" aria-hidden="true">
        <span className="cvp-donut-total">100</span>
        <span className="cvp-donut-caption">Total</span>
      </div>
    </div>
  );
}

export function LatencyChart() {
  const sloPct = (LATENCY_SLO_MS / LATENCY_MAX_MS) * 100;
  const p50 = barHeights(LATENCY_GROUPS.map((g) => g.p50), LATENCY_MAX_MS, 100);
  const p95 = barHeights(LATENCY_GROUPS.map((g) => g.p95), LATENCY_MAX_MS, 100);
  return (
    <div className="cvp-lat">
      <div className="cvp-lat-ylabels" aria-hidden="true">
        <span>200 ms</span><span>100 ms</span><span>0 ms</span>
      </div>
      <svg className="cvp-lat-grid" aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 100 100">
        <line x1="0" x2="100" y1="0" y2="0" className="cvp-grid" vectorEffect="non-scaling-stroke" />
        <line x1="0" x2="100" y1="50" y2="50" className="cvp-grid" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="cvp-lat-plot" role="img"
        aria-label={`API latency: p95 reaches ${Math.max(...LATENCY_GROUPS.map((g) => g.p95))} milliseconds against a ${LATENCY_SLO_MS} millisecond SLO`}>
        <div className="cvp-slo" style={{ bottom: `${sloPct}%` }} aria-hidden="true">
          <span className="cvp-slo-label">SLO</span>
        </div>
        {LATENCY_GROUPS.map((g, i) => (
          <div className="cvp-lat-group" key={g.label}>
            <div className="cvp-bar cvp-bar--p50" style={{ height: `${p50[i]}%` }} />
            <div className="cvp-bar cvp-bar--p95" style={{ height: `${p95[i]}%` }} />
            <span className="cvp-lat-label">{g.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
