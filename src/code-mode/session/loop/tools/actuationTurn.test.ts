// STR-7/I2-6 fixtures: screenshot evidence labelling, dedupe,
// per-turn caps (never silent), agent-PTY readiness honesty.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ToolResult } from '../../../bridge/shapes/run.ts';
import type { ScreenshotRef } from '../../../bridge/shapes/actuation.ts';
import { capEvidenceRefs, isActuationToolName, normaliseActuationResult } from './actuationTurn.ts';

function result(output: unknown, ok = true): ToolResult {
  return {
    callId: 'c1', tool: 'browser_action', ok, output,
    trace: { ticketId: 't1', kind: 'read', requirement: 'automatic', outcome: 'automatic' },
  } as unknown as ToolResult;
}

const ref = (path: string, sizeBytes = 1024, extra: Partial<ScreenshotRef> = {}): ScreenshotRef => ({
  path, width: 800, height: 600, costClass: 'unknown', sizeBytes, taskId: 'task-1', ...extra,
});

const has = (text: string, needle: string): boolean => text.includes(needle);

describe('actuationTurn screenshot evidence (I2-6)', () => {
  it('labels Image N, dedupes by reference, caps per turn — omissions labelled', () => {
    const refs = [
      ref('ev/a.png'), ref('ev/a.png'), ref('ev/b.png'), ref('ev/c.png'),
      ref('ev/d.png'), ref('ev/e.png'),
    ];
    const capped = capEvidenceRefs(refs);
    assert.equal(capped.kept.length, 4, 'per-turn cap 4 images');
    assert.equal(capped.omitted, 2, 'one duplicate + one over-cap omitted');
    const out = normaliseActuationResult(result({ screenshotRefs: refs }));
    assert.ok(has(out.content, 'Image 1: ev/a.png'), out.content);
    assert.ok(has(out.content, 'query strings and metadata removed at capture'), out.content);
    assert.ok(has(out.content, 'omitted'), out.content);
    assert.equal(out.evidence?.length, 4);
  });

  it('vision route attaches only refs carrying an uploadId; bytes cap enforced', () => {
    const refs = [
      ref('ev/a.png', 1024, { uploadId: 'up-1' }),
      ref('ev/big.png', 8 * 1024 * 1024),
    ];
    const out = normaliseActuationResult(result({ screenshotRefs: refs }), { visionCapable: true });
    assert.equal(out.attachments?.length, 1);
    assert.equal(out.attachments?.[0].uploadId, 'up-1');
    // Non-vision route degrades to labelled text refs, never silent.
    const plain = normaliseActuationResult(result({ screenshotRefs: [ref('ev/a.png')] }));
    assert.ok(has(plain.content, 'Image 1:'), plain.content);
    assert.ok(has(plain.content, 'not vision-capable'), plain.content);
    assert.equal(plain.attachments, undefined);
  });

  it('oversize ref refused by named cap in the labelled content', () => {
    const out = normaliseActuationResult(
      result({ screenshotRefs: [ref('ev/huge.png', 6 * 1024 * 1024)] }),
    );
    assert.ok(has(out.content, 'refused: ev/huge.png: screenshot-bytes-5mib'), out.content);
    assert.equal(out.evidence?.length, 0);
  });
});

describe('actuationTurn agent PTY (STR-7)', () => {
  it('keeps retained page + readiness reason; exited only from the host fact', () => {
    const out = normaliseActuationResult(
      result({
        page: { text: 'ready in 120 ms', fromOffset: 0, toOffset: 17, truncatedBefore: false },
        readiness: 'inferred_idle',
        exited: false,
      }),
    );
    assert.ok(has(out.content, 'ready in 120 ms'), out.content);
    assert.ok(has(out.content, 'readiness: inferred_idle (not an exit)'), out.content);
    assert.ok(!has(out.content, 'exited'), out.content);
    const done = normaliseActuationResult(result({ text: 'bye', exited: true, exitCode: 0 }));
    assert.ok(has(done.content, 'agent PTY exited with code 0'), done.content);
  });

  it('recognises actuation tool names and surfaces failures bounded', () => {
    assert.equal(isActuationToolName('browser_action'), true);
    assert.equal(isActuationToolName('agent_pty_send'), true);
    assert.equal(isActuationToolName('read_file'), false);
    const failed = normaliseActuationResult({ ...result(undefined, false), error: 'gate g1 unavailable-by-platform' });
    assert.equal(failed.failed, true);
    assert.ok(has(failed.content, 'unavailable-by-platform'), failed.content);
  });
});
