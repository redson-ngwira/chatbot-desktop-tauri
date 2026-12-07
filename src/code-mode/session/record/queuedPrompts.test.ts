// Multi-item queue fixtures (S2-15, C-13): legacy migration to a
// stable-id list, pure queue ops, legacy single-slot compatibility,
// repair-time validation, fork stripping. No persistence here (the
// instruction-enable suite covers adapter round-trips).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createFork } from './fork.ts';
import { reconcileTask } from './repair.ts';
import {
  clearQueuedPrompt, deferAllQueuedPromptsToNextTurn, deferQueuedPromptToNextTurn,
  editQueuedPrompt, enqueueQueuedPrompt, moveQueuedPrompt, pendingFactCount, popQueuedPrompt,
  promoteAllQueuedPrompts, promoteQueuedPrompt, queuedPromptOf, queuedPromptsOf,
  removeQueuedPrompt, reorderQueuedPrompts, steerQueuedPrompt, takeNextCurrentQueuedPrompt,
  validateTaskRecord, withQueuedPrompts,
  type TaskRecord,
} from './schema.ts';

function task(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return { id: 't1', turns: [{ role: 'user', content: 'hello' }], ...overrides };
}

describe('legacy migration (S2-15 fixture)', () => {
  it('legacy string loads as a one-item list with deterministic id + mirror', () => {
    const raw = { id: 't1', turns: [{ role: 'user', content: 'hi' }], queuedPrompt: 'later please' };
    const { task: parsed, issues } = validateTaskRecord(raw);
    assert.deepEqual(issues, []);
    assert.deepEqual(parsed?.queuedPrompts, [{ id: 'legacy:t1', text: 'later please', deliveryPhase: 'currentTurn' }]);
    assert.deepEqual(parsed?.queuedPrompt, { text: 'later please', deliveryPhase: 'currentTurn' });
  });

  it('legacy object keeps nextTurn phase and explicit id', () => {
    const legacy = { ...task(), queuedPrompt: { id: 'q-9', text: 'parked', deliveryPhase: 'nextTurn' as const } };
    assert.deepEqual(queuedPromptsOf(legacy), [{ id: 'q-9', text: 'parked', deliveryPhase: 'nextTurn' }]);
    assert.deepEqual(queuedPromptOf(legacy), { text: 'parked', deliveryPhase: 'nextTurn' });
  });

  it('bad deliveryPhase normalises to currentTurn in list and mirror', () => {
    const raw = {
      id: 't1', turns: [{ role: 'user', content: 'hi' }],
      queuedPrompts: [{ id: 'a', text: 'x', deliveryPhase: 'bogus' }],
    };
    const { task: parsed } = validateTaskRecord(raw);
    assert.deepEqual(parsed?.queuedPrompts, [{ id: 'a', text: 'x', deliveryPhase: 'currentTurn' }]);
    assert.equal(parsed?.queuedPrompt?.deliveryPhase, 'currentTurn');
  });

  it('present list wins over legacy mirror; present empty list stays empty', () => {
    const both = task({
      queuedPrompts: [{ id: 'l1', text: 'listed', deliveryPhase: 'nextTurn' }],
      queuedPrompt: { text: 'mirror stale', deliveryPhase: 'currentTurn' },
    });
    assert.deepEqual(queuedPromptsOf(both).map((i) => i.id), ['l1']);
    const emptyList = task({ queuedPrompts: [], queuedPrompt: { text: 'stale', deliveryPhase: 'currentTurn' } });
    assert.deepEqual(queuedPromptsOf(emptyList), []);
  });

  it('malformed entries and duplicate ids drop with a load issue', () => {
    const raw = {
      id: 't1', turns: [{ role: 'user', content: 'hi' }],
      queuedPrompts: [
        { id: 'a', text: 'one' }, { text: '' }, 'nope',
        { id: 'a', text: 'duplicate id' }, { id: 'b', text: 'two' },
      ],
      futureField: { kept: true },
    };
    const { task: parsed, issues } = validateTaskRecord(raw);
    assert.deepEqual(parsed?.queuedPrompts?.map((i) => i.text), ['one', 'two']);
    assert.ok(issues.some((i) => i.includes('queuedPrompts malformed entries dropped (3)')));
    assert.deepEqual((parsed as unknown as Record<string, unknown>).futureField, { kept: true });
  });
});

