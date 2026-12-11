// Canvas pane host glue: resolves the project root via the
// workspace store (`app/workspaceRoot.ts`), lists discovered
// canvases via `agent_canvas_list` (bridge/ports/canvas.ts), and
// mirrors the outcome into React state. Outside Tauri (browser
// dev) the pane keeps its fixture demo, honestly — `live` is false
// and no host is called. In Tauri an empty list is an honest empty
// result (items []), never the fixture demo.
import { useEffect, useState } from 'react';
import { agentCanvasList, agentCanvasReadHome, agentCanvasDataRead, agentCanvasDataWrite } from '../bridge/ports/canvas.ts';
import type { CanvasListItem } from '../bridge/ports/canvas.ts';
import { codeReadFile } from '../bridge/ports/projects.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import { resolveWorkspaceRoot, useWorkspaceState } from '../app/workspaceRoot.ts';
import { isTauriAvailable } from './browserPreview.ts';
import { resolveProjectRoot } from './projectScope.ts';
import { useFilesChangedRefresh } from './useFilesChangedRefresh.ts';

export type { CanvasListItem };

/** Root (selected workspace) → discovered canvases under it. */
export async function loadCanvasList(invoke?: BridgeInvoke, workspace?: string): Promise<CanvasListItem[]> {
  const root = workspace ?? await resolveWorkspaceRoot(invoke);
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
 * the project root). The pane keeps original source available for inspection.
 */
export async function loadCanvasSource(path: string, invoke?: BridgeInvoke, workspace?: string, home = false): Promise<string> {
  const root = workspace ?? await resolveProjectRoot(invoke);
  if (home) return agentCanvasReadHome({ root, path }, invoke);
  const content = await codeReadFile({ root, path }, invoke);
  return content.text;
}

/** Persisted canvas state (`.canvas.data.json` sidecar beside the canvas). */
export async function loadCanvasData(path: string, home: boolean, invoke?: BridgeInvoke, workspace?: string): Promise<Record<string, unknown>> {
  const root = workspace ?? await resolveProjectRoot(invoke);
  return agentCanvasDataRead({ root, path, home }, invoke);
}

export async function saveCanvasData(path: string, home: boolean, data: Record<string, unknown>, invoke?: BridgeInvoke, workspace?: string): Promise<void> {
  const root = workspace ?? await resolveProjectRoot(invoke);
  await agentCanvasDataWrite({ root, path, home, data }, invoke);
}

export type CanvasSourceState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; text: string }
  | { status: 'error'; error: string };

export function useCanvasSource(path: string | null, workspace?: string, home = false): CanvasSourceState {
  const [state, setState] = useState<CanvasSourceState>({ status: 'idle' });
  const { root: workspaceRoot } = useWorkspaceState();
  const revision = useFilesChangedRefresh();
  useEffect(() => {
    if (!path || !isTauriAvailable()) {
      setState({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    loadCanvasSource(path, undefined, workspace, home)
      .then((text) => { if (!cancelled) setState({ status: 'ready', text }); })
      .catch((e: unknown) => {
        if (!cancelled) setState({ status: 'error', error: e instanceof Error ? e.message : String(e) });
      });
    return () => { cancelled = true; };
  }, [path, workspaceRoot, workspace, revision, home]);
  return state;
}

export interface CanvasListState {
  /** True inside the Tauri shell (host data, not fixtures). */
  live: boolean;
  loading: boolean;
  error: string | null;
  /** Null until a Tauri load resolves (or forever outside Tauri). */
  items: CanvasListItem[] | null;
}

export function useCanvasList(workspace?: string): CanvasListState {
  const [state, setState] = useState<CanvasListState>(() => ({
    live: isTauriAvailable(),
    loading: isTauriAvailable(),
    error: null,
    items: null,
  }));
  const { root: workspaceRoot } = useWorkspaceState();
  const revision = useFilesChangedRefresh();
  useEffect(() => {
    if (!state.live) return;
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    loadCanvasList(undefined, workspace)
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
  }, [workspaceRoot, workspace, revision]);
  return state;
}
