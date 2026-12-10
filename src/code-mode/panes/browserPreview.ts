// Live-preview wiring for BrowserPane over the registered host
// preview commands (code_open_preview/control/inspect/status/close
// in bridge/ports/preview.ts). The host preview is a real embedded
// child webview inside the main window, sized/positioned by the
// pane stage rect (logical px); this hook opens/navigates it,
// emits deduplicated bounds, polls status (current URL/title/
// loading/history) into React state, and closes on unmount.
// Outside Tauri (browser dev) launch is a no-op and the pane
// keeps its simulated placeholder text, honestly.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  agentCurrentDir, codeAllowAgentInspection, codeClosePreview, codeControlPreview,
  codeInspectPreview, codeOpenPreview, codePreviewStatus,
} from '../bridge/ports/preview.ts';
import type { PaneBounds, PreviewAction, PreviewOpened, PreviewStatus } from '../bridge/shapes/preview.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import { attachDevPreview, type DevPreview } from '../bridge/ports/devPreview.ts';
import { agentBrowserPick } from '../bridge/ports/browser.ts';
import type { BrowserPick } from '../bridge/ports/browser.ts';
import { pagePointForPercent } from './browserModel.ts';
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

export async function openLivePreview(
  address: string, invoke?: BridgeInvoke, bounds?: PaneBounds,
): Promise<{ scope: LivePreviewScope; opened: PreviewOpened }> {
  const scope = await resolvePreviewScope(invoke);
  const opened = await codeOpenPreview(
    { owner: scope.owner, project: scope.project, id: mintPreviewId(), address, bounds }, invoke);
  return { scope, opened };
}

export async function controlLivePreview(
  scope: LivePreviewScope, action: PreviewAction, invoke?: BridgeInvoke,
): Promise<void> {
  await codeControlPreview({ owner: scope.owner, project: scope.project, action }, invoke);
}

export async function statusLivePreview(
  scope: LivePreviewScope, invoke?: BridgeInvoke,
): Promise<PreviewStatus | null> {
  return codePreviewStatus({ owner: scope.owner, project: scope.project }, invoke);
}

export async function inspectLivePreview(
  scope: LivePreviewScope, invoke?: BridgeInvoke,
): Promise<string> {
  const r = await codeInspectPreview({ owner: scope.owner, project: scope.project }, invoke);
  return `${r.documentWidth}×${r.documentHeight} · loaded ${r.loadMs}ms · console errors ${r.consoleTotal}`;
}

