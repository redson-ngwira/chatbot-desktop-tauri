import { useCallback, useEffect, useRef, useState } from 'react';
import { callAPI } from '../../runtime';
import { buildApproval, needsApproval, runTool } from '../api';
import type { ApprovalChoice, ApprovalRequest, Turn } from '../types';

const MAX_ROUNDS = 12;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface Answer {
  choice: ApprovalChoice;
  reason: string;
}

export function useCodeSession(onChanged: () => void, onError: (value: string) => void) {
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState('');
  const [messages, setMessages] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [autoApprove, setAutoApproveState] = useState(false);
  const autoApproveRef = useRef(false);
  const active = useRef<AbortController | null>(null);
  const resolver = useRef<((answer: Answer) => void) | null>(null);

  function setAutoApprove(value: boolean) {
    autoApproveRef.current = value;
    setAutoApproveState(value);
  }

  const stop = useCallback(() => {
    active.current?.abort();
    resolver.current?.({ choice: 'skip', reason: '' });
    resolver.current = null;
    setApprovals([]);
  }, []);

  useEffect(() => {
    void callAPI<{
      models?: string[];
      modelCatalog?: { id: string; tools?: boolean }[];
    }>('/session')
      .then((session) => {
        const usable = (session.models ?? []).filter(
          (id) => session.modelCatalog?.find((item) => item.id === id)?.tools !== false,
        );
        setModels(usable);
        if (usable.length) setModel(usable[0]);
      })
      .catch((error: unknown) => onError(message(error)));
  }, [onError]);

  const ask = useCallback(
    (request: ApprovalRequest): Promise<Answer> =>
      new Promise((resolve) => {
        setApprovals((queue) => [...queue, request]);
        resolver.current = resolve;
      }),
    [],
  );

  const respond = useCallback((choice: ApprovalChoice, reason: string) => {
    const answer = resolver.current;
    resolver.current = null;
    setApprovals((queue) => queue.slice(1));
    if (answer && choice === 'always') {
      autoApproveRef.current = true;
      setAutoApproveState(true);
    }
    answer?.({ choice, reason });
  }, []);

  const runLoop = useCallback(
    async (transcript: Turn[], round: number, signal: AbortSignal): Promise<void> => {
      if (signal.aborted) return;
      if (round >= MAX_ROUNDS) {
        onError('This turn reached its tool limit. Send a follow-up to continue.');
        return;
      }
      const result = await callAPI<{ message: Turn }>('/agent/turn', {
        method: 'POST',
        signal,
        headers: { 'X-Redchats-Local-Checks': '' },
        body: JSON.stringify({ model, messages: transcript }),
      });
      if (signal.aborted) return;
      const reply = result.message;
      let next = [...transcript, reply];
      setMessages(next);
      if (!reply.calls?.length) {
        onChanged();
        return;
      }
      for (const call of reply.calls) {
        let execute = true;
        let reason = '';
        if (needsApproval(call) && !autoApproveRef.current) {
          const answer = await ask(buildApproval(call));
          execute = answer.choice === 'yes' || answer.choice === 'always';
          reason = answer.reason;
        }
        if (signal.aborted) return;
        if (execute) {
          const outcome = await runTool(call).catch((error: unknown) => ({
            text: message(error),
            failed: true,
          }));
          next = [
            ...next,
            {
              role: 'tool',
              content: outcome.text,
              toolId: call.id,
              failed: outcome.failed,
            },
          ];
        } else {
          next = [
            ...next,
            {
              role: 'tool',
              content: reason || 'Skipped by user.',
              toolId: call.id,
              failed: true,
            },
          ];
        }
        setMessages(next);
      }
      onChanged();
      await runLoop(next, round + 1, signal);
    },
    [ask, model, onChanged, onError],
  );

  const send = useCallback(async () => {
    const prompt = draft.trim();
    if (!prompt || !model || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const transcript: Turn[] = [
      ...messages,
      { role: 'user', content: prompt, calls: [], toolId: '' },
    ];
    setMessages(transcript);
    setDraft('');
    setBusy(true);
    try {
      onError('');
      await runLoop(transcript, 0, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) onError(message(error));
    } finally {
      if (controller.signal.aborted) {
        setMessages((current) => {
          let pending = current.length - 1;
          while (pending >= 0 && current[pending].role === 'tool') pending--;
          const calls = current[pending]?.calls ?? [];
          const completed = new Set(current.slice(pending + 1).map((turn) => turn.toolId));
          return [
            ...current,
            ...calls
              .filter((call) => !completed.has(call.id))
              .map((call): Turn => ({
                role: 'tool',
                content: 'Task stopped before this tool ran.',
                toolId: call.id,
                failed: true,
              })),
          ];
        });
      }
      active.current = null;
      onChanged();
      setBusy(false);
    }
  }, [draft, messages, model, onChanged, onError, runLoop]);

  function reset() {
    if (active.current) return;
    setMessages([]);
    setDraft('');
    setApprovals([]);
    setBusy(false);
    setAutoApprove(false);
  }

  return {
    models,
    model,
    setModel,
    messages,
    draft,
    setDraft,
    busy,
    approvals,
    respond,
    autoApprove,
    setAutoApprove,
    send,
    stop,
    reset,
  };
}
