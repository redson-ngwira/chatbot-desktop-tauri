import { useEffect, useId, useRef, useState } from 'react';
import { Channel } from '@tauri-apps/api/core';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  ExternalLink,
  Globe,
  RotateCw,
  ScanLine,
  X,
} from 'lucide-react';
import { closePreview, controlPreview, inspectPreview, openPreview } from '../../bridge/api';
import type {
  PageReport,
  PreviewAction,
  PreviewEvent,
  PreviewViewport,
} from '../../bridge/types';

/**
 * Project preview (browser pane), rewrite slice: verification.
 *
 * Fresh reimplementation of the old `BrowserPane` + `useProjectPreview`
 * hook + `PreviewInspection`, with the preview state owned by this
 * component instead of a hook prop. All native-window work goes through
 * the code-next bridge (`openPreview` / `controlPreview` /
 * `inspectPreview` / `closePreview`, backed by `code_open_preview` /
 * `code_control_preview` / `code_inspect_preview` / `code_close_preview`);
 * the only non-bridge import is the Tauri `Channel` used for preview
 * events, exactly as the old hook passed it to `code_open_preview`.
 *
 * Behaviour carried over from the old hook/pane:
 * - URL entry: submitting while a preview is open navigates it
 *   (`{ type: 'navigate', address }`); submitting with none open creates
 *   a native preview window with a fresh id. Address edits after a
 *   `loaded` event do not get overwritten by later loaded events.
 * - Controls: back / forward / reload / focus ("Show window"), and
 *   viewport presets (phone 390 / tablet 768 / desktop 1200) sent as
 *   `{ type: 'viewport', preset }`; before anything is open, the preset
 *   is stored locally and applied to the next open.
 * - A `blocked` event keeps the preview open on its original local site
 *   and surfaces that explanation; a `closed` event (window closed
 *   natively) resets to idle. One bridge call at a time (`pending`).
 * - "Copy page details" copies title/address/viewport; "Inspect layout"
 *   fetches a `PageReport` via `inspectPreview`, renders the layout
 *   facts + overflowing elements, and "Copy report" copies the same
 *   facts as text.
 * - Changing `scope` (account + project root key) resets all preview
 *   state and closes the native window; unmounting does the same.
 *
 * Visibility: pass `visible={false}` to hide without unmounting (state
 * and the native window persist, the URL field is not auto-focused).
 * If the coordinator instead unmounts the pane on panel switch, the
 * preview closes with it — same as the old hook's unmount cleanup.
 * Keep it mounted-hidden like the terminal pane if panel switches must
 * preserve the preview.
 *
 * Styling: `cn-browser*` hooks plus the shared `cn-btn`/`cn-input`/
 * `cn-select` base classes from the styles slice; no CSS ships here.
 */

export type BrowserViewport = PreviewViewport;

export interface BrowserPaneNextProps {
  /** Opaque project scope key; empty means no project is open. Resets the preview on change. */
  scope: string;
  accountId: string;
  /** Project root path the preview window is scoped to. */
  projectRoot: string;
  /** Display name used in the empty-state hint; optional. */
  project?: string;
  /** Whether a project is open; defaults to `!!scope`. */
  ready?: boolean;
  /** Hide without unmounting; default `true`. */
  visible?: boolean;
}

type PreviewStatus = 'idle' | 'loading' | 'open';

