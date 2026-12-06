/**
 * Code session hook — fresh reimplementation for the rewrite tree.
 *
 * Mirrors the previous tree's `useCodeSession` surface (same positional
 * parameters, same returned field names) so the workspace shell can swap
 * hooks at cutover, plus `turns`/`submit` aliases for newer callers.
 *
 * Transports (inspected from the previous tree, then adapted to the bridge):
 * - Account model turns: the previous hook streamed `POST /api/agent/turn`
 *   through the host runtime `request()` helper (NDJSON deltas; session
 *   cookies stay in Rust behind `api_request`). The frozen bridge has no
 *   account-turn command, so this file keeps that exact transport and
 *   reimplements the NDJSON reader here. (`callAPI` was only used by the
 *   previous account hook for the JSON `/session` probe, not for turns.)
 * - Tools, project context and the local model go through the bridge
 *   wrappers (`beginRun`/`prepareTool`/`executeTool`/`endRun`,
 *   `projectContext`, `localTurn`/`cancelLocalTurn`). The bridge's
 *   `localTurn` requires a `Channel<string>` text sink, so local streaming
 *   deltas are supported exactly as before.
 * - Persistence uses `./storage` (`loadTaskHistory`/`saveTaskHistory`)
 *   under the caller-supplied scope; load-time reconciliation (settling
 *   interrupted turns, validating a pending approval, queued follow-up,
 *   plan, checkpoint, mode) is reimplemented below.
 *
 * Documented limitations vs. the previous hook:
 * - Compaction synthesis (`./synthesis`) runs on the account profile only,
 *   as before: when at least 20 turns were newly archived past the last
 *   synthesis/attempt and the wire budget allows it, the account model
 *   summarizes the archived prefix and the result is stored as
 *   `checkpoint.synthesis`; failures fall back silently to the deterministic
 *   checkpoint. Local (Ollama) profiles never synthesize.
 * - Approvals are single-flight, as before: at most one approval request
 *   is outstanding (`approvals` holds zero or one entry) because the run
 *   loop awaits each decision before continuing.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Channel } from '@tauri-apps/api/core';
import { request } from '../../../runtime/request';
import {
  beginRun,
  buildApproval,
  cancelLocalTurn,
  endRun,
  executeTool,
  localTurn,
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
  loadTaskHistory,
  saveTaskHistory,
  type CodeTaskRecord,
  type PendingApprovalRecord,
  type TaskHistoryRecord,
} from './storage';
import {
  clip,
  historyLimits,
  isCheckpoint,
  modelHistory,
  utf8Bytes,
  validSynthesis,
  type CodingModel,
  type ContextCheckpoint,
  type HistoryLimits,
} from './contextBudget';
import { synthesizeContext, synthesisDue } from './synthesis';
import type { CodePlan, LiveTool, OutputStream } from './sessionTypes';

export type { CodingModel } from './contextBudget';
export type { AgentMode, CodePlan, LiveTool, OutputStream } from './sessionTypes';

const MAX_ROUNDS = 24;

/** Ported from main: trivial prompts answered locally without a model call. */
function directReply(prompt: string, mode: AgentMode): string | undefined {
  if (/^(?:hi|hey|hello|good (?:morning|afternoon|evening))[!?.]*$/i.test(prompt)) {
    return 'Hi! What would you like to work on in this project?';
  }
  if (mode === 'build' && /^(?:please )?(?:create|make) (?:a |new |a new )?(?:folder|directory)(?: (?:here|in this project))?[!?.]*$/i.test(prompt)) {
    return 'What should I name the folder?';
  }
}

const askPermissions: ExecutionPermissions = { stageEdits: false, runChecks: false };
const noExecution: ExecutionCapabilities = { checks: [], commands: [], workspaceCommands: false };

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const emptyTurns: Turn[] = [];
const emptyFiles: string[] = [];

/* ------------------------------------------------------- account streaming */
/* Reimplemented from the previous tree's account-model transport: NDJSON
 * frames (`ready`/`delta`/`complete`/`error`) over `request()`, with a
 * plain-JSON completed turn accepted from older servers. */

const TURN_STREAM_TYPE = 'application/x-ndjson';
const TURN_BODY_LIMIT = 8 * 1024 * 1024;

