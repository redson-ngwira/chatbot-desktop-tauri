// Mermaid diagram rendering for plan/chat markdown (Cursor plan
// screenshots 23_07_16/23_07_28): the fence renders as a diagram,
// clicking it opens a zoom lightbox with zoom in/out, reset, and
// close controls. The library loads lazily (dynamic import) so
// threads without diagrams never pay for it; a render failure
// falls back to the plain source block, never a blank hole.
import { useEffect, useId, useRef, useState } from 'react';
import { RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

export default function MermaidDiagram({ source }: { source: string }) {
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const renderId = useRef(`mmd-${reactId}-${Math.floor(Math.random() * 1e9)}`);
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const mermaid = (await import('mermaid')).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'neutral',
          flowchart: { curve: 'basis', htmlLabels: true },
        });
        const { svg: rendered } = await mermaid.render(renderId.current, source);
        if (!cancelled) setSvg(rendered);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [source]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (failed) {
    return <pre className="cm-md-codeblock" data-lang="mermaid">{source}</pre>;
  }
  if (!svg) {
    return (
      <div className="cm-mermaid" aria-label="Diagram loading">
        <pre className="cm-md-codeblock" data-lang="mermaid">{source}</pre>
      </div>
    );
  }

  const clamp = (value: number) => Math.min(4, Math.max(0.25, value));

  return (
    <>
      <button
        type="button"
        className="cm-mermaid"
        title="Open diagram"
        onClick={() => { setZoom(1); setOpen(true); }}
      >
        <span dangerouslySetInnerHTML={{ __html: svg }} />
      </button>
      {open ? (
        <div className="cm-mermaid-lightbox" role="dialog" aria-label="Diagram" onClick={() => setOpen(false)}>
          <div className="cm-mermaid-toolbar" onClick={(event) => event.stopPropagation()}>
            <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => clamp(z - 0.25))}>
              <ZoomOut size={15} aria-hidden />
            </button>
            <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => clamp(z + 0.25))}>
              <ZoomIn size={15} aria-hidden />
            </button>
            <button type="button" aria-label="Reset zoom" onClick={() => setZoom(1)}>
              <RotateCcw size={15} aria-hidden />
            </button>
            <button type="button" aria-label="Close diagram" onClick={() => setOpen(false)}>
              <X size={15} aria-hidden />
            </button>
          </div>
          <div
            className="cm-mermaid-stage"
            style={{ transform: `scale(${zoom})` }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      ) : null}
    </>
  );
}
