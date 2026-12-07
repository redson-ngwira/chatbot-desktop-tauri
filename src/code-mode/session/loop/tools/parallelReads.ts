// Parallel-read scheduling (S2-14, PLAN F19-T1; eng-09 Phase 1):
// a model batch of read-kind calls may overlap up to a bounded cap;
// Edit/Check (and anything unknown) are barriers that run alone after
// every earlier read settled. Scheduling is opt-in per batch by the
// round loop (rounds.ts applies it only to multi-read segments that
// fit the call budget) — never assumed for other calls. Results
// settle back in ticket order; cancelled-unstarted calls settle
// synthetically (skipped) and started calls drain to completion, so
// every admitted call is settled exactly once.
import type { ToolCall } from '../../../bridge/shapes/session.ts';
import { TOOL_SKIPPED, type ToolCallOutcome } from './toolCalls.ts';

/** Maximum concurrently executing reads in one batch (RP-H7 cap 4). */
export const PARALLEL_READ_CAP = 4;

/** The exact Read tool names admitted to overlap (RP-H7/S2-14). */
export const READ_TOOL_NAMES: readonly string[] = [
  'list_files',
  'read_file',
  'read_document',
  'find_paths',
  'search_files',
  'project_matches',
  'git_status',
  'project_context',
];

const READ_NAME_SET = new Set<string>(READ_TOOL_NAMES);

/** Fail-closed admission: only the eight named read tools overlap. */
export function isParallelReadName(name: string): boolean {
  return READ_NAME_SET.has(name);
}

export type CallSegment =
  | { type: 'reads'; calls: ToolCall[] }
  | { type: 'barrier'; call: ToolCall };

/**
 * Plan segments preserving input order: consecutive reads group into
 * chunks of at most [`PARALLEL_READ_CAP`]; every non-read call is its
 * own barrier segment.
 */
export function planSegments(calls: readonly ToolCall[]): CallSegment[] {
  const segments: CallSegment[] = [];
  let reads: ToolCall[] = [];
  const flushReads = (): void => {
    if (reads.length > 0) {
      segments.push({ type: 'reads', calls: reads });
      reads = [];
    }
  };
  for (const call of calls) {
    if (isParallelReadName(call.name)) {
      reads.push(call);
      if (reads.length === PARALLEL_READ_CAP) flushReads();
    } else {
      flushReads();
      segments.push({ type: 'barrier', call });
    }
  }
  flushReads();
  return segments;
}

/** Synthetic settle for a cancelled-unstarted call (never executed). */
export function syntheticSkippedOutcome(): ToolCallOutcome {
  return {
    content: TOOL_SKIPPED,
    failed: false,
    skipped: true,
    trace: { state: 'skipped', outcome: 'abort', parallelRead: 'cancelled-unstarted' },
    instructionTouch: false,
  };
}

function failedOutcome(error: unknown): ToolCallOutcome {
  const content = error instanceof Error && error.message !== '' ? error.message : 'Tool execution failed.';
  return {
    content,
    failed: true,
    skipped: false,
    trace: { state: 'failed', parallelRead: 'execute-threw' },
    instructionTouch: false,
  };
}

export type ScheduledExecutor = (call: ToolCall) => Promise<ToolCallOutcome>;

export interface ExecuteReadSegmentOptions {
  signal?: AbortSignal;
  cap?: number;
}

/**
 * Execute one read segment with a rolling bounded pool (at most
 * `cap` in flight). `signal` is checked before an item starts:
 * unstarted items settle synthetically, started items drain (their
 * executor promise is always awaited). An executor throw settles
 * that one call as failed — every call settles exactly once, and
 * outcomes return in ticket (input) order regardless of completion.
 */
export async function executeReadSegment(
  calls: readonly ToolCall[],
  execute: ScheduledExecutor,
  opts: ExecuteReadSegmentOptions = {},
): Promise<ToolCallOutcome[]> {
  const outcomes: Array<ToolCallOutcome | undefined> = new Array(calls.length).fill(undefined);
  const cap = Math.max(1, Math.floor(opts.cap ?? PARALLEL_READ_CAP));
  let cursor = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const idx = cursor;
      cursor += 1;
      if (idx >= calls.length) return;
      if (opts.signal?.aborted === true) {
        outcomes[idx] = syntheticSkippedOutcome();
        continue;
      }
      try {
        outcomes[idx] = await execute(calls[idx]);
      } catch (error) {
        outcomes[idx] = failedOutcome(error);
      }
    }
  };
  const workers = Math.min(cap, calls.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return outcomes.map((outcome) => outcome ?? syntheticSkippedOutcome());
}

/**
 * Execute a whole model step under the barrier discipline: read
 * segments overlap (cap 4), each barrier runs alone after earlier
 * reads settled and before later reads start. A barrier never starts
 * once aborted (synthetic settle); a started barrier drains.
 * Outcomes return in ticket order, one per call.
 */
export async function executeScheduledCalls(
  calls: readonly ToolCall[],
  execute: ScheduledExecutor,
  opts: ExecuteReadSegmentOptions = {},
): Promise<ToolCallOutcome[]> {
  const outcomes: Array<ToolCallOutcome | undefined> = new Array(calls.length).fill(undefined);
  const indexOf = new Map<ToolCall, number>();
  calls.forEach((call, idx) => indexOf.set(call, idx));
  for (const segment of planSegments(calls)) {
    if (segment.type === 'reads') {
      const settled = await executeReadSegment(segment.calls, execute, opts);
      segment.calls.forEach((call, i) => {
        outcomes[indexOf.get(call) as number] = settled[i];
      });
    } else {
      const idx = indexOf.get(segment.call) as number;
      if (opts.signal?.aborted === true) {
        outcomes[idx] = syntheticSkippedOutcome();
      } else {
        try {
          outcomes[idx] = await execute(segment.call);
        } catch (error) {
          outcomes[idx] = failedOutcome(error);
        }
      }
    }
  }
  return outcomes.map((outcome) => outcome ?? syntheticSkippedOutcome());
}
