/**
 * Load-time history reconciliation for Code sessions (extracted from
 * `useCodeSessionNext`; behavior unchanged).
 *
 * On load, a stored history is reconciled as the previous reader did: a
 * pending approval is kept only when it still recovers (its tool call is
 * still the unresolved tail call), otherwise interrupted tool calls are
 * settled with an explanatory tool result; the queued follow-up, plan,
 * checkpoint (including its synthesis) and mode are validated. The same
 * settling/queue helpers are reused by the run loop when a run ends or is
 * interrupted mid-flight.
 */
import type { AgentMode, ToolCall, Turn } from '../../bridge/types';
import { isCheckpoint, utf8Bytes, validSynthesis } from './contextBudget';
import type {
  CodeTaskRecord,
  PendingApprovalRecord,
  TaskHistoryRecord,
} from './storage';

export interface RecoveredApproval {
  call: ToolCall;
  directory: string;
}

export function toolResultTurn(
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

export function normalizeMode(value: unknown): AgentMode {
  return value === 'ask' || value === 'plan' ? value : 'build';
}

/* ------------------------------------------- approvals, steering, settling */

const RECOVERABLE_TOOLS = new Set(['write_file', 'edit_file', 'create_directory', 'run_project_check', 'run_project_command']);
const MAX_FOLLOW_UP_BYTES = 20_000;

export function unresolvedCalls(turns: Turn[]): ToolCall[] {
  let tail = turns.length - 1;
  while (tail >= 0 && turns[tail].role === 'tool') tail--;
  const calls = turns[tail]?.role === 'assistant' ? turns[tail].calls : undefined;
  if (!calls?.length) return [];
  const answered = new Set(turns.slice(tail + 1).map((turn) => turn.toolId));
  return calls.filter((call) => !answered.has(call.id));
}

export function recoverApproval(turns: Turn[], pending?: PendingApprovalRecord): RecoveredApproval | undefined {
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

export function settleInterruptedTurns(turns: Turn[], reason: string): Turn[] {
  const interrupted = unresolvedCalls(turns)
    .map((call) => toolResultTurn(call.id, { text: reason, failed: true }, undefined, 'interrupted'));
  return interrupted.length ? [...turns, ...interrupted] : turns;
}

export function queuedFollowUpText(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0') ||
      utf8Bytes(value) > MAX_FOLLOW_UP_BYTES) return;
  return value.trim();
}

export function appendFollowUp(turns: Turn[], prompt: string, promptBytes: number): Turn[] {
  if (utf8Bytes(prompt) > promptBytes) {
    throw new Error('The queued follow-up is too large for the current model and project context.');
  }
  return [...turns, { role: 'user', content: prompt, calls: [], toolId: '' }];
}

/* ------------------------------------------------------------ task records */

export function freshTask(model = ''): CodeTaskRecord {
  return { id: crypto.randomUUID(), draft: '', model, turns: [], updatedAt: Date.now() };
}

export function taskTitle(task: CodeTaskRecord) {
  const prompt = task.turns.find((turn) => turn.role === 'user')?.content || task.draft;
  return prompt.trim().replace(/\s+/g, ' ').slice(0, 72) || 'Untitled task';
}

/**
 * Load-time reconciliation, as the previous reader did: keep a pending
 * approval only when it still recovers, otherwise settle interrupted tool
 * calls; validate queued follow-up, plan, checkpoint and mode.
 */
export function reconcileHistory(history: TaskHistoryRecord): TaskHistoryRecord {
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
