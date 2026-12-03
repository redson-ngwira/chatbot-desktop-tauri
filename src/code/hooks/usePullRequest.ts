import { invoke } from '@tauri-apps/api/core';
import { useEffect, useRef, useState } from 'react';

interface GitRemote {
  name: string;
  repository: string;
  pushRepository: string | null;
  defaultBranch: string;
}

interface PullRequestContext {
  branch: string;
  commit: string;
  remotes: GitRemote[];
}

export interface PullRequestSelection {
  baseRemote: string;
  baseBranch: string;
  headRemote: string;
}

export function usePullRequest(accountId: string, projectRoot: string) {
  const [context, setContext] = useState<PullRequestContext>();
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const generation = useRef(0);

  useEffect(() => {
    setContext(undefined);
    setLoading(false);
    setPublishing(false);
    setError('');
    setNotice('');
    return () => { generation.current++; };
  }, [accountId, projectRoot]);

  async function load() {
    if (!accountId || !projectRoot || loading || publishing) return;
    const current = ++generation.current;
    setContext(undefined);
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const result = await invoke<PullRequestContext>('code_pull_request_context', {
        scope: { accountId, projectRoot },
      });
      if (current === generation.current) setContext(result);
    } catch (failure) {
      if (current === generation.current) setError(String(failure));
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }

  async function open(selection: PullRequestSelection, publish: boolean) {
    if (!context || loading || publishing) return;
    const base = context.remotes.find((remote) => remote.name === selection.baseRemote);
    const head = context.remotes.find((remote) => remote.name === selection.headRemote);
    if (!base || !head?.pushRepository) return;
    const current = ++generation.current;
    setPublishing(true);
    setError('');
    setNotice('');
    try {
      const result = await invoke<string>('code_open_pull_request', {
        scope: { accountId, projectRoot },
        request: {
          ...selection,
          branch: context.branch,
          commit: context.commit,
          baseRepository: base.repository,
          pushRepository: head.pushRepository,
        },
        publish,
      });
      if (current === generation.current) setNotice(result);
    } catch (failure) {
      if (current === generation.current) setError(String(failure));
    } finally {
      if (current === generation.current) setPublishing(false);
    }
  }

  return { context, load, open, loading, publishing, error, notice };
}
