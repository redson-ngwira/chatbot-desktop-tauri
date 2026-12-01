import { useEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import './pdf.css';

// Turbopack/Next cannot resolve `?url` imports for the worker. A static
// `new URL` keeps the worker as a separate emitted asset in both web and
// Tauri builds, so PDF parsing never falls back to the main thread.
const workerURL = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = workerURL;

export default function PdfPreview({ url }: { url?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [pages, setPages] = useState(0);
  const [scale, setScale] = useState(1.25);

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
        const count = Math.min(pdf.numPages, 20);
        for (let index = 1; index <= count; index += 1) {
          const page = await pdf.getPage(index);
          if (cancelled) return;
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.className = 'pdf-page-canvas';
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

  if (!url) return <p role="status">Preparing PDF…</p>;

  return (
    <div className="pdf-preview">
      <div className="pdf-toolbar">
        {pages > 0 && <span className="pdf-page-count">{pages} pages</span>}
        <button onClick={() => setScale((value) => Math.max(0.75, value - 0.25))} aria-label="Zoom out">−</button>
        <span>{Math.round(scale * 100)}%</span>
        <button onClick={() => setScale((value) => Math.min(2.5, value + 0.25))} aria-label="Zoom in">+</button>
      </div>
      <div ref={host} className="pdf-pages" />
      {error && <p role="alert" className="pdf-error">{error}</p>}
    </div>
  );
}
