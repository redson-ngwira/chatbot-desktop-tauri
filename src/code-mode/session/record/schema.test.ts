// Schema fixtures (S2-2/S2-4/S2-20/S2-22, S7-2, C6-7, M-28, F-12):
// structural validation with per-task isolation, unknown-field
// preservation, title derivation, the store summaries adapter, and
// steering/ledger/header pure helpers.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { summarizeTask } from '../../store/summaries.ts';
import {
  accumulateLedger,
  clearQueuedPrompt,
  deferQueuedPromptToNextTurn,
  deriveTaskTitle,
  headerSnapshotMismatches,
  pendingFactCount,
  queuedPromptOf,
  screenAttachmentName,
  steerQueuedPrompt,
  toTaskSummaryInput,
  validateEnvelope,
  validateTaskRecord,
  READ_PDF_VERDICT,
  type TaskRecord,
} from './schema.ts';

function task(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: 't1',
    turns: [
      { role: 'user', content: 'Please fix the   failing test' },
      { role: 'assistant', content: 'Looking now.' },
    ],
    ...overrides,
  };
}

describe('validateTaskRecord / validateEnvelope (S7-2)', () => {
  it('valid task loads; unknown fields preserved on task and turn', () => {
    const raw = {
      id: 't1',
      futureField: { kept: true },
      turns: [{ role: 'user', content: 'hi', futureTurnField: 7 }],
    };
    const { task: parsed, issues } = validateTaskRecord(raw);
    assert.deepEqual(issues, []);
    assert.equal(parsed?.futureField !== undefined, true);
    assert.deepEqual(parsed?.turns[0], {
      role: 'user',
      content: 'hi',
      futureTurnField: 7,
    });
  });

  it('malformed tasks report by id; siblings survive the envelope', () => {
    const good = { id: 'good', turns: [{ role: 'user', content: 'a' }] };
    const bad = { id: 'bad-one', turns: 'nope' };
    const { envelope, rejected } = validateEnvelope({
      activeId: 'good',
      rev: 3,
      tasks: [good, bad, good],
    });
    assert.equal(envelope?.tasks.length, 2);
    assert.equal(envelope?.rev, 3);
    assert.deepEqual(
      rejected.map((entry) => entry.id),
      ['bad-one'],
    );
    assert.equal(validateTaskRecord({ turns: [] }).task, null);
    assert.equal(
      validateTaskRecord({ id: 'x', turns: [{ role: 'bogus', content: 'a' }] }).task,
      null,
    );
    assert.equal(validateEnvelope({ nope: true }).envelope, null);
  });
});

describe('title derivation + summaries adapter (F-12/A-08)', () => {
  it('stored title wins; otherwise first user turn, collapsed, capped', () => {
    assert.equal(deriveTaskTitle(task({ title: '  Mine  ' })), 'Mine');
    assert.equal(deriveTaskTitle(task()), 'Please fix the failing test');
    const long = task({
      turns: [{ role: 'user', content: `word ${'x '.repeat(120)}` }],
    });
    assert.equal(deriveTaskTitle(long).length, 80);
    assert.equal(deriveTaskTitle(task({ turns: [] })), 'Untitled');
  });

  it('toTaskSummaryInput feeds store summarizeTask (structural proof)', () => {
    const t = task({
      projectId: 'p1',
      updatedAtMs: 42,
      pendingApproval: { callId: 'c1', directory: '/work' },
      turns: [
        { role: 'user', content: 'hi', startedAtMs: 0, finishedAtMs: 10 },
        {
          role: 'tool',
          content: 'x',
          toolId: 'c1',
          startedAtMs: 10,
          finishedAtMs: 25,
          trace: { state: 'interrupted' },
        },
      ],
    });
    const input = toTaskSummaryInput(t);
    assert.equal(input.title, 'hi');
    assert.equal(input.pendingCount, 1);
    assert.deepEqual(input.turns?.[1], {
      startedAtMs: 10,
      finishedAtMs: 25,
      traceState: 'interrupted',
    });
    const summary = summarizeTask(input);
    assert.equal(summary.derivedStatus, 'failed');
    assert.equal(summary.elapsedMs, 25);
    assert.equal(summary.projectId, 'p1');
    assert.equal(pendingFactCount(t), 1);
  });
});

describe('steering admission facts (S2-2)', () => {
  it('steer opens currentTurn; terminal answer defers to nextTurn; clear drops', () => {
    const steered = steerQueuedPrompt(task(), 'also check this');
    assert.deepEqual(steered.queuedPrompt, {
      text: 'also check this',
      deliveryPhase: 'currentTurn',
    });
    const deferred = deferQueuedPromptToNextTurn(steered);
    assert.equal(deferred.queuedPrompt?.deliveryPhase, 'nextTurn');
    assert.equal(clearQueuedPrompt(deferred).queuedPrompt, undefined);
    // Source record untouched by the pure helpers.
    assert.equal(steered.queuedPrompt?.deliveryPhase, 'currentTurn');
  });

  it('legacy string queuedPrompt reads as currentTurn', () => {
    const legacy = { ...task(), queuedPrompt: 'old shape' } as unknown as TaskRecord;
    assert.deepEqual(queuedPromptOf(legacy), {
      text: 'old shape',
      deliveryPhase: 'currentTurn',
    });
  });
});

describe('header snapshot + ledger (S2-4, C6-7)', () => {
  it('mismatch flags exactly the compared fields, flag-only', () => {
    const a = { effectiveModelId: 'm1', promptVersionDigest: 'd1', contextWindow: 100 };
    const b = { ...a, contextWindow: 200, promptVersionDigest: 'd2' };
    assert.deepEqual(headerSnapshotMismatches(a, b), [
      'contextWindow',
      'promptVersionDigest',
    ]);
    assert.deepEqual(headerSnapshotMismatches(a, a), []);
  });

  it('ledger accumulates in/out and buckets, never assigns', () => {
    const one = accumulateLedger(undefined, {
      wireBytesIn: 100,
      wireBytesOut: 40,
      buckets: { prompt: 3 },
    });
    const two = accumulateLedger(one, {
      wireBytesIn: 50,
      buckets: { prompt: 2, completion: 1 },
    });
    assert.deepEqual(two, {
      wireBytesIn: 150,
      wireBytesOut: 40,
      requestCount: 2,
      bucketCounts: { prompt: 5, completion: 1 },
    });
    assert.equal(one.requestCount, 1);
  });
});

describe('attachment seams (M-28, read_pdf verdict)', () => {
  it('secrets screen blocks key files, warns on suggestive names', () => {
    assert.equal(screenAttachmentName('.env').verdict, 'blocked');
    assert.equal(screenAttachmentName('private/id_rsa').verdict, 'blocked');
    assert.equal(screenAttachmentName('export.pem').verdict, 'blocked');
    assert.equal(screenAttachmentName('my-token.txt').verdict, 'warn');
    assert.equal(screenAttachmentName('notes.md').verdict, 'ok');
  });

  it('read_pdf verdict is an explicit blocked verdict (B-CAT)', () => {
    assert.equal(READ_PDF_VERDICT.status, 'blocked');
    assert.equal(READ_PDF_VERDICT.tool, 'read_pdf');
  });
});
