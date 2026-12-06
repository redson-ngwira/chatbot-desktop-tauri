/**
 * Code session hook — fresh reimplementation for the rewrite tree.
 *
 * Mirrors the previous tree's `useCodeSession` surface (same positional
 * parameters, same returned field names) so the workspace shell can swap
 * hooks at cutover, plus `turns`/`submit` aliases for newer callers.
 *
 * This file is orchestration only: account/local model transport lives in
 * `./transport`, the model/tool run loop in `./runModelLoop`, the send
 * lifecycle in `./executeSend`,
 * and load-time history reconciliation in `./historyReconcile`. Persistence
 * uses `./storage` under the caller-supplied scope.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { endRun } from '../../bridge/api';
import type {
  AgentMode,
  ApprovalAnswer,
  ApprovalChoice,
  ApprovalRequest,
  ExecutionCapabilities,
  RunKey,
  Turn,
} from '../../bridge/types';
import {
  loadTaskHistory,
  saveTaskHistory,
  type CodeTaskRecord,
  type TaskHistoryRecord,
} from './storage';
import {
  historyLimits,
  utf8Bytes,
  type CodingModel,
  type ContextCheckpoint,
} from './contextBudget';
import {
  freshTask,
  normalizeMode,
  queuedFollowUpText,
  recoverApproval,
  reconcileHistory,
  settleInterruptedTurns,
  taskTitle,
  toolResultTurn,
} from './historyReconcile';
import { errorText, executeSend } from './executeSend';
import { askPermissions, runModelLoop, type RunContext } from './runModelLoop';
import type { LiveTool } from './sessionTypes';

export type { CodingModel } from './contextBudget';
export type { AgentMode, CodePlan, LiveTool, OutputStream } from './sessionTypes';

const emptyTurns: Turn[] = [];
const emptyFiles: string[] = [];

interface ScopedHistory {
  scope: string;
  history: TaskHistoryRecord;
}

/* ------------------------------------------------------------------- hook */

