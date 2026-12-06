/**
 * Run execution for Code sessions (extracted from `useCodeSessionNext`;
 * behavior unchanged): the model/tool loop (`runModelLoop`), one tool call
 * through the bridge (`runToolViaBridge`: prepare → approve → execute, with
 * live stdout/stderr decoding), and one full send (`executeSend`:
 * beginRun → recovery/context → run loop → endRun). The hook supplies its
 * state and callbacks through the deps objects below, so the bodies are the
 * former hook closures with their captured variables destructured.
 *
 * Documented limitations carried over from the hook:
 * - Compaction synthesis (`./synthesis`) runs on the account profile only:
 *   when at least 20 turns were newly archived past the last
 *   synthesis/attempt and the wire budget allows it, the account model
 *   summarizes the archived prefix and the result is stored as
 *   `checkpoint.synthesis`; failures fall back silently to the deterministic
 *   checkpoint. Local (Ollama) profiles never synthesize.
 * - Approvals are single-flight, as before: at most one approval request is
 *   outstanding (`approvals` in the hook holds zero or one entry) because
 *   the run loop awaits each decision before continuing.
 */
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { Channel } from '@tauri-apps/api/core';
import {
  beginRun,
  buildApproval,
  endRun,
  executeTool,
  prepareTool,
  projectContext as fetchProjectContext,
} from '../../bridge/api';
import type {
  AgentMode,
  ApprovalAnswer,
  ApprovalChoice,
  ApprovalRequest,
  CommandOutput,
  ExecutionCapabilities,
  ExecutionPermissions,
  LocalContext,
  ProjectContext,
  RunKey,
  ToolCall,
  ToolDecision,
  Turn,
} from '../../bridge/types';
import {
  historyLimits,
  modelHistory,
  utf8Bytes,
  type ContextCheckpoint,
  type HistoryLimits,
} from './contextBudget';
import type { CodeTaskRecord } from './storage';
import type { CodePlan, LiveTool, OutputStream } from './sessionTypes';
import {
  accountModelTurn,
  completedPlan,
  displayPlan,
  liveText,
  localModelTurn,
  withMode,
} from './transport';
import {
  appendFollowUp,
  recoverApproval,
  settleInterruptedTurns,
  toolResultTurn,
  type RecoveredApproval,
} from './historyReconcile';
import { synthesizeContext, synthesisDue } from './synthesis';

const MAX_ROUNDS = 24;

/** Ported from main: trivial prompts answered locally without a model call. */
export function directReply(prompt: string, mode: AgentMode): string | undefined {
  if (/^(?:hi|hey|hello|good (?:morning|afternoon|evening))[!?.]*$/i.test(prompt)) {
    return 'Hi! What would you like to work on in this project?';
  }
  if (mode === 'build' && /^(?:please )?(?:create|make) (?:a |new |a new )?(?:folder|directory)(?: (?:here|in this project))?[!?.]*$/i.test(prompt)) {
    return 'What should I name the folder?';
  }
}

export const askPermissions: ExecutionPermissions = { stageEdits: false, runChecks: false };
const noExecution: ExecutionCapabilities = { checks: [], commands: [], workspaceCommands: false };

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function appendLiveOutput(active: LiveTool | undefined, callId: string, stream: OutputStream, text: string) {
  if (active?.callId !== callId || active.state !== 'running' || !text) return active;
  const current = active.output?.[stream] ?? '';
  return { ...active, output: { ...active.output, [stream]: (current + text).slice(0, 8_000) } };
}

/* ------------------------------------------------------------ tool running */

/**
 * Prepare → (approve) → execute for one call, through the bridge. The
 * user's approval is only consulted when the Rust side issued a ticket
 * that needs it (or approval is forced for a restored action).
 */
export async function runToolViaBridge(
  key: RunKey,
  call: ToolCall,
  signal: AbortSignal,
  ask: () => Promise<ApprovalAnswer>,
  executing: () => void,
  options: { requireApproval?: boolean; onOutput?: (stream: OutputStream, text: string) => void } = {},
) {
  signal.throwIfAborted();
  const prepared = await prepareTool(key, call);
  signal.throwIfAborted();
  if (options.requireApproval && !prepared.needsApproval) {
    throw new Error('The restored action no longer requires approval. Ask the model to request it again.');
  }
  const answer = prepared.needsApproval ? await ask() : null;
  signal.throwIfAborted();
  const decision: ToolDecision = answer?.choice === 'always' ? 'always'
    : answer?.choice === 'yes' ? 'once'
    : answer ? 'decline'
    : 'automatic';
  if (decision !== 'decline') executing();
  const report = options.onOutput;
  const decoders = { stdout: new TextDecoder(), stderr: new TextDecoder() };
  const output = report && decision !== 'decline'
    ? new Channel<CommandOutput>(({ stream, bytes }) => {
        if (!signal.aborted && (stream === 'stdout' || stream === 'stderr')) {
          report(stream, decoders[stream].decode(Uint8Array.from(bytes), { stream: true }));
        }
      })
    : undefined;
  return executeTool({ key, ticket: prepared.ticket, decision, reason: answer?.reason ?? '', output });
}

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

