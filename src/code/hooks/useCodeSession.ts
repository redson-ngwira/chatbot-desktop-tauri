import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { accountModelTurn } from '../accountModel';
import { recoverApproval } from '../approvalRecovery';
import { liveText } from '../liveText';
import { buildApproval } from '../api';
import { askPermissions, beginRun, endRun, runTool } from '../execution';
import type { ApprovalAnswer, ExecutionPermissions, RunKey } from '../execution';
import type { ExecutionCapabilities } from '../executionCapabilities';
import { localModelTurn, type LocalContext } from '../localModel';
import { modelHistory } from '../context/modelHistory';
import { historyLimits } from '../context/modelLimits';
import type { CodingModel, HistoryLimits } from '../context/modelLimits';
import type { ContextCheckpoint } from '../context/checkpoint';
import { synthesisDue, synthesizeContext } from '../context/synthesis';
import { utf8Bytes } from '../context/textLimits';
import { settleInterruptedTurns } from '../taskHistory';
import { addFollowUp, queuedFollowUp } from '../taskSteering';
import { appendToolOutput, toolResult, type LiveTool } from '../trace';
import { agentMode, completedPlan, displayPlan, withMode, type AgentMode } from '../agentMode';
import { useCodeTaskHistory } from './useCodeTaskHistory';
import type { ApprovalChoice, ApprovalRequest, ProjectContext, Turn } from '../types';

const MAX_ROUNDS = 24;