export function useCodeSessionNext(
  scope: string,
  accountId: string,
  projectRoot: string,
  catalog: CodingModel[],
  supportsContext: boolean,
  execution: ExecutionCapabilities,
  local: boolean,
  onChanged: () => void,
  onError: (value: string) => void,
) {
  /* Persistence state (fresh equivalent of the old task-history hook). */
  const [saved, setSaved] = useState<ScopedHistory>();
  const current = useRef<ScopedHistory | undefined>(undefined);
  const [storageError, setStorageError] = useState('');

  const saveSnapshot = useCallback((snapshot: ScopedHistory, durable = false) => {
    const write = saveTaskHistory(snapshot.scope, snapshot.history, durable);
    void write.then(
      () => { if (current.current === snapshot) setStorageError(''); },
      () => {
        if (current.current === snapshot) {
          setStorageError('Could not save this task on this device. Keep this window open to retain your work.');
        }
      },
    );
    return write;
  }, []);

  useEffect(() => {
    let loading = true;
    setStorageError('');
    setSaved(undefined);
    if (!scope) return;
    void loadTaskHistory(scope)
      .then((loaded) => {
        if (!loading) return;
        const snapshot = { scope, history: reconcileHistory(loaded) };
        current.current = snapshot;
        setSaved(snapshot);
        // Persist the reconciled history (also migrates legacy localStorage).
        void saveSnapshot(snapshot);
      })
      .catch(() => {
        if (loading) setStorageError('Saved tasks could not be read. Existing task history was left in place.');
      });
    return () => {
      loading = false;
      if (current.current?.scope === scope) current.current = undefined;
    };
  }, [scope, saveSnapshot]);

  const updateHistory = useCallback((
    edit: (history: TaskHistoryRecord) => TaskHistoryRecord,
    durable = false,
  ): Promise<void> => {
    const snapshot = current.current;
    if (!scope || snapshot?.scope !== scope) {
      return durable ? Promise.reject(new Error('This coding task is no longer open.')) : Promise.resolve();
    }
    let history: TaskHistoryRecord;
    try {
      history = edit(snapshot.history);
    } catch (error) {
      return Promise.reject(error);
    }
    const next = { scope, history };
    current.current = next;
    setSaved(next);
    return saveSnapshot(next, durable);
  }, [scope, saveSnapshot]);

  const editTask = useCallback((edit: (task: CodeTaskRecord) => Partial<CodeTaskRecord>, requiredTaskId?: string) =>
    updateHistory((history) => {
      const active = history.tasks.find((task) => task.id === history.activeId);
      if (requiredTaskId && active?.id !== requiredTaskId) {
        throw new Error('This coding task is no longer open.');
      }
      const task = active ?? freshTask();
      const next = { ...task, ...edit(task), updatedAt: Date.now() };
      return {
        activeId: next.id,
        tasks: [next, ...history.tasks.filter((item) => item.id !== next.id)],
      };
    }, requiredTaskId !== undefined),
  [updateHistory]);

  const getTask = useCallback((id: string) => {
    const snapshot = current.current;
    if (snapshot?.scope !== scope || snapshot.history.activeId !== id) return;
    return snapshot.history.tasks.find((item) => item.id === id);
  }, [scope]);

  const history = saved?.scope === scope ? saved.history : undefined;
  const task = history?.tasks.find((item) => item.id === history.activeId);
  const tasks = history?.tasks.map((item) => ({ id: item.id, title: taskTitle(item), pending: !!item.pendingApproval })) ?? [];
  const ready = !!history;

  /* Derived task fields, mirroring the previous hook's selection rules. */
  const models = catalog.map(({ id }) => id);
  const savedModel = task?.model;
  const taskId = task?.id;
  const model = savedModel && (local || models.includes(savedModel))
    ? savedModel
    : (models.includes('nvidia-nemotron-super-vl') ? 'nvidia-nemotron-super-vl' : models[0]) || '';
  const modelReady = models.includes(model);
  const inputTokens = catalog.find(({ id }) => id === model)?.inputTokens;
  const draft = task?.draft ?? '';
  const queuedPrompt = task?.queuedPrompt;
  const mode = normalizeMode(task?.mode);
  const plan = task?.plan;
  const messages: Turn[] = task?.turns ?? emptyTurns;
  const contextPaths: string[] = task?.contextPaths ?? emptyFiles;
  const checkpoint: ContextCheckpoint | undefined = task?.checkpoint;
  const includeInstructions = !task?.excludeInstructions;

  function attachFile(path: string) {
    if (contextPaths.includes(path) || contextPaths.length >= 4) return;
    editTask((t) => ({
      contextPaths: [...new Set([...(t.contextPaths ?? []), path])].slice(0, 4),
    }));
  }
  function removeFile(path: string) {
    editTask((t) => ({
      contextPaths: t.contextPaths?.filter((value) => value !== path) ?? [],
    }));
  }
  const setIncludeInstructions = (enabled: boolean) =>
    editTask(() => ({ excludeInstructions: !enabled }));
  const setDraft = (value: string) => editTask(() => ({ draft: value }));
  const setModel = (value: string) => editTask(() => ({ model: value }));
  const setMessages = useCallback((turns: Turn[]) => editTask(() => ({ turns, pendingApproval: undefined })), [editTask]);

  /* Run state. */
  const [busy, setBusy] = useState(false);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [permissions, setPermissions] = useState(askPermissions);
  const [activity, setActivity] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [liveTool, setLiveTool] = useState<LiveTool>();
  const [compacted, setCompacted] = useState(false);
  const active = useRef<{ controller: AbortController; key: RunKey } | null>(null);
  const discardingApproval = useRef(false);
  const resolver = useRef<((answer: ApprovalAnswer) => void) | null>(null);
  const recovered = !busy ? recoverApproval(messages, task?.pendingApproval) : undefined;

  const stop = useCallback(() => {
    const run = active.current;
    run?.controller.abort();
    if (run) void endRun(run.key).catch(() => undefined);
    // For local turns the abort listener in `localModelTurn` also calls
    // the bridge `cancelLocalTurn`.
    resolver.current?.({ choice: 'skip', reason: '' });
    resolver.current = null;
    setApprovals([]);
  }, []);

  useEffect(() => {
    const accountChanged = () => {
      if (!local) stop();
    };
    window.addEventListener('redchats:account-changed', accountChanged);
    return () => window.removeEventListener('redchats:account-changed', accountChanged);
  }, [local, stop]);

  useEffect(() => {
    setPermissions(askPermissions);
    return stop;
  }, [scope, stop]);

  const ask = useCallback(
    (requestToApprove: ApprovalRequest): Promise<ApprovalAnswer> =>
      new Promise((resolve) => {
        setApprovals([requestToApprove]);
        resolver.current = resolve;
      }),
    [],
  );

  const respond = useCallback((choice: ApprovalChoice, reason: string) => {
    const answer = resolver.current;
    resolver.current = null;
    setApprovals([]);
    answer?.({ choice, reason });
  }, []);

  const runLoop = useCallback(
    (transcript: Turn[], round: number, signal: AbortSignal, requestContext: RunContext) =>
      runModelLoop({
        ask, editTask, execution, getTask, local, model, onChanged, onError, setMessages,
        setActivity, setCompacted, setLiveTool, setPermissions, setStreamingText,
      }, transcript, round, signal, requestContext),
    [ask, execution, editTask, getTask, local, model, onChanged, onError, setMessages],
  );

  const lastTurn = messages.at(-1);
  /** Continue is offered when work is queued or the transcript is unfinished. */
  const canContinue = !!queuedPrompt || (!!lastTurn && (lastTurn.role !== 'assistant' || !!lastTurn.calls?.length));

  const send = useCallback(
    async (directory: string, resume = false, restore = false, approvePlan = false) => executeSend({
      accountId, active, canContinue, checkpoint, contextPaths, discardingApproval, draft,
      editTask, getTask, includeInstructions, inputTokens, local, messages, mode, model,
      modelReady, onChanged, onError, permissions, plan, projectRoot, ready, recovered,
      runLoop, setActivity, setApprovals, setBusy, setCompacted, setLiveTool, setPermissions,
      supportsContext, taskId,
    }, directory, resume, restore, approvePlan),
    [
      accountId,
      canContinue,
      checkpoint,
      contextPaths,
      draft,
      editTask,
      getTask,
      ready,
      includeInstructions,
      inputTokens,
      local,
      supportsContext,
      messages,
      model,
      modelReady,
      mode,
      onChanged,
      onError,
      permissions,
      projectRoot,
      plan,
      recovered,
      runLoop,
      taskId,
    ],
  );

  async function queueFollowUp() {
    if (!taskId || active.current?.key.taskId !== taskId || getTask(taskId)?.queuedPrompt) return;
    const prompt = queuedFollowUpText(draft);
    if (!prompt || utf8Bytes(prompt) > historyLimits(local, inputTokens).promptBytes) {
      onError('Shorten the follow-up to fit the current coding model.');
      return;
    }
    try {
      await editTask(() => ({ draft: '', queuedPrompt: prompt }), taskId);
    } catch (problem) {
      onError(errorText(problem));
    }
  }

  async function removeFollowUp() {
    if (!taskId || !getTask(taskId)?.queuedPrompt) return;
    try {
      await editTask((t) => ({ draft: t.draft || t.queuedPrompt || '', queuedPrompt: undefined }), taskId);
    } catch (problem) {
      onError(errorText(problem));
    }
  }

  async function dismissRecovered() {
    if (!recovered || !taskId || active.current || discardingApproval.current) return;
    discardingApproval.current = true;
    try {
      await editTask((t) => ({
        pendingApproval: undefined,
        turns: settleInterruptedTurns([
          ...t.turns,
          toolResultTurn(recovered.call.id, { text: 'Discarded after restart by the user.', failed: true }, undefined, 'skipped'),
        ], 'This later action was interrupted before approval. Request it again if needed.'),
      }), taskId);
    } catch (problem) {
      onError(errorText(problem));
    } finally {
      discardingApproval.current = false;
    }
  }

  function reset() {
    if (active.current) return;
    void updateHistory((history) => {
      const activeTask = history.tasks.find((t) => t.id === history.activeId);
      if (activeTask && !activeTask.turns.length && !activeTask.draft.trim()) return history;
      const fresh = freshTask(model);
      return { activeId: fresh.id, tasks: [fresh, ...history.tasks] };
    });
    setPermissions(askPermissions);
    setCompacted(false);
    onError('');
  }

  function openTask(id: string) {
    if (active.current) return;
    void updateHistory((history) =>
      history.tasks.some((t) => t.id === id) ? { ...history, activeId: id } : history,
    );
    setPermissions(askPermissions);
    setCompacted(false);
    onError('');
  }

  return {
    models: catalog,
    model,
    modelReady,
    inputTokens,
    mode,
    setMode: (value: AgentMode) => { if (!active.current && !recovered) void editTask(() => ({ mode: value })); },
    plan,
    approvePlan: (directory: string) => void send(directory, false, false, true),
    canContinue,
    contextPaths,
    includeInstructions,
    setIncludeInstructions,
    attachFile,
    removeFile,
    ready,
    tasks,
    taskId,
    storageError,
    openTask,
    setModel,
    messages,
    /** Alias for `messages` for newer callers. */
    turns: messages,
    draft,
    queuedPrompt,
    queueFollowUp,
    removeFollowUp,
    setDraft,
    busy,
    approvals,
    recovered,
    approveRecovered: () => { if (recovered) void send(recovered.directory, true, true); },
    dismissRecovered,
    respond,
    permissions,
    setPermissions,
    activity,
    streamingText,
    liveTool,
    checkpoint,
    compacted,
    send,
    /** Alias for `send` for newer callers. */
    submit: send,
    stop,
    reset,
  };
}
