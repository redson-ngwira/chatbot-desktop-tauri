import { useCallback, useState } from 'react';
import { gitStatus } from '../api';
import type { GitSummary } from '../types';

export function useCodeGit() {
  const [summary, setSummary] = useState<GitSummary | null>(null);
  const [error, setError] = useState('');

  const refresh = useCallback(() => {
    void gitStatus()
      .then((value) => {
        setSummary(value);
        setError('');
      })
      .catch((failure: unknown) => {
        setSummary(null);
        setError(failure instanceof Error ? failure.message : String(failure));
      });
  }, []);

  return { summary, error, refresh };
}