interface PageDimensions {
  width: number;
  height: number;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/* ------------------------------------------------------------------ */
/* Layout inspection (old PreviewInspection, via the bridge)           */
/* ------------------------------------------------------------------ */

function layoutRows(report: PageReport): [string, string][] {
  return [
    ['CSS viewport', `${report.width} × ${report.height} px`],
    ['Document', `${report.documentWidth} × ${report.documentHeight} px`],
    ['Horizontal scroll range', `${Math.max(0, report.documentWidth - report.width)} px`],
    ['Device pixel ratio', report.pixelRatio.toFixed(2)],
    ['DOM ready', report.domReadyMs === null ? 'Unavailable' : `${report.domReadyMs} ms`],
    ['Page load', report.loadMs === null ? 'Unavailable' : `${report.loadMs} ms`],
  ];
}

function scanSummary(report: PageReport): string {
  return `${report.scanned} elements inspected${report.truncated ? ' (scan limit reached)' : ''}.`;
}

function reportText(report: PageReport): string {
  return [
    `Layout report for ${report.origin}${report.path}`,
    ...layoutRows(report).map(([label, value]) => `${label}: ${value}`),
    scanSummary(report),
    ...(report.overflow.length
      ? [
          'Elements outside the horizontal viewport (up to 12):',
          ...report.overflow.map(
            ({ tag, left, right }) => `  <${tag}>  ${left} to ${right} px`,
          ),
        ]
      : []),
  ].join('\n');
}

function PageInspection({ id, disabled }: { id: string; disabled: boolean }) {
  const [report, setReport] = useState<PageReport>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  async function inspect() {
    setBusy(true);
    setError('');
    setFeedback('');
    setReport(undefined);
    try {
      setReport(await inspectPreview(id));
    } catch (problem) {
      setError(errorMessage(problem));
    } finally {
      setBusy(false);
    }
  }

  async function copyReport() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(reportText(report));
      setFeedback('Layout report copied.');
    } catch {
      setFeedback('Could not copy the layout report.');
    }
  }

  return (
    <section className="cn-browser__inspection" aria-label="Page layout diagnostics">
      <div className="cn-browser__actions">
        <button
          type="button"
          className="cn-btn cn-btn--sm"
          onClick={() => void inspect()}
          disabled={disabled || busy}
        >
          <ScanLine size={14} aria-hidden /> {report ? 'Refresh layout report' : 'Inspect layout'}
        </button>
        {report && (
          <button type="button" className="cn-btn cn-btn--sm" onClick={() => void copyReport()}>
            <Copy size={14} aria-hidden /> Copy report
          </button>
        )}
      </div>
      {busy && <p role="status">Inspecting page layout…</p>}
      {error && (
        <p role="alert" className="cn-browser__error">
          {error}
        </p>
      )}
      {feedback && <p role="status">{feedback}</p>}
      {report && (
        <>
          <dl className="cn-browser__report">
            {layoutRows(report).map(([label, value]) => (
              <div key={label} className="cn-browser__report-row">
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {report.overflow.length > 0 && (
            <details className="cn-browser__overflow">
              <summary>Elements outside the horizontal viewport</summary>
              <ul>
                {report.overflow.map(({ tag, left, right }, index) => (
                  <li key={index}>
                    <code>{`<${tag}>`}</code> {left} to {right} px
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p>{scanSummary(report)}</p>
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Browser pane                                                        */
/* ------------------------------------------------------------------ */

export function BrowserPaneNext({
  scope,
  accountId,
  projectRoot,
  project = '',
  ready,
  visible = true,
}: BrowserPaneNextProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const addressId = `cn-browser-address-${generatedId}`;

  const isReady = ready ?? Boolean(scope);

  const [address, setAddress] = useState('');
  const [loadedAddress, setLoadedAddress] = useState('');
  const [title, setTitle] = useState('');
  const [viewport, setViewport] = useState<PreviewViewport>('desktop');
  const [dimensions, setDimensions] = useState<PageDimensions>();
  const [status, setStatus] = useState<PreviewStatus>('idle');
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');

  const [previewId, setPreviewId] = useState<string | null>(null);
  const activeRef = useRef<string | null>(null);
  const pendingRef = useRef(false);
  const editedAddressRef = useRef(false);

  // Scope switch (or unmount): reset presentation state and close the
  // native preview window, exactly as the old hook cleanup did.
  useEffect(() => {
    setAddress('');
    editedAddressRef.current = false;
    setLoadedAddress('');
    setTitle('');
    setDimensions(undefined);
    setViewport('desktop');
    setStatus('idle');
    setOpening(false);
    setError('');
    setPreviewId(null);
    return () => {
      const id = activeRef.current;
      activeRef.current = null;
      pendingRef.current = false;
      if (id) void closePreview(id).catch(() => undefined);
    };
  }, [scope]);

  useEffect(() => setCopyStatus(''), [loadedAddress, title, dimensions]);

  useEffect(() => {
    if (isReady && visible) inputRef.current?.focus();
  }, [isReady, visible]);

  async function control(action: PreviewAction): Promise<boolean> {
    const id = activeRef.current;
    if (!id || pendingRef.current) return false;
    setError('');
    try {
      await controlPreview(id, action);
      return activeRef.current === id;
    } catch (problem) {
      if (activeRef.current === id) setError(errorMessage(problem));
      return false;
    }
  }

  async function open() {
    const target = address.trim();
    if (!target || !scope || pendingRef.current) return;
    editedAddressRef.current = false;
    if (activeRef.current) {
      await control({ type: 'navigate', address: target });
      return;
    }

    const id = crypto.randomUUID();
    activeRef.current = id;
    setPreviewId(id);
    pendingRef.current = true;
    setOpening(true);
    setStatus('loading');
    setError('');

    const events = new Channel<PreviewEvent>((event) => {
      if (activeRef.current !== id) return;
      switch (event.type) {
        case 'loading':
          setStatus('loading');
          break;
        case 'loaded':
          setStatus('open');
          setLoadedAddress(event.address);
          if (!editedAddressRef.current) setAddress(event.address);
          break;
        case 'title':
          setTitle(event.text);
          break;
        case 'viewport':
          setDimensions({ width: event.width, height: event.height });
          break;
        case 'blocked':
          setStatus('open');
          setError(
            'This preview stays on its original local site. Close it to open another site.',
          );
          break;
        case 'closed':
          activeRef.current = null;
          setPreviewId(null);
          pendingRef.current = false;
          setOpening(false);
          setLoadedAddress('');
          setTitle('');
          setDimensions(undefined);
          setStatus('idle');
          break;
      }
    });

    try {
      await openPreview({
        request: { id, accountId, projectRoot, address: target, viewport },
        events,
      });
      // A folder or profile switch can happen while the native window opens.
      if (activeRef.current !== id) {
        await closePreview(id).catch(() => undefined);
      }
    } catch (problem) {
      if (activeRef.current === id) {
        setError(errorMessage(problem));
        activeRef.current = null;
        setPreviewId(null);
        pendingRef.current = false;
        setOpening(false);
        setStatus('idle');
      }
    } finally {
      if (activeRef.current === id) {
        pendingRef.current = false;
        setOpening(false);
      }
    }
  }

  async function close() {
    const id = activeRef.current;
    if (!id || pendingRef.current) return;
    try {
      await closePreview(id);
      if (activeRef.current === id) {
        activeRef.current = null;
        setPreviewId(null);
        setLoadedAddress('');
        setTitle('');
        setDimensions(undefined);
        setStatus('idle');
      }
      setError('');
    } catch (problem) {
      if (activeRef.current === id) setError(errorMessage(problem));
    }
  }

  async function changeViewport(preset: PreviewViewport) {
    if (!activeRef.current || (await control({ type: 'viewport', preset }))) {
      setViewport(preset);
    }
  }

  function editAddress(next: string) {
    editedAddressRef.current = true;
    setAddress(next);
  }

  async function copyPageDetails() {
    const page = [
      title,
      loadedAddress,
      dimensions ? `Viewport ${dimensions.width} × ${dimensions.height}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(page);
      setCopyStatus('Page details copied.');
    } catch {
      setCopyStatus('Could not copy page details.');
    }
  }

  const previewOpen = status !== 'idle';

  return (
    <section className="cn-browser" aria-label="Browser preview" hidden={!visible}>
      <header className="cn-browser__head">
        <Globe size={17} aria-hidden />
        <h2 className="cn-pane-title">Project preview</h2>
      </header>

      <form
        className="cn-browser__address"
        onSubmit={(event) => {
          event.preventDefault();
          void open();
        }}
      >
        <label htmlFor={addressId}>Development URL</label>
        <div className="cn-browser__address-row">
          <input
            id={addressId}
            className="cn-input"
            ref={inputRef}
            value={address}
            onChange={(event) => editAddress(event.target.value)}
            placeholder="http://localhost:3000"
            autoComplete="off"
            spellCheck={false}
            disabled={!isReady || opening}
          />
          <button
            type="submit"
            className="cn-btn cn-btn--primary cn-btn--sm"
            disabled={!isReady || opening || !address.trim()}
          >
            {previewOpen ? 'Go' : 'Open'}
          </button>
        </div>
      </form>

      <label className="cn-browser__viewport">
        Viewport
        <select
          className="cn-select"
          value={viewport}
          disabled={!isReady || opening}
          onChange={(event) => void changeViewport(event.target.value as PreviewViewport)}
        >
          <option value="phone">Phone · 390 px</option>
          <option value="tablet">Tablet · 768 px</option>
          <option value="desktop">Desktop · 1200 px</option>
        </select>
      </label>

      {error && (
        <p className="cn-browser__error" role="alert">
          {error}
        </p>
      )}
      {!isReady && <p>Open a project folder to preview your site.</p>}
      {isReady && !previewOpen && (
        <p>
          Start{' '}
          {project ? (
            <>
              <strong>{project}</strong>’s development server
            </>
          ) : (
            'your development server'
          )}{' '}
          in Terminal, then open its local URL here.
        </p>
      )}

      {previewOpen && (
        <>
          <div className="cn-browser__actions">
            <button
              type="button"
              className="cn-btn cn-btn--sm cn-btn--icon"
              disabled={opening}
              aria-label="Go back"
              onClick={() => void control({ type: 'back' })}
            >
              <ArrowLeft size={14} aria-hidden />
            </button>
            <button
              type="button"
              className="cn-btn cn-btn--sm cn-btn--icon"
              disabled={opening}
              aria-label="Go forward"
              onClick={() => void control({ type: 'forward' })}
            >
              <ArrowRight size={14} aria-hidden />
            </button>
            <button
              type="button"
              className="cn-btn cn-btn--sm"
              disabled={opening}
              onClick={() => void control({ type: 'focus' })}
            >
              <ExternalLink size={14} aria-hidden /> Show window
            </button>
            <button
              type="button"
              className="cn-btn cn-btn--sm"
              disabled={opening}
              onClick={() => void control({ type: 'reload' })}
            >
              <RotateCw size={14} aria-hidden /> Reload
            </button>
            <button
              type="button"
              className="cn-btn cn-btn--sm"
              disabled={opening}
              onClick={() => void close()}
            >
              <X size={14} aria-hidden /> Close
            </button>
          </div>

          {status === 'loading' ? (
            <p role="status">Loading preview…</p>
          ) : (
            <div className="cn-browser__details">
              {title && <strong>{title}</strong>}
              {loadedAddress && <p>{loadedAddress}</p>}
              {dimensions && (
                <p>
                  {dimensions.width} × {dimensions.height} px
                </p>
              )}
              {loadedAddress && (
                <button
                  type="button"
                  className="cn-btn cn-btn--sm"
                  onClick={() => void copyPageDetails()}
                >
                  <Copy size={14} aria-hidden /> Copy page details
                </button>
              )}
              {copyStatus && <p role="status">{copyStatus}</p>}
            </div>
          )}

          {status === 'open' && previewId && loadedAddress && (
            <PageInspection
              key={JSON.stringify([
                previewId,
                loadedAddress,
                dimensions?.width,
                dimensions?.height,
              ])}
              id={previewId}
              disabled={opening}
            />
          )}
        </>
      )}
    </section>
  );
}

export default BrowserPaneNext;
