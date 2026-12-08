import { useState } from 'react';
import { Info, List, PenLine, PenTool, Search } from 'lucide-react';
import { KPIS, TRAFFIC_REGIONS } from './canvasData.ts';
import { DonutChart, LatencyChart, RevenueChart } from './canvasCharts.tsx';
import { canvasDisplayName, filterCanvases, useCanvasList } from './canvasHost.ts';
import type { CanvasListItem } from './canvasHost.ts';
import './panes.css';
import './canvas.css';

/**
 * Canvas pane (Cursor-style, from docs/ui-references/cursor-user/).
 *
 * In Tauri the pane lists real `.canvas.tsx` artifacts discovered
 * under the project root (`agent_canvas_list` via canvasHost.ts):
 * the list view shows them under Recents, an empty result is an
 * honest "No canvases found" state, and selecting one shows its
 * path/component metadata (rendering is not wired yet). Outside
 * Tauri it keeps the original fixture behaviour: "New Canvas"
 * opens the labelled Dummy Data Demo dashboard, and the header
 * list button toggles the Canvases list view. Annotate isn't
 * wired in either mode, so it carries an honest disabled title.
 */

type CanvasView = 'empty' | 'list' | 'demo' | 'canvas';

export function CanvasPane({ initialStarted = false }: { initialStarted?: boolean } = {}) {
  const { live, loading, error: canvasError, items: canvases } = useCanvasList();
  const [view, setView] = useState<CanvasView>(initialStarted ? 'demo' : 'empty');
  const [prevView, setPrevView] = useState<'empty' | 'demo' | 'canvas'>('empty');
  const [hasDemo, setHasDemo] = useState(initialStarted);
  const [listQuery, setListQuery] = useState('');
  const [canvasPressed, setCanvasPressed] = useState(true);
  const [selected, setSelected] = useState<CanvasListItem | null>(null);

  const toggleList = () => {
    if (view === 'list') { setView(prevView); return; }
    setPrevView(view === 'demo' ? 'demo' : view === 'canvas' ? 'canvas' : 'empty');
    setView('list');
  };
  const openDemo = () => { setHasDemo(true); setView('demo'); };

  if (view === 'list') {
    const q = listQuery.trim().toLowerCase();
    const showNew = !live && (!q || 'new canvas'.includes(q));
    const showDemo = !live && hasDemo && (!q || 'dummy data demo'.includes(q));
    const discovered = live && canvases ? filterCanvases(canvases, listQuery) : [];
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
          {(hasDemo && !live) || discovered.length > 0 ? <p className="cvp-list-label">Recents</p> : null}
          {discovered.map((c) => (
            <button key={c.path} type="button" className="cvp-list-row" title={c.path}
              onClick={() => { setSelected(c); setView('canvas'); }}>
              <PenTool aria-hidden="true" /> {canvasDisplayName(c)}
              {c.component && c.component !== canvasDisplayName(c) ? ` (${c.component})` : ''}
            </button>
          ))}
          {showDemo ? (
            <button type="button" className="cvp-list-row" onClick={() => setView('demo')}>
              <PenTool aria-hidden="true" /> Dummy Data Demo
            </button>
          ) : null}
          {live && loading ? <p className="cvp-list-label">Loading canvases…</p> : null}
          {canvasError ? <p className="cvp-list-label" role="alert">{canvasError}</p> : null}
          {live && canvases && canvases.length === 0 && !canvasError ? (
            <p className="cvp-list-label">No canvases found in this project.</p>
          ) : null}
          {live && canvases && canvases.length > 0 && discovered.length === 0 ? (
            <p className="cvp-list-label">No canvases match your search.</p>
          ) : null}
        </div>
      </div>
    );
  }

  if (view === 'empty') {
    const emptySub = !live
      ? 'Build a dashboard, document, or other artifact'
      : loading
        ? 'Loading canvases…'
        : canvasError
          ? `Couldn't list canvases: ${canvasError}`
          : canvases && canvases.length > 0
            ? `${canvases.length} canvas${canvases.length === 1 ? '' : 'es'} found in this project.`
            : 'No canvases found in this project.';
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
          <span className="cvp-empty-title">{live ? 'Canvas' : 'Create a New Canvas'}</span>
          <span className="cvp-empty-sub" role={canvasError ? 'alert' : undefined}>{emptySub}</span>
          {live && canvases && canvases.length > 0 ? (
            <button type="button" className="cvp-new-btn" onClick={toggleList}>
              View canvases
            </button>
          ) : !live ? (
            <button type="button" className="cvp-new-btn" onClick={openDemo}>
              New Canvas
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (view === 'canvas' && selected) {
    const name = canvasDisplayName(selected);
    return (
      <div className="rp cvp" aria-label="Canvas">
        <div className="cvp-header">
          <span className="cvp-header-title">{name}</span>
          <button type="button" className="rp-icon-btn"
            aria-label="Canvas list" title="Canvas list" onClick={toggleList}>
            <List aria-hidden="true" />
          </button>
        </div>
        <div className="cvp-body">
          <div className="cvp-title-row">
            <h1>{name}</h1>
            <span className="cvp-chip">Canvas</span>
          </div>
          <p className="cvp-lede">{selected.path}</p>
          <p className="cvp-callout">
            <Info aria-hidden="true" />
            <span>{selected.component ? `Component: ${selected.component}` : 'No component name was parsed from this file.'}</span>
          </p>
          <p className="cvp-lede">
            Discovered .canvas.tsx artifact. Canvas rendering is not wired yet — this
            pane lists canvases found in the project; it does not execute them.
          </p>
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
