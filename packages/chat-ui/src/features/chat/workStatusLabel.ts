import type { WorkRun } from './useWorkRun';

export function workStatusLabel(run: WorkRun | null, pending: boolean): string {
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
