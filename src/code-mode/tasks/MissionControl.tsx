// Mission Control (T-09/T-10; PLAN F18-T3): cross-workspace fleet
// view rendering ONLY scheduler-supplied registry records. The
// roster shows exactly the supplied projection (name/path, mode,
// live/inactive activity, parent task link) — no field is derived
// from a copied title and no agent or status is invented. Before
// the registry supplies anything it renders the named empty state
// verbatim. Per-agent Stop routes through the registry seam prop
// (default: the delegation bridge port over `code_end_run`) and
// keeps the Stopping… posture until the record settles or is no
// longer supplied — settlement is the scheduler's fact, never
// claimed on request. Job cards share the V-20/T-10 anatomy over
// the S2-13 job record (kind+label, id, elapsed ticking, output
// tail at the 8 KB live cap, reported-once unread marker); no new
// job model is defined here (projections live in the bridge
// delegation shapes this folder consumes).

import { useEffect, useState } from 'react';
import {
  capJobOutputTail, capRunJobs, jobIsUnread, jobStopLabel, runActivityOf, runDisplayPath,
  type JobRecord, type KillOutcome, type RunRecord,
} from '../bridge/shapes/delegation.ts';
import { stopDelegatedRun } from '../bridge/ports/delegation.ts';
import { formatElapsedMs } from './taskStatus.ts';
import './tasks.css';

/** Named empty state (T-09), verbatim. */
export const MISSION_CONTROL_EMPTY = 'no parallel agents';

export interface MissionControlProps {
  /** Scheduler-supplied registry records; absent/empty = empty state. */
  runs?: readonly RunRecord[];
  /**
   * Per-agent stop seam (registry). Defaults to the delegation
   * bridge port (`code_end_run`); injected in tests/host wiring.
   */
  onStopRun?(runId: string): Promise<unknown> | unknown;
  /** Per-job stop seam; absent = job Stop buttons disabled. */
  onStopJob?(jobId: string): Promise<KillOutcome> | KillOutcome;
  onOpenTask?(taskId: string): void;
  nowMs?: number;
}

function elapsedText(startedAtMs: number | undefined, nowMs: number): string | undefined {
  if (startedAtMs === undefined || nowMs < startedAtMs) return undefined;
  return formatElapsedMs(nowMs - startedAtMs);
}

function JobCard(props: {
  job: JobRecord; nowMs: number; stopping: boolean;
  onStopJob?: MissionControlProps['onStopJob'];
  onStop(jobId: string): void;
}) {
  const { job } = props;
  const stateLabel = jobStopLabel(job.state);
  const label = props.stopping && stateLabel !== null ? 'Stopping…' : stateLabel;
  const elapsed = elapsedText(job.startedAtMs, props.nowMs);
  const tail = job.outputTail !== undefined ? capJobOutputTail(job.outputTail) : undefined;
  return (
    <div className="cm-tasks-row" data-job-state={job.state}>
      <div className="cm-tasks-main">
        <span>
          <span className="cm-tasks-name">{job.kind}: {job.label}</span>{' '}
          <span className="cm-tasks-status">{job.id}</span>
          {elapsed !== undefined ? <span className="cm-tasks-elapsed"> · {elapsed}</span> : null}
          {jobIsUnread(job) ? <span className="cm-tasks-tag">Unread</span> : null}
        </span>
        {tail !== undefined && tail !== '' ? (
          <p className="cm-tasks-snippet" title={tail}>{tail}</p>
        ) : null}
      </div>
      {label !== null ? (
        <div className="cm-tasks-actions">
          <button type="button" className="cm-tasks-mini"
            disabled={props.onStopJob === undefined || props.stopping}
            title={props.onStopJob === undefined ? 'Job stop is wired by the workspace host.' : label}
            onClick={() => props.onStop(job.id)}>{label}</button>
        </div>
      ) : null}
    </div>
  );
}

