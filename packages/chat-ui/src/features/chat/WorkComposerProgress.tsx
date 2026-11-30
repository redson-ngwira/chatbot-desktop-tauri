import { LoaderCircle } from 'lucide-react';
import type { WorkRun } from './useWorkRun';
import { workStatusLabel } from './workStatusLabel';

export default function WorkComposerProgress({
  run,
  pending,
  error,
}: {
  run: WorkRun | null;
  pending: boolean;
  error: string;
}) {
  const text = workStatusLabel(run, pending);
  if (!text && !error) return null;
  return (
    <div className="composer-work-progress" role="status" aria-live="polite">
      {pending && <LoaderCircle size={13} className="spin" aria-hidden />}
      <span>{error || text}</span>
    </div>
  );
}
