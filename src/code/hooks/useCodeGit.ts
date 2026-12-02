import { useCallback, useEffect, useState } from 'react';
import { gitStatus } from '../api';
import type { GitSummary } from '../types';

export type GitView = 'working' | 'staged';

export function useCodeGit(scope: string) {
  const [result, setResult] = useState<{
    scope: string;
    view: GitView;
    summary: GitSummary | null;
    error: string;
  }>();
  const [view, setView] = useState<GitView>('working');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!scope) return;
    let current = true;
    void gitStatus(view === 'staged')
      .then((summary) => {
        if (current) setResult({ scope, view, summary, error: '' });
      })
      .catch((failure: unknown) => {
        if (current)
          setResult({
            scope,
            view,
            summary: null,
            error: failure instanceof Error ? failure.message : String(failure),
          });
      });
    return () => {
      current = false;
    };
  }, [scope, revision, view]);

  const current = result?.scope === scope && result.view === view ? result : undefined;
  return {
    view,
    setView,
    summary: current?.summary ?? null,
    error: current?.error ?? '',
    refresh,
  };
}
