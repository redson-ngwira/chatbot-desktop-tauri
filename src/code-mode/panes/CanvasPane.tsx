import { useState } from 'react';
import { Info, List, PenTool, Search } from 'lucide-react';
import { KPIS, TRAFFIC_REGIONS } from './canvasData.ts';
import { DonutChart, LatencyChart, RevenueChart } from './canvasCharts.tsx';
import { canvasDisplayName, filterCanvases, useCanvasList, useCanvasSource } from './canvasHost.ts';
import type { CanvasListItem } from './canvasHost.ts';
import CanvasDocumentView from './CanvasDocumentView.tsx';
import { CanvasPreview, HtmlCanvas } from './CanvasPreview.tsx';
import { CanvasTsx } from './CanvasTsx.tsx';
import { uploadAttachment } from '../bridge/ports/upload.ts';
import { parseCanvasDocument, type CanvasDocument } from './canvasDocument.ts';
import './panes.css';
import './canvas.css';

type CanvasView = 'empty' | 'list' | 'demo' | 'canvas';

export function CanvasPane({ initialStarted = false, initialPath, workspace, onCreate, onFeedback }: {
  initialStarted?: boolean; initialPath?: string; workspace?: string; onCreate?: () => void; onFeedback?: (text: string, opts?: { attachmentIds?: string[] }) => Promise<void>;
} = {}) {
  const { live, loading, error: canvasError, items: canvases } = useCanvasList(workspace);
  // Default landing is the REAL discovered-canvas list; the demo
  // dashboard opens only via the explicit Demo row (or the non-Tauri
  // preview's initialStarted).
  const [view, setView] = useState<CanvasView>(() => initialPath ? 'canvas' : initialStarted && !live ? 'demo' : 'list');
  const [prevView, setPrevView] = useState<Exclude<CanvasView, 'list'>>('empty');
  const [listQuery, setListQuery] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<CanvasListItem | null>(() =>
    initialPath ? { path: initialPath, title: null, component: null } : null);
  const source = useCanvasSource(view === 'canvas' ? selected?.path ?? null : null, workspace, selected?.home ?? false);

  const toggleList = () => {
    if (view === 'list') { setView(prevView); return; }
    setPrevView(view);
    setView('list');
  };
  const openDemo = () => setView('demo');

  if (view === 'list') {
    const q = listQuery.trim().toLowerCase();
    const showNew = (!live || onCreate) && (!q || 'new canvas'.includes(q));
    const showDemo = !live && (!q || 'dummy data demo'.includes(q));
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
            <button type="button" className="cvp-list-row" onClick={onCreate ?? (() => setView('empty'))}>
              <PenTool aria-hidden="true" /> New Canvas
            </button>
          ) : null}
          {showNew || showDemo || discovered.length > 0 ? <p className="cvp-list-label">Recents</p> : null}
          {discovered.map((c) => (
            <button key={`${c.home ? 'home:' : ''}${c.path}`} type="button" className="cvp-list-row" title={c.path}
              onClick={() => { setSelected(c); setZoom(1); setView('canvas'); }}>
              <PenTool aria-hidden="true" /> {canvasDisplayName(c)}
              {c.component && c.component !== canvasDisplayName(c) ? ` (${c.component})` : ''}
              {c.home ? <span className="cvp-chip">home</span> : null}
            </button>
          ))}
          {showDemo ? (
            <button type="button" className="cvp-list-row" onClick={() => setView('demo')}>
              <PenTool aria-hidden="true" /> Dummy Data Demo (preview only)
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
    const json = selected.path.endsWith('.canvas.json');
    const html = selected.path.endsWith('.canvas.html');
    const tsx = selected.path.endsWith('.canvas.tsx');
    let document: CanvasDocument | undefined;
    let validationError: string | undefined;
    if (json && source.status === 'ready') {
      try {
        document = parseCanvasDocument(source.text);
      } catch (error) {
        validationError = error instanceof Error ? error.message : String(error);
      }
    }
    const name = document?.title ?? canvasDisplayName(selected);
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
          {!json && !html && !tsx ? (
            <p className="cvp-lede">This canvas format needs a preview.
              {onFeedback ? <button type="button" className="cvp-annotate" onClick={() => {
                void onFeedback(`Create a live .canvas.tsx canvas at ${JSON.stringify(`canvases/preview.canvas.tsx`)} presenting the same content as ${JSON.stringify(selected.path)}. Preserve the original file.`)
                  .catch((error: unknown) => setPreviewError(String(error)));
              }}>Ask Agent</button> : null}
            </p>
          ) : null}
          {previewError ? <p className="cvp-callout" role="alert">{previewError}</p> : null}
          {source.status === 'loading' ? <p className="cvp-lede">Loading source…</p> : null}
          {source.status === 'error' ? (
            <p className="cvp-lede" role="alert">Couldn't read source: {source.error}</p>
          ) : null}
          {validationError ? (
            <p className="cvp-callout" role="alert">
              <Info aria-hidden="true" />
              <span>{validationError} Fix the document in its file
                {onFeedback ? <button type="button" className="cvp-annotate" onClick={() => {
                  void onFeedback(`Fix the canvas document at ${JSON.stringify(selected.path)} so it renders. Error: ${validationError}. Keep the same path and content intent.`)
                    .catch((error: unknown) => setPreviewError(String(error)));
                }}>Ask Agent to fix</button> : null}
              </span>
            </p>
          ) : null}
          {document || ((html || tsx) && source.status === 'ready') ? (
            <CanvasPreview key={`${selected.home ? 'home:' : ''}${selected.path}`} file={selected.path} onFeedback={onFeedback}
              onCaptureUpload={async (blob, name) => {
                const uploaded = await uploadAttachment(new File([blob], name, { type: 'image/png' }), { name });
                return uploaded.uploadId;
              }}
              zoom={zoom} onZoomChange={setZoom}>
              {document ? <CanvasDocumentView document={document} /> : null}
              {html && source.status === 'ready' ? <HtmlCanvas html={source.text} title={name} /> : null}
              {tsx && source.status === 'ready' ? (
                <CanvasTsx source={source.text} file={selected.path} componentName={selected.component} home={selected.home ?? false} onFeedback={onFeedback} />
              ) : null}
            </CanvasPreview>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="rp cvp" aria-label="Canvas">
      <div className="cvp-header">
        <span className="cvp-header-title">Dummy Data Demo</span>
        <span className="cvp-header-actions">
          {/* No Annotate / Canvas-mode pills: neither is wired. Canvas
              annotation belongs to the Browser pane; a pressed-state
              toggle with no effect was removed instead of faked. */}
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
