import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Copy, ExternalLink, Globe, RotateCw, X } from 'lucide-react';
import type { useProjectPreview, Viewport } from '../hooks/useProjectPreview';
import PreviewInspection from './PreviewInspection';

interface Props {
  preview: ReturnType<typeof useProjectPreview>;
  project: string;
  ready: boolean;
}

export default function BrowserPane({ preview, project, ready }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const isOpen = preview.status !== 'idle';
  const [copyStatus, setCopyStatus] = useState('');

  async function copyPage() {
    const page = [preview.title, preview.loadedAddress, preview.dimensions
      ? `Viewport ${preview.dimensions.width} × ${preview.dimensions.height}` : ''].filter(Boolean).join('\n');
    try {
      await navigator.clipboard.writeText(page);
      setCopyStatus('Page details copied.');
    } catch {
      setCopyStatus('Could not copy page details.');
    }
  }

  useEffect(() => setCopyStatus(''), [preview.loadedAddress, preview.title, preview.dimensions]);

  useEffect(() => {
    if (ready) input.current?.focus();
  }, [ready]);

  return (
    <section className="code-browser-pane" aria-label="Browser preview">
      <header className="code-preview-heading">
        <Globe size={17} aria-hidden />
        <h2>Project preview</h2>
      </header>
      <form
        className="code-preview-address"
        onSubmit={(event) => {
          event.preventDefault();
          void preview.open();
        }}
      >
        <label htmlFor="code-preview-address">Development URL</label>
        <div>
          <input
            id="code-preview-address"
            ref={input}
            value={preview.address}
            onChange={(event) => preview.editAddress(event.target.value)}
            placeholder="http://localhost:3000"
            autoComplete="off"
            spellCheck={false}
            disabled={!ready || preview.opening}
          />
          <button type="submit" disabled={!ready || preview.opening || !preview.address.trim()}>
            {isOpen ? 'Go' : 'Open'}
          </button>
        </div>
      </form>
      <label className="code-preview-viewport">
        Viewport
        <select value={preview.viewport} disabled={!ready || preview.opening}
          onChange={(event) => void preview.changeViewport(event.target.value as Viewport)}>
          <option value="phone">Phone · 390 px</option>
          <option value="tablet">Tablet · 768 px</option>
          <option value="desktop">Desktop · 1200 px</option>
        </select>
      </label>
      {preview.error && <p className="code-preview-error" role="alert">{preview.error}</p>}
      {!ready && <p>Open a project folder to preview your site.</p>}
      {ready && !isOpen && (
        <p>
          Start {project ? <><strong>{project}</strong>’s development server</> : 'your development server'} in{' '}
          Terminal, then open its local URL here.
        </p>
      )}
      {isOpen && (
        <>
          <div className="code-preview-actions">
            <button type="button" disabled={preview.opening} aria-label="Go back"
              onClick={() => void preview.control({ type: 'back' })}><ArrowLeft size={14} aria-hidden /></button>
            <button type="button" disabled={preview.opening} aria-label="Go forward"
              onClick={() => void preview.control({ type: 'forward' })}><ArrowRight size={14} aria-hidden /></button>
            <button
              type="button"
              disabled={preview.opening}
              onClick={() => void preview.control({ type: 'focus' })}
            >
              <ExternalLink size={14} aria-hidden /> Show window
            </button>
            <button
              type="button"
              disabled={preview.opening}
              onClick={() => void preview.control({ type: 'reload' })}
            >
              <RotateCw size={14} aria-hidden /> Reload
            </button>
            <button type="button" disabled={preview.opening} onClick={() => void preview.close()}>
              <X size={14} aria-hidden /> Close
            </button>
          </div>
          {preview.status === 'loading' ? <p role="status">Loading preview…</p> : (
            <div className="code-preview-details">
              {preview.title && <strong>{preview.title}</strong>}
              {preview.loadedAddress && <p>{preview.loadedAddress}</p>}
              {preview.dimensions && <p>{preview.dimensions.width} × {preview.dimensions.height} px</p>}
              {preview.loadedAddress && <button type="button" onClick={() => void copyPage()}>
                <Copy size={14} aria-hidden /> Copy page details
              </button>}
              {copyStatus && <p role="status">{copyStatus}</p>}
            </div>
          )}
          {preview.status === 'open' && preview.id && preview.loadedAddress && (
            <PreviewInspection
              key={JSON.stringify([preview.id, preview.loadedAddress, preview.dimensions?.width, preview.dimensions?.height])}
              id={preview.id}
              disabled={preview.opening}
            />
          )}
        </>
      )}
    </section>
  );
}