export async function closeLivePreview(
  scope: LivePreviewScope, invoke?: BridgeInvoke,
): Promise<void> {
  try { await codeClosePreview({ owner: scope.owner, project: scope.project }, invoke); }
  catch { /* already closed */ }
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// The host owns one child webview. Finish retiring the old pane before
// another pane opens a replacement with the same browser scope.
let previewLifecycle = Promise.resolve();
function enqueuePreviewLifecycle(operation: () => Promise<void>): void {
  previewLifecycle = previewLifecycle.then(operation, operation);
}

export function useLivePreview() {
  const [state, setState] = useState<LivePreviewState | null>(null);
  const [live, setLive] = useState(false);
  const [status, setStatus] = useState<PreviewStatus | null>(null);
  const [wentBack, setWentBack] = useState(false);
  const scopeRef = useRef<LivePreviewScope | null>(null);
  const generation = useRef(0);
  const boundsRef = useRef<PaneBounds | null>(null);
  // Bounds measured before the preview scope exists (stage mounts
  // and measures on the first rAF, while openPreview's two IPC
  // round-trips are still in flight). They must NOT be consumed by
  // the dedupe ref here: dropping them left the child webview
  // parked hidden forever (blank white pane, live title) until a
  // resize happened to re-emit. Held pending and flushed on launch.
  const pendingBoundsRef = useRef<PaneBounds | null>(null);
  const retirePreview = useCallback(() => {
    generation.current += 1;
    const scope = scopeRef.current;
    scopeRef.current = null;
    if (scope) enqueuePreviewLifecycle(() => closeLivePreview(scope));
  }, []);
  useEffect(() => retirePreview, [retirePreview]);
  // Status poll while live: address-bar URL/title/loading/history.
  useEffect(() => {
    if (!live || !scopeRef.current) return;
    let cancelled = false;
    const scope = scopeRef.current;
    const poll = () => {
      void statusLivePreview(scope)
        .then((s) => { if (!cancelled) setStatus(s); })
        .catch((e: unknown) => {
          if (!cancelled) setState({ text: errText(e), error: true });
        });
    };
    poll();
    const timer = window.setInterval(poll, 1500);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [live]);
  const launch = useCallback((address: string, bounds?: PaneBounds): void => {
    if (!isTauriAvailable()) return;
    const request = ++generation.current;
    boundsRef.current = bounds ?? null;
    if (bounds) pendingBoundsRef.current = bounds;
    enqueuePreviewLifecycle(async () => {
      if (request !== generation.current) return;
      try {
        const { scope, opened } = await openLivePreview(address, undefined, bounds);
        if (request !== generation.current) {
          await closeLivePreview(scope);
          return;
        }
        scopeRef.current = scope; setLive(true); setWentBack(false);
        setState({ text: `Live preview opened — ${opened.origin}` });
        // Flush bounds measured while opening (see pendingBoundsRef).
        const pending = pendingBoundsRef.current;
        pendingBoundsRef.current = null;
        if (pending && boundsChanged(bounds ?? null, pending)) {
          boundsRef.current = pending;
          void controlLivePreview(scope, { kind: 'setBounds', ...pending })
            .catch((e: unknown) => setState({ text: errText(e), error: true }));
        }
      } catch (error) {
        if (request === generation.current) setState({ text: errText(error), error: true });
      }
    });
  }, []);
  const control = async (action: PreviewAction): Promise<void> => {
    if (!scopeRef.current) return;
    if (action.kind === 'back') setWentBack(true);
    if (action.kind === 'navigate') setWentBack(false);
    try { await controlLivePreview(scopeRef.current, action); }
    catch (e) { setState({ text: errText(e), error: true }); }
  };
  /** Emit child bounds when they actually changed (dedupe ref). */
  const setBounds = (bounds: PaneBounds): void => {
    if (!scopeRef.current) {
      // No scope yet: park as pending for the launch flush instead
      // of consuming the dedupe ref (see pendingBoundsRef).
      pendingBoundsRef.current = bounds;
      return;
    }
    if (!boundsChanged(boundsRef.current, bounds)) return;
    boundsRef.current = bounds;
    void controlLivePreview(scopeRef.current, { kind: 'setBounds', ...bounds })
      .catch((e: unknown) => setState({ text: errText(e), error: true }));
  };
  const inspect = async (): Promise<void> => {
    if (!scopeRef.current) return;
    try { setState({ text: await inspectLivePreview(scopeRef.current) }); }
    catch (e) { setState({ text: errText(e), error: true }); }
  };
  const allowAgentInspection = async (conversation: string, allowed: boolean): Promise<void> => {
    if (!scopeRef.current || !status?.url) return;
    try {
      await codeAllowAgentInspection({
        ...scopeRef.current, previewId: status.id, expectedUrl: status.url, conversation, allowed,
      });
      setState(null);
      setStatus((current) => current?.id === status.id && current.url === status.url
        ? { ...current, inspectionConversation: allowed ? conversation : null }
        : current);
    } catch (error) {
      setState({ text: errText(error), error: true });
    }
  };
  const attachServer = async (server: DevPreview): Promise<void> => {
    if (!scopeRef.current || !status?.url) return;
    await attachDevPreview(server, {
      ...scopeRef.current, previewId: status.id, expectedUrl: status.url,
    });
    setStatus((current) => current?.id === status.id && current.url === status.url
      ? { ...current, inspectionConversation: server.sessionId }
      : current);
  };
  const close = (): void => {
    retirePreview();
    boundsRef.current = null; pendingBoundsRef.current = null;
    setLive(false); setStatus(null); setWentBack(false); setState(null);
  };
  const nav = navStatusFrom(status, wentBack);
  return { state, live, launch, control, inspect, allowAgentInspection, attachServer, close, status, nav, setBounds };
}

// ---- annotate element pick (agent_browser_pick over the CDP driver) ----

/** Screenshot-relative annotate point (percent of the captured image). */
export interface AnnotatePickPoint { xPct: number; yPct: number }
/** Screenshot viewport in CSS pixels (the screenshot DTO's width/height). */
export interface ViewportSize { width: number; height: number }

/**
 * Resolve the real element at a screenshot point: map percents to CSS
 * page pixels (see pagePointForPercent) and call `agent_browser_pick`
 * on the shared CDP driver page the screenshot was captured from.
 * Null on missing viewport, host absence, or any pick failure — the
 * caller falls back to the honest screenshot-point label.
 */
export async function pickElementForPoint(
  xPct: number, yPct: number,
  viewport: ViewportSize | null | undefined,
  invoke?: BridgeInvoke,
): Promise<BrowserPick | null> {
  const point = pagePointForPercent(xPct, yPct, viewport);
  if (!point) return null;
  try { return await agentBrowserPick(point, invoke); }
  catch { return null; }
}

/**
 * Annotate draft point + element-identity state. `setPoint` mirrors the
 * pane's point setter (clearing resets identity); in Tauri with known
 * screenshot dims it also resolves the picked element, seq-guarded so
 * rapid re-clicks ignore stale resolutions. Outside Tauri (or without
 * dims) no pick is attempted and the point label stands.
 */
export function useElementPick(viewport: ViewportSize | null | undefined) {
  const [point, setPointState] = useState<AnnotatePickPoint | null>(null);
  const [pick, setPick] = useState<BrowserPick | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickFailed, setPickFailed] = useState(false);
  const seqRef = useRef(0);
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const setPoint = (next: AnnotatePickPoint | null): void => {
    setPointState(next);
    const seq = (seqRef.current += 1);
    setPick(null); setPickFailed(false); setPicking(false);
    const vp = viewportRef.current;
    if (!next || !vp?.width || !vp?.height || !isTauriAvailable()) return;
    setPicking(true);
    void pickElementForPoint(next.xPct, next.yPct, vp).then((resolved) => {
      if (seqRef.current !== seq) return;
      setPicking(false);
      if (resolved) setPick(resolved); else setPickFailed(true);
    });
  };
  return { point, setPoint, pick, picking, pickFailed };
}