describe('queue ops (pure, stable ids)', () => {
  it('enqueue appends parked by default with deterministic unique ids', () => {
    const one = enqueueQueuedPrompt(task(), 'first');
    assert.deepEqual(one.queuedPrompts, [{ id: 'q-t1-1', text: 'first', deliveryPhase: 'nextTurn' }]);
    assert.deepEqual(one.queuedPrompt, { text: 'first', deliveryPhase: 'nextTurn' });
    const two = enqueueQueuedPrompt(one, 'second');
    assert.deepEqual(two.queuedPrompts?.map((i) => i.id), ['q-t1-1', 'q-t1-2']);
    // Source untouched (pure).
    assert.equal(one.queuedPrompts?.length, 1);
  });

  it('enqueue rejects empty text and duplicate explicit ids as no-ops', () => {
    const base = enqueueQueuedPrompt(task(), 'first', { id: 'fixed' });
    assert.equal(enqueueQueuedPrompt(base, ''), base);
    assert.equal(enqueueQueuedPrompt(base, 'again', { id: 'fixed' }), base);
    assert.equal(enqueueQueuedPrompt(base, 'x', { id: '' }), base);
  });

  it('steer lands after currentTurn peers and before parked items', () => {
    let t = task();
    t = enqueueQueuedPrompt(t, 'parked-1', { id: 'p1' });
    t = steerQueuedPrompt(t, 'steer-1', { id: 's1' });
    t = steerQueuedPrompt(t, 'steer-2', { id: 's2' });
    t = enqueueQueuedPrompt(t, 'parked-2', { id: 'p2' });
    assert.deepEqual(t.queuedPrompts?.map((i) => i.id), ['s1', 's2', 'p1', 'p2']);
    assert.deepEqual(t.queuedPrompt, { text: 'steer-1', deliveryPhase: 'currentTurn' });
    // Legacy single-slot shape on an empty task is unchanged.
    assert.deepEqual(steerQueuedPrompt(task(), 'also').queuedPrompt, { text: 'also', deliveryPhase: 'currentTurn' });
  });

  it('promote heads one item as currentTurn; promoteAll flips all in order', () => {
    let t = task();
    t = enqueueQueuedPrompt(t, 'one', { id: '1' });
    t = enqueueQueuedPrompt(t, 'two', { id: '2' });
    const promoted = promoteQueuedPrompt(t, '2');
    assert.deepEqual(promoted.queuedPrompts?.map((i) => [i.id, i.deliveryPhase]), [['2', 'currentTurn'], ['1', 'nextTurn']]);
    const all = promoteAllQueuedPrompts(t);
    assert.deepEqual(all.queuedPrompts?.map((i) => i.deliveryPhase), ['currentTurn', 'currentTurn']);
    assert.equal(promoteQueuedPrompt(t, 'missing'), t);
  });

  it('remove / pop (edit-back) / edit / move / reorder keep stable ids', () => {
    let t = task();
    for (const id of ['a', 'b', 'c']) t = enqueueQueuedPrompt(t, `text-${id}`, { id });
    const popped = popQueuedPrompt(t, 'b');
    assert.equal(popped.item?.text, 'text-b');
    assert.deepEqual(popped.task.queuedPrompts?.map((i) => i.id), ['a', 'c']);
    assert.equal(popQueuedPrompt(t, 'nope').item, null);
    assert.deepEqual(removeQueuedPrompt(t, 'a').queuedPrompts?.map((i) => i.id), ['b', 'c']);
    assert.deepEqual(editQueuedPrompt(t, 'b', 'edited').queuedPrompts?.[1], { id: 'b', text: 'edited', deliveryPhase: 'nextTurn' });
    assert.deepEqual(editQueuedPrompt(t, 'b', '').queuedPrompts?.map((i) => i.id), ['a', 'c']);
    assert.deepEqual(moveQueuedPrompt(t, 'a', 99).queuedPrompts?.map((i) => i.id), ['b', 'c', 'a']);
    assert.deepEqual(moveQueuedPrompt(t, 'c', -5).queuedPrompts?.map((i) => i.id), ['c', 'a', 'b']);
    assert.deepEqual(reorderQueuedPrompts(t, ['c', 'a', 'ghost']).queuedPrompts?.map((i) => i.id), ['c', 'a', 'b']);
  });

  it('takeNextCurrent drains first currentTurn, skipping parked head', () => {
    const t = withQueuedPrompts(task(), [
      { id: 'p', text: 'parked', deliveryPhase: 'nextTurn' },
      { id: 's', text: 'steer me', deliveryPhase: 'currentTurn' },
    ]);
    const drained = takeNextCurrentQueuedPrompt(t);
    assert.equal(drained.item?.id, 's');
    assert.deepEqual(drained.task.queuedPrompts?.map((i) => i.id), ['p']);
    assert.equal(takeNextCurrentQueuedPrompt(drained.task).item, null);
  });

  it('defer/clear/pending-count preserve single-slot behaviours', () => {
    let t = steerQueuedPrompt(task(), 'now');
    t = enqueueQueuedPrompt(t, 'later', { id: 'later' });
    const deferred = deferQueuedPromptToNextTurn(t);
    assert.deepEqual(deferred.queuedPrompts?.map((i) => i.deliveryPhase), ['nextTurn', 'nextTurn']);
    assert.equal(deferAllQueuedPromptsToNextTurn(deferred), deferred);
    assert.equal(pendingFactCount(deferred), 2);
    assert.equal(pendingFactCount({ ...deferred, pendingApproval: { callId: 'c', directory: '/w' } }), 3);
    const cleared = clearQueuedPrompt(deferred);
    assert.equal(cleared.queuedPrompt, undefined);
    assert.equal(cleared.queuedPrompts, undefined);
    assert.equal(pendingFactCount(cleared), 0);
  });
});

