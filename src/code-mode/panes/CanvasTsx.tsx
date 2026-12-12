// Renders one live `.canvas.tsx`: lazily transpiles the source
// (canvasRuntime) against the `cursor/canvas` SDK surface and
// mounts its default-exported component. Errors surface as a
// compact callout with an "Ask Agent to fix" action — the raw
// source is never dumped into the pane.

import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as React from 'react';
import * as JsxRuntime from 'react/jsx-runtime';
import { Info } from 'lucide-react';
import * as CanvasSdk from './canvasSdk.tsx';
import { compileCanvas, friendlyCanvasError, type CanvasComponent } from './canvasRuntime.ts';
import { loadCanvasData, saveCanvasData } from './canvasHost.ts';
import { isTauriAvailable } from './browserPreview.ts';
import { agentOpenInEditor } from '../bridge/ports/ide.ts';

class CanvasErrorBoundary extends Component<
  { children: ReactNode; onError: (message: string) => void; resetKey: string },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) {
    this.props.onError(error instanceof Error ? error.message : String(error));
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function CanvasTsx({ source, file, componentName, home = false, onFeedback }: {
  source: string;
  file: string;
  componentName?: string | null;
  home?: boolean;
  onFeedback?: (text: string) => Promise<void>;
}) {
  const [component, setComponent] = useState<CanvasComponent | null>(null);
  const [error, setError] = useState('');
  const [fixError, setFixError] = useState('');
  const [fixing, setFixing] = useState(false);
  const [stateReady, setStateReady] = useState(false);
  const [actionError, setActionError] = useState('');

  const requireMap = useMemo(() => ({
    react: React,
    'react/jsx-runtime': JsxRuntime,
    'cursor/canvas': CanvasSdk,
    'redchats/canvas': CanvasSdk,
  }), []);

  // Persisted useCanvasState (`.canvas.data.json` sidecar) must be
  // hydrated before first render so hooks see their saved values.
  useEffect(() => {
    let cancelled = false;
    setStateReady(false);
    if (!isTauriAvailable()) { setStateReady(true); return; }
    loadCanvasData(file, home)
      .then((data) => {
        if (cancelled) return;
        CanvasSdk.hydrateCanvasState(data);
        setStateReady(true);
      })
      .catch(() => { if (!cancelled) setStateReady(true); });
    return () => { cancelled = true; };
  }, [file, home]);

  // Debounced persistence of every useCanvasState write.
  const pendingRef = useRef<Record<string, unknown>>({});
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!isTauriAvailable()) return;
    const onState = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string; value?: unknown }>).detail;
      if (!detail || typeof detail.key !== 'string') return;
      pendingRef.current[detail.key] = detail.value;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        void saveCanvasData(file, home, { ...pendingRef.current }).catch(() => { /* best-effort */ });
      }, 250);
    };
    window.addEventListener('redchats:canvas-state', onState);
    return () => {
      window.removeEventListener('redchats:canvas-state', onState);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [file, home]);

  // Host actions dispatched by canvas buttons (useCanvasAction):
  // openFile -> editor handoff; chat actions -> parent chat turn.
  useEffect(() => {
    const onAction = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: string; path?: string; userPrompt?: string; agentId?: string }>).detail;
      if (!detail?.type) return;
      setActionError('');
      if (detail.type === 'openFile' && detail.path) {
        void agentOpenInEditor(detail.path).catch((e: unknown) => setActionError(String(e)));
      } else if (detail.type === 'newComposerChat' && onFeedback) {
        void onFeedback(`Canvas action: ${detail.userPrompt ?? 'Explain this canvas and its data.'}`)
          .catch((e: unknown) => setActionError(String(e)));
      } else if (detail.type === 'openAgent' && detail.agentId && onFeedback) {
        void onFeedback(`Open agent conversation ${detail.agentId} and summarize where it left off.`)
          .catch((e: unknown) => setActionError(String(e)));
      }
    };
    if (typeof window !== 'undefined') window.addEventListener('redchats:canvas-action', onAction);
    return () => window.removeEventListener('redchats:canvas-action', onAction);
  }, [onFeedback]);

  useEffect(() => {
    if (!stateReady) return;
    let cancelled = false;
    setComponent(null);
    setError('');
    setFixError('');
    compileCanvas(source, requireMap, componentName)
      .then((compiled) => { if (!cancelled) setComponent(() => compiled); })
      .catch((e: unknown) => {
        if (!cancelled) setError(friendlyCanvasError(e instanceof Error ? e.message : String(e)));
      });
    return () => { cancelled = true; };
  }, [source, requireMap, componentName, stateReady]);

  async function askFix(message: string) {
    if (!onFeedback || fixing) return;
    setFixing(true);
    setFixError('');
    try {
      await onFeedback(
        `Fix the existing canvas file ${JSON.stringify(file)} so it renders. Error: ${message.slice(0, 500)}\n\n`
        + `Keep the same path. Import only from 'cursor/canvas', default-export the component, keep all data inline and labelled. `
        + `Inside JSX use {/* ... */} comments (never HTML <!-- --> comments), and call hooks (useMemo, useHostTheme, useCanvasState) only inside the exported component body — never at the top level of the file.`,
      );
    } catch (e) {
      setFixError(String(e));
    } finally {
      setFixing(false);
    }
  }

  if (error) {
    return (
      <div className="cvp-callout" role="alert">
        <Info aria-hidden="true" />
        <span>
          This canvas could not be rendered. {error}
          {onFeedback ? <>
            {' '}<button type="button" className="cvp-annotate" disabled={fixing} onClick={() => void askFix(error)}>
              {fixing ? 'Asking…' : 'Ask Agent to fix'}
            </button>
          </> : null}
          {fixError ? <span role="alert"> {fixError}</span> : null}
        </span>
      </div>
    );
  }
  if (!component) return <p className="cvp-lede">Rendering canvas…</p>;
  const Comp = component as (props: Record<string, never>) => ReactNode;
  return (
    <div data-canvas-root={file}>
      {actionError ? <p className="cvp-callout" role="alert">{actionError}</p> : null}
      <CanvasErrorBoundary resetKey={source} onError={(m) => { if (!error) setError(friendlyCanvasError(m)); }}>
        <Comp />
      </CanvasErrorBoundary>
    </div>
  );
}