function assistantTurn(value: unknown): Turn {
  const envelope = value as { message?: Turn } | null;
  const turn = envelope?.message;
  if (
    turn?.role !== 'assistant' || typeof turn.content !== 'string' ||
    (turn.calls !== undefined && (!Array.isArray(turn.calls) || turn.calls.length > 8 ||
      turn.calls.some((call) => !call || typeof call.id !== 'string' ||
        typeof call.name !== 'string' || typeof call.arguments !== 'string'))) ||
    (!turn.content.trim() && !turn.calls?.length)
  ) {
    throw new Error('The coding model returned an invalid response.');
  }
  return turn;
}

function turnFrame(line: string, onText: (delta: string) => void): Turn | undefined {
  if (!line.trim()) return;
  const frame = JSON.parse(line) as {
    type?: string;
    error?: unknown;
    delta?: unknown;
    result?: unknown;
  } | null;
  if (frame?.type === 'ready') return;
  if (frame?.type === 'delta' && typeof frame.delta === 'string') {
    onText(frame.delta);
    return;
  }
  if (frame?.type === 'complete') return assistantTurn(frame.result);
  if (frame?.type === 'error' && typeof frame.error === 'string') throw new Error(frame.error);
  throw new Error('The coding model returned an invalid stream event.');
}

async function readTurnStream(
  body: ReadableStream<Uint8Array>,
  onText: (delta: string) => void,
): Promise<Turn> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  let received = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      received += chunk.value?.byteLength ?? 0;
      if (received > TURN_BODY_LIMIT) throw new Error('The coding response exceeded the stream size limit.');
      pending += decoder.decode(chunk.value, { stream: !chunk.done });
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      if (chunk.done) lines.push(pending);
      for (const line of lines) {
        const turn = turnFrame(line, onText);
        if (turn) return turn;
      }
      if (chunk.done) break;
    }
    throw new Error('The coding response disconnected before the step finished.');
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

/** Turns sent to a model never carry local trace metadata. */
function modelTurns(messages: Turn[]) {
  return messages.map(({ trace: _trace, ...message }) => message);
}

async function accountModelTurn(
  model: string,
  messages: Turn[],
  project: Omit<ProjectContext, 'notices'> | undefined,
  execution: ExecutionCapabilities,
  signal: AbortSignal,
  onText: (delta: string) => void,
): Promise<Turn> {
  const response = await request('/api/agent/turn', {
    method: 'POST',
    signal,
    headers: {
      Accept: TURN_STREAM_TYPE,
      'Content-Type': 'application/json',
      'X-Redchats-Local-Checks': execution.checks.length
        ? `project-v1:${execution.checks.join(',')}` : 'none',
      ...(execution.workspaceCommands ? { 'X-Redchats-Local-Commands': 'workspace-v2' }
        : execution.commands.length ? {
        'X-Redchats-Local-Commands': `snapshot-v1:${execution.commands.join(',')}`,
      } : {}),
    },
    body: JSON.stringify({ model, messages: modelTurns(messages), projectContext: project,
      createDirectory: execution.directoryCreation || undefined }),
  });
  const type = response.headers.get('content-type')?.split(';', 1)[0].trim();
  if (response.ok && type === TURN_STREAM_TYPE && response.body) {
    return readTurnStream(response.body, onText);
  }
  // A previous server version may return the ordinary completed JSON turn.
  const result: unknown = await response.json().catch(() => undefined);
  signal.throwIfAborted();
  if (!response.ok) {
    const error = (result as { error?: unknown } | undefined)?.error;
    throw new Error(typeof error === 'string' ? error : `The coding request failed (${response.status}).`);
  }
  return assistantTurn(result);
}

/** Local Ollama turn via the bridge; aborting cancels the Rust-side turn. */
async function localModelTurn(
  model: string,
  messages: Turn[],
  context: LocalContext,
  signal: AbortSignal,
  onText: (delta: string) => void,
): Promise<Turn> {
  signal.throwIfAborted();
  const requestId = crypto.randomUUID();
  const text = new Channel<string>((delta) => {
    if (!signal.aborted) onText(delta);
  });
  const stop = () => {
    void cancelLocalTurn(requestId).catch(() => undefined);
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const result = await localTurn({
      requestId,
      request: { model, messages: modelTurns(messages), ...context },
      text,
    });
    signal.throwIfAborted();
    return result;
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

/* ------------------------------------------------------------- live text */

/** Coalesce streaming deltas to one React update per animation frame. */
function liveText(append: (delta: string) => void) {
  let frame: number | undefined;
  let pending = '';
  let closed = false;
  return {
    push(delta: string) {
      if (closed) return;
      pending += delta;
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        const value = pending;
        pending = '';
        frame = undefined;
        if (!closed && value) append(value);
      });
    },
    close() {
      closed = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      pending = '';
    },
  };
}