describe('repair + fork integration (S2-15)', () => {
  it('reconcile migrates legacy string and fixes bad phase with issues', () => {
    const legacy = reconcileTask({ id: 't', turns: [], queuedPrompt: 'later' } as unknown as TaskRecord);
    assert.deepEqual(legacy.task.queuedPrompts, [{ id: 'legacy:t', text: 'later', deliveryPhase: 'currentTurn' }]);
    assert.deepEqual(legacy.task.queuedPrompt, { text: 'later', deliveryPhase: 'currentTurn' });
    const bad = reconcileTask({
      id: 't', turns: [],
      queuedPrompts: [{ id: 'x', text: 'y', deliveryPhase: 'bogus' as never }, { id: 'x', text: 'dup', deliveryPhase: 'nextTurn' }],
    });
    assert.deepEqual(bad.task.queuedPrompts, [{ id: 'x', text: 'y', deliveryPhase: 'currentTurn' }]);
    assert.ok(bad.issues.some((i) => i.includes('deliveryPhase')));
    assert.ok(bad.issues.some((i) => i.includes('dropped')));
  });

  it('fork strips the whole ephemeral queue (list and mirror)', () => {
    const parent = task({
      queuedPrompt: { text: 'parked', deliveryPhase: 'nextTurn' },
      queuedPrompts: [{ id: 'q1', text: 'parked', deliveryPhase: 'nextTurn' }],
    });
    const child = createFork(parent, { id: 'kid', through: 1 });
    assert.equal(child.queuedPrompt, undefined);
    assert.equal(child.queuedPrompts, undefined);
    assert.equal(parent.queuedPrompts?.length, 1); // parent untouched
  });
});
