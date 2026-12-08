// Canvas pane host glue: resolves the project root via
// `agent_current_dir` (bridge/ports/preview.ts), lists discovered
// canvases via `agent_canvas_list` (bridge/ports/canvas.ts), and
// mirrors the outcome into React state. Outside Tauri (browser
// dev) the pane keeps its fixture demo, honestly — `live` is false
// and no host is called. In Tauri an empty list is an honest empty
// result (items []), never the fixture demo.
import { useEffect, useState } from 'react';
import { agentCanvasList } from '../bridge/ports/canvas.ts';
import type { CanvasListItem } from '../bridge/ports/canvas.ts';
import { agentCurrentDir } from '../bridge/ports/preview.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import { isTauriAvailable } from './browserPreview.ts';

export type { CanvasListItem };

/** Root (process cwd) → discovered canvases under it. */
export async function loadCanvasList(invoke?: BridgeInvoke): Promise<CanvasListItem[]> {
  const root = await agentCurrentDir(invoke);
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
  useEffect(() => {
    if (!state.live) return;
    let cancelled = false;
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
    // Load once on mount; `live` is fixed for the pane's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return state;
}
