// Tauri environment detection + default invoke/listen (extracted from
// tauriDataSource.ts for the file-size budget). No prior `__TAURI__`
// pattern in src/ (grep 2026-12-08), first home here.
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { listen as tauriListen } from '@tauri-apps/api/event';

/** Same invoke shape as bridge ports (ports/preview.ts BridgeInvoke). */
export type TauriInvokeFn = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
export type TauriListenFn = (eventName: string, handler: (event: { payload: unknown }) => void) => Promise<() => void>;

export function isTauriEnvironment(explicit?: boolean): boolean {
  if (explicit !== undefined) return explicit;
  const g = globalThis as { __TAURI_INTERNALS__?: unknown; __TAURI__?: unknown };
  return g.__TAURI_INTERNALS__ !== undefined || g.__TAURI__ !== undefined;
}

export const defaultInvoke: TauriInvokeFn = tauriInvoke;
export const defaultListen: TauriListenFn = async (eventName, handler) => {
  const unlisten = await tauriListen<unknown>(eventName, (event) => handler(event));
  return unlisten;
};
