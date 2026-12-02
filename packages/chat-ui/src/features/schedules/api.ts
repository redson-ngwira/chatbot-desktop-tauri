import { clientFetch } from '../../shared/lib/client';
import type { Session } from '../../shared/types';
export type { Session } from '../../shared/types';

export type RunState = 'queued' | 'running' | 'completed' | 'failed' | 'interrupted' | 'cancelled';
export type PlanPhase = 'planning' | 'review' | 'executing' | 'paused' | 'finalizing';

export type Run = {
  id: string;
  conversationId: string;
  title: string;
  state: RunState;
  assistantId?: string;
  error?: string;
  cancelRequested: boolean;
  createdAt: number;
  updatedAt: number;
  planPhase?: PlanPhase;
  recoveries?: number;
  outputFiles?: number;
  evidenceRevision?: number;
  approvalPending?: boolean;
};

export function availableModels(session: Session) {
  const unavailable = new Set(
    session.modelCatalog?.filter(({ configured }) => configured === false).map(({ id }) => id),
  );
  return session.models.filter((id) => !unavailable.has(id));
}

export async function workAPI<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await clientFetch(`/api/${path}`, { cache: 'no-store', ...options });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(
      typeof data?.error === 'string' ? data.error : 'Could not connect to Redchats.',
    );
  }
  return response.json() as Promise<T>;
}

export function postWork<T>(path: string, body: object = {}) {
  return workAPI<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
