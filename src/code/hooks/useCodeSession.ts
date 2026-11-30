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
  const [autoApprove, setAutoApprove] = useState(false);
  const autoApproveRef = useRef(false);
  const resolver = useRef<((answer: Answer) => void) | null>(null);

  useEffect(() => {
    void callAPI<{ models?: string[]; modelCatalog?: { id: string; tools?: boolean }[] }>('/session')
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
    if (choice === 'always') {
      autoApproveRef.current = true;
      setAutoApprove(true);
    }
    answer?.({ choice, reason });
  }, []);

  const runLoop = useCallback(
    async (transcript: Turn[], round: number): Promise<void> => {
      if (round >= MAX_ROUNDS) {
        onError('Coding context is full. Start a smaller task.');
        return;
      }
      const result = await callAPI<{ message: Turn }>('/agent/turn', {
        method: 'POST',
        headers: { 'X-Redchats-Local-Checks': '' },
        body: JSON.stringify({ model, messages: transcript }),
      });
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
        if (execute) {
          const outcome = await runTool(call);
          next = [
            ...next,
            { role: 'tool', content: outcome.text, toolId: call.id, failed: outcome.failed },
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
      await runLoop(next, round + 1);
    },
    [ask, model, onChanged, onError],
  );

  const send = useCallback(async () => {
    const prompt = draft.trim();
    if (!prompt || !model || busy) return;
    const transcript: Turn[] = [...messages, { role: 'user', content: prompt, calls: [], toolId: '' }];
    setMessages(transcript);
    setDraft('');
    setBusy(true);
    try {
      await runLoop(transcript, 0);
      onError('');
    } catch (error) {
      onError(message(error));
    } finally {
      setBusy(false);
    }
  }, [busy, draft, messages, model, onError, runLoop]);

  function reset() {
    setMessages([]);
    setDraft('');
    setApprovals([]);
    setBusy(false);
    autoApproveRef.current = false;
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
    reset,
  };
}