function appendLiveOutput(active: LiveTool | undefined, callId: string, stream: OutputStream, text: string) {
  if (active?.callId !== callId || active.state !== 'running' || !text) return active;
  const current = active.output?.[stream] ?? '';
  return { ...active, output: { ...active.output, [stream]: (current + text).slice(0, 8_000) } };
}

function toolResultTurn(
  toolId: string,
  outcome: { text: string; failed: boolean },
  started?: number,
  state?: NonNullable<Turn['trace']>['state'],
): Turn {
  return {
    role: 'tool',
    toolId,
    content: outcome.text,
    failed: outcome.failed,
    trace: {
      state: state ?? (outcome.failed ? 'failed' : 'succeeded'),
      durationMs: started === undefined ? undefined : Math.round(performance.now() - started),
    },
  };
}

/* ------------------------------------------------------------ agent mode */

const PLAN_MARKER = '<!-- redchats:plan-ready -->';
const MODE_GUIDANCE: Record<AgentMode, string> = {
  ask: 'Ask mode is read-only. Explore with project listing, reading, and search. Answer the user with relevant paths and line references. Do not edit or execute commands.',
  plan: 'Plan mode is read-only. Inspect the project and ask focused questions if choices are missing. When ready, write a Markdown plan with steps, file paths, and verification. End only a complete plan with the exact line ' + PLAN_MARKER + '. Do not edit files or run commands.',
  build: 'Build mode is active. Implement the most recent user request. Follow the project instructions and report only checks whose results were observed.',
};

function normalizeMode(value: unknown): AgentMode {
  return value === 'ask' || value === 'plan' ? value : 'build';
}

/** Append the current mode guidance to the most recent user turn only. */
function withMode(turns: Turn[], mode: AgentMode): Turn[] {
  let index = turns.length - 1;
  while (index >= 0 && turns[index].role !== 'user') index--;
  if (index < 0) return turns;
  const input = [...turns];
  const message = turns[index];
  input[index] = { ...message, content: `${message.content}\n\n[Current Redchats session mode]\n${MODE_GUIDANCE[mode]}` };
  return input;
}

function completedPlan(reply: Turn): CodePlan | undefined {
  if (reply.calls?.length) return;
  const content = reply.content.trimEnd();
  if (!content.endsWith(`\n${PLAN_MARKER}`)) return;
  const text = content.slice(0, -PLAN_MARKER.length).trim();
  if (text) return { text: clip(text, 10_000), approved: false };
}

function displayPlan(text: string) {
  return text.replaceAll(PLAN_MARKER, '').trimEnd();
}

/* ------------------------------------------- approvals, steering, settling */

const RECOVERABLE_TOOLS = new Set(['write_file', 'edit_file', 'create_directory', 'run_project_check', 'run_project_command']);
const MAX_FOLLOW_UP_BYTES = 20_000;

function unresolvedCalls(turns: Turn[]): ToolCall[] {
  let tail = turns.length - 1;
  while (tail >= 0 && turns[tail].role === 'tool') tail--;
  const calls = turns[tail]?.role === 'assistant' ? turns[tail].calls : undefined;
  if (!calls?.length) return [];
  const answered = new Set(turns.slice(tail + 1).map((turn) => turn.toolId));
  return calls.filter((call) => !answered.has(call.id));
}

function recoverApproval(turns: Turn[], pending?: PendingApprovalRecord) {
  if (typeof pending?.callId !== 'string' || !pending.callId || pending.callId.length > 200 ||
      typeof pending.directory !== 'string' || pending.directory.length > 1024) return;
  const [call] = unresolvedCalls(turns);
  if (!call || call.id !== pending.callId || !RECOVERABLE_TOOLS.has(call.name) ||
      call.arguments.length > 132_000) return;
  try {
    const args: unknown = JSON.parse(call.arguments);
    if (!args || typeof args !== 'object' || Array.isArray(args)) return;
    if (call.name === 'run_project_command' &&
        (!('program' in args) || typeof args.program !== 'string' || !('args' in args) ||
          !Array.isArray(args.args) || args.args.some((arg) => typeof arg !== 'string'))) return;
  } catch {
    return;
  }
  return { call, directory: pending.directory };
}

