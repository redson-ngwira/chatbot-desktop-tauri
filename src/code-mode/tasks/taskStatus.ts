// Pure task-status derivation (tasks spec T-02/T-03/T-14/T-15, PLAN
// F10-T1/T2). This module is the SINGLE place rail rows and the pending
// inbox derive status: inputs are store TaskSummary projections plus
// explicit session-seam facts, precedence is
// action-required (plan-awaiting-review shares the rank, own label)
// > running/stopping > done-unseen > failed/interrupted > done >
// unknown. done-unseen is purely local viewing state: completed while
// not selected, cleared by opening/viewing the task; it is never
// stored truth. Elapsed text appears only when the seam supplies a
// real value. A running row silent past the threshold states the
// silence duration; no other wording is invented for it.

import type { TaskSummary } from '../store/summaries.ts';

export type TaskPendingKind = 'approval' | 'plan' | 'parked';

export type TaskStatusKind =
  | 'plan-awaiting-review'
  | 'action-required'
  | 'stopping'
  | 'running'
  | 'done-unseen'
  | 'interrupted'
  | 'failed'
  | 'done'
  | 'unknown';

export type TaskStatusDot =
  | 'plan'
  | 'action'
  | 'stopping'
  | 'running'
  | 'done-unseen'
  | 'interrupted'
  | 'failed'
  | 'done'
  | 'unknown';

/** Session-seam facts a rail entry may supply beside its summary. */
export interface TaskStatusFacts {
  /** A tool approval is awaiting the user's answer. */
  pendingApproval?: boolean;
  /** A follow-up is parked for the next turn (inbox-only, not action-required). */
  parkedFollowUp?: boolean;
  /** A plan awaits review in the conversation/artifacts surface (T-15). */
  planAwaitingReview?: boolean;
  /** Stop was requested; busy posture holds until settlement records. */
  stopping?: boolean;
  /** The last turn was interrupted (e.g. by restart) — never running. */
  interrupted?: boolean;
  /** Most recent output-chunk time, when the seam supplies it. */
  lastOutputAtMs?: number;
  pendingCallId?: string;
  pendingTool?: string;
  pendingPrompt?: string;
}

export interface TaskStatusContext {
  nowMs?: number;
  activeTaskId?: string | null;
  viewedTaskIds?: ReadonlySet<string> | readonly string[];
}

export interface TaskStatusView {
  kind: TaskStatusKind;
  label: string;
  dot: TaskStatusDot;
  /** Lower sorts first under status-precedence ordering. */
  rank: number;
  pendingCount: number;
  actionRequired: boolean;
  running: boolean;
  elapsedMs?: number;
  silenceSeconds?: number;
  /** Label a Stop control should carry now; null when no run is live. */
  stopLabel: 'Stop' | 'Stopping…' | null;
}

export const NO_OUTPUT_THRESHOLD_MS = 30_000;

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function isViewed(id: string, ctx: TaskStatusContext): boolean {
  if (ctx.activeTaskId === id) return true;
  const viewed = ctx.viewedTaskIds;
  if (viewed === undefined) return false;
  return typeof (viewed as ReadonlySet<string>).has === 'function'
    ? (viewed as ReadonlySet<string>).has(id)
    : (viewed as readonly string[]).includes(id);
}

function flaggedPendingCount(facts: TaskStatusFacts): number {
  return (
    (facts.pendingApproval === true ? 1 : 0) +
    (facts.parkedFollowUp === true ? 1 : 0) +
    (facts.planAwaitingReview === true ? 1 : 0)
  );
}

