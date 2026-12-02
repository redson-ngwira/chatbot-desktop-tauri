import { useCallback, useEffect, useState } from 'react';
import { gitStatus } from '../api';
import type { GitSummary } from '../types';

export function useCodeGit(scope: string) {
  const [result, setResult] = useState<{
    scope: string;
    summary: GitSummary | null;
    error: string;
  }>();
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!scope) return;
    let current = true;
    void gitStatus()
      .then((summary) => {
        if (current) setResult({ scope, summary, error: '' });
      })
      .catch((failure: unknown) => {
        if (current)
          setResult({
            scope,
            summary: null,
            error: failure instanceof Error ? failure.message : String(failure),
          });
      });
    return () => {
      current = false;
    };
  }, [scope, revision]);

  return {
    summary: result?.scope === scope ? result.summary : null,
    error: result?.scope === scope ? result.error : '',
    refresh,
  };
}