function RunCard(props: {
  run: RunRecord; nowMs: number; stopping: boolean;
  onStopJob?: MissionControlProps['onStopJob'];
  onOpenTask?: MissionControlProps['onOpenTask'];
  onStopRun(runId: string): void;
  onStopJobClick(jobId: string): void;
  stoppingJobs: ReadonlySet<string>;
}) {
  const { run } = props;
  const activity = runActivityOf(run);
  const elapsed = elapsedText(run.startedAtMs, props.nowMs);
  const capped = capRunJobs(run.jobs ?? []);
  const showStop = activity !== 'inactive';
  return (
    <div className="cm-tasks-row" data-run-id={run.runId}>
      <div className="cm-tasks-main">
        <span>
          {run.name !== undefined ? <span className="cm-tasks-name">{run.name}</span> : null}
          <span className="cm-tasks-status">{runDisplayPath(run)}</span>
          {run.mode !== undefined ? <span className="cm-tasks-tag">{run.mode}</span> : null}
          <span className="cm-tasks-status">{activity}</span>
          {elapsed !== undefined ? <span className="cm-tasks-elapsed"> · {elapsed}</span> : null}
        </span>
        {run.parentTaskId !== undefined ? (
          <span>
            {props.onOpenTask !== undefined ? (
              <button type="button" className="cm-tasks-link"
                onClick={() => props.onOpenTask?.(run.parentTaskId as string)}>
                Parent task {run.parentTaskId}
              </button>
            ) : (
              <span className="cm-tasks-status">Parent task {run.parentTaskId}</span>
            )}
          </span>
        ) : run.parentRunId !== undefined ? (
          <span className="cm-tasks-status">Parent run {run.parentRunId}</span>
        ) : null}
        {capped.jobs.map((job) => (
          <JobCard key={job.id} job={job} nowMs={props.nowMs}
            stopping={props.stoppingJobs.has(job.id)}
            onStopJob={props.onStopJob} onStop={props.onStopJobClick} />
        ))}
        {capped.omitted > 0 ? (
          <p className="cm-tasks-note" role="status">
            Showing {capped.jobs.length} of {(run.jobs ?? []).length} jobs (cap 10 per run).
          </p>
        ) : null}
      </div>
      {showStop ? (
        <div className="cm-tasks-actions">
          <button type="button" className="cm-tasks-mini cm-tasks-mini--danger"
            disabled={props.stopping || run.state === 'stopping'}
            onClick={() => props.onStopRun(run.runId)}>
            {props.stopping || run.state === 'stopping' ? 'Stopping…' : 'Stop'}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function MissionControl(props: MissionControlProps) {
  const runs = props.runs ?? [];
  const [tickNow, setTickNow] = useState(() => Date.now());
  const now = props.nowMs ?? tickNow;
  useEffect(() => {
    if (props.nowMs !== undefined) return;
    const timer = setInterval(() => setTickNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [props.nowMs]);
  const [stoppingRuns, setStoppingRuns] = useState<ReadonlySet<string>>(() => new Set());
  const [stoppingJobs, setStoppingJobs] = useState<ReadonlySet<string>>(() => new Set());
  const [message, setMessage] = useState<string | null>(null);

  const stopRun = (runId: string): void => {
    if (stoppingRuns.has(runId)) return;
    setStoppingRuns((prev) => new Set(prev).add(runId));
    setMessage(null);
    const seam = props.onStopRun ?? ((id: string) => stopDelegatedRun({ runId: id }));
    Promise.resolve()
      .then(() => seam(runId))
      .catch(() => {
        // Stop was not recorded host-side: restore the button and
        // say so. A recorded request stays Stopping… until the
        // scheduler record settles or stops being supplied.
        setStoppingRuns((prev) => { const next = new Set(prev); next.delete(runId); return next; });
        setMessage('Stop was not recorded — try again.');
      });
  };

  const stopJob = (jobId: string): void => {
    if (props.onStopJob === undefined || stoppingJobs.has(jobId)) return;
    setStoppingJobs((prev) => new Set(prev).add(jobId));
    setMessage(null);
    Promise.resolve()
      .then(() => props.onStopJob?.(jobId))
      .catch(() => {
        setStoppingJobs((prev) => { const next = new Set(prev); next.delete(jobId); return next; });
        setMessage('Stop was not recorded — try again.');
      });
  };

  return (
    <section className="cm-tasks" aria-label="Mission Control">
      <div className="cm-tasks-head">
        <p className="cm-tasks-heading">Mission Control</p>
      </div>
      {message !== null ? <p className="cm-tasks-msg" role="alert">{message}</p> : null}
      {runs.length === 0 ? (
        <p className="cm-tasks-empty" role="status">{MISSION_CONTROL_EMPTY}</p>
      ) : (
        <div className="cm-tasks-list">
          {runs.map((run) => (
            <RunCard key={run.runId} run={run} nowMs={now}
              stopping={stoppingRuns.has(run.runId)}
              stoppingJobs={stoppingJobs}
              onStopJob={props.onStopJob} onOpenTask={props.onOpenTask}
              onStopRun={stopRun} onStopJobClick={stopJob} />
          ))}
        </div>
      )}
    </section>
  );
}
