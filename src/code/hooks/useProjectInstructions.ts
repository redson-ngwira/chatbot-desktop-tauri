import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { ProjectContext } from '../types';

export function useProjectInstructions(scope: string, directory: string, enabled: boolean) {
  const [result, setResult] = useState<{ key: string; value?: ProjectContext; error?: string }>();
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const key = JSON.stringify([scope, directory, revision]);

  useEffect(() => {
    if (!scope || !enabled) return;
    let current = true;
    void invoke<ProjectContext>('code_project_context', {
      directory,
      paths: [],
      includeInstructions: true,
    })
      .then((value) => {
        if (current) setResult({ key, value });
      })
      .catch((error: unknown) => {
        if (current) setResult({ key, error: String(error) });
      });
    return () => {
      current = false;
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
