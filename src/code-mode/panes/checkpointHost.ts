// Checkpoint loader for the Changes pane: lists the host's pre-edit
// checkpoints (newest last) and runs restore/delete against the
// resolved workspace root. Pure over an injected invoker so
// `node --test` exercises the wiring with a fake host; inside Tauri
// the default invoker is the real bridge.
import { useEffect, useState } from 'react';
import {
  agentCheckpointDelete, agentCheckpointList, agentCheckpointRestore,
  type CheckpointInfo,
} from '../bridge/ports/checkpoints.ts';
import { resolveProjectRoot } from './projectScope.ts';
import { isTauriAvailable } from './browserPreview.ts';
import { useWorkspaceState } from '../app/workspaceRoot.ts';
import { useFilesChangedRefresh } from './useFilesChangedRefresh.ts';

export { type CheckpointInfo };

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;

export type CheckpointsState =
  | { status: 'loading' }
  | { status: 'ready'; checkpoints: CheckpointInfo[]; workspaceRoot: string | null }
  | { status: 'error'; error: string }
  | { status: 'fixture' };

/** Load checkpoints newest-last (host manifest order), root resolved lazily. */
export async function loadCheckpoints(invoke?: BridgeInvoke): Promise<CheckpointInfo[]> {
  const root = await resolveProjectRoot(invoke);
  return agentCheckpointList({ root }, invoke);
}

/** Restore `id` under the workspace root (host verifies sha256 first). */
export async function restoreCheckpoint(id: string, invoke?: BridgeInvoke): Promise<CheckpointInfo> {
  const root = await resolveProjectRoot(invoke);
  return agentCheckpointRestore({ root, id }, invoke);
}

/** Delete `id` (blob + manifest entry host-side). */
export async function deleteCheckpoint(id: string, invoke?: BridgeInvoke): Promise<boolean> {
  const root = await resolveProjectRoot(invoke);
  return agentCheckpointDelete({ root, id }, invoke);
}

/** React loader: fixture outside Tauri, live list inside; `reloadNonce` refetches. */
export function useCheckpoints(reloadNonce = 0): CheckpointsState {
  const [state, setState] = useState<CheckpointsState>(
    () => (isTauriAvailable() ? { status: 'loading' } : { status: 'fixture' }),
  );
  const { root: workspaceRoot } = useWorkspaceState();
  const fileRevision = useFilesChangedRefresh();
  useEffect(() => {
    if (!isTauriAvailable()) return;
    let cancelled = false;
    setState({ status: 'loading' });
    loadCheckpoints()
      .then((checkpoints) => {
        if (!cancelled) setState({ status: 'ready', checkpoints, workspaceRoot });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({ status: 'error', error: error instanceof Error ? error.message : String(error) });
        }
      });
    return () => { cancelled = true; };
  }, [reloadNonce, workspaceRoot, fileRevision]);
  return state.status === 'ready' && state.workspaceRoot !== workspaceRoot
    ? { status: 'loading' } : state;
}
