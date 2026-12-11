import { useEffect, useState } from 'react';
import { codeListDirectory } from '../bridge/ports/projects.ts';
import type { DirectoryPage } from '../bridge/shapes/project.ts';
import { resolveProjectRoot } from './projectScope.ts';

type DirectoryState =
  | { status: 'loading' }
  | { status: 'ready'; page: DirectoryPage }
  | { status: 'error'; message: string };

export function useWorkspaceDirectory(path: string, revision: number, enabled: boolean, workspace?: string): DirectoryState {
  const [loaded, setLoaded] = useState<{ path: string; state: DirectoryState } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    void (workspace ? Promise.resolve(workspace) : resolveProjectRoot())
      .then((root) => codeListDirectory({ root, path }))
      .then((page) => {
        if (current) setLoaded({ path, state: { status: 'ready', page } });
      })
      .catch((error: unknown) => {
        if (current) setLoaded({
          path, state: { status: 'error', message: error instanceof Error ? error.message : String(error) },
        });
      });
    return () => { current = false; };
  }, [path, revision, enabled, workspace]);

  return loaded?.path === path ? loaded.state : { status: 'loading' };
}
