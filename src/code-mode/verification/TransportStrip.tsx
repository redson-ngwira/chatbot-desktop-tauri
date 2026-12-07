// Transport/diagnostics strip (E4/E19): the E3 ring rendered apart
// from tool-failure rows, so a failed API call is never conflated with
// a failed tool. Attempts join on `logicalId` — a retry that succeeds
// renders as one recovered entry. Live by default: subscribes to the
// ring via `subscribeDiagnostics` (14a), re-reads the capped snapshot
// per record, and unsubscribes on unmount; a host may instead pass
// controlled `records`. The `Export diagnostics` button is the only
// file-producing path: user-clicked, local Blob download of the 14a
// serializer output (hashed ids, ring caps), revoked after use. No
// network call of any kind originates here (E6/E8 rejections).

import { useEffect, useState } from 'react';
import {
  getDiagnosticsSnapshot, subscribeDiagnostics, type DiagnosticsRecord,
} from '../../runtime/diagnostics.ts';
import {
  attemptLine, canExportDiagnostics, diagnosticsExportFileName,
  filterTransportGroups, formatTransportTime, groupTransportRecords,
  prepareDiagnosticsExport, transportCountsLine, transportGroupLine,
  transportStripCounts, windowTransportGroups,
  type TransportStripFilter,
} from './TransportStripModel.ts';

export interface TransportStripProps {
  /** Controlled records (host/tests); omitted ⇒ live ring subscription. */
  records?: readonly DiagnosticsRecord[];
  /**
   * Export-failure seam: the host maps this to an E15 banner
   * (scope e.g. `verification`). The strip also shows the failure
   * inline and downloads nothing — never a partial file as complete.
   */
  onExportError?: (message: string) => void;
}

const FILTERS: Array<{ value: TransportStripFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'recovered', label: 'Recovered' },
  { value: 'failures', label: 'Failed' },
  { value: 'retrying', label: 'Retrying' },
];

export function TransportStrip(props: TransportStripProps) {
  const controlled = props.records;
  const [liveRecords, setLiveRecords] = useState<readonly DiagnosticsRecord[]>(
    () => getDiagnosticsSnapshot(),
  );
  const [filter, setFilter] = useState<TransportStripFilter>('all');
  const [exportError, setExportError] = useState('');
  const [exportNote, setExportNote] = useState('');

  useEffect(() => {
    if (controlled !== undefined) return;
    const refresh = (): void => setLiveRecords(getDiagnosticsSnapshot());
    refresh();
    const unsubscribe = subscribeDiagnostics(refresh);
    return unsubscribe;
  }, [controlled]);

  const records = controlled ?? liveRecords;
  const groups = groupTransportRecords(records);
  const counts = transportStripCounts(groups);
  const filtered = filterTransportGroups(groups, filter);
  const { rows, omitted } = windowTransportGroups(filtered);

  const exportDiagnostics = (): void => {
    setExportError('');
    setExportNote('');
    const prepared = prepareDiagnosticsExport(records);
    if (!prepared.ok) {
      setExportError(prepared.error);
      props.onExportError?.(prepared.error);
      return;
    }
    try {
      const url = URL.createObjectURL(
        new Blob([prepared.text], { type: 'application/json' }),
      );
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = diagnosticsExportFileName(Date.now());
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch {
      setExportError('Diagnostics export failed — nothing was downloaded.');
      props.onExportError?.('Diagnostics export failed — nothing was downloaded.');
      return;
    }
    setExportNote(
      `Exported ${prepared.recordCount} diagnostics records as a local file.`,
    );
  };

  const pill = (value: TransportStripFilter, label: string) => (
    <button
      key={value}
      type="button"
      className="cm-ver-pill"
      aria-pressed={filter === value}
      onClick={() => setFilter(value)}
    >
      {label}
    </button>
  );

  return (
    <section
      className="cm-ver-transport"
      data-testid="transport-strip"
      aria-label="Transport diagnostics"
    >
      <h4>Transport diagnostics</h4>
      <p className="cm-ver-note">
        Transport failures and retries, separate from tool failures.
        A retry that eventually succeeds renders as recovered.
      </p>
      <div className="cm-ver-row" role="group" aria-label="Transport filters">
        {FILTERS.map((f) => pill(f.value, f.label))}
        <button
          type="button"
          className="cm-ver-btn"
          disabled={!canExportDiagnostics(records)}
          title={canExportDiagnostics(records)
            ? 'Download the current diagnostics ring as a local JSON file'
            : 'No diagnostics records to export yet'}
          onClick={exportDiagnostics}
        >
          Export diagnostics
        </button>
      </div>
      {exportError !== '' ? (
        <p className="cm-ver-error" role="alert">{exportError}</p>
      ) : null}
      {exportNote !== '' ? (
        <p className="cm-ver-note" role="status">{exportNote}</p>
      ) : null}
      <p className="cm-ver-note" role="status">{transportCountsLine(counts)}</p>
      {groups.length === 0 ? (
        <p className="cm-ver-empty" role="status">
          No transport failures or retries recorded in this session.
          The diagnostics ring is in-memory and clears on restart.
        </p>
      ) : filtered.length === 0 ? (
        <p className="cm-ver-empty" role="status">
          No {filter} entries in the current ring.
        </p>
      ) : (
        <ul className="cm-ver-trace-rows">
          {rows.map((group) => (
            <li
              key={group.logicalId}
              className="cm-ver-trace-row"
              data-transport-state={group.state}
            >
              <span
                className={`cm-ver-state cm-ver-state--${group.state === 'recovered'
                  ? 'success' : group.state === 'terminal' ? 'failure' : 'running'}`}
              >
                {group.stateLabel}
              </span>
              <span className="cm-ver-trace-cmd">{transportGroupLine(group)}</span>
              <span className="cm-ver-note">
                {group.path} · {formatTransportTime(group.lastTs)} · id {group.shortId}
              </span>
              <span className="cm-ver-note">{attemptLine(group)}</span>
            </li>
          ))}
        </ul>
      )}
      {omitted > 0 ? (
        <p className="cm-ver-note" role="status">
          +{omitted} older entries omitted from this view (rendered window bound).
        </p>
      ) : null}
    </section>
  );
}
