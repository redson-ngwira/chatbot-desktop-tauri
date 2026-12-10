// Pre-edit checkpoint wrappers (host contract agent_checkpoint_*).
// The host snapshots a fenced file's bytes before an edit tool
// writes it; list/restore/delete operate on that manifest under
// the same project root. Only the `main` webview may invoke.
import { invoke as tauriInvoke } from '@tauri-apps/api/core';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

/** One checkpoint manifest entry (Rust `CheckpointInfo`, camelCase). */
export interface CheckpointInfo {
  id: string;
  /** Project-relative path of the checkpointed file. */
  path: string;
  sha256: string;
  sizeBytes: number;
  /** Honest creation label (`unix-<secs since epoch>`). */
  created: string;
}

export function agentCheckpointSnapshot(
  args: { root: string; path: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<CheckpointInfo> {
  return invoke('agent_checkpoint_snapshot', { root: args.root, path: args.path });
}

export function agentCheckpointList(
  args: { root: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<CheckpointInfo[]> {
  return invoke('agent_checkpoint_list', args);
}

export function agentCheckpointRestore(
  args: { root: string; id: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<CheckpointInfo> {
  return invoke('agent_checkpoint_restore', { root: args.root, id: args.id });
}

export function agentCheckpointDelete(
  args: { root: string; id: string },
  invoke: BridgeInvoke = defaultInvoke,
): Promise<boolean> {
  return invoke('agent_checkpoint_delete', args);
}
