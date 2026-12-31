import { useCallback, useEffect, useRef, useState } from 'react';
import { workspace } from '../../shared/graphql/workspace';
import { APIError, api, post } from '../../shared/lib/api';
import { useSubmission } from './submission/useSubmission';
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
  owner: string,
  onSaved: (chat: Chat) => boolean,
  linkedRun = '',
) {
  const enabled = !!owner;
  const submission = useSubmission(owner);
  const [run, setRun] = useState<WorkRun | null>(null);
  const [selectedRun, setSelectedRun] = useState<WorkRun | null>(null);
  const [checkedConversation, setCheckedConversation] = useState('');
  const [pending, setPending] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [stopping, setStopping] = useState(false);
  const submitting = useRef(false);
  const stopRequested = useRef(false);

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
    let failures = 0;
    setError('');
    async function check() {
      if (signal.aborted || checking || document.visibilityState === 'hidden') return;
      checking = true;
      const version = generation.current;
      let again = true;
      let delay = 1500;
      try {
        const next = await api<WorkRun | null>(runPath(conversationId), { signal });
        const selected =
          linkedRun && linkedRun !== next?.id
            ? await api<WorkRun>(`/work/runs/${encodeURIComponent(linkedRun)}`, { signal }).catch(
                (err) => {
                  if (err instanceof APIError && err.status === 404) return null;
                  throw err;
                },
              )
            : null;
        if (signal.aborted) return;
        if (version !== generation.current) return;
        setRun(next);
        setSelectedRun(selected?.conversationId === conversationId ? selected : null);
        setCheckedConversation(conversationId);
        setError(
          linkedRun && linkedRun !== next?.id && selected?.conversationId !== conversationId
            ? 'That Work task is no longer available in this conversation.'
            : '',
        );
        const complete = !active(next) && !active(selected);
        if (
          next?.planPhase === 'review' ||
          next?.planPhase === 'paused' ||
          (next?.state === 'queued' && next.approvalPending)
        )
          delay = 5000;
        const update = next ?? (selected?.conversationId === conversationId ? selected : null);
        const stamp =
          update && (complete || update.assistantId)
            ? `${update.id}:${update.state}:${update.assistantId ?? ''}:${update.outputFiles ?? 0}:${update.evidenceRevision ?? 0}:${active(update) ? (update.updatedAt ?? '') : ''}`
            : '';
        if (stamp && loaded !== stamp) {
          const chat = await workspace.conversation(conversationId, signal);
          if (signal.aborted || version !== generation.current) return;
          if (saved.current(chat)) loaded = stamp;
        }
        failures = 0;
        // Terminal runs only need a retry when the chat was busy during delivery.
        again = !!update && (!complete || loaded !== stamp);
        if (complete) delay = 2500;
      } catch (err) {
        if (err instanceof APIError && err.status === 404) {
          again = false;
          if (!signal.aborted) setCheckedConversation(conversationId);
          return;
        }
        delay = Math.min(30000, 2000 * 2 ** failures++);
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
    window.addEventListener('online', onVisibility);
    document.addEventListener('visibilitychange', onVisibility);
    void check();
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener('online', onVisibility);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [conversationId, enabled, linkedRun, refresh]);

  async function start(input: object, draft: string) {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    try {
      generation.current++;
      const result = await submission.send(
        conversationId ? runPath(conversationId) : '/work/runs',
        input,
        draft,
        conversationId,
      );
      if (!result) return;
      generation.current++;
      setRun(result);
      setError('');
      setRefresh((value) => value + 1);

      if (stopRequested.current && active(result)) return await cancel(result.id);
      return result;
    } finally {
      submitting.current = false;
      stopRequested.current = false;
      setStopping(false);
      setPending(false);
    }
  }

  const current =
    enabled && (run?.conversationId === conversationId || (!conversationId && pending))
      ? run
      : null;
  async function stop() {
    if (stopRequested.current) return;
    if (submitting.current) {
      submission.markStopRequested();
      stopRequested.current = true;
      setStopping(true);
      return;
    }
    if (!current || !active(current) || current.cancelRequested) return;
    stopRequested.current = true;
    setStopping(true);
    try {
      await cancel(current.id);
    } finally {
      stopRequested.current = false;
      setStopping(false);
    }
  }

  async function cancel(runId: string) {
    try {
      generation.current++;
      const stopped = await api<WorkRun>(
        `/work/runs/${encodeURIComponent(runId)}/cancel`,
        post({}),
      );
      if (stopped.id !== runId) throw new Error('Could not verify the cancellation.');
      generation.current++;
      setRun((previous) => (previous?.id === runId ? stopped : previous));
      setSelectedRun((previous) => (previous?.id === runId ? stopped : previous));
      setRefresh((value) => value + 1);
      return stopped;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t stop Work.');
    }
  }
  return {
    submission,
    run: current,
    displayRun:
      enabled &&
      selectedRun &&
      selectedRun.id === linkedRun &&
      selectedRun.conversationId === conversationId
        ? selectedRun
        : current,
    checking: enabled && !!conversationId && !current && checkedConversation !== conversationId,
    running: active(current),
    pending,
    stopping,
    start,
    stop,
    error,
    refresh: refreshRun,
  };
}