/** Elapsed text from a real seam value only; undefined stays undefined. */
export function formatElapsedMs(elapsedMs: number | undefined): string | undefined {
  const ms = finite(elapsedMs);
  if (ms === undefined || ms < 0) return undefined;
  const totalSeconds = Math.floor(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds - minutes * 60;
  if (minutes < 60) return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${String(minutes - hours * 60).padStart(2, '0')}m`;
}

export function deriveTaskStatus(
  summary: TaskSummary,
  facts: TaskStatusFacts = {},
  ctx: TaskStatusContext = {},
): TaskStatusView {
  const fallbackPending = Math.max(0, Math.floor(finite(summary.pendingCount) ?? 0));
  const pendingCount = Math.max(fallbackPending, flaggedPendingCount(facts));
  const elapsed = finite(summary.elapsedMs);
  const base: Omit<TaskStatusView, 'kind' | 'label' | 'dot' | 'rank' | 'actionRequired' | 'running' | 'stopLabel'> = {
    pendingCount,
    ...(elapsed !== undefined && elapsed >= 0 ? { elapsedMs: elapsed } : {}),
  };
  const done = (kind: TaskStatusKind, label: string, dot: TaskStatusDot, rank: number,
    extra: Partial<TaskStatusView> = {}): TaskStatusView => ({
    kind, label, dot, rank, actionRequired: false, running: false, stopLabel: null,
    ...base, ...extra,
  });

  const planAwaiting = facts.planAwaitingReview === true;
  const approvalPending = facts.pendingApproval === true;
  // Plan awaiting review holds the action-required rank under its own
  // label (T-15); dismissal elsewhere never clears it to done here.
  if (planAwaiting) {
    return done('plan-awaiting-review', 'Plan awaiting review', 'plan', 0, {
      actionRequired: true,
      running: summary.derivedStatus === 'running',
    });
  }
  if (approvalPending) {
    return done('action-required', 'Approval needed', 'action', 0, {
      actionRequired: true,
      running: summary.derivedStatus === 'running',
    });
  }
  // Summary-only callers (pendingCount with no kind facts) get an
  // honest generic label rather than an invented approval claim.
  const kindUnknown = facts.pendingApproval === undefined
    && facts.parkedFollowUp !== true && !planAwaiting;
  if (kindUnknown && fallbackPending > 0) {
    return done('action-required', 'Action needed', 'action', 0, { actionRequired: true });
  }
  // A restart-interrupted turn reads interrupted, never running (T-07).
  if (facts.interrupted === true) {
    return done('interrupted', 'Interrupted', 'interrupted', 3);
  }
  // Stopping holds only until settlement records land (derived done).
  if (facts.stopping === true && summary.derivedStatus === 'running') {
    return done('stopping', 'Stopping…', 'stopping', 1, {
      running: true, stopLabel: 'Stopping…',
    });
  }
  if (summary.derivedStatus === 'running') {
    const lastOutput = finite(facts.lastOutputAtMs);
    const now = finite(ctx.nowMs);
    const silenceMs = lastOutput !== undefined && now !== undefined && now >= lastOutput
      ? now - lastOutput
      : undefined;
    const silenceSeconds = silenceMs !== undefined ? Math.floor(silenceMs / 1000) : undefined;
    const label = silenceMs !== undefined && silenceMs > NO_OUTPUT_THRESHOLD_MS && silenceSeconds !== undefined
      ? `Running · no output for ${silenceSeconds}s`
      : 'Running';
    return done('running', label, 'running', 1, {
      running: true,
      stopLabel: 'Stop',
      ...(silenceSeconds !== undefined ? { silenceSeconds } : {}),
    });
  }
  if (summary.derivedStatus === 'done') {
    return isViewed(summary.id, ctx)
      ? done('done', 'Done', 'done', 4)
      : done('done-unseen', 'Done unseen', 'done-unseen', 2);
  }
  if (summary.derivedStatus === 'failed') {
    return done('failed', 'Failed', 'failed', 3);
  }
  return done('unknown', 'Unknown', 'unknown', 5);
}

// --- Pending inbox derivation (T-04/T-05; PLAN F10-T2) ----------------
// Approvals, plan reviews and parked follow-ups grouped by owning
// task. The inbox only points at conversation surfaces; it decides
// nothing itself. Done-unseen is counted, never listed as pending.

export interface TaskPendingSource extends TaskStatusFacts {
  summary: TaskSummary;
}

export interface PendingInboxRow {
  taskId: string;
  title: string;
  kind: TaskPendingKind;
  label: string;
  callId?: string;
  tool?: string;
  prompt?: string;
}

export interface PendingInboxGroup {
  taskId: string;
  title: string;
  rows: PendingInboxRow[];
}

export interface PendingInboxDerivation {
  groups: PendingInboxGroup[];
  rows: PendingInboxRow[];
  pendingRowCount: number;
  doneUnseenCount: number;
}

const KIND_ORDER: Record<TaskPendingKind, number> = { plan: 0, approval: 1, parked: 2 };

export function derivePendingInbox(
  entries: readonly TaskPendingSource[],
  ctx: TaskStatusContext = {},
): PendingInboxDerivation {
  const groups: PendingInboxGroup[] = [];
  let doneUnseenCount = 0;
  for (const entry of entries) {
    const rows: PendingInboxRow[] = [];
    const push = (kind: TaskPendingKind, label: string): void => {
      rows.push({
        taskId: entry.summary.id, title: entry.summary.title, kind, label,
        ...(entry.pendingCallId !== undefined ? { callId: entry.pendingCallId } : {}),
        ...(entry.pendingTool !== undefined ? { tool: entry.pendingTool } : {}),
        ...(entry.pendingPrompt !== undefined ? { prompt: entry.pendingPrompt } : {}),
      });
    };
    if (entry.planAwaitingReview === true) push('plan', 'Plan awaiting review');
    if (entry.pendingApproval === true) {
      push('approval', entry.pendingPrompt ?? 'Approval needed');
    } else if (
      entry.pendingApproval === undefined && entry.planAwaitingReview !== true
      && entry.parkedFollowUp !== true
      && Math.max(0, Math.floor(finite(entry.summary.pendingCount) ?? 0)) > 0
    ) {
      push('approval', 'Action needed');
    }
    if (entry.parkedFollowUp === true) push('parked', 'Parked follow-up');
    if (rows.length > 0) {
      rows.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
      groups.push({ taskId: entry.summary.id, title: entry.summary.title, rows });
    }
    if (deriveTaskStatus(entry.summary, entry, ctx).kind === 'done-unseen') {
      doneUnseenCount += 1;
    }
  }
  groups.sort((a, b) => {
    const byKind = KIND_ORDER[a.rows[0].kind] - KIND_ORDER[b.rows[0].kind];
    return byKind !== 0 ? byKind : a.title.localeCompare(b.title);
  });
  const flat = groups.flatMap((group) => group.rows);
  return { groups, rows: flat, pendingRowCount: flat.length, doneUnseenCount };
}
