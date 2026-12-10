import { useEffect, useState } from 'react';
import { codeBrowsePullRequest, codeListPullRequests } from '../bridge/ports/versioning.ts';
import type { PullRequestRow } from '../bridge/shapes/versioning.ts';
import { useWorkspaceState } from '../app/workspaceRoot.ts';
import { isTauriAvailable } from './browserPreview.ts';
import { loadPullRequestContext, type PullRequestContext } from './prHost.ts';

type Pulls =
  | { state: 'loading' }
  | { state: 'ready'; rows: PullRequestRow[] }
  | { state: 'error'; message: string };

export function usePullRequestList() {
  const live = isTauriAvailable();
  const { root: workspaceRoot } = useWorkspaceState();
  const [scope, setScope] = useState<{ root: string; selectedRoot: string | null; context: PullRequestContext }>();
  const [pulls, setPulls] = useState<Pulls>({ state: 'loading' });
  const [revision, setRevision] = useState(0);
  const [opening, setOpening] = useState<string>();
  const [openError, setOpenError] = useState<string>();
  const selectedScope = scope?.selectedRoot === workspaceRoot ? scope : undefined;

  useEffect(() => {
    if (!live) return;
    let active = true;
    setScope(undefined);
    setPulls({ state: 'loading' });
    setOpenError(undefined);
    const load = async () => {
      const { root, context } = await loadPullRequestContext();
      if (!active) return;
      setScope({ root, selectedRoot: workspaceRoot, context });
      const rows = await codeListPullRequests({ root });
      if (active) setPulls({ state: 'ready', rows });
    };
    void load().catch((error: unknown) => {
      if (active) setPulls({ state: 'error', message: String(error) });
    });
    return () => { active = false; };
  }, [live, workspaceRoot, revision]);

  async function browse(target: { prNumber?: number; baseBranch?: string }) {
    const remote = selectedScope?.context.remote;
    if (!selectedScope || !remote || opening) return;
    setOpening(target.prNumber ? String(target.prNumber) : 'compare');
    setOpenError(undefined);
    try {
      const repository = `${remote.host}/${remote.owner}/${remote.repo}`;
      await codeBrowsePullRequest({ root: selectedScope.root, repository, ...target });
    } catch (error) {
      setOpenError(String(error));
    } finally {
      setOpening(undefined);
    }
  }

  return {
    live, pulls: scope && !selectedScope ? { state: 'loading' } as const : pulls,
    context: selectedScope?.context, root: selectedScope?.root, opening, openError, browse,
    refresh: () => setRevision((value) => value + 1),
  };
}
