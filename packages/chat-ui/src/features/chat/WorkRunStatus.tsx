import { useState, type ReactNode, type Ref } from 'react';
import type { WorkRun } from './useWorkRun';
import WorkApprovalsDialog from './WorkApprovalsDialog';
import WorkProgress from './WorkProgress';

function label(run: WorkRun | null, pending: boolean) {
  if (pending) return 'Working…';
  if (!run) return '';
  switch (run.state) {
    case 'completed':
      if (run.createdAt && run.updatedAt && run.updatedAt > run.createdAt) {
        const seconds = run.updatedAt - run.createdAt;
        return seconds >= 60
          ? `Worked for ${Math.floor(seconds / 60)}m ${seconds % 60}s`
          : `Worked for ${seconds}s`;
      }
      return 'Worked';
    case 'cancelled':
      return 'Work stopped';
    case 'interrupted':
      return 'Work interrupted';
    case 'failed':
      return 'Work couldn’t finish';
  }
  if (run.cancelRequested) return 'Stopping Work…';
  if (run.approvalPending)
    return run.state === 'queued'
      ? 'Waiting for connector approval'
      : 'Preparing the connector results…';
  if (run.planPhase === 'review') return 'Waiting for your plan review';
  if (run.planPhase === 'paused') return 'Work paused';
  if (run.state === 'queued' && run.recoveries) return 'Resuming Work…';
  if (run.state === 'queued') return 'Waiting to start…';
  if (run.planPhase === 'planning') return 'Preparing the plan';
  if (run.planPhase === 'finalizing') return 'Working…';
  return 'Working…';
}

export default function WorkRunStatus({
  run,
  pending,
  error,
  sideButton,
  sideOpen,
  onSide,
  children,
}: {
  run: WorkRun | null;
  pending: boolean;
  error: string;
  sideButton: Ref<HTMLButtonElement>;
  sideOpen: boolean;
  onSide: () => void;
  children?: ReactNode;
}) {
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  if (!run && !pending && !error) return null;
  const detail =
    error ||
    run?.error ||
    (run?.state === 'running' && run.recoveries ? 'Resumed from saved progress.' : '');
  const retry = run?.state === 'failed' || run?.state === 'interrupted';
  return (
    <section className="chat-work-status" aria-label="Work progress">
      <details
        key={run?.planPhase + String(!!run?.approvalPending)}
        className="chat-work-disclosure"
        open={
          run?.approvalPending ||
          run?.planPhase === 'review' ||
          run?.planPhase === 'paused' ||
          !!error ||
          !!run?.error
        }
      >
        <summary>
          <span role="status">{label(run, pending) || 'Couldn’t start Work'}</span>
        </summary>
        {detail && <p className="chat-work-status-detail">{detail}</p>}
        {children}
        {run && <WorkProgress key={run.id} run={run} />}
        {run && (
          <div className="chat-work-actions">
            {run.state === 'queued' && run.approvalPending && (
              <button type="button" onClick={() => setApprovalsOpen(true)}>
                Review actions
              </button>
            )}
            <button ref={sideButton} type="button" aria-expanded={sideOpen} onClick={onSide}>
              Side chat
            </button>
            {retry && (
              <a
                href={`/c/${encodeURIComponent(run.conversationId)}?mode=work&retry=${encodeURIComponent(run.id)}`}
              >
                Retry task
              </a>
            )}
          </div>
        )}
      </details>
      {approvalsOpen && run && (
        <WorkApprovalsDialog runId={run.id} onClose={() => setApprovalsOpen(false)} />
      )}
    </section>
  );
}
