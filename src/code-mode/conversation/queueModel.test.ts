// C-13 queue model (S2-15 producer shape consumption + legacy
// migration + presentation ops). Pure logic only.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  appendQueuedItem, editBackQueuedItem, moveQueuedItem,
  queueItemsFromProducer, queueItemView, removeQueuedItem,
  withDeliveryPhase, type QueuedPromptItem,
} from './queueModel.ts';
const match_ = (v: string, re: RegExp): void => assert.ok(re.test(v));

describe('queueItemsFromProducer (S2-15 + legacy migration)', () => {
  it('producer list wins and keeps stable ids/order', () => {
    const items = queueItemsFromProducer({
      queuedPrompts: [
        { id: 'q1', text: 'first', deliveryPhase: 'currentTurn' },
        { id: 'q2', text: 'second', deliveryPhase: 'nextTurn' },
      ],
      queuedPrompt: { text: 'legacy ignored' },
    });
    assert.deepEqual(items.map((i) => i.id), ['q1', 'q2']);
    assert.equal(items[1].deliveryPhase, 'nextTurn');
  });

  it('empty producer list is an honest empty queue (legacy not revived)', () => {
    assert.deepEqual(queueItemsFromProducer({
      queuedPrompts: [], queuedPrompt: { text: 'old' },
    }), []);
  });

  it('legacy single slot loads as a one-item list with deterministic id', () => {
    const a = queueItemsFromProducer({ queuedPrompt: { text: 'later', deliveryPhase: 'nextTurn' } });
    const b = queueItemsFromProducer({ queuedPrompt: { text: 'later', deliveryPhase: 'nextTurn' } });
    assert.deepEqual(a, b);
    assert.deepEqual(a, [{ id: 'legacy-0', text: 'later', deliveryPhase: 'nextTurn' }]);
  });

  it('legacy string form tolerated; empty text drops', () => {
    assert.deepEqual(queueItemsFromProducer({ queuedPrompt: 'old shape' }),
      [{ id: 'legacy-0', text: 'old shape', deliveryPhase: 'currentTurn' }]);
    assert.deepEqual(queueItemsFromProducer({ queuedPrompt: '' }), []);
    assert.deepEqual(queueItemsFromProducer({}), []);
  });

  it('missing ids get deterministic position ids; bogus phases normalise', () => {
    const items = queueItemsFromProducer({
      queuedPrompts: [{ text: 'x', deliveryPhase: 'bogus' } as unknown as QueuedPromptItem],
    });
    assert.deepEqual(items, [{ id: 'queued-0', text: 'x', deliveryPhase: 'currentTurn' }]);
  });
});

describe('queue ops (presentation transforms)', () => {
  const base: QueuedPromptItem[] = [
    { id: 'a', text: 'one', deliveryPhase: 'currentTurn' },
    { id: 'b', text: 'two', deliveryPhase: 'nextTurn' },
    { id: 'c', text: 'three', deliveryPhase: 'nextTurn' },
  ];

  it('append keeps order; duplicate id refused', () => {
    const next = appendQueuedItem(base, { id: 'd', text: 'four', deliveryPhase: 'nextTurn' });
    assert.deepEqual(next.map((i) => i.id), ['a', 'b', 'c', 'd']);
    assert.equal(appendQueuedItem(base, { id: 'a', text: 'dup', deliveryPhase: 'currentTurn' }).length, 3);
  });

  it('edit-back pops only that item; the rest stay queued', () => {
    const popped = editBackQueuedItem(base, 'a');
    assert.equal(popped.text, 'one');
    assert.deepEqual(popped.items.map((i) => i.id), ['b', 'c']);
    assert.equal(editBackQueuedItem(base, 'nope').text, null);
  });

  it('remove and delivery-phase steer/queue flips are per-item', () => {
    assert.deepEqual(removeQueuedItem(base, 'b').map((i) => i.id), ['a', 'c']);
    const steered = withDeliveryPhase(base, 'c', 'currentTurn');
    assert.equal(steered[2].deliveryPhase, 'currentTurn');
    assert.equal(steered[0].deliveryPhase, 'currentTurn');
    assert.equal(steered[1].deliveryPhase, 'nextTurn');
  });

  it('move clamps at both ends and ignores unknown ids', () => {
    assert.deepEqual(moveQueuedItem(base, 'c', -1).map((i) => i.id), ['a', 'c', 'b']);
    assert.deepEqual(moveQueuedItem(base, 'a', -1).map((i) => i.id), ['a', 'b', 'c']);
    assert.deepEqual(moveQueuedItem(base, 'nope', 1).map((i) => i.id), ['a', 'b', 'c']);
  });

  it('presentation: currentTurn derives Steering, nextTurn derives end-of-turn', () => {
    const steer = queueItemView(base[0], { busy: true, steerWindowOpen: true });
    assert.equal(steer.bucket, 'steering');
    assert.equal(steer.gesture, 'steer');
    const queued = queueItemView(base[1], { busy: true });
    assert.equal(queued.bucket, 'queued');
    assert.equal(queued.gesture, 'queue');
    match_(queued.label, /end of turn/);
    const parked = queueItemView(base[0], { busy: false });
    match_(parked.label, /When you continue/);
  });
});
