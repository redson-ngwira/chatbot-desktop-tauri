// Derived task/project summaries (ST-10, ST-14): the single
// TaskSummary/ProjectSummary shape and its derivation live here; the
// derivation inputs are session-owned records. Structural-inputs rule
// (flow-fix F-12): this module defines its inputs structurally from the
// ST-10 field list and imports nothing from session/ — Folder 4a
// record/schema.ts must satisfy these shapes (state A-08, checked at
// Folder 4 end). Summaries are a view, recomputed from session truth
// and never persisted here; no catalog/modality fields ever appear.

export type DerivedTaskStatus = 'unknown' | 'running' | 'failed' | 'done';

/** Persisted turn facts the derivation reads (session schema guarantees). */
export interface TaskTurnFacts {
  failed?: boolean;
  startedAtMs?: number;
  finishedAtMs?: number;
  /**
   * Persisted trace state echo (e.g. "interrupted"). "failed" and
   * "interrupted" both derive to failed; anything else is ignored.
   */
  traceState?: string;
}

export interface TaskSummaryInput {
  id: string;
  title: string;
  projectId?: string;
  turns?: readonly TaskTurnFacts[];
  /** Persisted pending-fact count (session-owned); defaults to 0. */
  pendingCount?: number;
  updatedAt?: number;
}

/** ST-10 field list, normative: exactly these fields, no more. */
export interface TaskSummary {
  id: string;
  title: string;
  projectId?: string;
  derivedStatus: DerivedTaskStatus;
  elapsedMs?: number;
  pendingCount: number;
  updatedAt?: number;
}

export interface ProjectSummaryInput {
  id: string;
  root: string;
  label?: string;
  /** When given, taskCount derives from the tasks themselves. */
  tasks?: readonly TaskSummaryInput[];
  taskCount?: number;
}

export interface ProjectSummary {
  id: string;
  root: string;
  label?: string;
  taskCount: number;
}

function finiteMs(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function nonNegativeInt(value: unknown): number | undefined {
  const number = finiteMs(value);
  return number === undefined ? undefined : Math.max(0, Math.floor(number));
}

/**
 * Status is a pure derivation of persisted turn facts, never a stored
 * boolean (ST-10): the last turn decides — unfinished is running, a
 * failed/interrupted finish is failed, a clean finish is done, and no
 * turn facts is honestly unknown.
 */
function deriveStatus(turns: readonly TaskTurnFacts[]): DerivedTaskStatus {
  const last = turns[turns.length - 1];
  if (last === undefined) return 'unknown';
  const started = finiteMs(last.startedAtMs);
  const finished = finiteMs(last.finishedAtMs);
  if (started !== undefined && finished === undefined) return 'running';
  if (last.failed === true || last.traceState === 'failed' || last.traceState === 'interrupted') {
    return 'failed';
  }
  return 'done';
}

/** Sum of complete turn intervals; undefined when no interval is known. */
function deriveElapsedMs(turns: readonly TaskTurnFacts[]): number | undefined {
  let total = 0;
  let any = false;
  for (const turn of turns) {
    const started = finiteMs(turn.startedAtMs);
    const finished = finiteMs(turn.finishedAtMs);
    if (started !== undefined && finished !== undefined && finished >= started) {
      total += finished - started;
      any = true;
    }
  }
  return any ? total : undefined;
}

export function summarizeTask(input: TaskSummaryInput): TaskSummary {
  const turns = Array.isArray(input.turns) ? input.turns : [];
  const summary: TaskSummary = {
    id: input.id,
    title: input.title,
    derivedStatus: deriveStatus(turns),
    pendingCount: nonNegativeInt(input.pendingCount) ?? 0,
  };
  if (typeof input.projectId === 'string' && input.projectId !== '') {
    summary.projectId = input.projectId;
  }
  const elapsedMs = deriveElapsedMs(turns);
  if (elapsedMs !== undefined) summary.elapsedMs = elapsedMs;
  const updatedAt = finiteMs(input.updatedAt);
  if (updatedAt !== undefined) summary.updatedAt = updatedAt;
  return summary;
}

export function summarizeProject(input: ProjectSummaryInput): ProjectSummary {
  const summary: ProjectSummary = {
    id: input.id,
    root: input.root,
    taskCount: Array.isArray(input.tasks)
      ? input.tasks.length
      : (nonNegativeInt(input.taskCount) ?? 0),
  };
  if (typeof input.label === 'string' && input.label !== '') {
    summary.label = input.label;
  }
  return summary;
}

export function summarizeTasks(
  inputs: readonly TaskSummaryInput[],
): readonly TaskSummary[] {
  return inputs.map((input) => summarizeTask(input));
}

export function summarizeProjects(
  inputs: readonly ProjectSummaryInput[],
): readonly ProjectSummary[] {
  return inputs.map((input) => summarizeProject(input));
}
