import { useEffect, useId, useRef, useState } from 'react';
import HighlightedCode from '../HighlightedCode';

/**
 * Bounded Mermaid rendering for completed fences (C-36, Codex shape).
 *
 * - Completed fences only: the caller (MarkdownContent) routes here
 *   only when the message is not streaming; a fence still streaming
 *   renders as highlighted source.
 * - Bounded: source over `MERMAID_MAX_CHARS` (or with too many lines
 *   or edges) never reaches the engine, and the engine itself is
 *   configured with the same text cap plus `maxEdges`.
 * - Theme-aware: the app theme (`data-theme`, else the OS scheme)
 *   picks the mermaid `default`/`dark` theme and re-renders on change.
 * - Failure is never silent: any parse/render error (or an oversized
 *   diagram) shows a notice plus the highlighted source.
 *
 * The engine is loaded lazily (`import('mermaid')` inside the effect)
 * so the main bundle only pays for it when a response actually
 * contains a completed diagram. API per Context7 /mermaid-js/mermaid:
 * `mermaid.initialize({ startOnLoad: false, securityLevel, ... })`
 * then `const { svg, bindFunctions } = await mermaid.render(id, text)`.
 * `securityLevel: 'strict'` (the default) encodes HTML in labels and
 * disables clicks; `suppressErrorRendering` makes failures throw to
 * our fallback instead of drawing error SVG into the page.
 */
export const MERMAID_MAX_CHARS = 10_000;
export const MERMAID_MAX_LINES = 300;
export const MERMAID_MAX_EDGES = 100;

export function mermaidSourceWithinBounds(text: string): boolean {
  if (text.trim() === '') return false;
  if (text.length > MERMAID_MAX_CHARS) return false;
  if (text.split('\n').length > MERMAID_MAX_LINES) return false;
  return true;
}

function darkThemeActive(): boolean {
  if (typeof document !== 'undefined') {
    const theme = document.documentElement.dataset.theme;
    if (theme === 'dark') return true;
    if (theme === 'light') return false;
  }
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

type RenderResult = {
  svg: string;
  bindFunctions?: (element: Element) => void;
};
type MermaidEngine = {
  initialize: (config: Record<string, unknown>) => void;
  render: (id: string, text: string) => Promise<RenderResult>;
};

let enginePromise: Promise<MermaidEngine> | null = null;
function loadEngine(theme: 'default' | 'dark'): Promise<MermaidEngine> {
  // Cache the module, but re-initialise per render effect so a theme
  // change (and the strict/security caps) always apply.
  enginePromise ??= import('mermaid').then(
    (mod) => (mod.default ?? mod) as unknown as MermaidEngine,
  );
  return enginePromise.then((engine) => {
    engine.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      maxTextSize: MERMAID_MAX_CHARS,
      maxEdges: MERMAID_MAX_EDGES,
      theme,
      secure: ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'maxEdges'],
      flowchart: { htmlLabels: false },
    });
    return engine;
  });
}

export default function MermaidDiagram({ text }: { text: string }) {
  const withinBounds = mermaidSourceWithinBounds(text);
  const [dark, setDark] = useState(darkThemeActive);
  const [svg, setSvg] = useState('');
  const [failed, setFailed] = useState(false);
  const [bindFunctions, setBindFunctions] = useState<RenderResult['bindFunctions']>();
  const containerRef = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const diagramId = `mermaid-${uid}`;

  useEffect(() => {
    const media =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    const sync = () => setDark(darkThemeActive());
    sync();
    media?.addEventListener?.('change', sync);
    const observer =
      typeof MutationObserver !== 'undefined' && typeof document !== 'undefined'
        ? new MutationObserver(sync)
        : null;
    if (observer && document?.documentElement)
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      });
    return () => {
      media?.removeEventListener?.('change', sync);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!withinBounds) return;
    let cancelled = false;
    setSvg('');
    setFailed(false);
    setBindFunctions(undefined);
    loadEngine(dark ? 'dark' : 'default')
      .then((engine) => engine.render(diagramId, text))
      .then((result) => {
        if (cancelled) return;
        setSvg(result.svg);
        setBindFunctions(() => result.bindFunctions);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
    // diagramId is stable for the lifetime of this fence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, dark, withinBounds]);

  useEffect(() => {
    if (svg && bindFunctions && containerRef.current) bindFunctions(containerRef.current);
  }, [svg, bindFunctions]);

  if (!withinBounds || failed) {
    const tooLarge = text.length > MERMAID_MAX_CHARS || text.split('\n').length > MERMAID_MAX_LINES;
    return (
      <div className="mermaid-diagram mermaid-diagram--fallback">
        <p className="mermaid-fallback-notice" role="status">
          {tooLarge
            ? 'Diagram too large to render — showing its source instead.'
            : 'Diagram couldn’t be rendered — showing its source instead.'}
        </p>
        <HighlightedCode text={text} language="mermaid" />
      </div>
    );
  }
  if (!svg) {
    return (
      <div className="mermaid-diagram" aria-busy="true">
        <p className="mermaid-fallback-notice" role="status">
          Rendering diagram…
        </p>
        <HighlightedCode text={text} language="mermaid" streaming />
      </div>
    );
  }
  return (
    <div
      ref={containerRef}
      className="mermaid-diagram"
      // SVG comes from mermaid rendering with securityLevel 'strict',
      // which sanitises it (DOMPurify) before returning the string.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
