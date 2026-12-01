import { useEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import './pdf.css';

const workerURL = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = workerURL;

const MAX_PAGES = 20;

export default function PdfPreview({ url }: { url?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [pages, setPages] = useState(0);
  const [scale, setScale] = useState(1.25);
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (!url || !host.current) return;
    const container = host.current;
    container.innerHTML = '';
    setError('');
    const task = pdfjs.getDocument({ url, useSystemFonts: true });
    let cancelled = false;
    void task.promise
      .then(async (pdf) => {
        if (cancelled) return;
        setPages(pdf.numPages);
        const count = Math.min(pdf.numPages, MAX_PAGES);
        for (let index = 1; index <= count; index += 1) {
          const page = await pdf.getPage(index);
          if (cancelled) return;
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.className = 'pdf-page-canvas';
          canvas.dataset.page = String(index - 1);
          container.append(canvas);
          const context = canvas.getContext('2d');
          if (context) await page.render({ canvas, canvasContext: context, viewport }).promise;
        }
        if (pdf.numPages > count) {
          const note = document.createElement('p');
          note.className = 'pdf-page-note';
          note.textContent = `Showing the first ${count} of ${pdf.numPages} pages.`;
          container.append(note);
        }
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failure instanceof Error ? failure.message : 'Could not render this PDF.');
      });
    return () => {
      cancelled = true;
      void task.destroy();
      container.innerHTML = '';
    };
  }, [url, scale]);

  function goTo(index: number) {
    const next = Math.max(0, Math.min(index, pages - 1));
    setActive(next);
    const canvas = host.current?.querySelector<HTMLCanvasElement>(`canvas[data-page='${next}']`);
    canvas?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (!url) return <p role="status">Preparing PDF…</p>;

  return (
    <div className="pdf-preview">
      {pages > 0 && (
        <nav className="pdf-rail" aria-label="Document pages">
          {Array.from({ length: Math.min(pages, MAX_PAGES) }, (_, index) => (
            <button
              key={index}
              className={active === index ? 'is-active' : ''}
              aria-label={`Page ${index + 1}`}
              onClick={() => goTo(index)}
            >
              {index + 1}
            </button>
          ))}
        </nav>
      )}
      <div className="pdf-document">
        <div
          ref={host}
          className="pdf-pages"
          onScroll={(event) => {
            const top = event.currentTarget.getBoundingClientRect().top;
            const canvases = [...event.currentTarget.querySelectorAll('canvas')];
            const nearest = canvases.findIndex((canvas) => canvas.getBoundingClientRect().bottom > top + 40);
            if (nearest >= 0 && nearest !== active) setActive(nearest);
          }}
        />
        {pages > 0 && (
          <div className="pdf-controls">
            <button onClick={() => goTo(active - 1)} disabled={active === 0} aria-label="Previous page">‹</button>
            <span>Page {active + 1} of {pages}</span>
            <button onClick={() => goTo(active + 1)} disabled={active >= pages - 1} aria-label="Next page">›</button>
            <span className="pdf-controls-sep" />
            <button onClick={() => setScale((value) => Math.max(0.75, value - 0.25))} aria-label="Zoom out">−</button>
            <span>{Math.round(scale * 100)}%</span>
            <button onClick={() => setScale((value) => Math.min(2.5, value + 0.25))} aria-label="Zoom in">+</button>
          </div>
        )}
      </div>
      {error && <p role="alert" className="pdf-error">{error}</p>}
    </div>
  );
}
