/**
 * Git status/action hook — fresh reimplementation for the rewrite tree.
 *
 * Same positional parameters as the previous tree's `useCodeGit`
 * (`scope`, `accountId`, `projectRoot`) and the same core returned
 * surface (`view`, `setView`, `summary`, `error`, `refresh`, `act`,
 * `mutating`, `refreshing`, `notice`), so older single-view consumers can
 * swap hooks at cutover. All Tauri access goes through the bridge
 * (`gitStatus` / `gitAction`); there is no direct `invoke` here.
 *
 * Deliberate extension for `ReviewPaneNext`, which renders the working
 * tree and the Git index side by side and needs the action under the
 * prop name `onGitAction`:
 * - Both summaries are fetched on every load — `workingTree` from
 *   `gitStatus(false)` and `staged` from `gitStatus(true)` — instead of
 *   the previous one-view-at-a-time fetch. The two are independent: if
 *   one fails its summary is `null` and its message is kept separately,
 *   while the other still renders.
 * - `summary` / `error` remain as the currently selected `view`'s slice
 *   of those two results (`setView` no longer triggers a fetch).
 * - `gitError` is the combined load failure (`''` when both succeeded),
 *   ready to pass as the pane's `gitError` prop.
 * - `onGitAction` is an alias of `act`, matching the pane's prop name.
 *
 * Behaviour preserved from the previous hook:
 * - Results are keyed by scope (and account/root): a load for a previous
 *   scope never surfaces under a new one, and `notice` is likewise only
 *   exposed while its scope is current.
 * - `act` is single-flight (`mutating`); a commit result becomes the
 *   notice `Created commit <first 10 chars>.`, failures become the
 *   notice `error`, and the status is refreshed after every attempt.
 *   `act` resolves `true`/`false` so the pane can clear its commit
 *   message only on success.
 * - `refreshing` is true while the current scope/revision has no result
 *   yet (the previous summaries stay visible during a refresh).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { gitAction as runGitAction, gitStatus } from '../../bridge/api';
import type { GitAction, GitSummary } from '../../bridge/types';

export type { GitAction };

export type GitView = 'working' | 'staged';

export interface GitNotice {
  scope: string;
  error?: string;
  status?: string;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface GitResults {
  /** Scope + account + root the results belong to (NUL-joined). */
  key: string;
  revision: number;
  working: GitSummary | null;
  staged: GitSummary | null;
  workingError: string;
  stagedError: string;
}

export function useCodeGitNext(scope: string, accountId: string, projectRoot: string) {
  const [result, setResult] = useState<GitResults>();
  const [notice, setNotice] = useState<GitNotice>();
  const [view, setView] = useState<GitView>('working');
  const [loadRevision, setLoadRevision] = useState(0);
  const [mutating, setMutating] = useState(false);
  const activeAction = useRef(false);

  const refresh = useCallback(() => setLoadRevision((value) => value + 1), []);

  const key = `${scope}\0${accountId}\0${projectRoot}`;

  useEffect(() => {
    if (!scope) return;
    let current = true;
    void Promise.allSettled([gitStatus(false), gitStatus(true)]).then(([working, staged]) => {
      if (!current) return;
      setResult({
        key,
        revision: loadRevision,
        working: working.status === 'fulfilled' ? working.value : null,
        staged: staged.status === 'fulfilled' ? staged.value : null,
        workingError: working.status === 'rejected' ? message(working.reason) : '',
        stagedError: staged.status === 'rejected' ? message(staged.reason) : '',
      });
    });
    return () => {
      current = false;
    };
  }, [key, scope, loadRevision]);

  const act = useCallback(
    async (action: GitAction): Promise<boolean> => {
      if (!scope || activeAction.current) return false;
      const actionScope = scope;
      activeAction.current = true;
      setMutating(true);
      setNotice(undefined);
      try {
        const { commit } = await runGitAction({
          scope: { accountId, projectRoot },
          action,
        });
        if (commit) {
          setNotice({ scope: actionScope, status: `Created commit ${commit.slice(0, 10)}.` });
        }
        return true;
      } catch (error) {
        setNotice({ scope: actionScope, error: message(error) });
        return false;
      } finally {
        activeAction.current = false;
        setMutating(false);
        refresh();
      }
    },
    [scope, accountId, projectRoot, refresh],
  );

  const current = result?.key === key ? result : undefined;
  const workingTree = current?.working ?? null;
  const staged = current?.staged ?? null;
  const workingError = current?.workingError ?? '';
  const stagedError = current?.stagedError ?? '';

  return {
    view,
    setView,
    summary: view === 'staged' ? staged : workingTree,
    error: view === 'staged' ? stagedError : workingError,
    gitError: workingError || stagedError,
    workingTree,
    staged,
    refresh,
    act,
    onGitAction: act,
    mutating,
    refreshing: current?.revision !== loadRevision,
    notice: notice?.scope === scope ? notice : undefined,
  };
}
