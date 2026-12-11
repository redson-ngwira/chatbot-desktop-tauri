// Live-preview pure helpers: scope, bounds, nav status (split from browserPreview).

import { agentCurrentDir, type BridgeInvoke } from '../bridge/ports/preview.ts';
import type { PaneBounds, PreviewStatus } from '../bridge/shapes/preview.ts';
import type { FitMode } from './browserModel.ts';

export interface LivePreviewScope { owner: string; project: string }
export interface LivePreviewState { text: string; error?: boolean }

/** Stage rect as measured in the pane (CSS px == logical px). */
export interface StageRect { left: number; top: number; width: number; height: number }

/** Device-bar 100% width (logical px), centered in the stage. */
export const DEVICE_WIDTH = 412;

/**
 * Child-webview bounds for a stage rect: Fit fills the stage;
 * 100% uses the device width centered horizontally, full stage
 * height. Invisible when the stage is collapsed or hidden.
 */
export function boundsForStage(
  rect: StageRect, visible: boolean, fitMode: FitMode,
): PaneBounds {
  const { left, top, width, height } = rect;
  const w = fitMode === '100%' ? Math.min(DEVICE_WIDTH, width) : width;
  const x = left + (width - w) / 2;
  return {
    x: Math.round(x),
    y: Math.round(top),
    width: Math.round(w),
    height: Math.round(height),
    visible: visible && width >= 1 && height >= 1,
  };
}

/** Epsilon compare (1 logical px) incl. visibility, for emit dedupe. */
export function boundsChanged(a: PaneBounds | null, b: PaneBounds): boolean {
  if (!a) return true;
  return a.visible !== b.visible
    || Math.abs(a.x - b.x) > 1 || Math.abs(a.y - b.y) > 1
    || Math.abs(a.width - b.width) > 1 || Math.abs(a.height - b.height) > 1;
}

/** Nav-chrome state derived from a host status poll. */
export interface NavStatus {
  url: string | null;
  title: string | null;
  loading: boolean;
  loaded: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  blocked: boolean;
}

export function navStatusFrom(status: PreviewStatus | null, wentBack: boolean): NavStatus {
  if (!status) {
    return {
      url: null, title: null, loading: false, loaded: false,
      canGoBack: false, canGoForward: false, blocked: false,
    };
  }
  const loaded = status.phase === 'loaded';
  return {
    url: status.url,
    title: status.title,
    loading: status.loading,
    loaded,
    canGoBack: status.canGoBack,
    // Host cannot probe forward entries; once the user went back
    // in this session, Forward is enabled (history.forward()).
    canGoForward: status.canGoForward || wentBack,
    blocked: status.phase === 'blocked' || status.blockedReason != null,
  };
}

let scopePromise: Promise<LivePreviewScope> | null = null;

/** Pane-owned preview scope: owner constant + process cwd (cached). */
export function resolvePreviewScope(invoke?: BridgeInvoke): Promise<LivePreviewScope> {
  scopePromise ??= agentCurrentDir(invoke)
    .then((project) => ({ owner: 'browser-pane', project }))
    .catch(() => ({ owner: 'browser-pane', project: '/' }));
  return scopePromise;
}

export function isTauriAvailable(): boolean {
  return typeof window !== 'undefined'
    && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
}

/** Host preview ids must be 36-char hex/dash UUID shape. */
export function mintPreviewId(): string {
  const rand = (n: number): string =>
    Array.from(crypto.getRandomValues(new Uint8Array(n)))
      .map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${rand(4)}-${rand(2)}-${rand(2)}-${rand(2)}-${rand(6)}`;
}
