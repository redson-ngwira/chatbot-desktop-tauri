// Canvas list wrapper (host contract agent_canvas_list in
// src-tauri/src/agent/canvas.rs). Discovery only: the host returns
// the canvas artifacts found under `root` (path/component/
// title); it does not render or execute them. Only the `main`
// webview may invoke (host label gate, B-S12).

import { invoke as tauriInvoke } from '@tauri-apps/api/core';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

/** One discovered canvas (mirrors `CanvasListItem` in canvas.rs). */
export interface CanvasListItem {
  path: string;
  component: string | null;
  title: string | null;
  /** From `~/.redchats/projects/<slug>/canvases` instead of the project. */
  home?: boolean;
}

export function agentCanvasList(
  args: { root: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<CanvasListItem[]> {
  return invoke('agent_canvas_list', { root: args.root });
}

/** Persisted `useCanvasState` values (`.canvas.data.json` sidecar). */
export function agentCanvasDataRead(
  args: { root: string; path: string; home: boolean },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<Record<string, unknown>> {
  return invoke('agent_canvas_data_read', { root: args.root, path: args.path, home: args.home });
}

export function agentCanvasDataWrite(
  args: { root: string; path: string; home: boolean; data: Record<string, unknown> },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<void> {
  return invoke('agent_canvas_data_write', { root: args.root, path: args.path, home: args.home, data: args.data });
}

/** Read one home-library canvas source (fenced host-side). */
export function agentCanvasReadHome(
  args: { root: string; path: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<string> {
  return invoke('agent_canvas_read_home', { root: args.root, path: args.path });
}
