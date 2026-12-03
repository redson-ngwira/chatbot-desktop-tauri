import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { gitStatus } from '../api';
import type { GitCommitSnapshot, GitSummary } from '../types';

export type GitView = 'working' | 'staged';

export type GitAction =
  | { type: 'stage' | 'unstage'; path: string }
  | { type: 'commit'; snapshot: GitCommitSnapshot; message: string };

export function useCodeGit(scope: string, accountId: string, projectRoot: string) {
  const [result, setResult] = useState<{
    scope: string;
    view: GitView;
    revision: number;
    summary: GitSummary | null;
    error: string;
  }>();
  const activeAction = useRef(false);
  const [mutating, setMutating] = useState(false);
  const [notice, setNotice] = useState<{ scope: string; error?: string; status?: string }>();
  const [view, setView] = useState<GitView>('working');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!scope) return;
    let current = true;
    void gitStatus(view === 'staged')
      .then((summary) => {
        if (current) setResult({ scope, view, revision, summary, error: '' });
      })
      .catch((failure: unknown) => {
        if (current)
          setResult({
            scope,
            view,
            revision,
            summary: null,
            error: failure instanceof Error ? failure.message : String(failure),
          });
      });
    return () => {
      current = false;
    };
  }, [scope, revision, view]);

  async function act(action: GitAction) {
    if (!scope || activeAction.current) return false;
    activeAction.current = true;
    setMutating(true);
    setNotice(undefined);
    try {
      const result = await invoke<{ commit: string | null }>('code_git_action', {
        scope: { accountId, projectRoot }, action,
      });
      if (result.commit) setNotice({ scope, status: `Created commit ${result.commit.slice(0, 10)}.` });
      return true;
    } catch (error) {
      setNotice({ scope, error: error instanceof Error ? error.message : String(error) });
      return false;
    } finally {
      activeAction.current = false;
      setMutating(false);
      refresh();
    }
  }

  const current = result?.scope === scope && result.view === view ? result : undefined;
  return {
    view,
    setView,
    summary: current?.summary ?? null,
    error: current?.error ?? '',
    refresh,
    act,
    mutating,
    refreshing: current?.revision !== revision,
    notice: notice?.scope === scope ? notice : undefined,
  };
}
