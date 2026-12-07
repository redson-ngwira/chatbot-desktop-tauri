// TransportStrip model (E4/E19): pure grouping/filter/window logic
// over the E3 diagnostics ring records, plus the UI-side half of the
// user-clicked local export. The ring and its pure serializer live in
// Folder 14a (`src/runtime/diagnostics.ts`); this module joins attempts
// on `logicalId` so a failed first attempt and its successful retry
// render as ONE recovered entry, never two rows. No network call of
// any kind originates in this module or its component (E6 rejection).

import {
  MAX_BYTES, logicalOutcome, serializeRingForExport,
  type DiagnosticsRecord,
} from '../../runtime/diagnostics.ts';

export type { DiagnosticsRecord };

export type TransportGroupState = 'recovered' | 'terminal' | 'retrying' | 'recorded';
export type TransportStripFilter = 'all' | 'recovered' | 'failures' | 'retrying';

/** Rendered window bound (older groups collapse into the omitted count). */
export const TRANSPORT_STRIP_WINDOW = 50;

export interface TransportGroup {
  logicalId: string;
  /** Truncated in-memory id for display only; the full id never leaves the ring/export hashed form. */
  shortId: string;
  path: string;
  state: TransportGroupState;
  stateLabel: string;
  code: DiagnosticsRecord['code'];
  phase: DiagnosticsRecord['phase'];
  status?: number;
  /** Distinct attempt ids in this logical request. */
  attemptCount: number;
  maxAttempt: number;
  /** Next retry delay, only while the group is still retrying. */
  nextDelayMs?: number;
  willRetry: boolean;
  firstTs: number;
  lastTs: number;
  records: DiagnosticsRecord[];
}

const STATE_LABELS: Record<TransportGroupState, string> = {
  recovered: 'Recovered',
  terminal: 'Failed',
  retrying: 'Retrying',
  recorded: 'Recorded',
};

export function shortHandleId(id: string): string {
  return id.slice(0, 8);
}

function groupState(records: readonly DiagnosticsRecord[]): TransportGroupState {
  const outcome = logicalOutcome(records);
  if (outcome === 'recovered') return 'recovered';
  if (outcome === 'terminal') return 'terminal';
  const last = records[records.length - 1];
  return last?.willRetry === true ? 'retrying' : 'recorded';
}

/**
 * Join ring records into one entry per logical request, newest group
 * first. Records inside a group are chronological (ts, then attempt).
 */
export function groupTransportRecords(
  records: readonly DiagnosticsRecord[],
): TransportGroup[] {
  const byLogical = new Map<string, DiagnosticsRecord[]>();
  for (const record of records) {
    const list = byLogical.get(record.logicalId);
    if (list) list.push(record);
    else byLogical.set(record.logicalId, [record]);
  }
  const groups: TransportGroup[] = [];
  for (const [logicalId, list] of byLogical) {
    const sorted = [...list].sort((a, b) => a.ts - b.ts || a.attempt - b.attempt);
    const last = sorted[sorted.length - 1];
    const state = groupState(sorted);
    let status: number | undefined;
    for (let i = sorted.length - 1; i >= 0; i -= 1) {
      if (sorted[i].status !== undefined) { status = sorted[i].status; break; }
    }
    groups.push({
      logicalId,
      shortId: shortHandleId(logicalId),
      path: last.path,
      state,
      stateLabel: STATE_LABELS[state],
      code: last.code,
      phase: last.phase,
      ...(status !== undefined ? { status } : {}),
      attemptCount: new Set(sorted.map((r) => r.attemptId)).size,
      maxAttempt: Math.max(...sorted.map((r) => r.attempt)),
      ...(state === 'retrying' && last.delayMs !== undefined
        ? { nextDelayMs: last.delayMs } : {}),
      willRetry: last.willRetry,
      firstTs: sorted[0].ts,
      lastTs: last.ts,
      records: sorted,
    });
  }
  groups.sort((a, b) => b.lastTs - a.lastTs || b.firstTs - a.firstTs);
  return groups;
}

export function filterTransportGroups(
  groups: readonly TransportGroup[], filter: TransportStripFilter,
): TransportGroup[] {
  switch (filter) {
    case 'recovered': return groups.filter((g) => g.state === 'recovered');
    case 'failures': return groups.filter((g) => g.state === 'terminal');
    case 'retrying': return groups.filter((g) => g.state === 'retrying');
    case 'all': return [...groups];
  }
}

export interface TransportStripCounts {
  total: number;
  recovered: number;
  terminal: number;
  retrying: number;
  recorded: number;
}

