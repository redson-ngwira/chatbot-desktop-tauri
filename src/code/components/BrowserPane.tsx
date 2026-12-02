import { useEffect, useRef } from 'react';
import { ExternalLink, Globe, RotateCw, X } from 'lucide-react';
import type { useProjectPreview } from '../hooks/useProjectPreview';

interface Props {
  preview: ReturnType<typeof useProjectPreview>;
  project: string;
  ready: boolean;
}

export default function BrowserPane({ preview, project, ready }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const isOpen = preview.status !== 'idle';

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
            onChange={(event) => preview.setAddress(event.target.value)}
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
          <p className="code-preview-location" role="status">
            {preview.status === 'loading' ? 'Loading preview…' : preview.loadedAddress}
          </p>
        </>
      )}
    </section>
  );
}
