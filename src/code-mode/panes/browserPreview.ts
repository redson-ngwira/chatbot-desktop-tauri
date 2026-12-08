// Live-preview wiring for BrowserPane over the registered host
// preview commands (code_open_preview/control/inspect/close in
// bridge/ports/preview.ts). The host preview is a real webview
// WINDOW owned Rust-side (1200x800, origin-locked); this hook
// opens/controls/inspects/closes it and mirrors status into
// React state. Outside Tauri (browser dev) launch is a no-op and
// the pane keeps its simulated placeholder text, honestly.
import { useEffect, useRef, useState } from 'react';
import {
  agentCurrentDir, codeClosePreview, codeControlPreview,
  codeInspectPreview, codeOpenPreview,
} from '../bridge/ports/preview.ts';
import type { PreviewAction, PreviewOpened } from '../bridge/shapes/preview.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';

export interface LivePreviewScope { owner: string; project: string }
export interface LivePreviewState { text: string; error?: boolean }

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
  address: string, invoke?: BridgeInvoke,
): Promise<{ scope: LivePreviewScope; opened: PreviewOpened }> {
  const scope = await resolvePreviewScope(invoke);
  const opened = await codeOpenPreview(
    { owner: scope.owner, project: scope.project, id: mintPreviewId(), address }, invoke);
  return { scope, opened };
}

export async function controlLivePreview(
  scope: LivePreviewScope, action: PreviewAction, invoke?: BridgeInvoke,
): Promise<void> {
  await codeControlPreview({ owner: scope.owner, project: scope.project, action }, invoke);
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

export function useLivePreview() {
  const [state, setState] = useState<LivePreviewState | null>(null);
  const [live, setLive] = useState(false);
  const scopeRef = useRef<LivePreviewScope | null>(null);
  useEffect(() => () => {
    if (scopeRef.current) void closeLivePreview(scopeRef.current);
  }, []);
  const launch = (address: string): void => {
    if (!isTauriAvailable()) return;
    void openLivePreview(address)
      .then(({ scope, opened }) => {
        scopeRef.current = scope; setLive(true);
        setState({ text: `Live preview opened — ${opened.origin}` });
      })
      .catch((e: unknown) => setState({ text: errText(e), error: true }));
  };
  const control = async (action: PreviewAction): Promise<void> => {
    if (!scopeRef.current) return;
    try { await controlLivePreview(scopeRef.current, action); }
    catch (e) { setState({ text: errText(e), error: true }); }
  };
  const inspect = async (): Promise<void> => {
    if (!scopeRef.current) return;
    try { setState({ text: await inspectLivePreview(scopeRef.current) }); }
    catch (e) { setState({ text: errText(e), error: true }); }
  };
  const close = (): void => {
    if (scopeRef.current) void closeLivePreview(scopeRef.current);
    scopeRef.current = null; setLive(false); setState(null);
  };
  return { state, live, launch, control, inspect, close };
}
