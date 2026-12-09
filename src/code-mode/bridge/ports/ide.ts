// IDE handoff wrapper (host contract agent_open_in_editor {path} -> string).
// One-line typed `invoke` delegation mirroring ports/models.ts: the
// invoker is injectable for tests and host rejections propagate
// unchanged (no fabricated success). Only the `main` webview may
// invoke (host label gate).
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { agentCurrentDir } from './preview.ts';

type BridgeInvoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
const defaultInvoke: BridgeInvoke = tauriInvoke;

/** Host result of `agent_open_in_editor` (the opened path, when reported). */
export type OpenInEditorResult = string;

/**
 * Open `path` (an absolute workspace folder) in the user's editor via
 * the host (`agent_open_in_editor {path}`). Rejections propagate so
 * callers can surface the real failure — never a fake success.
 */
export function agentOpenInEditor(
  path: string,
  invoke: BridgeInvoke = defaultInvoke,
): Promise<OpenInEditorResult> {
  return invoke('agent_open_in_editor', { path });
}

/**
 * Absolute workspace path for the handoff. `agent_current_dir` is the
 * registered host command returning the process cwd; the leaf-only
 * folder name the appbar receives is not a path and must never be
 * passed to `agent_open_in_editor`. The invoker is injectable (default:
 * the Tauri bridge) and rejections propagate to the caller.
 */
export function agentWorkspacePath(
  invoke: BridgeInvoke = defaultInvoke,
): Promise<string> {
  return agentCurrentDir(invoke);
}

/**
 * Resolve the workspace path, then open it in the editor. A failure in
 * either leg rejects; the caller decides how to report it honestly.
 */
export async function openWorkspaceInEditor(
  invoke: BridgeInvoke = defaultInvoke,
): Promise<OpenInEditorResult> {
  const path = await agentWorkspacePath(invoke);
  return agentOpenInEditor(path, invoke);
}
