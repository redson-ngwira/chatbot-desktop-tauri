// Trace ledger (V-13/V-14/V-17; PLAN F11-T3). All/Commands/
// Failures filters + text search over the single EvidenceRefs
// model; command output folded by default per record; row click
// opens the in-pane record inspector (Input/Output/timing at
// larger caps, same presentation); running durations tick; the
// rendered window is bounded with an omitted-count line; the
// Outputs section lists file-producing actions that open through
// the files seam. Empty states split no-calls-yet vs no-match.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  classifyEvidence, evidenceOpenAction, filterEvidence, formatDurationMs,
  inspectorOutput, outputEvidence, windowTraceRows,
  type EvidenceInput, type EvidenceView, type TraceFilter,
} from './EvidenceRefs.ts';

export interface TraceLedgerProps {
  evidence: readonly EvidenceInput[];
  onOpenFile?(path: string): void;
  loading?: boolean;
  error?: string | null;
  /** Fixed clock for tests; otherwise a 1 s tick while rows run. */
  nowMs?: number;
}

const STATE_LABELS: Record<EvidenceView['state'], string> = {
  running: 'Running', success: 'Done', failure: 'Failed',
  timeout: 'Timed out', denied: 'Denied', unknown: 'Unknown',
};

export function TraceLedger(props: TraceLedgerProps) {
  const [filter, setFilter] = useState<TraceFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const inputByIdRef = useRef(new Map<string, EvidenceInput>());

  const views = useMemo(
    () => props.evidence.map((input) => classifyEvidence(input, props.nowMs ?? Date.now())),
    // `tick` re-derives running durations once per second below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.evidence, props.nowMs, tick],
  );
  inputByIdRef.current = new Map(props.evidence.map((i) => [i.id, i]));

  const anyRunning = views.some((v) => v.state === 'running');
  useEffect(() => {
    if (!anyRunning || props.nowMs !== undefined) return;
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, [anyRunning, props.nowMs]);

  const filtered = filterEvidence(views, { filter, query });
  const { rows, omitted } = windowTraceRows(filtered);
  const outputs = outputEvidence(views);
  const failureCount = views.filter((v) => v.isFailure).length;
  const selected = views.find((v) => v.id === selectedId) ?? null;
  const selectedRaw = selected ? inputByIdRef.current.get(selected.id) : undefined;

  const pill = (value: TraceFilter, label: string, badge?: number) => (
    <button key={value} type="button" className="cm-ver-pill"
      aria-pressed={filter === value} onClick={() => setFilter(value)}>
      {label}{badge !== undefined ? ` (${badge})` : ''}
    </button>
  );

  return (
    <div className="cm-ver-trace" data-testid="trace-ledger">
      {props.error ? <p className="cm-ver-error" role="alert">{props.error}</p> : null}
      {props.loading === true ? <p role="status">Loading trace…</p> : null}
      <div className="cm-ver-row" role="group" aria-label="Trace filters">
        {pill('all', 'All')}
        {pill('commands', 'Commands')}
        {pill('failures', 'Failures', failureCount)}
        <label className="cm-ver-field">
          <span>Search</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter trace text" aria-label="Search trace" />
        </label>
      </div>
      {views.length === 0 && props.loading !== true ? (
        <p className="cm-ver-empty" role="status">No calls yet. Commands and checks will appear here as evidence.</p>
      ) : filtered.length === 0 ? (
        <p className="cm-ver-empty" role="status">No trace rows match this filter.</p>
      ) : (
        <ul className="cm-ver-trace-rows">
          {rows.map((view) => (
            <li key={view.id}>
              <button type="button" className="cm-ver-trace-row"
                aria-expanded={selectedId === view.id}
                onClick={() => setSelectedId((cur) => (cur === view.id ? null : view.id))}>
                <span className={`cm-ver-state cm-ver-state--${view.state}`}>
                  {STATE_LABELS[view.state]}
                </span>
                <span className="cm-ver-trace-cmd">{view.command || view.kind}</span>
                {view.exitCode !== null ? <span className="cm-ver-note">exit {view.exitCode}</span> : null}
                {view.durationLabel !== undefined ? (
                  <span className="cm-ver-note">
                    {view.state === 'running' && view.startedAtMs !== undefined
                      ? `running ${formatDurationMs((props.nowMs ?? Date.now()) - view.startedAtMs)}`
                      : view.durationLabel}
                  </span>
                ) : null}
                {view.timedOut ? <span className="cm-ver-note">timeout ≠ failure</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
      {omitted > 0 ? (
        <p className="cm-ver-note" role="status">
          +{omitted} older rows omitted from this view (rendered window bound).
        </p>
      ) : null}
      {selected !== null ? (
        <section className="cm-ver-inspector" aria-label="Record inspector">
          <h4>Record detail</h4>
          <dl className="cm-ver-report-grid">
            <div><dt>State</dt><dd>{STATE_LABELS[selected.state]}</dd></div>
            <div><dt>Exit</dt><dd>{selected.exitCode ?? '—'}</dd></div>
            <div><dt>Duration</dt><dd>{selected.durationLabel ?? '—'}{selected.timedOut ? ' (timeout, not failure/exit)' : ''}</dd></div>
            {selected.proposalHash !== undefined
              ? <div><dt>Proposal</dt><dd>{selected.proposalHash}</dd></div> : null}
          </dl>
          <p className="cm-ver-note">Input</p>
          <pre className="cm-ver-pre">{selected.inputText || '—'}</pre>
          <p className="cm-ver-note">Output</p>
          <pre className="cm-ver-pre">
            {inspectorOutput(selected, [selectedRaw?.stdout, selectedRaw?.stderr, selectedRaw?.output].filter(Boolean).join('\n')).text || '—'}
          </pre>
          {selected.findings.length > 0 || selected.overallVerdict !== undefined || selected.overallExplanation !== undefined ? (
            <div className="cm-ver-review">
              {selected.overallVerdict !== undefined
                ? <p><strong>Verdict:</strong> {selected.overallVerdict}</p> : null}
              {selected.overallExplanation !== undefined
                ? <p>{selected.overallExplanation}</p> : null}
              <ul className="cm-ver-report-list">
                {selected.findings.map((f, i) => (
                  <li key={i}>
                    {f.severity}{f.confidence !== undefined ? ` · confidence ${f.confidence}` : ''}
                    {f.path !== undefined ? ` · ${f.path}${f.line !== undefined ? `:${f.line}` : ''}` : ''}
                    {f.priority !== undefined ? ` · ${f.priority}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}
      <section className="cm-ver-outputs" aria-label="Outputs">
        <h4>Outputs</h4>
        {outputs.length === 0 ? (
          <p className="cm-ver-empty" role="status">No file outputs in this trace yet.</p>
        ) : (
          <ul className="cm-ver-report-list">
            {outputs.map((view) => {
              const action = evidenceOpenAction(view);
              return (
                <li key={view.id}>
                  <span>{view.path ?? view.command ?? view.id}</span>{' '}
                  {action.kind === 'file' ? (
                    <button type="button" className="cm-ver-btn"
                      onClick={() => props.onOpenFile?.(action.path)}
                      disabled={props.onOpenFile === undefined}
                      title={props.onOpenFile === undefined ? 'Files seam not wired by the shell yet' : `Open ${action.path}`}>
                      Open
                    </button>
                  ) : (
                    <span className="cm-ver-note">{action.reason}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
