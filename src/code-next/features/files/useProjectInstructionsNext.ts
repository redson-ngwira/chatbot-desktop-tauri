import { useCallback, useEffect, useState } from 'react';
import { projectContext } from '../../bridge/api';
import type { ProjectContext } from '../../bridge/types';

/**
 * Project instruction files (AGENTS.md et al.) for a directory.
 *
 * Mirrors the old `useProjectInstructions` returned surface:
 * `{ sources, notices, error, loading, refresh }`. `scope` is the
 * opaque task scope string gating the load (no load while empty or
 * while `enabled` is false); an unsettled load reports `loading`
 * with empty sources/notices and no error.
 */
export function useProjectInstructionsNext(scope: string, directory: string, enabled: boolean) {
  const [result, setResult] = useState<
    { key: string; value?: ProjectContext; error?: string } | undefined
  >(undefined);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const key = JSON.stringify([scope, directory, revision]);

  useEffect(() => {
    if (!scope || !enabled) return;
    let live = true;
    void projectContext({ directory, paths: [], includeInstructions: true })
      .then((value) => {
        if (live) setResult({ key, value });
      })
      .catch((error: unknown) => {
        if (live) setResult({ key, error: error instanceof Error ? error.message : String(error) });
      });
    return () => {
      live = false;
    };
  }, [scope, directory, enabled, key]);

  const settled = enabled && result?.key === key ? result : undefined;
  return {
    sources: settled?.value?.instructions ?? [],
    notices: settled?.value?.notices ?? [],
    error: settled?.error,
    loading: !!scope && enabled && !settled,
    refresh,
  };
}
