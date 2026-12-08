// Preview wrappers (B-F1: 4 firm commands). The landed preview
// surface is pull-based (RP-F8): open/control/inspect/close are
// unary commands and inspection drains a validated report — no
// push `Channel` parameter exists on these commands, so B-F4's
// channel typing and B-S13's listener-teardown fixture have no
// channel to bind to here. Lifecycle is owned Rust-side: closing
// tears the session down, and a late inspect after close is a Rust
// refusal surfaced as a rejected promise, never a retained event.
// Only the `main` webview may invoke (host label gate, B-S12).

import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type {
  InspectReport,
  PreviewAction,
  PreviewClose,
  PreviewControl,
  PreviewOpened,
} from '../shapes/preview.ts';

export type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

export function codeOpenPreview(
  args: { owner: string; project: string; id: string; address: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<PreviewOpened> {
  return invoke('code_open_preview', {
    owner: args.owner,
    project: args.project,
    id: args.id,
    address: args.address,
  });
}

export function codeControlPreview(
  args: { owner: string; project: string; action: PreviewAction },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<PreviewControl> {
  return invoke('code_control_preview', {
    owner: args.owner,
    project: args.project,
    action: args.action,
  });
}

export function codeInspectPreview(
  args: { owner: string; project: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<InspectReport> {
  return invoke('code_inspect_preview', {
    owner: args.owner,
    project: args.project,
  });
}

/** Process working directory (absolute preview scope key). */
export function agentCurrentDir(
  invoke: BridgeInvoke = defaultInvoke,
): Promise<string> {
  return invoke('agent_current_dir', {});
}

export function codeClosePreview(
  args: { owner: string; project: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<PreviewClose> {
  return invoke('code_close_preview', {
    owner: args.owner,
    project: args.project,
  });
}