function settleInterruptedTurns(turns: Turn[], reason: string): Turn[] {
  const interrupted = unresolvedCalls(turns)
    .map((call) => toolResultTurn(call.id, { text: reason, failed: true }, undefined, 'interrupted'));
  return interrupted.length ? [...turns, ...interrupted] : turns;
}

function queuedFollowUpText(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0') ||
      utf8Bytes(value) > MAX_FOLLOW_UP_BYTES) return;
  return value.trim();
}

function appendFollowUp(turns: Turn[], prompt: string, promptBytes: number): Turn[] {
  if (utf8Bytes(prompt) > promptBytes) {
    throw new Error('The queued follow-up is too large for the current model and project context.');
  }
  return [...turns, { role: 'user', content: prompt, calls: [], toolId: '' }];
}

/* ------------------------------------------------------------ tool running */

/**
 * Prepare → (approve) → execute for one call, through the bridge. The
 * user's approval is only consulted when the Rust side issued a ticket
 * that needs it (or approval is forced for a restored action).
 */
async function runToolViaBridge(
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

/* ------------------------------------------------- task history (internal) */

function freshTask(model = ''): CodeTaskRecord {
  return { id: crypto.randomUUID(), draft: '', model, turns: [], updatedAt: Date.now() };
}

function taskTitle(task: CodeTaskRecord) {
  const prompt = task.turns.find((turn) => turn.role === 'user')?.content || task.draft;
  return prompt.trim().replace(/\s+/g, ' ').slice(0, 72) || 'Untitled task';
}

/**
 * Load-time reconciliation, as the previous reader did: keep a pending
 * approval only when it still recovers, otherwise settle interrupted tool
 * calls; validate queued follow-up, plan, checkpoint and mode.
 */
function reconcileHistory(history: TaskHistoryRecord): TaskHistoryRecord {
  const tasks = history.tasks.map((task) => {
    const pendingApproval = recoverApproval(task.turns, task.pendingApproval) ? task.pendingApproval : undefined;
    return {
      ...task,
      pendingApproval,
      queuedPrompt: queuedFollowUpText(task.queuedPrompt),
      mode: normalizeMode(task.mode),
      plan: typeof task.plan?.text === 'string' && task.plan.text.length <= 10_000 && typeof task.plan.approved === 'boolean'
        ? task.plan : undefined,
      checkpoint: isCheckpoint(task.checkpoint) &&
        task.checkpoint.through < task.turns.length &&
        task.turns[task.checkpoint.through]?.role !== 'tool'
        ? {
            ...task.checkpoint,
            synthesis: validSynthesis(task.checkpoint.synthesis, task.checkpoint.through) &&
              task.turns[task.checkpoint.synthesis.through]?.role !== 'tool'
              ? task.checkpoint.synthesis : undefined,
          }
        : undefined,
      turns: pendingApproval ? task.turns : settleInterruptedTurns(
        task.turns,
        'The previous session ended before this tool result was saved. Review the workspace before retrying.',
      ),
    };
  });
  return {
    activeId: tasks.find((task) => task.id === history.activeId)?.id ?? tasks[0]?.id ?? '',
    tasks,
  };
}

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

  interface RunContext {
    project?: Omit<ProjectContext, 'notices'>;
    local: LocalContext;
    checkpoint?: ContextCheckpoint;
    /** Archived `through` already attempted this run (0 = none yet). */
    synthesisAttemptedThrough: number;
    mode: AgentMode;
    run: RunKey;
    limits: HistoryLimits;
  }

  const runLoop = useCallback(
    async (
      transcript: Turn[],
      round: number,
      signal: AbortSignal,
      requestContext: RunContext,
    ): Promise<void> => {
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
      await runLoop(next, round + 1, signal, requestContext);
    },
    [ask, execution, editTask, getTask, local, model, onChanged, onError, setMessages],
  );

  const lastTurn = messages.at(-1);
  /** Continue is offered when work is queued or the transcript is unfinished. */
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
    },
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
