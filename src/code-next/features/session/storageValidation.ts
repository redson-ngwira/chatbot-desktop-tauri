/**
 * Record types and validation/repair for persisted Code task histories.
 *
 * Extracted verbatim from `./storage`; `storage.ts` re-exports the record
 * types below so existing `./storage` import paths keep working.
 */

export const CORRUPT_HISTORY_MESSAGE = 'Saved coding tasks could not be read.';

/* ------------------------------------------------------------------ types */

/** Stored tool-call shape (mirrors the bridge `ToolCall` type). */
export interface CodeTaskToolCall {
  id: string;
  name: string;
  arguments: string;
}

/** Stored conversation turn (mirrors the bridge `Turn` type). */
export interface CodeTaskTurn {
  role: string;
  content: string;
  calls?: CodeTaskToolCall[];
  toolId?: string;
  failed?: boolean;
  trace?: {
    state: 'failed' | 'skipped' | 'interrupted' | 'succeeded';
    durationMs?: number;
  };
}

export type CodeTaskMode = 'ask' | 'plan' | 'build';

export interface CodePlanRecord {
  text: string;
  approved: boolean;
}

export interface PendingApprovalRecord {
  callId: string;
  directory: string;
}

export interface ContextSynthesisRecord {
  through: number;
  text: string;
}

export interface ContextCheckpointRecord {
  version: 1;
  through: number;
  text: string;
  synthesis?: ContextSynthesisRecord;
}

/**
 * One persisted coding task. Field-for-field the previous tree's task record,
 * plus an optional `title`: legacy records omit it (a title is normally
 * derived from the first user turn or the draft by the session/UI layer), and
 * code that wrote one has it preserved verbatim.
 */
export interface CodeTaskRecord {
  id: string;
  draft: string;
  model: string;
  turns: CodeTaskTurn[];
  updatedAt: number;
  contextPaths?: string[];
  checkpoint?: ContextCheckpointRecord;
  excludeInstructions?: boolean;
  pendingApproval?: PendingApprovalRecord;
  queuedPrompt?: string;
  mode?: CodeTaskMode;
  plan?: CodePlanRecord;
  title?: string;
}

/** The value stored under one scope key: the set of tasks for a project. */
export interface TaskHistoryRecord {
  activeId: string;
  tasks: CodeTaskRecord[];
}

/** Aliases using the previous tree's names, for adapters during cutover. */
export type TaskHistory = TaskHistoryRecord;
export type CodeTask = CodeTaskRecord;
export type ToolCallRecord = CodeTaskToolCall;
export type TurnRecord = CodeTaskTurn;

/* -------------------------------------------------------------- validation */

export function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Core shape check matching the previous tree's persisted-task acceptance:
 * required string/number fields, bounded string context paths, and turns
 * whose calls carry string id/name/arguments. Optional fields (checkpoint,
 * plan, mode, pendingApproval, queuedPrompt, title, trace, ...) are not
 * second-guessed here and are preserved exactly as stored.
 */
export function isStoredTask(value: unknown): value is CodeTaskRecord {
  if (!isRecordObject(value)) return false;
  const task = value as Partial<CodeTaskRecord>;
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
        isRecordObject(turn) &&
        typeof turn.role === 'string' &&
        typeof turn.content === 'string' &&
        (turn.calls === undefined ||
          (Array.isArray(turn.calls) &&
            turn.calls.every(
              (call) =>
                isRecordObject(call) &&
                typeof call.id === 'string' &&
                typeof call.name === 'string' &&
                typeof call.arguments === 'string',
            ))),
    )
  );
}

/**
 * Validate an untrusted stored value into a typed record, normalizing only
 * `activeId` (fall back to the first task) as the previous reader did.
 * Throws when the stored value is not a readable task history.
 */
export function toTaskHistoryRecord(value: unknown): TaskHistoryRecord {
  if (!isRecordObject(value) || !Array.isArray(value.tasks) || !value.tasks.every(isStoredTask)) {
    throw new Error(CORRUPT_HISTORY_MESSAGE);
  }
  const tasks = value.tasks as CodeTaskRecord[];
  const activeId = tasks.find((task) => task.id === value.activeId)?.id ?? tasks[0]?.id ?? '';
  return { activeId, tasks };
}
