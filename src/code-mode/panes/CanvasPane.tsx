import { useState } from 'react';
import { Info, List, PenLine, PenTool, Search } from 'lucide-react';
import {
  KPIS, LATENCY_GROUPS, LATENCY_MAX_MS, LATENCY_SLO_MS, REVENUE_DAYS, REVENUE_MAX,
  REVENUE_ONE_TIME, REVENUE_SUBSCRIPTIONS, TRAFFIC_REGIONS,
  areaPath, barHeights, donutSegments, linePath, linePoints,
} from './canvasData.ts';
import './panes.css';
import './canvas.css';

/**
 * Canvas pane (Cursor-style, from docs/ui-references/cursor-user/).
 *
 * Empty state offers "New Canvas", which opens a local dummy-data demo
 * dashboard (the Storefront overview canvas from the screenshots). The
 * header list button toggles the Canvases list view (screenshot
 * 01_16_51); Annotate isn't wired in this preview, so it carries an
 * honest disabled title instead of pretending to work.
 */

// Revenue chart geometry inside its 560×210 viewBox.
const REV = { w: 560, h: 210, padL: 34, padR: 10, padT: 12, padB: 30 };
const REV_TICKS = [6000, 4000, 2000, 0];

function RevenueChart() {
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

function DonutChart() {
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

function LatencyChart() {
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

type CanvasView = 'empty' | 'list' | 'demo';

export function CanvasPane({ initialStarted = false }: { initialStarted?: boolean } = {}) {
  const [view, setView] = useState<CanvasView>(initialStarted ? 'demo' : 'empty');
  const [prevView, setPrevView] = useState<'empty' | 'demo'>('empty');
  const [hasDemo, setHasDemo] = useState(initialStarted);
  const [listQuery, setListQuery] = useState('');
  const [canvasPressed, setCanvasPressed] = useState(true);

  const toggleList = () => {
    if (view === 'list') { setView(prevView); return; }
    setPrevView(view === 'demo' ? 'demo' : 'empty');
    setView('list');
  };
  const openDemo = () => { setHasDemo(true); setView('demo'); };

  if (view === 'list') {
    const q = listQuery.trim().toLowerCase();
    const showNew = !q || 'new canvas'.includes(q);
    const showDemo = hasDemo && (!q || 'dummy data demo'.includes(q));
    return (
      <div className="rp cvp" aria-label="Canvas">
        <div className="cvp-header">
          <span className="cvp-header-title">Canvas</span>
          <button type="button" className="rp-icon-btn" aria-pressed="true"
            aria-label="Canvas list" title="Canvas list" onClick={toggleList}>
            <List aria-hidden="true" />
          </button>
        </div>
        <div className="cvp-list">
          <label className="cvp-list-search">
            <Search aria-hidden="true" />
            <input className="cvp-list-input" value={listQuery} placeholder="Canvases..."
              onChange={(e) => setListQuery(e.target.value)} aria-label="Search canvases"
              autoComplete="off" spellCheck={false} />
          </label>
          {showNew ? (
            <button type="button" className="cvp-list-row" onClick={() => setView('empty')}>
              <PenTool aria-hidden="true" /> New Canvas
            </button>
          ) : null}
          {hasDemo ? <p className="cvp-list-label">Recents</p> : null}
          {showDemo ? (
            <button type="button" className="cvp-list-row" onClick={() => setView('demo')}>
              <PenTool aria-hidden="true" /> Dummy Data Demo
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (view === 'empty') {
    return (
      <div className="rp cvp" aria-label="Canvas">
        <div className="cvp-header">
          <span className="cvp-header-title">Canvas</span>
          <button type="button" className="rp-icon-btn"
            aria-label="Canvas list" title="Canvas list" onClick={toggleList}>
            <List aria-hidden="true" />
          </button>
        </div>
        <div className="cvp-empty">
          <span className="cvp-tile"><PenTool aria-hidden="true" /></span>
          <span className="cvp-empty-title">Create a New Canvas</span>
          <span className="cvp-empty-sub">Build a dashboard, document, or other artifact</span>
          <button type="button" className="cvp-new-btn" onClick={openDemo}>
            New Canvas
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rp cvp" aria-label="Canvas">
      <div className="cvp-header">
        <span className="cvp-header-title">Dummy Data Demo</span>
        <span className="cvp-header-actions">
          <button type="button" className="cvp-annotate" aria-disabled="true"
            title="Annotate isn't available in this preview">
            <PenLine aria-hidden="true" /> Annotate
          </button>
          <button type="button" className="cvp-pill" aria-pressed={canvasPressed}
            onClick={() => setCanvasPressed((p) => !p)}>
            <PenLine aria-hidden="true" /> Canvas
          </button>
          <button type="button" className="rp-icon-btn"
            aria-label="Canvas list" title="Canvas list" onClick={toggleList}>
            <List aria-hidden="true" />
          </button>
        </span>
      </div>

      <div className="cvp-body">
        <div className="cvp-title-row">
          <h1>Storefront overview</h1>
          <span className="cvp-chip">Dummy data</span>
        </div>
        <p className="cvp-lede">
          Sample weekly snapshot so you can see how a canvas lays out charts, stats, and tables.
          Source: fabricated demo · last 7 days.
        </p>
        <p className="cvp-callout">
          <Info aria-hidden="true" />
          <span>All figures below are placeholder numbers for layout demos — not live product data.</span>
        </p>

        <div className="cvp-kpis">
          {KPIS.map((k) => (
            <div className="cvp-kpi" key={k.id}>
              <span className={`cvp-kpi-value cvp-kpi-value--${k.tone}`}>{k.value}</span>
              <span className="cvp-kpi-label">{k.label}</span>
            </div>
          ))}
        </div>

        <div className="cvp-cards">
          <section className="cvp-card cvp-card--wide" aria-label="Daily revenue by channel">
            <div className="cvp-card-head">Daily revenue by channel ($)</div>
            <div className="cvp-card-main">
              <RevenueChart />
              <div className="cvp-legend">
                <span><i className="cvp-legend-dot cvp-legend-dot--subs" />Subscriptions</span>
                <span><i className="cvp-legend-dot cvp-legend-dot--one" />One-time</span>
              </div>
            </div>
            <div className="cvp-source">Source: dummy ledger · Mon–Sun current week</div>
          </section>

          <section className="cvp-card" aria-label="Traffic by region">
            <div className="cvp-card-head">Traffic by region (%)</div>
            <div className="cvp-card-main">
              <DonutChart />
              <ul className="cvp-region-legend">
                {TRAFFIC_REGIONS.map((r) => (
                  <li key={r.label}>
                    <i className={`cvp-legend-dot cvp-legend-dot--${r.tone}`} />
                    <span className="cvp-region-label">{r.label}</span>
                    <span className="cvp-region-pct">{r.pct}%</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="cvp-source">Source: dummy analytics · last 7 days</div>
          </section>
        </div>

        <section className="cvp-latency" aria-label="API latency">
          <h2>API latency (ms)</h2>
          <p className="cvp-latency-sub">Synthetic p50 / p95 samples across a 24-hour window.</p>
          <LatencyChart />
          <div className="cvp-legend cvp-legend--lat">
            <span><i className="cvp-legend-dot cvp-legend-dot--p50" />p50</span>
            <span><i className="cvp-legend-dot cvp-legend-dot--p95" />p95</span>
          </div>
        </section>
      </div>
    </div>
  );
}
