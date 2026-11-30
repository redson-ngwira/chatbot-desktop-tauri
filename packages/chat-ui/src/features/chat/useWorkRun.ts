import { useCallback, useEffect, useRef, useState } from 'react';
import { workspace } from '../../shared/graphql/workspace';
import { APIError, api, post } from '../../shared/lib/api';
import type { Chat } from '../../shared/types';

export type WorkRun = {
  id: string;
  conversationId: string;
  title: string;
  state: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'interrupted';
  assistantId?: string;
  error?: string;
  cancelRequested?: boolean;
  recoveries?: number;
  createdAt?: number;
  updatedAt?: number;
  outputFiles?: number;
  evidenceRevision?: number;
  approvalPending?: boolean;
  planPhase?: 'planning' | 'review' | 'executing' | 'paused' | 'finalizing';
};

const active = (run: WorkRun | null) => run?.state === 'queued' || run?.state === 'running';
const runPath = (id: string) => `/conversations/${encodeURIComponent(id)}/work`;

export function useWorkRun(
  conversationId: string,
  enabled: boolean,
  onSaved: (chat: Chat) => void,
  linkedRun = '',
) {
  const [run, setRun] = useState<WorkRun | null>(null);
  const [checkedConversation, setCheckedConversation] = useState('');
  const [pending, setPending] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const request = useRef<{ body: string; key: string }>(undefined);
  const saved = useRef(onSaved);
  const generation = useRef(0);
  saved.current = onSaved;
  const refreshRun = useCallback(() => {
    generation.current++;
    setRefresh((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!conversationId || !enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let loaded = '';
    let checking = false;
    setError('');
    async function check() {
      if (signal.aborted || checking || document.visibilityState === 'hidden') return;
      checking = true;
      const version = generation.current;
      let again = true;
      let delay = 1500;
      try {
        const selected =
          linkedRun && new URLSearchParams(location.search).get('run') === linkedRun
            ? await api<WorkRun>(`/work/runs/${encodeURIComponent(linkedRun)}`, { signal }).catch(
                (err) => {
                  if (err instanceof APIError && err.status === 404) return null;
                  throw err;
                },
              )
            : null;
        const next =
          selected?.conversationId === conversationId
            ? selected
            : await api<WorkRun | null>(runPath(conversationId), { signal });
        if (signal.aborted) return;
        if (version !== generation.current) return;
        setRun(next);
        setCheckedConversation(conversationId);
        setError('');
        const complete = !active(next);
        if (
          next?.planPhase === 'review' ||
          next?.planPhase === 'paused' ||
          (next?.state === 'queued' && next.approvalPending)
        )
          delay = 5000;
        const stamp =
          next && (complete || next.assistantId)
            ? `${next.id}:${next.state}:${next.assistantId ?? ''}:${next.outputFiles ?? 0}:${next.evidenceRevision ?? 0}:${active(next) ? (next.updatedAt ?? '') : ''}`
            : '';
        if (stamp && loaded !== stamp) {
          const chat = await workspace.conversation(conversationId, signal);
          if (signal.aborted || version !== generation.current) return;
          saved.current(chat);
          loaded = stamp;
        }
        again = !complete;
      } catch (err) {
        if (err instanceof APIError && err.status === 404) {
          again = false;
          if (!signal.aborted) setCheckedConversation(conversationId);
          return;
        }
        delay = 5000;
        if (!signal.aborted && version === generation.current)
          setError('Couldn’t refresh Work status. Retrying…');
      } finally {
        checking = false;
        if (!signal.aborted && again && document.visibilityState === 'visible') {
          timer = setTimeout(check, delay);
        }
      }
    }
    const onVisibility = () => {
      clearTimeout(timer);
      void check();
    };
    document.addEventListener('visibilitychange', onVisibility);
    void check();
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [conversationId, enabled, linkedRun, refresh]);

  async function start(input: object) {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    const body = JSON.stringify([conversationId, input]);
    if (request.current?.body !== body) request.current = { body, key: crypto.randomUUID() };
    try {
      generation.current++;
      const result = await api<WorkRun>(
        conversationId ? runPath(conversationId) : '/work/runs',
        post({ ...input, requestId: request.current.key }),
      );
      generation.current++;
      setRun(result);
      setError('');
      setRefresh((value) => value + 1);
      request.current = undefined;
      return result;
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const current =
    enabled && (run?.conversationId === conversationId || (!conversationId && pending))
      ? run
      : null;
  async function stop() {
    if (!current || !active(current) || current.cancelRequested) return;
    try {
      generation.current++;
      const stopped = await api<WorkRun>(
        `/work/runs/${encodeURIComponent(current.id)}/cancel`,
        post({}),
      );
      generation.current++;
      setRun(stopped);
      setRefresh((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t stop Work.');
    }
  }
  return {
    run: current,
    checking: enabled && !!conversationId && !current && checkedConversation !== conversationId,
    running: active(current),
    pending,
    start,
    stop,
    error,
    refresh: refreshRun,
  };
}
