// TransportStrip model oracles (E4/E19): logicalId join (the A1+A2
// recovered proof of acceptance 3), filters/counts with denominators,
// the rendered window, and UI-side export gating over the 14a
// serializer (hashed ids, caps, failure withholds the file).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { MAX_BYTES, type DiagnosticsRecord } from '../../runtime/diagnostics.ts';
import {
  EXPORT_FAILURE_MESSAGE, attemptLine, canExportDiagnostics,
  diagnosticsExportFileName, filterTransportGroups, formatDelayMs,
  formatTransportTime, groupTransportRecords, prepareDiagnosticsExport,
  shortHandleId, transportCountsLine, transportGroupLine,
  transportStripCounts, windowTransportGroups,
} from './TransportStripModel.ts';

const record = (over: Partial<DiagnosticsRecord> = {}): DiagnosticsRecord => ({
  logicalId: 'logical-aaaa-bbbb',
  attemptId: 'attempt-1111',
  ts: 1_000,
  path: '/api/chat',
  code: 'connect',
  attempt: 1,
  phase: 'connect',
  willRetry: false,
  ...over,
});

describe('logicalId join (E4 recovered marker)', () => {
  it('A1 fails with retry, A2 succeeds: ONE recovered entry joining both', () => {
    const groups = groupTransportRecords([
      record({ attemptId: 'A1', attempt: 1, willRetry: true, ts: 1_000 }),
      record({
        logicalId: 'logical-aaaa-bbbb', attemptId: 'A2', attempt: 2,
        ts: 2_500, willRetry: false, outcome: 'recovered',
      }),
    ]);
    assert.equal(groups.length, 1);
    const group = groups[0];
    assert.equal(group.state, 'recovered');
    assert.equal(group.stateLabel, 'Recovered');
    assert.equal(group.attemptCount, 2);
    assert.equal(group.maxAttempt, 2);
    const line = attemptLine(group);
    assert.ok(line.includes('#1 connect/connect'));
    assert.ok(line.includes('#2 connect/connect (recovered)'));
  });

  it('terminal failure, retrying failure, and newest-first ordering', () => {
    const groups = groupTransportRecords([
      record({ logicalId: 'old-logical', attemptId: 'o1', ts: 1_000, outcome: 'terminal' }),
      record({
        logicalId: 'new-logical', attemptId: 'n1', ts: 9_000,
        code: 'http-status', status: 503, phase: 'status',
        willRetry: true, delayMs: 1500,
      }),
    ]);
    assert.deepEqual(groups.map((g) => g.logicalId), ['new-logical', 'old-logical']);
    assert.equal(groups[0].state, 'retrying');
    assert.equal(groups[0].nextDelayMs, 1500);
    assert.equal(groups[0].status, 503);
    assert.ok(transportGroupLine(groups[0]).includes('next try in 1.5 s'));
    assert.equal(groups[1].state, 'terminal');
    assert.equal(groups[1].stateLabel, 'Failed');
    assert.equal(groups[1].nextDelayMs, undefined);
  });

  it('display id is truncated, never the full in-memory id', () => {
    const [group] = groupTransportRecords([record()]);
    assert.equal(group.shortId, 'logical-');
    assert.equal(shortHandleId('logical-aaaa-bbbb'), 'logical-');
    assert.notEqual(group.shortId, group.logicalId);
  });
});

describe('filters, counts, window (E4/E7)', () => {
  const groups = groupTransportRecords([
    record({ logicalId: 'L1', attemptId: 'a1', outcome: 'recovered', ts: 1 }),
    record({ logicalId: 'L2', attemptId: 'a2', outcome: 'terminal', ts: 2 }),
    record({ logicalId: 'L3', attemptId: 'a3', willRetry: true, delayMs: 250, ts: 3 }),
  ]);

  it('each filter selects exactly its state', () => {
    assert.equal(filterTransportGroups(groups, 'all').length, 3);
    assert.deepEqual(filterTransportGroups(groups, 'recovered').map((g) => g.logicalId), ['L1']);
    assert.deepEqual(filterTransportGroups(groups, 'failures').map((g) => g.logicalId), ['L2']);
    assert.deepEqual(filterTransportGroups(groups, 'retrying').map((g) => g.logicalId), ['L3']);
  });

  it('counts carry the total as denominator', () => {
    const counts = transportStripCounts(groups);
    assert.deepEqual(counts, {
      total: 3, recovered: 1, terminal: 1, retrying: 1, recorded: 0,
    });
    assert.equal(
      transportCountsLine(counts),
      '3 logical requests · recovered 1/3 · failed 1/3 · retrying 1/3',
    );
    assert.equal(transportCountsLine(transportStripCounts([])), '0 logical requests in the current ring');
  });

  it('the rendered window bounds rows and names the omitted count', () => {
    const { rows, omitted } = windowTransportGroups(groups, 2);
    assert.equal(rows.length, 2);
    assert.equal(omitted, 1);
  });

  it('delay and time formatting are pinned', () => {
    assert.equal(formatDelayMs(undefined), undefined);
    assert.equal(formatDelayMs(250), '250 ms');
    assert.equal(formatDelayMs(1500), '1.5 s');
    assert.equal(formatTransportTime(0), '00:00:00');
  });
});

describe('E19 export gating (UI side)', () => {
  it('empty ring cannot export', () => {
    assert.equal(canExportDiagnostics([]), false);
    assert.equal(canExportDiagnostics([record()]), true);
  });

  it('serialized export hashes ids and respects the 256 KiB cap', () => {
    const result = prepareDiagnosticsExport([record()]);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.ok(!result.text.includes('logical-aaaa-bbbb'));
      assert.ok(!result.text.includes('attempt-1111'));
      assert.ok(result.bytes <= MAX_BYTES);
      assert.equal(result.recordCount, 1);
    }
  });

  it('a throwing serializer withholds the export entirely', () => {
    const result = prepareDiagnosticsExport([record()], () => {
      throw new Error('boom');
    });
    assert.deepEqual(result, { ok: false, error: EXPORT_FAILURE_MESSAGE });
  });

  it('an oversize serialization is withheld, never partially downloaded', () => {
    const result = prepareDiagnosticsExport([record()], () => 'x'.repeat(MAX_BYTES + 1));
    assert.equal(result.ok, false);
  });

  it('export filename is stamped from the click time', () => {
    assert.equal(
      diagnosticsExportFileName(Date.UTC(2026, 11, 7, 14, 30, 22)),
      'redchats-diagnostics-20261207-143022.json',
    );
  });
});

describe('no-egress proof (E6 rejection)', () => {
  const here = dirname(fileURLToPath(import.meta.url));

  it('TransportStrip.tsx originates no network call', () => {
    const source = readFileSync(join(here, 'TransportStrip.tsx'), 'utf8');
    const needle = `fet${'ch'}(`;
    assert.equal(source.includes(needle), false);
    assert.equal(source.includes('XMLHttp' + 'Request'), false);
    assert.equal(source.includes('subscribe' + 'Diagnostics'), true);
  });
});
