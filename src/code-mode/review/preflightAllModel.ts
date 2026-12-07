// Bundle preflight-all model (R-23b, PLAN F19-T3): preflight EVERY
// bundle proposal before touching anything. A bundle member is a
// `proposed` or `conflict` record in sorted path order; applied /
// in-flight records are not bundle members (the R-23a serial plan in
// proposalModel.ts still lists those as skipped for its own UI).
// A member is `ready` only when it is `proposed`, its revision is
// current as last refetched, and the host probe (disk snapshot ==
// staged before, revision current — the Rust RP-U9 preflight is the
// authoritative half) does not report it stale. A `conflict` member
// is stale by definition. Any stale member refuses the whole
// Apply-all: the runner below makes zero apply calls and returns
// per-file skipped outcomes with reasons. When every member is
// ready, apply runs serially in sorted order with exact per-file
// outcomes — earlier files stay applied on a mid-bundle failure,
// exactly as R-23a/R-15; no all-or-nothing is ever claimed.
import type { RecordView } from '../bridge/shapes/proposal.ts';
import {
  actionsForRecord, deriveAppliedPatchDelta,
  type AppliedPatchDelta, type ProposalOutcome,
} from './proposalModel.ts';

export type PreflightStatus = 'ready' | 'stale';

export interface PreflightOutcome {
  id: string;
  path: string;
  status: PreflightStatus;
  /** Stated reason whenever not ready; empty when ready. */
  reason: string;
  revision: number;
}

export interface PreflightAllResult {
  /** Per-file preflight verdicts for bundle members, sorted by path. */
  outcomes: PreflightOutcome[];
  /** True only when at least one member exists and every member is ready. */
  ready: boolean;
  /** Eligible (proposed, sorted) records; apply only when `ready`. */
  eligible: RecordView[];
}

/**
 * Host disk/revision probe: return false when the record is stale
 * (disk snapshot != staged `before`, or revision no longer current).
 * Absent probe = phase/revision-as-refetched check only; the host
 * CAS re-check at apply time still governs (mid-bundle honesty).
 */
export type PreflightProbe = (record: RecordView) => boolean;

function byPathThenId(a: RecordView, b: RecordView): number {
  if (a.path !== b.path) return a.path < b.path ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

function isBundleMember(record: RecordView): boolean {
  return record.phase === 'proposed' || record.phase === 'conflict';
}

/** Preflight every bundle member without touching anything. */
export function planPreflightAll(
  records: readonly RecordView[],
  probe?: PreflightProbe,
): PreflightAllResult {
  const members = records.filter(isBundleMember).sort(byPathThenId);
  const outcomes: PreflightOutcome[] = [];
  const eligible: RecordView[] = [];
  for (const record of members) {
    if (record.phase === 'conflict') {
      outcomes.push({
        id: record.id,
        path: record.path,
        status: 'stale',
        reason: actionsForRecord(record).apply.reason,
        revision: record.revision,
      });
      continue;
    }
    eligible.push(record);
    if (probe !== undefined && !probe(record)) {
      outcomes.push({
        id: record.id,
        path: record.path,
        status: 'stale',
        reason: 'Stale preflight: disk no longer matches the staged before text, or the revision is no longer current — Apply-all refuses the whole bundle and writes nothing.',
        revision: record.revision,
      });
    } else {
      outcomes.push({
        id: record.id,
        path: record.path,
        status: 'ready',
        reason: '',
        revision: record.revision,
      });
    }
  }
  const ready = outcomes.length > 0 && outcomes.every((o) => o.status === 'ready');
  return { outcomes, ready, eligible };
}

/** The no-apply-without-preflight guard. */
export function canApplyAllAfterPreflight(result: PreflightAllResult): boolean {
  return result.ready;
}

export interface PreflightApplyResult {
  preflight: PreflightAllResult;
  /** Per-file outcomes (skipped-with-reasons when refused at preflight). */
  outcomes: ProposalOutcome[];
  delta: AppliedPatchDelta;
  /** True only when preflight passed and serial apply was attempted. */
  attempted: boolean;
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message !== '' ? error.message : 'apply failed';
}

/**
 * Preflight-all-then-apply runner: refuses (zero apply calls) unless
 * every bundle member preflights ready; otherwise applies eligible
 * records serially in sorted order, collecting exact per-file
 * outcomes (earlier files stay applied on a mid-bundle failure).
 */
export async function runPreflightAllApply(input: {
  records: readonly RecordView[];
  probe?: PreflightProbe;
  apply: (record: RecordView) => Promise<unknown>;
}): Promise<PreflightApplyResult> {
  const preflight = planPreflightAll(input.records, input.probe);
  if (!canApplyAllAfterPreflight(preflight)) {
    const outcomes: ProposalOutcome[] = preflight.outcomes.map((o) => ({
      id: o.id,
      path: o.path,
      status: 'skipped',
      message: o.reason,
    }));
    return { preflight, outcomes, delta: deriveAppliedPatchDelta(outcomes), attempted: false };
  }
  const outcomes: ProposalOutcome[] = [];
  for (const record of preflight.eligible) {
    try {
      await input.apply(record);
      outcomes.push({ id: record.id, path: record.path, status: 'applied', message: '' });
    } catch (error) {
      outcomes.push({ id: record.id, path: record.path, status: 'failed', message: errorMessage(error) });
    }
  }
  return { preflight, outcomes, delta: deriveAppliedPatchDelta(outcomes), attempted: true };
}
