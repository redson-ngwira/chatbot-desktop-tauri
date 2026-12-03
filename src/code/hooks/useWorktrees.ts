import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface GitWorktree {
  path: string;
  branch: string;
  primary: boolean;
  active: boolean;
}

export type WorktreeAction = { type: 'create'; name: string } | { type: 'open'; path: string };

export function useWorktrees(accountId: string, projectRoot: string, visible: boolean) {
  const [items, setItems] = useState<GitWorktree[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef(0);

  const refresh = useCallback(() => {
    if (!visible || !projectRoot || !accountId) return;
    const generation = ++request.current;
    setError('');
    setLoading(true);
    void invoke<GitWorktree[]>('code_worktrees', { scope: { accountId, projectRoot } })
      .then((result) => {
        if (generation === request.current) setItems(result);
      })
      .catch((problem: unknown) => {
        if (generation === request.current) {
          setItems([]);
          setError(problem instanceof Error ? problem.message : String(problem));
        }
      })
      .finally(() => {
        if (generation === request.current) setLoading(false);
      });
  }, [accountId, projectRoot, visible]);

  useEffect(() => {
    setItems([]);
    setError('');
    setLoading(false);
    refresh();
    return () => { request.current++; };
  }, [refresh]);

  return { items, error, loading, refresh };
}