/* ------------------------------------------------------------------- send */

export interface SendDeps {
  accountId: string;
  active: RefObject<{ controller: AbortController; key: RunKey } | null>;
  canContinue: boolean;
  checkpoint: ContextCheckpoint | undefined;
  contextPaths: string[];
  discardingApproval: RefObject<boolean>;
  draft: string;
  editTask: (edit: (task: CodeTaskRecord) => Partial<CodeTaskRecord>, requiredTaskId?: string) => Promise<void>;
  getTask: (id: string) => CodeTaskRecord | undefined;
  includeInstructions: boolean;
  inputTokens: number | undefined;
  local: boolean;
  messages: Turn[];
  mode: AgentMode;
  model: string;
  modelReady: boolean;
  onChanged: () => void;
  onError: (value: string) => void;
  permissions: ExecutionPermissions;
  plan: CodePlan | undefined;
  projectRoot: string;
  ready: boolean;
  recovered: RecoveredApproval | undefined;
  runLoop: (transcript: Turn[], round: number, signal: AbortSignal, requestContext: RunContext) => Promise<void>;
  setActivity: Dispatch<SetStateAction<string>>;
  setApprovals: Dispatch<SetStateAction<ApprovalRequest[]>>;
  setBusy: Dispatch<SetStateAction<boolean>>;
  setCompacted: Dispatch<SetStateAction<boolean>>;
  setLiveTool: Dispatch<SetStateAction<LiveTool | undefined>>;
  setPermissions: Dispatch<SetStateAction<ExecutionPermissions>>;
  supportsContext: boolean;
  taskId: string | undefined;
}

export async function executeSend(
  deps: SendDeps,
  directory: string,
  resume = false,
  restore = false,
  approvePlan = false,
): Promise<void> {
  const {
    accountId, active, canContinue, checkpoint, contextPaths, discardingApproval, draft,
    editTask, getTask, includeInstructions, inputTokens, local, messages, mode, model,
    modelReady, onChanged, onError, permissions, plan, projectRoot, ready, recovered,
    runLoop, setActivity, setApprovals, setBusy, setCompacted, setLiveTool, setPermissions,
    supportsContext, taskId,
  } = deps;
  if (approvePlan && (!plan || plan.approved)) return;
  const runMode = approvePlan || restore ? 'build' : mode;
  const prompt = approvePlan && plan ? `Implement this approved plan. Verify the changes and report the results.\n\n${plan.text}` : draft.trim();
  const recovery = restore ? recovered : undefined;
  if (restore !== !!recovered) return;
  if (!resume && taskId && getTask(taskId)?.queuedPrompt) return;
  if ((!resume && !prompt) || (resume && !canContinue) ||
      !modelReady || !ready || !taskId || active.current || discardingApproval.current) return;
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
      ? await fetchProjectContext({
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
        outcome = await runToolViaBridge(run, recovery.call, controller.signal, async () => {
          // Clear the marker on disk before a new native ticket can be consumed.
          await editTask((t) => {
            if (recoverApproval(t.turns, t.pendingApproval)?.call.id !== recovery.call.id) {
              throw new Error('This approval was already resolved.');
            }
            return { pendingApproval: undefined };
          }, taskId);
          started = true;
          return { choice: 'yes' as ApprovalChoice, reason: '' };
        }, () => {
          executionStarted = performance.now();
          setLiveTool({ callId: recovery.call.id, state: 'running' });
          setActivity('Running approved action…');
        }, {
          requireApproval: true,
          onOutput: (stream, text) => setLiveTool((live) => appendLiveOutput(live, recovery.call.id, stream, text)),
        });
      } catch (problem) {
        if (controller.signal.aborted) return;
        outcome = { text: errorText(problem), failed: true };
      }
      transcript = settleInterruptedTurns([
        ...transcript,
        toolResultTurn(recovery.call.id, outcome, executionStarted),
      ], 'This later action was interrupted before approval. Request it again if needed.');
      setLiveTool(undefined);
    }
    editTask((t) => ({
      turns: transcript,
      pendingApproval: undefined,
      draft: resume || approvePlan ? t.draft : '',
      model,
      mode: runMode,
      plan: approvePlan && plan ? { ...plan, approved: true } : runMode === 'plan' && !resume ? undefined : t.plan,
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
    if (!controller.signal.aborted) onError(errorText(error));
  } finally {
    if (started) {
      editTask((t) => ({
        turns: settleInterruptedTurns(t.turns, 'The run ended before this tool result was saved.'),
        pendingApproval: undefined,
      }));
    }
    try {
      await endRun(run);
    } catch (error) {
      if (!controller.signal.aborted) onError(errorText(error));
    }
    active.current = null;
    setApprovals([]);
    setActivity('');
    setLiveTool(undefined);
    onChanged();
    setBusy(false);
  }
}
