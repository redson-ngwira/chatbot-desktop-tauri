import { useEffect, useRef, useState } from 'react';
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
  type RenderTask,
} from 'pdfjs-dist';
import './pdf.css';
import { clientFetch, isNativeClient } from '../../shared/lib/client';
import DownloadLink from '../../shared/ui/DownloadLink';

GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).href;

const RAIL_SIZE = 12;

export default function PdfPreview({ url, name }: { url: string; name: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<{ url: string; document: PDFDocumentProxy }>();
  const [loadError, setLoadError] = useState('');
  const [pageError, setPageError] = useState('');
  const [loadingPage, setLoadingPage] = useState(false);
  const [scale, setScale] = useState(1);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [attempt, setAttempt] = useState(0);
  const pdf = loaded?.url === url ? loaded?.document : undefined;
  const pages = pdf?.numPages ?? 0;

  useEffect(() => {
    const controller = new AbortController();
    let task: ReturnType<typeof getDocument> | undefined;
    setLoaded(undefined);
    setLoadError('');
    setScale(1);
    async function open() {
      if (isNativeClient()) {
        const response = await clientFetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error('PDF download unavailable');
        const data = new Uint8Array(await response.arrayBuffer());
        controller.signal.throwIfAborted();
        task = getDocument({ data, useSystemFonts: true });
      } else {
        task = getDocument({ url, useSystemFonts: true });
      }
      return task.promise;
    }
    void open()
      .then((document) => {
        if (controller.signal.aborted) return;
        setActive(1);
        setPageInput('1');
        setLoaded({ url, document });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError('Could not open this PDF preview.');
      });
    return () => {
      controller.abort();
      void task?.destroy().catch(() => {});
    };
  }, [url, attempt]);

  useEffect(() => {
    const panel = host.current?.parentElement;
    if (!pdf || !panel) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, [pdf]);

  useEffect(() => {
    if (!pdf || !host.current || width < 1) return;
    const container = host.current;
    const canvas = document.createElement('canvas');
    let cancelled = false;
    let render: RenderTask | undefined;
    setPageError('');
    setLoadingPage(true);
    void pdf
      .getPage(active)
      .then(async (page) => {
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const fit = (width / base.width) * scale;
        const resolution = Math.min(
          fit * window.devicePixelRatio,
          4096 / Math.max(base.width, base.height),
          Math.sqrt(6000000 / (base.width * base.height)),
        );
        const viewport = page.getViewport({ scale: resolution });
        canvas.style.width = Math.round(base.width * fit) + 'px';
        canvas.style.height = Math.round(base.height * fit) + 'px';
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.className = 'pdf-page-canvas';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `PDF page ${active}`);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Could not render this PDF page.');
        render = page.render({ canvas, canvasContext: context, viewport });
        await render.promise;
        if (!cancelled) {
          container.replaceChildren(canvas);
          container.parentElement?.scrollTo(0, 0);
        }
        page.cleanup();
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setPageError(error instanceof Error ? error.message : 'Could not render this page.');
      })
      .finally(() => {
        if (!cancelled) setLoadingPage(false);
      });
    return () => {
      cancelled = true;
      render?.cancel();
      canvas.remove();
    };
  }, [pdf, active, scale, width]);

  function goTo(page: number) {
    const next = Number.isInteger(page) ? Math.min(pages, Math.max(1, page)) : active;
    setActive(next);
    setPageInput(String(next));
  }

  if (loadError)
    return (
      <div className="viewer-feedback">
        <p role="alert" className="pdf-error">{loadError}</p>
        <button type="button" className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>Retry preview</button>
        <DownloadLink href={url.replace('/inline', '')} download={name}>Download PDF</DownloadLink>
      </div>
    );
  if (!pdf) return <p role="status">Preparing PDF…</p>;

  const first = Math.floor((active - 1) / RAIL_SIZE) * RAIL_SIZE + 1;
  return (
    <div className="pdf-preview">
      <nav className="pdf-rail" aria-label="Document pages">
        {Array.from({ length: Math.min(RAIL_SIZE, pages - first + 1) }, (_, index) => {
          const page = first + index;
          return (
            <button
              type="button"
              key={page}
              className={active === page ? 'is-active' : ''}
              aria-current={active === page ? 'page' : undefined}
              aria-label={`Page ${page}`}
              onClick={() => goTo(page)}
            >
              {page}
            </button>
          );
        })}
      </nav>
      <div className="pdf-document">
        <div className="pdf-pages" aria-busy={loadingPage}>
          <div ref={host} className="pdf-page-host" />
          {loadingPage && <p role="status">Loading page {active}…</p>}
          {pageError && (
            <p role="alert" className="pdf-error">
              {pageError}
            </p>
          )}
        </div>
        <div className="pdf-controls">
          <button
            type="button"
            onClick={() => goTo(active - 1)}
            disabled={active === 1}
            aria-label="Previous page"
          >
            ‹
          </button>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              goTo(pageInput.trim() ? Number(pageInput) : active);
            }}
          >
            <input
              aria-label="Go to page"
              inputMode="numeric"
              value={pageInput}
              onChange={(event) => setPageInput(event.target.value)}
              onBlur={() => setPageInput(String(active))}
            />
            <span aria-live="polite">of {pages}</span>
          </form>
          <button
            type="button"
            onClick={() => goTo(active + 1)}
            disabled={active >= pages}
            aria-label="Next page"
          >
            ›
          </button>
          <span className="pdf-controls-sep" />
          <button
            type="button"
            onClick={() => setScale((value) => Math.max(0.75, value - 0.25))}
            aria-label="Zoom out"
          >
            −
          </button>
          <button type="button" className="pdf-fit" aria-label="Fit page to width" onClick={() => setScale(1)}>
            {scale === 1 ? 'Fit' : Math.round(scale * 100) + '%'}
          </button>
          <button
            type="button"
            onClick={() => setScale((value) => Math.min(2.5, value + 0.25))}
            aria-label="Zoom in"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}
