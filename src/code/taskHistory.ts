import { isCheckpoint, type ContextCheckpoint } from './context/checkpoint';
import { readTaskHistory, saveTaskHistory } from './taskStorage';
import type { Turn } from './types';
import { recoverApproval, unresolvedCalls, type PendingApproval } from './approvalRecovery';
import { validSynthesis } from './context/synthesis';
import { queuedFollowUp } from './taskSteering';
import { toolResult } from './trace';
import { agentMode, type AgentMode, type CodePlan } from './agentMode';

export interface CodeTask {
  id: string;
  draft: string;
  model: string;
  turns: Turn[];
  updatedAt: number;
  contextPaths?: string[];
  checkpoint?: ContextCheckpoint;
  excludeInstructions?: boolean;
  pendingApproval?: PendingApproval;
  queuedPrompt?: string;
  mode?: AgentMode;
  plan?: CodePlan;
}

export interface TaskHistory {
  activeId: string;
  tasks: CodeTask[];
}

const prefix = 'redchats:code-tasks:v1:';

export function taskScope(accountId: string, root: string) {
  return accountId && root ? prefix + JSON.stringify([accountId, root]) : '';
}

export function newTask(model = ''): CodeTask {
  return { id: crypto.randomUUID(), draft: '', model, turns: [], updatedAt: Date.now() };
}

export function taskTitle(task: CodeTask) {
  const prompt = task.turns.find((turn) => turn.role === 'user')?.content || task.draft;
  return prompt.trim().replace(/\s+/g, ' ').slice(0, 72) || 'Untitled task';
}

export function settleInterruptedTurns(turns: Turn[], reason: string): Turn[] {
  const interrupted = unresolvedCalls(turns)
    .map((call) => toolResult(call.id, { text: reason, failed: true }, undefined, 'interrupted'));
  return interrupted.length ? [...turns, ...interrupted] : turns;
}

function isTask(value: unknown): value is CodeTask {
  if (!value || typeof value !== 'object') return false;
  const task = value as Partial<CodeTask>;
  return (
    typeof task.id === 'string' &&
    typeof task.draft === 'string' &&
    typeof task.model === 'string' &&
    typeof task.updatedAt === 'number' &&
    (task.contextPaths === undefined ||
      (Array.isArray(task.contextPaths) &&
        task.contextPaths.length <= 4 &&
        task.contextPaths.every((path) => typeof path === 'string'))) &&
    (task.excludeInstructions === undefined || typeof task.excludeInstructions === 'boolean') &&
    Array.isArray(task.turns) &&
    task.turns.every(
      (turn) =>
        turn &&
        typeof turn.role === 'string' &&
        typeof turn.content === 'string' &&
        (turn.calls === undefined ||
          (Array.isArray(turn.calls) &&
            turn.calls.every(
              (call) =>
                call &&
                typeof call.id === 'string' &&
                typeof call.name === 'string' &&
                typeof call.arguments === 'string',
            ))),
    )
  );
}

export async function readHistory(scope: string): Promise<TaskHistory> {
  // Read the original localStorage format only until a copy has been saved
  // to IndexedDB. Leave the legacy copy available for older installations.
  const current = await readTaskHistory(scope);
  const legacy = current === undefined ? localStorage.getItem(scope) : null;
  if (current === undefined && legacy === null) return { activeId: '', tasks: [] };
  const saved = (current ?? JSON.parse(legacy ?? 'null')) as Partial<TaskHistory>;
  if (!saved || !Array.isArray(saved.tasks) || !saved.tasks.every(isTask)) {
    throw new Error('Saved coding tasks could not be read.');
  }

  const tasks = saved.tasks.map((task) => {
    const pendingApproval = recoverApproval(task.turns, task.pendingApproval) ? task.pendingApproval : undefined;
    return {
      ...task,
      pendingApproval,
      queuedPrompt: queuedFollowUp(task.queuedPrompt),
      mode: agentMode(task.mode),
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
    activeId: tasks.find((task) => task.id === saved.activeId)?.id ?? tasks[0]?.id ?? '',
    tasks,
  };
}

export function writeHistory(scope: string, history: TaskHistory, durable = false) {
  return saveTaskHistory(scope, history, durable);
}
