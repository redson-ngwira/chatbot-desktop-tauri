// Pull Requests pane host glue: resolves the project root via the
// workspace store (`app/workspaceRoot.ts`), loads the real PR
// context via
// `code_pull_request_context`, and opens the assembled PR URL via
// `code_open_pull_request` + `window.open` (the host only assembles
// the URL, it never spawns a browser). Outside Tauri the pane
// keeps its fixture empty state, honestly — `live` is false and
// no host is called.
import { useCallback, useEffect, useState } from 'react';
import {
  codeOpenPullRequest, codePullRequestContext,
} from '../bridge/ports/versioning.ts';
import type { PullRequestContext } from '../bridge/shapes/versioning.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import { resolveWorkspaceRoot, useWorkspaceState } from '../app/workspaceRoot.ts';
import { isTauriAvailable } from './browserPreview.ts';

export type { PullRequestContext };

/** Root (selected workspace) → pinned branch/head/remote PR context. */
export async function loadPullRequestContext(
  invoke?: BridgeInvoke,
): Promise<{ root: string; context: PullRequestContext }> {
  const root = await resolveWorkspaceRoot(invoke);
  const context = await codePullRequestContext({ root }, invoke);
  return { root, context };
}

/** Root (selected workspace) → assembled open/archive PR URL (no browser spawn host-side). */
export async function openPullRequestUrl(invoke?: BridgeInvoke): Promise<string> {
  const root = await resolveWorkspaceRoot(invoke);
  const result = await codeOpenPullRequest({ root }, invoke);
  return result.url;
}

/**
 * The host supplies branch/head/upstream/remote context and an opener
 * URL, but no list of an agent's pull requests. The pane says so
 * instead of claiming an empty PR list (which would be fabricated).
 */
export const PR_LIST_HOST_NOTE =
  'The desktop host provides pull request context for this checkout, not an agent pull-request list.';

/** Search filters the context rows above (label/value), not a PR list. */
export const PR_CONTEXT_NO_MATCH = 'No pull request context fields match your search.';

export interface PrContextRow {
  label: string;
  value: string;
}

/** Display rows for the fields actually present in the context. */
export function prContextRows(ctx: PullRequestContext): PrContextRow[] {
  const rows: PrContextRow[] = [];
  if (ctx.branch) rows.push({ label: 'Branch', value: ctx.branch });
  if (ctx.baseBranch) rows.push({ label: 'Base branch', value: ctx.baseBranch });
  if (ctx.headSha) rows.push({ label: 'Head', value: ctx.headSha });
  if (ctx.upstream) rows.push({ label: 'Upstream', value: ctx.upstream });
  if (ctx.remote) {
    rows.push({
      label: 'Remote',
      value: `${ctx.remote.host}/${ctx.remote.owner}/${ctx.remote.repo}`,
    });
  } else if (ctx.remoteName) {
    rows.push({ label: 'Remote', value: ctx.remoteName });
  }
  return rows;
}

/** Honest reason text when the PR opener is disabled; null when openable. */
export function prDisabledText(ctx: PullRequestContext): string | null {
  if (ctx.canOpen) return null;
  switch (ctx.disabledReason) {
    case 'detachedHead': return 'Detached HEAD — no branch to open a pull request from.';
    case 'noRemote': return 'No git remote configured.';
    case 'remoteNotGitHub': return 'Remote is not on GitHub.';
    case 'missingHeadSha': return 'No HEAD commit found.';
    default: return 'A pull request cannot be opened from this checkout.';
  }
}

/** Case-insensitive filter over row label/value; blank keeps all. */
export function filterPrRows(rows: readonly PrContextRow[], query: string): PrContextRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...rows];
  return rows.filter((row) =>
    row.label.toLowerCase().includes(q) || row.value.toLowerCase().includes(q));
}

export interface PullRequestHostState {
  /** True inside the Tauri shell (host data, not fixtures). */
  live: boolean;
  loading: boolean;
  error: string | null;
  context: PullRequestContext | null;
  opening: boolean;
  openError: string | null;
  openPr: () => void;
}

export function usePullRequestHost(): PullRequestHostState {
  const [live] = useState(isTauriAvailable);
  const [loading, setLoading] = useState(live);
  const [error, setError] = useState<string | null>(null);
  const [context, setContext] = useState<PullRequestContext | null>(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const { root: workspaceRoot } = useWorkspaceState();

  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    loadPullRequestContext()
      .then(({ context: ctx }) => {
        if (!cancelled) { setContext(ctx); setLoading(false); }
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, [live, workspaceRoot]);

  const openPr = useCallback(() => {
    if (opening) return;
    setOpening(true);
    setOpenError(null);
    openPullRequestUrl()
      .then((url) => {
        if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer');
      })
      .catch((e: unknown) => {
        setOpenError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setOpening(false));
  }, [opening]);

  return { live, loading, error, context, opening, openError, openPr };
}
