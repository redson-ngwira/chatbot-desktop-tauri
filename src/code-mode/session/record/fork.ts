// Fork lineage + summary-origin creation (S2-8/S2-24; PLAN F18).
// A fork copies turns[0..forkedThrough) — `forkedThrough` is the
// codebase's exclusive `through` count (checkpoint convention:
// turns[0..through) archived), i.e. the inclusive boundary is the
// last copied turn at index forkedThrough-1 — into a new task in
// the same scope (projectId/root/mode/modelId and storage keys
// unchanged, inherited turns render as history). The parent record
// is never mutated: fork creation reads it and returns a new
// record, so the parent stays byte-identical. Ephemeral run facts
// (queued prompt, pending approval, checkpoint, plan, header
// snapshot, ledger, title/archive/favorite) do not carry over; the
// goal record is preserved per S2-22's fork rule, as are unknown
// additive fields. Summary-origin creation (S2-24) reuses the same
// new-task mechanics but seeds from a compaction entity instead of
// copying turns: the seed is an assistant archive turn (projection
// convention) labelled by `summaryOrigin`, and the source task's
// shadowed rows stay untouched in the source. Depth: a plain fork
// keeps the parent's persisted delegation depth; subagent children
// deepen it in loop/subagents.ts. The persisted floor can never be
// lowered by resume (monotone max below).

import type { CompactionEntity } from '../window/project.ts';
import type { TaskRecord } from './schema.ts';

export interface ForkOptions {
  /** New task id (caller-minted; fork never invents identity). */
  id: string;
  /**
   * Exclusive-copy boundary: turns copied are parent.turns[0..through).
   * Must be an integer in [0, parent.turns.length].
   */
  through: number;
  nowMs?: number;
}

export interface SummaryOriginOptions {
  id: string;
  /** Compaction entity (through/text/kind) from window/project.ts. */
  summary: Pick<CompactionEntity, 'through' | 'text' | 'kind'>;
  nowMs?: number;
}

/** Persisted delegation-depth field name on the task record. */
export const DELEGATION_DEPTH_FIELD = 'delegationDepth';

function assertThrough(through: number, turnCount: number, what: string): void {
  if (!Number.isInteger(through) || through < 0 || through > turnCount) {
    throw new RangeError(`${what} through ${through} is outside 0..${turnCount}`);
  }
}

function deepCopyTurns(turns: TaskRecord['turns']): TaskRecord['turns'] {
  return JSON.parse(JSON.stringify(turns)) as TaskRecord['turns'];
}

/** Base for a new task record: parent shape minus ephemeral run facts. */
function lineageBase(parent: TaskRecord): TaskRecord {
  const {
    queuedPrompt: _q, queuedPrompts: _qp, pendingApproval: _p, checkpoint: _c, plan: _pl,
    headerSnapshot: _h, ledger: _l, title: _t, archivedAt: _a,
    favorite: _f, summaryOrigin: _s, parentTaskId: _pt, forkedThrough: _ft,
    delegationDepth: _d, turns: _turns, id: _id, createdAtMs: _ca,
    updatedAtMs: _ua, ...rest
  } = parent;
  return rest as TaskRecord;
}

/** Persisted delegation depth of a record (0 when absent/invalid). */
export function persistedDelegationDepth(task: TaskRecord): number {
  const raw: unknown = task[DELEGATION_DEPTH_FIELD];
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0
    ? Math.floor(raw)
    : 0;
}

/** Child depth floor: persisted parent depth + 1 (S2-12). */
export function childDelegationDepth(parent: TaskRecord): number {
  return persistedDelegationDepth(parent) + 1;
}

/**
 * Resume floor: max(persisted depth, runtime depth). A resumed
 * record can never lower its persisted floor (ref-11 depth.ts).
 */
export function delegationDepthFloor(task: TaskRecord, runtimeDepth?: number): number {
  const persisted = persistedDelegationDepth(task);
  const runtime = typeof runtimeDepth === 'number' && Number.isFinite(runtimeDepth) && runtimeDepth >= 0
    ? Math.floor(runtimeDepth)
    : 0;
  return Math.max(persisted, runtime);
}

/** Stamp a depth on a record, never lowering an existing floor. */
export function withDelegationDepth(task: TaskRecord, depth: number): TaskRecord {
  const floored = Math.floor(depth);
  const next = Number.isFinite(floored) && floored >= 0
    ? Math.max(persistedDelegationDepth(task), floored)
    : persistedDelegationDepth(task);
  return { ...task, [DELEGATION_DEPTH_FIELD]: next };
}

/**
 * Create a fork child through the inclusive boundary (S2-8):
 * prefix turns are deep-copied as history, lineage fields are
 * written on the child only, and the parent is untouched.
 */
export function createFork(parent: TaskRecord, opts: ForkOptions): TaskRecord {
  assertThrough(opts.through, parent.turns.length, 'fork');
  if (typeof opts.id !== 'string' || opts.id === '') {
    throw new RangeError('fork id must be a non-empty string');
  }
  const nowMs = opts.nowMs ?? Date.now();
  const child: TaskRecord = {
    ...lineageBase(parent),
    id: opts.id,
    turns: deepCopyTurns(parent.turns.slice(0, opts.through)),
    parentTaskId: parent.id,
    forkedThrough: opts.through,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };
  return withDelegationDepth(child, persistedDelegationDepth(parent));
}

/**
 * Create a new task from a compaction summary (S2-24/C-46 now in
 * F18): seeded with the summary as one labelled archive turn plus
 * `summaryOrigin` provenance. No prefix turns are copied and no
 * fork lineage is claimed (`forkedThrough` stays absent); the
 * source record is untouched.
 */
export function createTaskFromSummary(
  source: TaskRecord,
  opts: SummaryOriginOptions,
): TaskRecord {
  assertThrough(opts.summary.through, source.turns.length, 'summary-origin');
  if (typeof opts.id !== 'string' || opts.id === '') {
    throw new RangeError('summary-origin id must be a non-empty string');
  }
  if (typeof opts.summary.text !== 'string' || opts.summary.text.trim() === '') {
    throw new RangeError('summary-origin text must be non-empty');
  }
  const nowMs = opts.nowMs ?? Date.now();
  return {
    ...lineageBase(source),
    id: opts.id,
    turns: [{
      role: 'assistant',
      content: opts.summary.text,
      trace: {
        state: 'checkpoint-archive',
        through: opts.summary.through,
        kind: opts.summary.kind,
        summaryOrigin: true,
        sourceTaskId: source.id,
      },
      startedAtMs: nowMs,
      finishedAtMs: nowMs,
    }],
    summaryOrigin: { sourceTaskId: source.id, through: opts.summary.through },
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}
