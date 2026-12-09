// Browser wrappers (host contract agent_browser_*). The pane navigates
// and screenshots through here; pick resolves annotate element identity
// (via browserPreview.pickElementForPoint); devices stays typed/unused.
// Only the `main` webview may invoke (host label gate, B-S12).

import { invoke as tauriInvoke } from '@tauri-apps/api/core';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

export interface BrowserDevice {
  name: string;
  width: number;
  height: number;
  dpr: number;
  mobile: boolean;
}

export interface BrowserNavigateResult {
  url: string;
  title: string;
}

export interface BrowserScreenshot {
  device: string;
  width: number;
  height: number;
  byteLen: number;
  pngBase64: string;
}

export interface BrowserPickRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BrowserPick {
  selector: string;
  tag: string;
  text: string;
  rect: BrowserPickRect;
}

export function agentBrowserDevices(
  invoke: BridgeInvoke = defaultInvoke,
): Promise<BrowserDevice[]> {
  return invoke('agent_browser_devices', {});
}

export function agentBrowserNavigate(
  args: { url: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<BrowserNavigateResult> {
  return invoke('agent_browser_navigate', { url: args.url });
}

export function agentBrowserScreenshot(
  args: { deviceName?: string } = {},
  invoke: BridgeInvoke = defaultInvoke,
): Promise<BrowserScreenshot> {
  return invoke('agent_browser_screenshot', { deviceName: args.deviceName });
}

export function agentBrowserPick(
  args: { x: number; y: number },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<BrowserPick> {
  return invoke('agent_browser_pick', { x: args.x, y: args.y });
}
