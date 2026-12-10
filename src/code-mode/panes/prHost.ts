// Repository context shared by the pull request pane and bridge tests.
import {
  codeOpenPullRequest, codePullRequestContext,
} from '../bridge/ports/versioning.ts';
import type { PullRequestContext } from '../bridge/shapes/versioning.ts';
import type { BridgeInvoke } from '../bridge/ports/preview.ts';
import { resolveWorkspaceRoot } from '../app/workspaceRoot.ts';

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

export const PR_LIST_HOST_NOTE =
  'The desktop lists recent pull requests for the selected GitHub repository.';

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
