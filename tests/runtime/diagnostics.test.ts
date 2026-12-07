import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  createDiagnosticsRing,
  logicalOutcome,
  MAX_BYTES,
  MAX_ENTRIES,
  serializeRingForExport,
  type DiagnosticsInput,
} from '../../src/runtime/diagnostics.ts';

function failure(overrides: Partial<DiagnosticsInput> = {}): DiagnosticsInput {
  return {
    logicalId: 'logical-1',
    attemptId: 'attempt-1',
    path: '/api/graphql',
    code: 'connect',
    attempt: 1,
    phase: 'connect',
    willRetry: true,
    ...overrides,
  };
}

describe('DiagnosticsRing', () => {
  it('stores, snapshots copies, and stamps ts', () => {
    const ring = createDiagnosticsRing(() => 1234);
    assert.equal(ring.record(failure()), true);
    const [record] = ring.snapshot();
    assert.equal(record.ts, 1234);
    record.path = '/mutated';
    assert.equal(ring.snapshot()[0].path, '/api/graphql');
  });

  it('dedupes by logicalId+attemptId (single-notify per attempt)', () => {
    const ring = createDiagnosticsRing();
    assert.equal(ring.record(failure()), true);
    // Second notify path for the same attempt (the old double-notify hazard).
    assert.equal(ring.record(failure({ willRetry: false })), false);
    assert.equal(ring.entryCount, 1);
    // A later outcome merges onto the existing entry instead of duplicating.
    assert.equal(ring.record(failure({ outcome: 'terminal', willRetry: false })), false);
    assert.equal(ring.entryCount, 1);
    assert.equal(ring.snapshot()[0].outcome, 'terminal');
  });

  it('evicts the oldest on the 513th entry and stays within the byte cap', () => {
    const ring = createDiagnosticsRing(() => 0);
    for (let index = 0; index < MAX_ENTRIES + 1; index += 1) {
      ring.record(failure({ attemptId: `attempt-${index}`, attempt: index + 1 }));
    }
    assert.equal(ring.entryCount, MAX_ENTRIES);
    assert.ok(ring.totalBytes <= MAX_BYTES, `${ring.totalBytes} <= ${MAX_BYTES}`);
    const ids = ring.snapshot().map((record) => record.attemptId);
    assert.ok(!ids.includes('attempt-0'), 'oldest evicted');
    assert.ok(ids.includes(`attempt-${MAX_ENTRIES}`), 'newest kept');
  });

  it('evicts by total bytes before the entry cap when records are large', () => {
    const ring = createDiagnosticsRing(() => 0);
    const longPath = `/api/${'x'.repeat(600)}`;
    for (let index = 0; index < MAX_ENTRIES; index += 1) {
      ring.record(failure({ attemptId: `attempt-${index}`, path: longPath }));
    }
    assert.ok(ring.totalBytes <= MAX_BYTES, `${ring.totalBytes} <= ${MAX_BYTES}`);
    assert.ok(ring.entryCount < MAX_ENTRIES, 'byte cap evicted before entry cap');
  });

  it('sanitize truncation keeps single records far under the byte cap', () => {
    const ring = createDiagnosticsRing(() => 0);
    // Oversized ids/paths are truncated at sanitize time, so one record
    // can never approach the whole-ring cap on its own.
    assert.equal(ring.record(failure({ attemptId: 'a'.repeat(5000) })), true);
    assert.ok(ring.totalBytes <= MAX_BYTES);
    assert.ok(ring.snapshot()[0].attemptId.length <= 128);
  });

  it('redacts secret query strings and CR/LF from stored strings', () => {
    const ring = createDiagnosticsRing(() => 0);
    ring.record(
      failure({
        path: '/api/graphql?token=sekretvalue&other=1',
        attemptId: 'attempt-1\r\nSet-Cookie: abc',
      }),
    );
    const [record] = ring.snapshot();
    assert.equal(record.path, '/api/graphql');
    assert.ok(!JSON.stringify(record).includes('sekretvalue'));
    assert.ok(!/[\r\n]/.test(record.path));
    assert.ok(!/[\r\n]/.test(record.attemptId));
  });

  it('contains a throwing subscriber without breaking the path', () => {
    const ring = createDiagnosticsRing(() => 0);
    const seen: string[] = [];
    ring.subscribe(() => {
      throw new Error('sink exploded');
    });
    const unsubscribe = ring.subscribe((record) => seen.push(record.attemptId));
    assert.doesNotThrow(() => ring.record(failure()));
    assert.deepEqual(seen, ['attempt-1']);
    assert.equal(ring.entryCount, 1);
    unsubscribe();
    ring.record(failure({ attemptId: 'attempt-2' }));
    assert.deepEqual(seen, ['attempt-1'], 'unsubscribed listener goes silent');
  });

  it('joins a recovered retry onto the same logicalId', () => {
    const ring = createDiagnosticsRing(() => 0);
    ring.record(failure({ willRetry: true }));
    ring.record(
      failure({ attemptId: 'attempt-2', attempt: 2, willRetry: false, outcome: 'recovered' }),
    );
    const joined = ring.recordsForLogicalId('logical-1');
    assert.equal(joined.length, 2);
    assert.deepEqual(
      joined.map((record) => record.attemptId),
      ['attempt-1', 'attempt-2'],
    );
    assert.equal(logicalOutcome(joined), 'recovered');
    assert.equal(logicalOutcome(ring.recordsForLogicalId('missing')), undefined);
  });

  it('a fresh ring (restart) knows nothing of the old logical request', () => {
    const first = createDiagnosticsRing(() => 0);
    first.record(failure());
    const restarted = createDiagnosticsRing(() => 0);
    assert.deepEqual(restarted.recordsForLogicalId('logical-1'), []);
  });
});

describe('serializeRingForExport (E19 pure serializer)', () => {
  it('hashes ids and respects the 512-entry / 256 KiB caps', () => {
    const ring = createDiagnosticsRing(() => 0);
    const longPath = `/api/${'x'.repeat(600)}`;
    for (let index = 0; index < MAX_ENTRIES + 88; index += 1) {
      ring.record(
        failure({
          logicalId: `logical-${index}`,
          attemptId: `attempt-${index}`,
          path: longPath,
        }),
      );
    }
    const exported = serializeRingForExport(ring.snapshot());
    assert.ok(!exported.includes('logical-'), 'raw logical ids never exported');
    assert.ok(!exported.includes('attempt-1'), 'raw attempt ids never exported');
    assert.ok(new TextEncoder().encode(exported).length <= MAX_BYTES);
    const parsed = JSON.parse(exported) as { version: number; records: unknown[] };
    assert.equal(parsed.version, 1);
    assert.ok(parsed.records.length <= MAX_ENTRIES);
  });
});

describe('no egress from diagnostics.ts (E6)', () => {
  it('contains no network-call tokens', () => {
    const source = readFileSync(new URL('../../src/runtime/diagnostics.ts', import.meta.url), 'utf8');
    assert.ok(!/fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket/.test(source));
  });
});
