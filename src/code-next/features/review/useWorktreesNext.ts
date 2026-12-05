/**
 * Git worktree hook — fresh reimplementation for the rewrite tree.
 *
 * Same positional parameters as the previous tree's `useWorktrees`
 * (`accountId`, `projectRoot`, `visible`) and the same listing surface
 * (`items`, `error`, `loading`, `refresh`). All Tauri access goes
 * through the bridge (`listWorktrees` / `switchWorktree`); there is no
 * direct `invoke` here.
 *
 * Behaviour preserved from the previous hook:
 * - Listing only runs while `visible` and both ids are set; changing any
 *   of them clears the list/error and reloads (or stays idle hidden).
 * - A generation counter drops stale responses, including across
 *   unmount; a failed load clears the list and surfaces the message.
 *
 * Extension vs. the previous hook, which only listed: `switchWorktree`
 * now lives here too (previously it sat in the files hook). It calls the
 * bridge `switchWorktree` with `{ accountId, projectRoot }` and resolves
 * the selected worktree's new root path, or `null` on failure (the
 * failure message is exposed via `error` and the list is refreshed).
 * While a switch is running `switching` is true and further calls are
 * dropped. On success the optional `onSwitched(root)` callback — if the
 * shell provided one — is invoked with the new root; the hook itself
 * does not change the caller's project root, and does not re-list under
 * the old scope (the root change re-triggers the effect above).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { listWorktrees, switchWorktree as runSwitchWorktree } from '../../bridge/api';
import type { GitWorktree, Worktree, WorktreeAction } from '../../bridge/types';

export type { GitWorktree, Worktree, WorktreeAction };

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useWorktreesNext(
  accountId: string,
  projectRoot: string,
  visible: boolean,
  onSwitched?: (root: string) => void,
) {
  const [items, setItems] = useState<Worktree[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [switching, setSwitching] = useState(false);
  const request = useRef(0);
  const switchingRef = useRef(false);
  const switchedRef = useRef(onSwitched);

  useEffect(() => {
    switchedRef.current = onSwitched;
  });

  const refresh = useCallback(() => {
    if (!visible || !projectRoot || !accountId) return;
    const generation = ++request.current;
    setError('');
    setLoading(true);
    void listWorktrees({ accountId, projectRoot })
      .then((result) => {
        if (generation === request.current) setItems(result);
      })
      .catch((problem: unknown) => {
        if (generation === request.current) {
          setItems([]);
          setError(message(problem));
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
    return () => {
      request.current++;
    };
  }, [refresh]);

  const switchWorktree = useCallback(
    async (action: WorktreeAction): Promise<string | null> => {
      if (!accountId || !projectRoot || switchingRef.current) return null;
      const generation = request.current;
      switchingRef.current = true;
      setSwitching(true);
      setError('');
      try {
        const root = await runSwitchWorktree({
          scope: { accountId, projectRoot },
          action,
        });
        switchedRef.current?.(root);
        return root;
      } catch (problem) {
        if (generation === request.current) {
          // Refresh first (it clears the error synchronously), then put
          // the switch failure back so it stays visible after the load.
          refresh();
          setError(message(problem));
        }
        return null;
      } finally {
        switchingRef.current = false;
        setSwitching(false);
      }
    },
    [accountId, projectRoot, refresh],
  );

  return { items, error, loading, refresh, switching, switchWorktree };
}
