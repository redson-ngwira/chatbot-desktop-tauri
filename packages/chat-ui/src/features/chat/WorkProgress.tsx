import { useEffect, useState } from 'react';
import { Check, ChevronRight, CircleAlert, Clock3, LoaderCircle } from 'lucide-react';
import { api } from '../../shared/lib/api';
import type { WorkRun } from './useWorkRun';
import './response-work.css';

type Step = { sequence: number; kind: string; status: string };

const stepNames: Record<string, string> = {
  model: 'Prepare a response',
  web_search: 'Search the web',
  image_search: 'Find images',
  video_search: 'Find videos',
  place_search: 'Find places',
  list_sandbox_files: 'Find available files',
  run_sandbox_code: 'Run code',
  create_document: 'Create a file',
  create_document_illustration: 'Illustrate a file',
  website_retry: 'Retry with a smaller website',
  create_image: 'Create an image',
  render_ui: 'Prepare an interactive result',
  read_skill: 'Read a skill',
  read_work_file: 'Read a source file',
  read_skill_resource: 'Read a skill reference',
  search_chats: 'Look up a previous chat',
};

const statusNames: Record<string, string> = {
  running: 'In progress',
  complete: 'Done',
  success: 'Done',
  cached: 'Reused result',
  error: 'Failed',
  failed: 'Failed',
  unavailable: 'Unavailable',
  timeout: 'Timed out',
  partial: 'Partial result',
};

function groupActivity(events: Step[]) {
  const steps: Step[] = [];
  const pending = new Map<string, number[]>();
  for (const event of events) {
    const matching = pending.get(event.kind) ?? [];
    if (event.status === 'running') {
      matching.push(steps.length);
      pending.set(event.kind, matching);
      steps.push(event);
    } else {
      const index = matching.shift();
      if (index === undefined) steps.push(event);
      else steps[index] = { ...steps[index], status: event.status };
    }
  }
  return steps;
}

export default function WorkProgress({ run }: { run: WorkRun }) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const advancing = run.state === 'running' && !run.cancelRequested;
  useEffect(() => {
    if (!advancing && !open) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending = false;
    async function refresh() {
      if (pending || document.hidden || abort.signal.aborted) return;
      pending = true;
      try {
        const data = await api<Step[]>(`/work/runs/${encodeURIComponent(run.id)}/activity`, {
          signal: abort.signal,
        });
        if (abort.signal.aborted) return;
        setSteps(data);
        setError(false);
      } catch {
        if (!abort.signal.aborted) setError(true);
      } finally {
        pending = false;
        if (advancing && !abort.signal.aborted && !document.hidden)
          timer = setTimeout(refresh, 2500);
      }
    }
    function checkVisibility() {
      clearTimeout(timer);
      void refresh();
    }
    void refresh();
    document.addEventListener('visibilitychange', checkVisibility);
    return () => {
      abort.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', checkVisibility);
    };
  }, [advancing, attempt, open, run.id]);

  const activity = groupActivity(steps);
  const latest = steps.at(-1);
  return (
    <details className="chat-work-progress response-work" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        {advancing ? <LoaderCircle size={14} className="spin" aria-hidden /> : <ChevronRight size={14} className="response-work-chevron" aria-hidden />}
        {advancing && latest ? (stepNames[latest.kind] ?? 'Use a connected tool') : 'Activity'}
        {!!activity.length && <span>{activity.length} {activity.length === 1 ? 'step' : 'steps'}</span>}
      </summary>
      {error && (
        <p role="status">
          Couldn’t load activity.{' '}
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Retry
          </button>
        </p>
      )}
      {!error && !latest && <p>No activity recorded yet.</p>}
      {!!latest && (
        <ol>
          {activity.map((step) => (
            <li key={step.sequence}>
              {['complete', 'success', 'cached'].includes(step.status) ? <Check size={14} aria-hidden /> :
                ['failed', 'error', 'timeout', 'unavailable'].includes(step.status) ? <CircleAlert size={14} aria-hidden /> :
                  <Clock3 size={14} aria-hidden />}
              <span>
                {stepNames[step.kind] ?? 'Use a connected tool'}
                <small>{!advancing && step.status === 'running'
                  ? 'Started'
                  : (statusNames[step.status] ?? step.status)}</small>
              </span>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
