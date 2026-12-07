// Cross-task pending inbox (T-04/T-05; PLAN F10-T2): approvals
// awaiting an answer, plan-awaiting-review rows, and parked
// follow-ups grouped by owning task. Each row only points at its
// owning conversation surface (the DecisionCard seam is injected
// by the parent); this folder decides nothing. The badge count is
// exactly the number of pending rows; done-unseen is counted
// separately and never listed as pending.

import { useMemo } from 'react';
import type { TaskRecord } from '../session/record/schema.ts';
import {
  derivePendingInbox, deriveTaskStatus,
  type PendingInboxRow, type TaskStatusContext,
} from './taskStatus.ts';
import { buildRailEntries, type TaskRailEntry } from './railModel.ts';

export interface PendingInboxProps extends TaskStatusContext {
  entries?: readonly TaskRailEntry[];
  /** Record projection fallback when entries are not supplied. */
  tasks?: readonly TaskRecord[];
  /** Parent-wired jump to the owning conversation decision surface. */
  onJumpToDecision?(taskId: string, row: PendingInboxRow): void;
  /** Fallback/open seam (also used for done-unseen rows). */
  onOpenTask?(taskId: string): void;
}

export function PendingInbox(props: PendingInboxProps) {
  const entries = useMemo<readonly TaskRailEntry[]>(
    () => props.entries ?? (props.tasks !== undefined ? buildRailEntries(props.tasks) : []),
    [props.entries, props.tasks],
  );
  const ctx: TaskStatusContext = {
    nowMs: props.nowMs, activeTaskId: props.activeTaskId, viewedTaskIds: props.viewedTaskIds,
  };
  const derivation = useMemo(
    () => derivePendingInbox(entries, ctx),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, props.nowMs, props.activeTaskId, props.viewedTaskIds],
  );
  const unseen = entries.filter(
    (entry) => deriveTaskStatus(entry.summary, entry, ctx).kind === 'done-unseen',
  );
  const canJump = props.onJumpToDecision !== undefined || props.onOpenTask !== undefined;

  const jump = (taskId: string, row?: PendingInboxRow): void => {
    if (row !== undefined && props.onJumpToDecision !== undefined) {
      props.onJumpToDecision(taskId, row);
    } else {
      props.onOpenTask?.(taskId);
    }
  };

  return (
    <section className="cm-tasks-inbox" aria-label="Waiting on you">
      <p className="cm-tasks-inbox-head">
        <span>Waiting on you</span>
        {derivation.pendingRowCount > 0 ? (
          <span className="cm-tasks-badge" aria-label={`${derivation.pendingRowCount} pending`}>
            {derivation.pendingRowCount}
          </span>
        ) : null}
      </p>
      {derivation.pendingRowCount === 0 ? (
        <p className="cm-tasks-note" role="status">
          Nothing waiting on you. Approvals, plan reviews and parked follow-ups
          across tasks will appear here.
        </p>
      ) : (
        derivation.groups.map((group) => (
          <div key={group.taskId} className="cm-tasks-inbox-group">
            <p className="cm-tasks-inbox-task">{group.title}</p>
            {group.rows.map((row, index) => (
              <button key={`${row.kind}:${row.callId ?? index}`} type="button"
                className="cm-tasks-inbox-row" disabled={!canJump}
                title={canJump ? row.label : 'Jumping is wired by the workspace host.'}
                onClick={() => jump(group.taskId, row)}>
                <span className="cm-tasks-inbox-kind" data-kind={row.kind}>
                  {row.kind === 'plan' ? 'Plan' : row.kind === 'approval' ? 'Approval' : 'Parked'}
                </span>
                <span className="cm-tasks-inbox-label">{row.label}</span>
              </button>
            ))}
          </div>
        ))
      )}
      {unseen.length > 0 ? (
        <p className="cm-tasks-note cm-tasks-inbox-unseen">
          {unseen.length} done unseen:{' '}
          {unseen.map((entry, index) => (
            <span key={entry.summary.id}>
              {index > 0 ? ', ' : ''}
              {props.onOpenTask !== undefined ? (
                <button type="button" className="cm-tasks-link"
                  onClick={() => props.onOpenTask?.(entry.summary.id)}>
                  {entry.summary.title}
                </button>
              ) : (
                entry.summary.title
              )}
            </span>
          ))}
        </p>
      ) : null}
    </section>
  );
}
