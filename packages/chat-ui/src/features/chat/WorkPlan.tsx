'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, post } from '../../shared/lib/api';
import type { WorkRun } from './useWorkRun';
import './work-plan.css';

type WorkPlan = {
  phase: NonNullable<WorkRun['planPhase']>;
  revision: number;
  pauseRequested: boolean;
  summary?: string;
  question?: string;
  direction?: string;
  steps?: {
    title: string;
    task: string;
    dependsOn: number[] | null;
    output?: string;
    error?: string;
  }[];
};

export default function RunPlan({
  run,
  focused = false,
  onControl,
}: {
  run: WorkRun;
  focused?: boolean;
  onControl?: () => void;
}) {
  const [plan, setPlan] = useState<WorkPlan>();
  const [answer, setAnswer] = useState('');
  const [direction, setDirection] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(
    focused || run.planPhase === 'review' || run.planPhase === 'paused',
  );
  const [refresh, setRefresh] = useState(0);
  const requestVersion = useRef(0);
  const running = run.state === 'queued' || run.state === 'running';
  const path = `/work/runs/${encodeURIComponent(run.id)}/plan`;

  useEffect(() => {
    if (focused || run.planPhase === 'review' || run.planPhase === 'paused') setOpen(true);
  }, [focused, run.planPhase]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      const version = requestVersion.current;
      try {
        const value = await api<WorkPlan>(path, { signal: controller.signal });
        if (controller.signal.aborted || version !== requestVersion.current) return;
        setPlan((existing) => existing && existing.revision > value.revision ? existing : value);
      } catch (err) {
        if (!controller.signal.aborted && version === requestVersion.current) {
          setError(err instanceof Error ? err.message : 'Could not load the work plan.');
        }
      } finally {
        if (!controller.signal.aborted && running) timer = setTimeout(load, 2400);
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [open, path, refresh, running, run.planPhase]);

  async function control(action: 'pause' | 'continue' | 'retry') {
    if (busy || !plan) return;
    requestVersion.current++;
    setBusy(true);
    setError('');
    try {
      setPlan(
        await api<WorkPlan>(
          path,
          post({
            action,
            revision: plan.revision,
            answer: action === 'continue' ? answer : '',
            direction: action === 'continue' ? direction : '',
          }),
        ),
      );
      onControl?.();
      if (action === 'continue') {
        setAnswer('');
        setDirection('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the work plan.');
    } finally {
      setBusy(false);
      setRefresh((value) => value + 1);
    }
  }

  function continueRun(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void control('continue');
  }

  const review = plan?.phase === 'review';
  const awaitingInput = running && !run.cancelRequested && (review || plan?.phase === 'paused');
  const canPause =
    run.state === 'running' &&
    !run.cancelRequested &&
    (plan?.phase === 'planning' || plan?.phase === 'executing');
  const canRetry =
    (run.state === 'failed' || run.state === 'interrupted') &&
    !run.assistantId &&
    (plan?.phase === 'planning' || plan?.phase === 'executing' || plan?.phase === 'finalizing');

  return (
    <details
      className="work-plan"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Plan</summary>
      {error && (
        <p role="alert" className="work-error">
          {error}{' '}
          <button
            className="work-text-action"
            type="button"
            onClick={() => {
              setError('');
              setRefresh((value) => value + 1);
            }}
          >
            Refresh plan
          </button>
        </p>
      )}
      {open && !plan && !error && <p className="work-muted">Loading plan…</p>}
      {plan?.phase === 'planning' && running && (
        <p className="work-muted">Preparing a plan for review.</p>
      )}
      {plan?.summary && <p>{plan.summary}</p>}
      {!!plan?.steps?.length && (run.planPhase === 'review' || run.planPhase === 'paused' || run.state === 'failed' || run.state === 'interrupted') && (
        <ol className="work-plan-steps">
          {plan.steps.map((step, index) => (
            <li key={index}>
              <div className="work-plan-step-title">
                <strong>{step.title}</strong>
                <small>{step.output ? 'Saved' : step.error ? 'Failed' : 'Pending'}</small>
              </div>
              <p className="work-muted">{step.task}</p>
              {!!step.dependsOn?.length && (
                <small className="work-muted">
                  After {step.dependsOn.map((id) => `step ${id + 1}`).join(', ')}
                </small>
              )}
              {step.output && (
                <details className="work-plan-notes">
                  <summary>Saved notes</summary>
                  <p>{step.output}</p>
                </details>
              )}
            </li>
          ))}
        </ol>
      )}
      {awaitingInput && (
        <form className="work-plan-form" onSubmit={continueRun}>
          {review && plan?.question && (
            <label className="work-field">
              <span>{plan.question}</span>
              <textarea
                required
                rows={2}
                maxLength={4000}
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                disabled={busy}
              />
            </label>
          )}
          <label className="work-field">
            <span>Change direction (optional)</span>
            <textarea
              rows={2}
              maxLength={4000}
              value={direction}
              onChange={(event) => setDirection(event.target.value)}
              disabled={busy}
              placeholder={plan?.direction || 'Add a constraint or change what to prioritize.'}
            />
          </label>
          <button
            type="submit"
            className="work-primary"
            disabled={busy || Boolean(review && plan?.question && !answer.trim())}
          >
            {review ? 'Approve plan and run' : 'Resume from saved steps'}
          </button>
        </form>
      )}
      {canPause && (
        <button
          className="work-text-action"
          type="button"
          disabled={busy || plan?.pauseRequested}
          onClick={() => void control('pause')}
        >
          {plan?.pauseRequested ? 'Pausing after current steps…' : 'Pause after current steps'}
        </button>
      )}
      {canRetry && (
        <button
          className="work-text-action"
          type="button"
          disabled={busy}
          onClick={() => void control('retry')}
        >
          Retry unfinished steps
        </button>
      )}
    </details>
  );
}
