/**
 * Pull-request hook — fresh reimplementation for the rewrite tree.
 *
 * Same positional parameters as the previous tree's `usePullRequest`
 * (`accountId`, `projectRoot`) and the same returned surface
 * (`context`, `load`, `open`, `loading`, `publishing`, `error`,
 * `notice`). All Tauri access goes through the bridge
 * (`pullRequestContext` / `openPullRequest`); there is no direct
 * `invoke` here.
 *
 * Behaviour preserved from the previous hook:
 * - Changing account/root resets everything (context, flags, messages)
 *   and invalidates any in-flight response via a generation counter.
 * - `load()` fetches the context (branch, commit, remotes); `open()`
 *   resolves the base/head remotes from the loaded context, drops the
 *   call silently if either cannot be resolved (head needs a push
 *   repository), and otherwise submits
 *   `{ ...selection, branch, commit, baseRepository, pushRepository }`
 *   with the caller's `publish` flag. The bridge's handoff message
 *   becomes `notice`; failures become `error`.
 * - `load` and `open` are mutually exclusive (`loading` / `publishing`
 *   also gate the panel's controls), including same-tick double calls.
 *
 * One deliberate tightening vs. the previous hook: failures are exposed
 * via `Error.message` instead of `String(error)` (no `Error:` prefix);
 * Tauri string rejections are unaffected.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  openPullRequest as runOpenPullRequest,
  pullRequestContext as fetchPullRequestContext,
} from '../../bridge/api';
import type { GitRemote, PullRequestContext, PullRequestSelection } from '../../bridge/types';

export type { GitRemote, PullRequestContext, PullRequestSelection };

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function usePullRequestNext(accountId: string, projectRoot: string) {
  const [context, setContext] = useState<PullRequestContext>();
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const generation = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    setContext(undefined);
    setLoading(false);
    setPublishing(false);
    setError('');
    setNotice('');
    return () => {
      generation.current++;
      busy.current = false;
    };
  }, [accountId, projectRoot]);

  const load = useCallback(async () => {
    if (!accountId || !projectRoot || busy.current) return;
    const current = ++generation.current;
    busy.current = true;
    setContext(undefined);
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const result = await fetchPullRequestContext({ accountId, projectRoot });
      if (current === generation.current) setContext(result);
    } catch (failure) {
      if (current === generation.current) setError(message(failure));
    } finally {
      if (current === generation.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }, [accountId, projectRoot]);

  const open = useCallback(
    async (selection: PullRequestSelection, publish: boolean) => {
      if (!context || busy.current) return;
      const loaded = context;
      const base = loaded.remotes.find((remote) => remote.name === selection.baseRemote);
      const head = loaded.remotes.find((remote) => remote.name === selection.headRemote);
      if (!base || !head?.pushRepository) return;
      const current = ++generation.current;
      busy.current = true;
      setPublishing(true);
      setError('');
      setNotice('');
      try {
        const result = await runOpenPullRequest({
          scope: { accountId, projectRoot },
          request: {
            ...selection,
            branch: loaded.branch,
            commit: loaded.commit,
            baseRepository: base.repository,
            pushRepository: head.pushRepository,
          },
          publish,
        });
        if (current === generation.current) setNotice(result);
      } catch (failure) {
        if (current === generation.current) setError(message(failure));
      } finally {
        if (current === generation.current) {
          busy.current = false;
          setPublishing(false);
        }
      }
    },
    [accountId, projectRoot, context],
  );

  return { context, load, open, loading, publishing, error, notice };
}
