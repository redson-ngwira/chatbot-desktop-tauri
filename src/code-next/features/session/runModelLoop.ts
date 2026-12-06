/**
 * Model/tool loop for Code sessions (extracted from the session hook):
 * `runModelLoop` drives model turns and their tool calls
 * until the model replies without calls (or the round limit is reached),
 * plus the shared default `askPermissions`. The hook supplies its state
 * and callbacks through `RunLoopDeps`, so the body is the former hook
 * closure with its captured variables destructured.
 *
 * Documented limitation carried over from the hook: compaction synthesis
 * (`./synthesis`) runs on the account profile only: when at least 20
 * turns were newly archived past the last synthesis/attempt and the wire
 * budget allows it, the account model summarizes the archived prefix and
 * the result is stored as `checkpoint.synthesis`; failures fall back
 * silently to the deterministic checkpoint. Local (Ollama) profiles
 * never synthesize.
 */
import type { Dispatch, SetStateAction } from 'react';
import { buildApproval } from '../../bridge/api';
import type {
  AgentMode,
  ApprovalAnswer,
  ApprovalRequest,
  ExecutionCapabilities,
  ExecutionPermissions,
  LocalContext,
  ProjectContext,
  RunKey,
  Turn,
} from '../../bridge/types';
import {
  modelHistory,
  type ContextCheckpoint,
  type HistoryLimits,
} from './contextBudget';
import type { CodeTaskRecord } from './storage';
import type { LiveTool } from './sessionTypes';
import {
  accountModelTurn,
  completedPlan,
  displayPlan,
  liveText,
  localModelTurn,
  withMode,
} from './transport';
import { appendFollowUp, toolResultTurn } from './historyReconcile';
import { appendLiveOutput, errorText, runToolViaBridge } from './executeSend';
import { synthesizeContext, synthesisDue } from './synthesis';

const MAX_ROUNDS = 24;

export const askPermissions: ExecutionPermissions = { stageEdits: false, runChecks: false };
const noExecution: ExecutionCapabilities = { checks: [], commands: [], workspaceCommands: false };

/* --------------------------------------------------------------- run loop */

export interface RunContext {
  project?: Omit<ProjectContext, 'notices'>;
  local: LocalContext;
  checkpoint?: ContextCheckpoint;
  /** Archived `through` already attempted this run (0 = none yet). */
  synthesisAttemptedThrough: number;
  mode: AgentMode;
  run: RunKey;
  limits: HistoryLimits;
}

export interface RunLoopDeps {
  ask: (requestToApprove: ApprovalRequest) => Promise<ApprovalAnswer>;
  editTask: (edit: (task: CodeTaskRecord) => Partial<CodeTaskRecord>, requiredTaskId?: string) => Promise<void>;
  execution: ExecutionCapabilities;
  getTask: (id: string) => CodeTaskRecord | undefined;
  local: boolean;
  model: string;
  onChanged: () => void;
  onError: (value: string) => void;
  setMessages: (turns: Turn[]) => Promise<void>;
  setActivity: Dispatch<SetStateAction<string>>;
  setCompacted: Dispatch<SetStateAction<boolean>>;
  setLiveTool: Dispatch<SetStateAction<LiveTool | undefined>>;
  setPermissions: Dispatch<SetStateAction<ExecutionPermissions>>;
  setStreamingText: Dispatch<SetStateAction<string>>;
}

export async function runModelLoop(
  deps: RunLoopDeps,
  transcript: Turn[],
  round: number,
  signal: AbortSignal,
  requestContext: RunContext,
): Promise<void> {
  const {
    ask, editTask, execution, getTask, local, model, onChanged, onError, setMessages,
    setActivity, setCompacted, setLiveTool, setPermissions, setStreamingText,
  } = deps;
  if (signal.aborted) return;
  if (round >= MAX_ROUNDS) {
    onError('This turn reached its tool limit. Use Continue task to pick up here.');
    return;
  }
  const queued = getTask(requestContext.run.taskId)?.queuedPrompt;
  if (queued) {
    const steered = appendFollowUp(transcript, queued, requestContext.limits.promptBytes);
    await editTask((t) => ({ turns: steered, queuedPrompt: undefined,
      plan: requestContext.mode === 'plan' ? undefined : t.plan }), requestContext.run.taskId);
    signal.throwIfAborted();
    transcript = steered;
  }
  let context = modelHistory(transcript, { limits: requestContext.limits, previous: requestContext.checkpoint });
  if (context.compacted) setCompacted(true);
  const archived = context.checkpoint;
  if (!local && archived && requestContext.limits.wireBytes >= 10_000 &&
      synthesisDue(archived, requestContext.synthesisAttemptedThrough)) {
    // Mark the attempt first so a failed/small-window synthesis is not
    // retried every round of this run; a later run may retry. As in the
    // previous hook, failures fall back silently to the deterministic
    // checkpoint below (no `onError`), and local profiles never call.
    requestContext.synthesisAttemptedThrough = archived.through;
    setActivity('Summarizing earlier work…');
    const summary = await synthesizeContext({
      turns: transcript,
      checkpoint: archived,
      wireBytes: requestContext.limits.wireBytes,
      signal,
      complete: async (messages, completeSignal) => {
        const reply = await accountModelTurn(
          model, messages, undefined, noExecution, completeSignal, () => {},
        );
        // A synthesis reply must be plain text; tool calls discard it.
        return reply.calls?.length ? '' : reply.content;
      },
    }).catch(() => undefined);
    signal.throwIfAborted();
    if (summary) {
      context = modelHistory(transcript, {
        limits: requestContext.limits,
        previous: { ...archived, synthesis: summary },
      });
    }
  }
  if (context.checkpoint && context.checkpoint !== requestContext.checkpoint) {
    requestContext.checkpoint = context.checkpoint;
    const nextCheckpoint = context.checkpoint;
    editTask(() => ({ checkpoint: nextCheckpoint }));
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
          requestContext.mode === 'build' ? execution : noExecution, signal, preview.push);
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
      await runModelLoop(deps, next, round + 1, signal, requestContext);
    }
    return;
  }
  for (const call of reply.calls) {
    let outcome: { text: string; failed: boolean; permissions?: ExecutionPermissions };
    let executionStarted: number | undefined;
    let skipped = false;
    setLiveTool({ callId: call.id, state: 'preparing' });
    try {
      outcome = await runToolViaBridge(
        requestContext.run, call, signal,
        async () => {
          const approval = buildApproval(call);
          await editTask(() => ({
            turns: next,
            pendingApproval: { callId: call.id, directory: requestContext.local.directory },
          }), requestContext.run.taskId);
          signal.throwIfAborted();
          setActivity('Waiting for approval…');
          setLiveTool({ callId: call.id, state: 'approval' });
          const answer = await ask(approval);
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
        { onOutput: (stream, text) => setLiveTool((live) => appendLiveOutput(live, call.id, stream, text)) },
      );
      if (outcome.permissions && !signal.aborted) setPermissions(outcome.permissions);
    } catch (error) {
      if (signal.aborted) return;
      outcome = { text: errorText(error), failed: true };
    }
    next = [...next, toolResultTurn(call.id, outcome, executionStarted, skipped ? 'skipped' : undefined)];
    setMessages(next);
    setLiveTool(undefined);
  }
  onChanged();
  await runModelLoop(deps, next, round + 1, signal, requestContext);
}
