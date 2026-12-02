import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { callAPI } from '../../runtime';
import { buildApproval, needsApproval, runTool } from '../api';
import { modelHistory } from '../modelHistory';
import { settleInterruptedTurns } from '../taskHistory';
import { useCodeTaskHistory } from './useCodeTaskHistory';
import type { ApprovalChoice, ApprovalRequest, ProjectContext, Turn } from '../types';

const MAX_ROUNDS = 24;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface Answer {
  choice: ApprovalChoice;
  reason: string;
}

const emptyTurns: Turn[] = [];
const emptyFiles: string[] = [];

export function useCodeSession(
  scope: string,
  models: string[],
  supportsContext: boolean,
  checks: string[],
  onChanged: () => void,
  onError: (value: string) => void,
) {
  const history = useCodeTaskHistory(scope);
  const { editTask } = history;
  const savedModel = history.task?.model;
  const model = savedModel && models.includes(savedModel) ? savedModel : models[0] || '';
  const draft = history.task?.draft ?? '';
  const messages = history.task?.turns ?? emptyTurns;
  const contextPaths = history.task?.contextPaths ?? emptyFiles;
  const includeInstructions = !history.task?.excludeInstructions;
  function attachFile(path: string) {
    if (contextPaths.includes(path) || contextPaths.length >= 4) return;
    editTask((task) => ({
      contextPaths: [...new Set([...(task.contextPaths ?? []), path])].slice(0, 4),
    }));
  }
  function removeFile(path: string) {
    editTask((task) => ({
      contextPaths: task.contextPaths?.filter((value) => value !== path) ?? [],
    }));
  }
  const setIncludeInstructions = (enabled: boolean) =>
    editTask(() => ({ excludeInstructions: !enabled }));
  const setDraft = (value: string) => editTask(() => ({ draft: value }));
  const setModel = (value: string) => editTask(() => ({ model: value }));
  const setMessages = useCallback((turns: Turn[]) => editTask(() => ({ turns })), [editTask]);
  const [busy, setBusy] = useState(false);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [autoApprove, setAutoApproveState] = useState(false);
  const [autoChecks, setAutoChecksState] = useState(false);
  const [activity, setActivity] = useState('');
  const [compacted, setCompacted] = useState(false);
  const autoChecksRef = useRef(false);
  const checkActive = useRef(false);
  const pendingCall = useRef<ApprovalRequest | undefined>(undefined);
  const autoApproveRef = useRef(false);
  const active = useRef<AbortController | null>(null);
  const resolver = useRef<((answer: Answer) => void) | null>(null);

  function setAutoApprove(value: boolean) {
    autoApproveRef.current = value;
    setAutoApproveState(value);
  }

  function setAutoChecks(value: boolean) {
    autoChecksRef.current = value;
    setAutoChecksState(value);
  }

  function cancelCheck() {
    if (checkActive.current) void invoke('code_cancel_check').catch(() => undefined);
  }

  const stop = useCallback(() => {
    active.current?.abort();
    cancelCheck();
    resolver.current?.({ choice: 'skip', reason: '' });
    resolver.current = null;
    setApprovals([]);
  }, []);

  useEffect(() => {
    const accountChanged = () => stop();
    window.addEventListener('redchats:account-changed', accountChanged);
    return () => {
      window.removeEventListener('redchats:account-changed', accountChanged);
      active.current?.abort();
      cancelCheck();
      resolver.current?.({ choice: 'skip', reason: '' });
    };
  }, [stop]);

  useEffect(() => {
    setAutoApprove(false);
    setAutoChecks(false);
    return () => {
      active.current?.abort();
      cancelCheck();
      resolver.current?.({ choice: 'skip', reason: '' });
      resolver.current = null;
    };
  }, [scope]);

  const ask = useCallback(
    (request: ApprovalRequest): Promise<Answer> =>
      new Promise((resolve) => {
        pendingCall.current = request;
        setApprovals((queue) => [...queue, request]);
        resolver.current = resolve;
      }),
    [],
  );

  const respond = useCallback((choice: ApprovalChoice, reason: string) => {
    const answer = resolver.current;
    const call = pendingCall.current?.call;
    pendingCall.current = undefined;
    resolver.current = null;
    setApprovals((queue) => queue.slice(1));
    if (answer && choice === 'always') {
      if (call?.name === 'run_project_check') setAutoChecks(true);
      else {
        autoApproveRef.current = true;
        setAutoApproveState(true);
      }
    }
    answer?.({ choice, reason });
  }, []);

  const runLoop = useCallback(
    async (
      transcript: Turn[],
      round: number,
      signal: AbortSignal,
      projectContext: Omit<ProjectContext, 'notices'> | undefined,
    ): Promise<void> => {
      if (signal.aborted) return;
      if (round >= MAX_ROUNDS) {
        onError('This turn reached its tool limit. Send a follow-up to continue.');
        return;
      }
      const context = modelHistory(transcript);
      if (context.compacted) setCompacted(true);
      setActivity('Requesting next step…');
      const result = await callAPI<{ message: Turn }>('/agent/turn', {
        method: 'POST',
        signal,
        headers: {
          'X-Redchats-Local-Checks': checks.length ? `project-v1:${checks.join(',')}` : 'none',
        },
        body: JSON.stringify({ model, messages: context.turns, projectContext }),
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
        const projectCheck = call.name === 'run_project_check';
        if (
          needsApproval(call) &&
          !(projectCheck ? autoChecksRef.current : autoApproveRef.current)
        ) {
          setActivity('Waiting for approval…');
          const answer = await ask(buildApproval(call));
          execute = answer.choice === 'yes' || answer.choice === 'always';
          reason = answer.reason;
        }
        if (signal.aborted) return;
        if (execute) {
          checkActive.current = projectCheck;
          setActivity(projectCheck ? 'Running isolated project check…' : 'Using project files…');
          const outcome = await runTool(call).catch((error: unknown) => ({
            text: message(error),
            failed: true,
          }));
          checkActive.current = false;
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
      await runLoop(next, round + 1, signal, projectContext);
    },
    [ask, checks, model, onChanged, onError, setMessages],
  );

  const send = useCallback(
    async (directory: string) => {
      const prompt = draft.trim();
      if (!prompt || !model || !history.ready || active.current) return;
      const controller = new AbortController();
      active.current = controller;
      const transcript: Turn[] = [
        ...messages,
        { role: 'user', content: prompt, calls: [], toolId: '' },
      ];
      setBusy(true);
      setCompacted(false);
      setActivity('Preparing context…');
      try {
        onError('');
        if (!supportsContext && contextPaths.length) {
          throw new Error(
            'This backend cannot send saved context files. Remove the files or update the backend.',
          );
        }
        const context = supportsContext
          ? await invoke<ProjectContext>('code_project_context', {
              directory,
              paths: contextPaths,
              includeInstructions,
            })
          : undefined;
        if (controller.signal.aborted) return;
        editTask(() => ({ turns: transcript, draft: '', model }));
        const project = context && {
          directory: context.directory,
          instructions: context.instructions,
          files: context.files,
        };
        await runLoop(transcript, 0, controller.signal, project);
      } catch (error) {
        if (!controller.signal.aborted) onError(message(error));
      } finally {
        if (controller.signal.aborted) {
          editTask((task) => ({
            turns: settleInterruptedTurns(task.turns, 'Task stopped before this tool ran.'),
          }));
        }
        active.current = null;
        setApprovals([]);
        setActivity('');
        onChanged();
        setBusy(false);
      }
    },
    [
      contextPaths,
      draft,
      editTask,
      history.ready,
      includeInstructions,
      supportsContext,
      messages,
      model,
      onChanged,
      onError,
      runLoop,
    ],
  );

  function reset() {
    if (active.current) return;
    history.startTask(model);
    setAutoApprove(false);
    setAutoChecks(false);
    setCompacted(false);
    onError('');
  }

  function openTask(id: string) {
    if (active.current) return;
    history.openTask(id);
    setAutoApprove(false);
    setAutoChecks(false);
    setCompacted(false);
    onError('');
  }

  return {
    models,
    model,
    contextPaths,
    includeInstructions,
    setIncludeInstructions,
    attachFile,
    removeFile,
    ready: history.ready,
    tasks: history.tasks,
    taskId: history.task?.id,
    storageError: history.storageError,
    openTask,
    setModel,
    messages,
    draft,
    setDraft,
    busy,
    approvals,
    respond,
    autoApprove,
    autoChecks,
    setAutoChecks,
    activity,
    compacted,
    setAutoApprove,
    send,
    stop,
    reset,
  };
}
