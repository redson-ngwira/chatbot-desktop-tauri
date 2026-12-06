/**
 * Project preview (browser pane), rewrite slice: verification.
 *
 * Composition only: preview lifecycle/state lives in
 * `useProjectPreviewNext` and the layout-inspection report UI in
 * `PageInspectionNext`. All native-window work goes through the code-next
 * bridge (`openPreview` / `controlPreview` / `closePreview`, backed by
 * `code_open_preview` / `code_control_preview` / `code_close_preview`).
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
import { useEffect, useId, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  ExternalLink,
  Globe,
  RotateCw,
  X,
} from 'lucide-react';
import type { PreviewViewport } from '../../bridge/types';
import { PageInspectionNext } from './PageInspectionNext';
import { useProjectPreviewNext } from './useProjectPreviewNext';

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

  const {
    address,
    loadedAddress,
    title,
    viewport,
    dimensions,
    status,
    opening,
    error,
    copyStatus,
    previewId,
    previewOpen,
    editAddress,
    open,
    control,
    close,
    changeViewport,
    copyPageDetails,
  } = useProjectPreviewNext({ scope, accountId, projectRoot });

  useEffect(() => {
    if (isReady && visible) inputRef.current?.focus();
  }, [isReady, visible]);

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
            <PageInspectionNext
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