/** Every rendered count carries this total as its denominator (E7). */
export function transportStripCounts(
  groups: readonly TransportGroup[],
): TransportStripCounts {
  const counts: TransportStripCounts = {
    total: groups.length, recovered: 0, terminal: 0, retrying: 0, recorded: 0,
  };
  for (const group of groups) counts[group.state] += 1;
  return counts;
}

/** Counts line with the total as every count's denominator (E7). */
export function transportCountsLine(counts: TransportStripCounts): string {
  if (counts.total === 0) return '0 logical requests in the current ring';
  const parts = [
    `${counts.total} logical requests`,
    `recovered ${counts.recovered}/${counts.total}`,
    `failed ${counts.terminal}/${counts.total}`,
    `retrying ${counts.retrying}/${counts.total}`,
  ];
  if (counts.recorded > 0) parts.push(`recorded ${counts.recorded}/${counts.total}`);
  return parts.join(' · ');
}

export function windowTransportGroups(
  groups: readonly TransportGroup[], limit: number = TRANSPORT_STRIP_WINDOW,
): { rows: TransportGroup[]; omitted: number } {
  const capped = Math.max(0, Math.floor(limit));
  return {
    rows: groups.slice(0, capped),
    omitted: Math.max(0, groups.length - capped),
  };
}

export function formatDelayMs(delayMs: number | undefined): string | undefined {
  if (delayMs === undefined || !Number.isFinite(delayMs) || delayMs < 0) return undefined;
  if (delayMs < 1000) return `${Math.round(delayMs)} ms`;
  return `${(delayMs / 1000).toFixed(1)} s`;
}

/** UTC wall-clock time (HH:MM:SS) for a ring timestamp; deterministic. */
export function formatTransportTime(ts: number): string {
  if (!Number.isFinite(ts)) return '--:--:--';
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toISOString().slice(11, 19);
}

/** Main row text: state is a text label, never colour alone (E13). */
export function transportGroupLine(group: TransportGroup): string {
  const parts = [
    group.stateLabel,
    group.code,
    `${group.phase} phase`,
    `${group.attemptCount} attempt${group.attemptCount === 1 ? '' : 's'}`,
  ];
  if (group.status !== undefined) parts.push(`HTTP ${group.status}`);
  const delay = formatDelayMs(group.nextDelayMs);
  if (delay !== undefined) parts.push(`next try in ${delay}`);
  return parts.join(' · ');
}

/**
 * Per-attempt join evidence, e.g.
 * `#1 connect/connect → retry · #2 connect/connect (recovered)` —
 * the scripted A1+A2 proof of acceptance 3, rendered not hidden.
 */
export function attemptLine(group: TransportGroup): string {
  return group.records.map((record) => {
    const outcome = record.outcome ? ` (${record.outcome})` : '';
    const retry = record.willRetry ? ' → retry' : '';
    return `#${record.attempt} ${record.code}/${record.phase}${outcome}${retry}`;
  }).join(' · ');
}

// --- E19 user-clicked local export (UI-side gating) -------------------

export const EXPORT_FAILURE_MESSAGE =
  'Diagnostics export failed — nothing was downloaded.';

export type DiagnosticsExportResult =
  | { ok: true; text: string; bytes: number; recordCount: number }
  | { ok: false; error: string };

const encoder = new TextEncoder();

/** Export is a user gesture over a non-empty ring — never automatic. */
export function canExportDiagnostics(records: readonly DiagnosticsRecord[]): boolean {
  return records.length > 0;
}

/**
 * Serialize through the 14a pure serializer (ids hashed, ring caps
 * applied there) and withhold anything oversize or throwing: a failed
 * export produces no partial file presented as complete (E19).
 */
export function prepareDiagnosticsExport(
  records: readonly DiagnosticsRecord[],
  serialize: (input: readonly DiagnosticsRecord[]) => string = serializeRingForExport,
): DiagnosticsExportResult {
  try {
    const text = serialize(records);
    const bytes = encoder.encode(text).length;
    if (text === '' || bytes > MAX_BYTES) return { ok: false, error: EXPORT_FAILURE_MESSAGE };
    return { ok: true, text, bytes, recordCount: records.length };
  } catch {
    return { ok: false, error: EXPORT_FAILURE_MESSAGE };
  }
}

export function diagnosticsExportFileName(nowMs: number): string {
  const date = new Date(nowMs);
  const stamp = Number.isNaN(date.getTime())
    ? 'export'
    : date.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  return `redchats-diagnostics-${stamp}.json`;
}
