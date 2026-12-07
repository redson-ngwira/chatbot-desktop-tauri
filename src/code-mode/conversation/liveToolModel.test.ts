// Live-tool fold: prepared→running→settled upserts one row per
// callId, settled carries output, args preview redacts secrets.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyLiveToolEvent, liveToolsFromEvents, sanitizeArgsPreview,
} from './liveToolModel.ts';
const match_ = (v: string, re: RegExp): void => assert.ok(re.test(v));
const noMatch_ = (v: string, re: RegExp): void => assert.ok(!re.test(v));

describe('liveToolsFromEvents', () => {
  it('prepared → running → settled folds to one Done row with output', () => {
    const rows = liveToolsFromEvents([
      { callId: 'c1', name: 'read_file', args: { path: 'a.ts' }, phase: 'prepared' },
      { callId: 'c1', name: 'read_file', args: { path: 'a.ts' }, phase: 'running' },
      { callId: 'c1', name: 'read_file', args: { path: 'a.ts' }, phase: 'settled', output: 'contents' },
    ]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, 'settled');
    assert.equal(rows[0].output, 'contents');
    match_(rows[0].arguments, /a\.ts/);
  });

  it('distinct calls keep arrival order; prepared reads pending', () => {
    const rows = liveToolsFromEvents([
      { callId: 'c2', name: 'list_files', args: '{"path":"."}', phase: 'prepared' },
      { callId: 'c1', name: 'read_file', args: '{"path":"b"}', phase: 'running' },
    ]);
    assert.deepEqual(rows.map((r) => r.id), ['c2', 'c1']);
    assert.equal(rows[0].status, 'pending');
    assert.equal(rows[1].status, 'running');
  });

  it('applyLiveToolEvent never mutates the previous list', () => {
    const before = liveToolsFromEvents([
      { callId: 'c1', name: 'read_file', args: '{}', phase: 'prepared' },
    ]);
    const after = applyLiveToolEvent(before, {
      callId: 'c1', name: 'read_file', args: '{}', phase: 'running',
    });
    assert.equal(before[0].status, 'pending');
    assert.equal(after[0].status, 'running');
  });
});

describe('sanitizeArgsPreview', () => {
  it('redacts secret-looking values in object and JSON-string args', () => {
    const fromObject = sanitizeArgsPreview({ path: 'a.ts', token: 'sekrit', nested: { api_key: 'k2' } });
    match_(fromObject, /a\.ts/);
    match_(fromObject, /\[redacted\]/);
    noMatch_(fromObject, /sekrit|k2/);
    const fromString = sanitizeArgsPreview('{"path":"b.ts","password":"hunter2"}');
    match_(fromString, /b\.ts/);
    noMatch_(fromString, /hunter2/);
  });

  it('plain and malformed args pass through verbatim', () => {
    assert.equal(sanitizeArgsPreview('not json at all'), 'not json at all');
    assert.equal(sanitizeArgsPreview('{"path":'), '{"path":');
  });
});
