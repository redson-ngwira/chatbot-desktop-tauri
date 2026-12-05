import { useEffect, useState } from 'react';
import { listProjects } from '../../bridge/api';
import type { SavedProject } from '../../bridge/types';

export type { SavedProject } from '../../bridge/types';

export interface SavedProjectsState {
  accountId: string;
  projects: SavedProject[];
  error?: string;
}

/**
 * Saved (recently opened) projects for the account.
 *
 * Mirrors the old `useSavedProjects` surface: returns the settled
 * `{ accountId, projects, error? }` state, or `undefined` while the
 * listing for the current account has not settled. Refetches whenever
 * the open project `root` changes (opening/reopening a project updates
 * the saved list). A failed listing settles with an empty list and
 * `error: 'Saved projects are unavailable.'`.
 *
 * Reopening itself lives in `useCodeFilesNext.reopenProject`, which
 * owns the project-root state a reopen must reset.
 */
export function useSavedProjectsNext(accountId: string, root: string): SavedProjectsState | undefined {
  const [saved, setSaved] = useState<SavedProjectsState | undefined>(undefined);

  useEffect(() => {
    if (!accountId) return;
    let live = true;
    void listProjects(accountId)
      .then((projects) => {
        if (live) setSaved({ accountId, projects });
      })
      .catch(() => {
        if (live) setSaved({ accountId, projects: [], error: 'Saved projects are unavailable.' });
      });
    return () => {
      live = false;
    };
  }, [accountId, root]);

  return saved?.accountId === accountId ? saved : undefined;
}