function directReply(prompt: string, mode: AgentMode): string | undefined {
  if (/^(?:hi|hey|hello|good (?:morning|afternoon|evening))[!?.]*$/i.test(prompt)) {
    return 'Hi! What would you like to work on in this project?';
  }
  if (mode === 'build' && /^(?:please )?(?:create|make) (?:a |new |a new )?(?:folder|directory)(?: (?:here|in this project))?[!?.]*$/i.test(prompt)) {
    return 'What should I name the folder?';
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const emptyTurns: Turn[] = [];
const emptyFiles: string[] = [];

export function useCodeSession(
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
  const history = useCodeTaskHistory(scope);
  const { editTask, getTask } = history;
  const models = catalog.map(({ id }) => id);
  const savedModel = history.task?.model;
  const taskId = history.task?.id;
  const model = savedModel && (local || models.includes(savedModel))
    ? savedModel
    : (models.includes('nvidia-nemotron-super-vl') ? 'nvidia-nemotron-super-vl' : models[0]) || '';
  const modelReady = models.includes(model);
  const inputTokens = catalog.find(({ id }) => id === model)?.inputTokens;
  const draft = history.task?.draft ?? '';
  const queuedPrompt = history.task?.queuedPrompt;
  const mode = agentMode(history.task?.mode);
  const plan = history.task?.plan;
  const messages = history.task?.turns ?? emptyTurns;
  const contextPaths = history.task?.contextPaths ?? emptyFiles;
  const checkpoint = history.task?.checkpoint;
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
  const setMessages = useCallback((turns: Turn[]) => editTask(() => ({ turns, pendingApproval: undefined })), [editTask]);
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
  const recovered = !busy ? recoverApproval(messages, history.task?.pendingApproval) : undefined;

  const stop = useCallback(() => {
    const run = active.current;
    run?.controller.abort();
    if (run) void endRun(run.key).catch(() => undefined);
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
    (request: ApprovalRequest): Promise<ApprovalAnswer> =>
      new Promise((resolve) => {
        setApprovals([request]);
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
    async (
      transcript: Turn[],
      round: number,
      signal: AbortSignal,
      requestContext: {
        project?: Omit<ProjectContext, 'notices'>;
        local: LocalContext;
        checkpoint?: ContextCheckpoint;
        synthesisAttemptedThrough: number;
        mode: AgentMode;
        run: RunKey;
        limits: HistoryLimits;
      },
    ): Promise<void> => {
      if (signal.aborted) return;
      if (round >= MAX_ROUNDS) {
        onError('This turn reached its tool limit. Use Continue task to pick up here.');
        return;
      }
      const queued = getTask(requestContext.run.taskId)?.queuedPrompt;
      if (queued) {
        const steered = addFollowUp(transcript, queued, requestContext.limits.promptBytes);
        await editTask((task) => ({ turns: steered, queuedPrompt: undefined,
          plan: requestContext.mode === 'plan' ? undefined : task.plan }), requestContext.run.taskId);
        signal.throwIfAborted();
        transcript = steered;
      }
      let context = modelHistory(transcript, { limits: requestContext.limits, previous: requestContext.checkpoint });
      if (context.compacted) setCompacted(true);
      const archived = context.checkpoint;
      if (!local && archived && requestContext.limits.wireBytes >= 10_000 &&
          synthesisDue(archived, requestContext.synthesisAttemptedThrough)) {
        requestContext.synthesisAttemptedThrough = archived.through;
        setActivity('Summarizing earlier work…');
        const summary = await synthesizeContext(model, transcript, archived, requestContext.limits.wireBytes, signal)
          .catch(() => undefined);
        signal.throwIfAborted();
        if (summary) {
          const checkpoint = { ...archived, synthesis: summary };
          context = modelHistory(transcript, { limits: requestContext.limits, previous: checkpoint });
        }
      }
      if (context.checkpoint && context.checkpoint !== requestContext.checkpoint) {
        requestContext.checkpoint = context.checkpoint;
        const checkpoint = context.checkpoint;
        editTask(() => ({ checkpoint }));
      }
      setActivity(local ? 'Running local model…' : 'Requesting next step…');
      const preview = liveText((delta) => {
        if (!signal.aborted) setStreamingText((value) => value + delta);
      });
      let reply: Turn;
      try {
        const input = withMode(context.turns, requestContext.mode);
        reply = local
          ? await localModelTurn(model, input, requestContext.local, signal, preview.push)
          : await accountModelTurn(model, input, requestContext.project,
              requestContext.mode === 'build' ? execution : { checks: [], commands: [], workspaceCommands: false }, signal, preview.push);
      } finally {
        preview.close();
        setStreamingText('');
      }
      if (signal.aborted) return;
      const pendingPlan = requestContext.mode === 'plan' ? completedPlan(reply) : undefined;
      if (pendingPlan) reply = { ...reply, content: displayPlan(reply.content) };
      let next = [...transcript, reply];
      setMessages(next);
      if (!reply.calls?.length) {
        if (pendingPlan && !getTask(requestContext.run.taskId)?.queuedPrompt) editTask(() => ({ plan: pendingPlan }));
        onChanged();
        if (getTask(requestContext.run.taskId)?.queuedPrompt) {
          await runLoop(next, round + 1, signal, requestContext);
        }
        return;
      }
      for (const call of reply.calls) {
        let outcome: { text: string; failed: boolean; permissions?: ExecutionPermissions };
        let executionStarted: number | undefined;
        let skipped = false;
        setLiveTool({ callId: call.id, state: 'preparing' });
        try {
          outcome = await runTool(
            requestContext.run, call, signal,
            async () => {
              const request = buildApproval(call);
              await editTask(() => ({
                turns: next,
                pendingApproval: { callId: call.id, directory: requestContext.local.directory },
              }), requestContext.run.taskId);
              signal.throwIfAborted();
              setActivity('Waiting for approval…');
              setLiveTool({ callId: call.id, state: 'approval' });
              const answer = await ask(request);
              skipped = answer.choice === 'no' || answer.choice === 'skip';
              signal.throwIfAborted();
              await editTask(() => ({ pendingApproval: undefined }), requestContext.run.taskId);
              return answer;
            },
            () => {
              executionStarted = performance.now();
              setLiveTool({ callId: call.id, state: 'running' });
              setActivity(call.name === 'run_project_command'
                ? 'Running isolated project command…'
                : call.name === 'run_project_check'
                  ? 'Running isolated project check…'
                  : 'Using project files…');
            },
            { onOutput: (stream, text) => setLiveTool((active) => appendToolOutput(active, call.id, stream, text)) },
          );
          if (outcome.permissions && !signal.aborted) setPermissions(outcome.permissions);
        } catch (error) {
          if (signal.aborted) return;
          outcome = { text: message(error), failed: true };
        }
        next = [...next, toolResult(call.id, outcome, executionStarted, skipped ? 'skipped' : undefined)];
        setMessages(next);
        setLiveTool(undefined);
      }
      onChanged();
      await runLoop(next, round + 1, signal, requestContext);
    },
    [ask, execution, editTask, getTask, local, model, onChanged, onError, setMessages],
  );

  const lastTurn = messages.at(-1);
  const canContinue = !!queuedPrompt || (!!lastTurn && (lastTurn.role !== 'assistant' || !!lastTurn.calls?.length));

  const send = useCallback(
    async (directory: string, resume = false, restore = false, approvePlan = false) => {
      if (approvePlan && (!plan || plan.approved)) return;
      const runMode = approvePlan || restore ? 'build' : mode;
      const prompt = approvePlan && plan ? `Implement this approved plan. Verify the changes and report the results.\n\n${plan.text}` : draft.trim();
      const recovery = restore ? recovered : undefined;
      if (restore !== !!recovered) return;
      if (!resume && taskId && getTask(taskId)?.queuedPrompt) return;
      if ((!resume && !prompt) || (resume && !canContinue) ||
          !modelReady || !history.ready || !taskId || active.current || discardingApproval.current) return;
      if (!resume && utf8Bytes(prompt) > historyLimits(local, inputTokens).promptBytes) {
        onError('This request is too large for the coding model. Shorten it or attach the relevant project files.');
        return;
      }
      const reply = !resume && !approvePlan && !restore ? directReply(prompt, runMode) : undefined;
      if (reply) {
        onError('');
        await editTask((task) => ({
          turns: [
            ...settleInterruptedTurns(task.turns, 'The previous run ended before this tool result was saved.'),
            { role: 'user', content: prompt, calls: [], toolId: '' },
            { role: 'assistant', content: reply, calls: [], toolId: '' },
          ],
          draft: '',
        }), taskId);
        return;
      }
      const controller = new AbortController();
      const run: RunKey = { id: crypto.randomUUID(), taskId };
      active.current = { controller, key: run };
      const settled = recovery ? messages : settleInterruptedTurns(
        messages,
        'The previous run ended before this tool result was saved.',
      );
      let transcript: Turn[] = resume
        ? settled
        : [...settled, { role: 'user', content: prompt, calls: [], toolId: '' }];
      let started = false;
      setBusy(true);
      setCompacted(false);
      setActivity('Preparing context…');
      try {
        onError('');
        await beginRun(run, accountId, projectRoot, recovery ? askPermissions : permissions, runMode);
        if (controller.signal.aborted) return;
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
        const limits = historyLimits(local, inputTokens, context);
        if (limits.wireBytes < 1200 || (!resume && utf8Bytes(prompt) > limits.promptBytes)) {
          throw new Error('This prompt and its project context exceed the selected model’s estimated input budget. Use fewer attachments, shorten the request, or choose a larger model.');
        }
        if (recovery) {
          setPermissions(askPermissions);
          let outcome: { text: string; failed: boolean };
          let executionStarted: number | undefined;
          setLiveTool({ callId: recovery.call.id, state: 'preparing' });
          try {
            outcome = await runTool(run, recovery.call, controller.signal, async () => {
              // Clear the marker on disk before a new native ticket can be consumed.
              await editTask((task) => {
                if (recoverApproval(task.turns, task.pendingApproval)?.call.id !== recovery.call.id) {
                  throw new Error('This approval was already resolved.');
                }
                return { pendingApproval: undefined };
              }, taskId);
              started = true;
              return { choice: 'yes', reason: '' };
            }, () => {
              executionStarted = performance.now();
              setLiveTool({ callId: recovery.call.id, state: 'running' });
              setActivity('Running approved action…');
            }, {
              requireApproval: true,
              onOutput: (stream, text) => setLiveTool((active) => appendToolOutput(active, recovery.call.id, stream, text)),
            });
          } catch (problem) {
            if (controller.signal.aborted) return;
            outcome = { text: message(problem), failed: true };
          }
          transcript = settleInterruptedTurns([
            ...transcript,
            toolResult(recovery.call.id, outcome, executionStarted),
          ], 'This later action was interrupted before approval. Request it again if needed.');
          setLiveTool(undefined);
        }
        editTask((task) => ({
          turns: transcript,
          pendingApproval: undefined,
          draft: resume || approvePlan ? task.draft : '',
          model,
          mode: runMode,
          plan: approvePlan && plan ? { ...plan, approved: true } : runMode === 'plan' && !resume ? undefined : task.plan,
        }));
        started = true;
        const project = context && {
          directory: context.directory,
          instructions: context.instructions,
          files: context.files,
        };
        await runLoop(transcript, 0, controller.signal, {
          project,
          checkpoint,
          synthesisAttemptedThrough: 0,
          mode: runMode,
          run,
          limits,
          local: { directory, paths: contextPaths, includeInstructions },
        });
      } catch (error) {
        if (!controller.signal.aborted) onError(message(error));
      } finally {
        if (started) {
          editTask((task) => ({
            turns: settleInterruptedTurns(task.turns, 'The run ended before this tool result was saved.'),
            pendingApproval: undefined,
          }));
        }
        try {
          await endRun(run);
        } catch (error) {
          if (!controller.signal.aborted) onError(message(error));
        }
        active.current = null;
        setApprovals([]);
        setActivity('');
        setLiveTool(undefined);
        onChanged();
        setBusy(false);
      }
    },
    [
      accountId,
      canContinue,
      checkpoint,
      contextPaths,
      draft,
      editTask,
      getTask,
      history.ready,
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
    const prompt = queuedFollowUp(draft);
    if (!prompt || utf8Bytes(prompt) > historyLimits(local, inputTokens).promptBytes) {
      onError('Shorten the follow-up to fit the current coding model.');
      return;
    }
    try {
      await editTask(() => ({ draft: '', queuedPrompt: prompt }), taskId);
    } catch (problem) {
      onError(message(problem));
    }
  }

  async function removeFollowUp() {
    if (!taskId || !getTask(taskId)?.queuedPrompt) return;
    try {
      await editTask((task) => ({ draft: task.draft || task.queuedPrompt || '', queuedPrompt: undefined }), taskId);
    } catch (problem) {
      onError(message(problem));
    }
  }

  async function dismissRecovered() {
    if (!recovered || !taskId || active.current || discardingApproval.current) return;
    discardingApproval.current = true;
    try {
      await editTask((task) => ({
        pendingApproval: undefined,
        turns: settleInterruptedTurns([
          ...task.turns,
          toolResult(recovered.call.id, { text: 'Discarded after restart by the user.', failed: true }, undefined, 'skipped'),
        ], 'This later action was interrupted before approval. Request it again if needed.'),
      }), taskId);
    } catch (problem) {
      onError(message(problem));
    } finally {
      discardingApproval.current = false;
    }
  }

  function reset() {
    if (active.current) return;
    history.startTask(model);
    setPermissions(askPermissions);
    setCompacted(false);
    onError('');
  }

  function openTask(id: string) {
    if (active.current) return;
    history.openTask(id);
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
    ready: history.ready,
    tasks: history.tasks,
    taskId: history.task?.id,
    storageError: history.storageError,
    openTask,
    setModel,
    messages,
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
    stop,
    reset,
  };
}
