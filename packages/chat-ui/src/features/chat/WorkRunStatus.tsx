import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { WorkRun } from './useWorkRun';
import WorkApprovalsDialog from './WorkApprovalsDialog';

import { workStatusLabel as label } from './workStatusLabel';

export default function WorkRunStatus({
  run,
  pending,
  stopping,
  focusRun,
  onApprovalChange,
  error,
  children,
}: {
  run: WorkRun | null;
  pending: boolean;
  stopping: boolean;
  focusRun: boolean;
  onApprovalChange: () => void;
  error: string;
  children?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(!!run?.approvalPending || run?.planPhase === 'review' || run?.planPhase === 'paused');
  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const summary = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!focusRun) return;
    summary.current?.scrollIntoView({ block: 'center' });
    summary.current?.focus({ preventScroll: true });
  }, [focusRun, run?.id]);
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
        onToggle={event => setExpanded(event.currentTarget.open)}
        open={
          run?.approvalPending ||
          run?.planPhase === 'review' ||
          run?.planPhase === 'paused' ||
          !!error ||
          !!run?.error ||
          retry
        }
      >
        <summary ref={summary} id={run ? `work-run-${run.id}` : undefined}>
          <span role="status">{stopping ? 'Stopping Work…' : (label(run, pending) || 'Couldn’t start Work')}</span>
        </summary>
        {detail && <p className="chat-work-status-detail">{detail}</p>}
        {expanded && children}
        {expanded && !children && !detail && !run?.approvalPending && (
          <p className="chat-work-status-detail">
            {run?.state === 'completed' || run?.state === 'cancelled' ? run.title :
              pending ? 'Sending your request…' : 'You can leave this chat and come back to the result.'}
          </p>
        )}
        {run?.state === 'queued' && run.approvalPending && (
          <div className="chat-work-actions">
            <button type="button" onClick={() => setApprovalsOpen(true)}>
              Review actions
            </button>
          </div>
        )}
      </details>
      {approvalsOpen && run && (
        <WorkApprovalsDialog conversationId={run.conversationId} runId={run.id} onChange={onApprovalChange} onClose={() => setApprovalsOpen(false)} />
      )}
    </section>
  );
}
