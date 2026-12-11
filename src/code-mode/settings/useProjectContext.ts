import { useEffect, useState } from 'react';
import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import { fetchSettingsContext, type SettingsProjectContext } from '../bridge/ports/context.ts';
import { resolveWorkspaceRoot, useWorkspaceState } from '../app/workspaceRoot.ts';
import { isTauriEnvironment } from '../app/tauriEnv.ts';

export type ProjectContextState =
  | { status: 'unavailable' }
  | { status: 'loading' }
  | { status: 'ready'; context: SettingsProjectContext }
  | { status: 'error'; error: string };

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * `fetchSettingsContext` resolves its root through
 * `agent_current_dir`; answer that one leg from the workspace
 * store (selected root, else cwd fallback) and pass everything
 * else to the Tauri invoker unchanged.
 */
async function settingsInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (command === 'agent_current_dir') return resolveWorkspaceRoot(tauriInvoke) as Promise<T>;
  return tauriInvoke<T>(command, args);
}

/**
 * Real project context for Customize/Marketplace (selected
 * workspace root + `code_project_context`; reloads when the
 * workspace changes). Outside Tauri (browser preview) an honest
 * unavailable state shows instead of fixture data.
 */
export const SKILL_CATALOG_CHANGED = 'redchats:skill-catalog-changed';

export function useProjectContext(root?: string, enabled = true): ProjectContextState {
  const [state, setState] = useState<ProjectContextState>(
    () => (isTauriEnvironment() ? { status: 'loading' } : { status: 'unavailable' }),
  );
  const { root: workspaceRoot } = useWorkspaceState();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener(SKILL_CATALOG_CHANGED, refresh);
    return () => window.removeEventListener(SKILL_CATALOG_CHANGED, refresh);
  }, []);

  useEffect(() => {
    if (!enabled || !isTauriEnvironment()) {
      setState({ status: 'unavailable' });
      return;
    }
    let cancelled = false;
    setState({ status: 'loading' });
    fetchSettingsContext(root ? <T,>(command: string, args?: Record<string, unknown>) =>
      command === 'agent_current_dir' ? Promise.resolve(root as T) : settingsInvoke<T>(command, args) : settingsInvoke)
      .then((context) => {
        if (!cancelled) setState({ status: 'ready', context });
      })
      .catch((e: unknown) => {
        if (!cancelled) setState({ status: 'error', error: errText(e) });
      });
    return () => { cancelled = true; };
  }, [root, workspaceRoot, revision, enabled]);

  return state;
}
