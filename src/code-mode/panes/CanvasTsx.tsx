// Renders one live `.canvas.tsx`: lazily transpiles the source
// (canvasRuntime) against the `cursor/canvas` SDK surface and
// mounts its default-exported component. Errors surface as a
// compact callout with an "Ask Agent to fix" action — the raw
// source is never dumped into the pane.

import { Component, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as React from 'react';
import * as JsxRuntime from 'react/jsx-runtime';
import { Info } from 'lucide-react';
import * as CanvasSdk from './canvasSdk.tsx';
import { compileCanvas, type CanvasComponent } from './canvasRuntime.ts';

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

export function CanvasTsx({ source, file, componentName, onFeedback }: {
  source: string;
  file: string;
  componentName?: string | null;
  onFeedback?: (text: string) => Promise<void>;
}) {
  const [component, setComponent] = useState<CanvasComponent | null>(null);
  const [error, setError] = useState('');
  const [fixError, setFixError] = useState('');
  const [fixing, setFixing] = useState(false);

  const requireMap = useMemo(() => ({
    react: React,
    'react/jsx-runtime': JsxRuntime,
    'cursor/canvas': CanvasSdk,
    'redchats/canvas': CanvasSdk,
  }), []);

  useEffect(() => {
    let cancelled = false;
    setComponent(null);
    setError('');
    setFixError('');
    compileCanvas(source, requireMap, componentName)
      .then((compiled) => { if (!cancelled) setComponent(() => compiled); })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => { cancelled = true; };
  }, [source, requireMap, componentName]);

  async function askFix(message: string) {
    if (!onFeedback || fixing) return;
    setFixing(true);
    setFixError('');
    try {
      await onFeedback(
        `Fix the existing canvas file ${JSON.stringify(file)} so it renders. Error: ${message.slice(0, 500)}\n\n`
        + `Keep the same path. Import only from 'cursor/canvas', default-export the component, keep all data inline and labelled.`,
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
      <CanvasErrorBoundary resetKey={source} onError={(m) => { if (!error) setError(m); }}>
        <Comp />
      </CanvasErrorBoundary>
    </div>
  );
}
