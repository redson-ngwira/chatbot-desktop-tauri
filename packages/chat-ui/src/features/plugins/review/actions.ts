import { api } from '../../../shared/lib/api';
import { pluginAPI } from '../api';
import type { PluginAction } from '../types';

export type Review = Pick<PluginAction,
  'id' | 'pluginId' | 'pluginName' | 'conversationId' | 'workRunId' |
  'tool' | 'expiresAt' | 'status' | 'result'
> & { argumentsText: string };

export interface Scope {
  conversationId: string;
  runId?: string;
}

const statuses = new Set(['pending', 'running', 'expired', 'complete', 'failed', 'unknown', 'rejected']);

export function belongs(action: Review | PluginAction, scope: Scope) {
  return action && typeof action.id === 'string' && /^[a-z0-9_-]+$/i.test(action.id) &&
    action.conversationId === scope.conversationId &&
    (action.workRunId ?? '') === (scope.runId ?? '') &&
    typeof action.pluginId === 'string' && !!action.pluginId &&
    typeof action.pluginName === 'string' && typeof action.tool === 'string' &&
    Number.isSafeInteger(action.expiresAt) && statuses.has(action.status);
}

export function sameProposal(a: Review, b: Review) {
  return a.id === b.id && a.pluginId === b.pluginId && a.pluginName === b.pluginName &&
    a.tool === b.tool && a.conversationId === b.conversationId &&
    a.workRunId === b.workRunId && a.expiresAt === b.expiresAt &&
    a.argumentsText === b.argumentsText && a.status === b.status;
}

export async function loadReviews(scope: Scope, scoped: boolean, signal: AbortSignal): Promise<Review[]> {
  const conversation = encodeURIComponent(scope.conversationId);
  const run = encodeURIComponent(scope.runId ?? '');
  let items: Review[];
  if (scoped) {
    items = await api<Review[]>(run ? '/work/runs/' + run + '/approvals' :
      '/conversations/' + conversation + '/approvals', { signal, cache: 'no-store' });
  } else {
    const legacy = run
      ? await api<PluginAction[]>('/work/approvals?run=' + run, { signal })
      : await pluginAPI.actions(scope.conversationId, signal);
    items = legacy.filter(item => run || !item.workRunId).map(item => ({
      ...item,
      argumentsText: JSON.stringify(item.arguments, null, 2),
    }));
  }
  if (!Array.isArray(items) || items.some(item => !belongs(item, scope) ||
    (item.status === 'pending' && (typeof item.argumentsText !== 'string' || !item.argumentsText.trim())))) {
    throw new Error('Could not verify these app actions. Refresh the list.');
  }
  return items;
}

export async function decide(scope: Scope, item: Review, choice: 'approve' | 'reject') {
  if (!belongs(item, scope) || item.status !== 'pending' || item.expiresAt <= Date.now()) {
    throw new Error('This approval is no longer available.');
  }
  const receipt = await pluginAPI.decide(item.id, choice);
  if (!belongs(receipt, scope) || receipt.id !== item.id || receipt.pluginId !== item.pluginId ||
      receipt.tool !== item.tool || receipt.status === 'pending' ||
      (choice === 'reject' && receipt.status !== 'rejected')) {
    throw new Error('Could not confirm the decision.');
  }
  return { ...item, argumentsText: '', status: receipt.status, result: receipt.result };
}

export async function readResult(item: Review, signal: AbortSignal) {
  if (item.workRunId || item.status !== 'complete') throw new Error('No confirmed Chat result.');
  const value = await api<{id: string; conversationId: string; result: string}>(
    '/apps/actions/' + encodeURIComponent(item.id) + '/result?conversationId=' +
    encodeURIComponent(item.conversationId), { signal, cache: 'no-store' });
  if (value.id !== item.id || value.conversationId !== item.conversationId ||
      typeof value.result !== 'string') throw new Error('Could not verify the result.');
  return value.result;
}
