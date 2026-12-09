// Canvas pane host glue: resolves the project root via the
// workspace store (`app/workspaceRoot.ts`), lists discovered
// canvases via `agent_canvas_list` (bridge/ports/canvas.ts), and
// mirrors the outcome into React state. Outside Tauri (browser
// dev) the pane keeps its fixture demo, honestly — `live` is false
// and no host is called. In Tauri an empty list is an honest empty
// result (items []), never the fixture demo.
import React, { useEffect, useState, type ComponentType } from 'react';
import { agentCanvasList } from '../bridge/ports/canvas.ts';
import type { CanvasListItem } from '../bridge/ports/canvas.ts';
import { codeReadFile } from '../bridge/ports/projects.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import { resolveWorkspaceRoot, useWorkspaceState } from '../app/workspaceRoot.ts';
import { isTauriAvailable } from './browserPreview.ts';
import { resolveProjectRoot } from './projectScope.ts';
import {
  executeCanvasCode, transformCanvasSourceWithTypeScript, type CanvasRuntimeError,
} from './canvasRuntime.ts';

export type { CanvasListItem };

/** Root (selected workspace) → discovered canvases under it. */
export async function loadCanvasList(invoke?: BridgeInvoke): Promise<CanvasListItem[]> {
  const root = await resolveWorkspaceRoot(invoke);
  return agentCanvasList({ root }, invoke);
}

/** Display name: explicit title, else parsed component, else path. */
export function canvasDisplayName(item: CanvasListItem): string {
  return item.title || item.component || item.path;
}

/** Case-insensitive filter over path/component/title/display name. */
export function filterCanvases(items: readonly CanvasListItem[], query: string): CanvasListItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  return items.filter((item) =>
    [item.path, item.component ?? '', item.title ?? '', canvasDisplayName(item)]
      .some((field) => field.toLowerCase().includes(q)));
}

/**
 * Real source text of one discovered canvas (`code_read_file` under
 * the project root). The pane executes it live via canvasRuntime.ts
 * (see useExecutedCanvas) and keeps the source viewable in a details
 * panel for errors/inspection.
 */
export async function loadCanvasSource(path: string, invoke?: BridgeInvoke): Promise<string> {
  const root = await resolveProjectRoot(invoke);
  const content = await codeReadFile({ root, path }, invoke);
  return content.text;
}

export type CanvasSourceState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; text: string }
  | { status: 'error'; error: string };

export function useCanvasSource(path: string | null): CanvasSourceState {
  const [state, setState] = useState<CanvasSourceState>({ status: 'idle' });
  const { root: workspaceRoot } = useWorkspaceState();
  useEffect(() => {
    if (!path || !isTauriAvailable()) {
      setState({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    loadCanvasSource(path)
      .then((text) => { if (!cancelled) setState({ status: 'ready', text }); })
      .catch((e: unknown) => {
        if (!cancelled) setState({ status: 'error', error: e instanceof Error ? e.message : String(e) });
      });
    return () => { cancelled = true; };
  }, [path, workspaceRoot]);
  return state;
}

export type CanvasExecutedState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; component: ComponentType<Record<string, unknown>>; hash: string }
  | { status: 'error'; error: CanvasRuntimeError };

/**
 * Load + transform + execute one discovered canvas (W5 live render).
 * The kit / jsx-runtime modules are dynamic imports so Node suites
 * importing this host never load the .tsx kit; the transpiler is the
 * lazy TypeScript chunk from canvasRuntime.ts. Failures are typed
 * runtime errors (see CanvasRuntimeError), never throws into the pane.
 */
export function useExecutedCanvas(
  path: string | null,
  componentName: string | null,
): { source: CanvasSourceState; executed: CanvasExecutedState } {
  const source = useCanvasSource(path);
  const [executed, setExecuted] = useState<CanvasExecutedState>({ status: 'idle' });
  const text = source.status === 'ready' ? source.text : null;
  useEffect(() => {
    if (!path || text == null) {
      setExecuted({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setExecuted({ status: 'loading' });
    void (async () => {
      const transformed = await transformCanvasSourceWithTypeScript(text);
      if (cancelled) return;
      if (!transformed.ok) {
        setExecuted({ status: 'error', error: transformed.error });
        return;
      }
      const [kitMod, jsxMod] = await Promise.all([
        import('./canvasUi.tsx'),
        import('react/jsx-runtime'),
      ]);
      if (cancelled) return;
      const run = executeCanvasCode(transformed.code, {
        kit: kitMod as unknown as Record<string, unknown>,
        react: React,
        jsxRuntime: jsxMod,
        componentName,
      });
      if (cancelled) return;
      setExecuted(run.ok
        ? {
            status: 'ready',
            component: run.component as unknown as ComponentType<Record<string, unknown>>,
            hash: transformed.hash,
          }
        : { status: 'error', error: run.error });
    })();
    return () => { cancelled = true; };
  }, [path, text, componentName]);
  return { source, executed };
}

export interface CanvasListState {
  /** True inside the Tauri shell (host data, not fixtures). */
  live: boolean;
  loading: boolean;
  error: string | null;
  /** Null until a Tauri load resolves (or forever outside Tauri). */
  items: CanvasListItem[] | null;
}

export function useCanvasList(): CanvasListState {
  const [state, setState] = useState<CanvasListState>(() => ({
    live: isTauriAvailable(),
    loading: isTauriAvailable(),
    error: null,
    items: null,
  }));
  const { root: workspaceRoot } = useWorkspaceState();
  useEffect(() => {
    if (!state.live) return;
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    loadCanvasList()
      .then((items) => {
        if (!cancelled) setState({ live: true, loading: false, error: null, items });
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setState({
            live: true, loading: false,
            error: e instanceof Error ? e.message : String(e), items: null,
          });
        }
      });
    return () => { cancelled = true; };
    // Reload when the selected workspace changes; `live` is fixed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceRoot]);
  return state;
}
