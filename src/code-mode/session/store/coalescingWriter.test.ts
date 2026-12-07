// Coalescing writer fixtures (D1, S2-6, S7-3/S7-4/S7-6, A-01/A-11):
// rev increments, superseded coalesced writes skipped while strict
// writes never are, strict failure stays pending and serves the
// in-memory snapshot until flush retries, stale-writer rejection,
// lazy load, and clear-queues-behind-saves ordering.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TaskRecord } from '../record/schema.ts';
import {
  StaleRevisionError,
  StorageWriteError,
  createCoalescingWriter,
} from './coalescingWriter.ts';
import {
  createHistoriesAdapter,
  type HistoriesBackend,
} from './indexedAdapter.ts';

class FakeBackend implements HistoriesBackend {
  map = new Map<string, unknown>();
  putCount = 0;
  failNextPut = false;
  async get(key: string): Promise<unknown> {
    const value = this.map.get(key);
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }
  async put(key: string, value: unknown): Promise<void> {
    if (this.failNextPut) {
      this.failNextPut = false;
      throw new Error('idb unavailable');
    }
    this.putCount += 1;
    this.map.set(key, JSON.parse(JSON.stringify(value)));
  }
  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }
}

const ref = { accountId: 'acct-1', root: '/work/app' };
function snap(id: string) {
  return {
    activeId: id,
    tasks: [{ id, turns: [{ role: 'user' as const, content: `task ${id}` }] }] as TaskRecord[],
  };
}
async function capture(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
    return null;
  } catch (error) {
    return error;
  }
}

describe('coalescingWriter rev + tiers', () => {
  it('lazy load performs no write; rev increments per successful save', async () => {
    const backend = new FakeBackend();
    const writer = createCoalescingWriter(createHistoriesAdapter(backend));
    assert.equal(await writer.load(ref), null);
    assert.equal(backend.putCount, 0);
    const one = await writer.save(ref, snap('a'), 'coalesced');
    assert.deepEqual(one, { status: 'saved', rev: 1 });
    const two = await writer.save(ref, snap('b'), 'strict');
    assert.deepEqual(two, { status: 'saved', rev: 2 });
    assert.equal(writer.knownRev(ref), 2);
    assert.equal(writer.pendingSnapshot(ref)?.tasks[0].id, 'b');
  });

  it('queued coalesced write superseded by a newer save; strict never skipped', async () => {
    const backend = new FakeBackend();
    const writer = createCoalescingWriter(createHistoriesAdapter(backend));
    const p1 = writer.save(ref, snap('a'), 'coalesced');
    const p2 = writer.save(ref, snap('b'), 'coalesced');
    const p3 = writer.save(ref, snap('c'), 'strict');
    const outcomes = await Promise.all([p1, p2, p3]);
    assert.deepEqual(outcomes[0], { status: 'saved', rev: 1 });
    assert.equal(outcomes[1].status, 'superseded');
    assert.deepEqual(outcomes[2], { status: 'saved', rev: 2 });
    assert.equal(writer.pendingSnapshot(ref)?.tasks[0].id, 'c');

    // A queued strict survives a later coalesced+strict pair.
    const q1 = writer.save(ref, snap('d'), 'coalesced');
    const q2 = writer.save(ref, snap('e'), 'strict');
    const q3 = writer.save(ref, snap('f'), 'strict');
    const qOutcomes = await Promise.all([q1, q2, q3]);
    assert.equal(qOutcomes[1].status, 'saved');
    assert.equal(qOutcomes[2].status, 'saved');
    assert.equal(qOutcomes[2].rev, 5);
    assert.equal(writer.pendingSnapshot(ref)?.tasks[0].id, 'f');
  });

  it('strict failure rejects, serves in-memory snapshot, flush retries', async () => {
    const backend = new FakeBackend();
    const writer = createCoalescingWriter(createHistoriesAdapter(backend));
    await writer.save(ref, snap('a'), 'coalesced');
    backend.failNextPut = true;
    const error = await capture(writer.save(ref, snap('b'), 'strict'));
    assert.ok(error instanceof StorageWriteError);
    // In-memory snapshot serves same-session loads despite the failure.
    assert.equal(writer.pendingSnapshot(ref)?.tasks[0].id, 'b');
    assert.equal((await writer.load(ref))?.tasks[0].id, 'b');
    await writer.flush(ref);
    assert.equal(writer.knownRev(ref), 2);
    assert.equal(writer.pendingSnapshot(ref)?.tasks[0].id, 'b');
  });
});

describe('stale revision + clear ordering', () => {
  it('writer behind the stored rev is rejected stale and reloads', async () => {
    const backend = new FakeBackend();
    const adapter = createHistoriesAdapter(backend);
    const writerA = createCoalescingWriter(adapter);
    await writerA.save(ref, snap('a'), 'strict');
    const writerB = createCoalescingWriter(adapter);
    const error = await capture(writerB.save(ref, snap('b'), 'strict'));
    assert.ok(error instanceof StaleRevisionError);
    assert.equal(writerB.knownRev(ref), 1);
    assert.equal(writerB.pendingSnapshot(ref)?.tasks[0].id, 'a');
  });

  it('clear queues behind saves and loses to a later save', async () => {
    const backend = new FakeBackend();
    const writer = createCoalescingWriter(createHistoriesAdapter(backend));
    const p1 = writer.save(ref, snap('a'), 'strict');
    const pc = writer.clear(ref);
    const p2 = writer.save(ref, snap('b'), 'strict');
    await Promise.all([p1, pc, p2]);
    const loaded = await writer.load(ref);
    assert.equal(loaded?.tasks[0].id, 'b');
    assert.equal(loaded?.rev, 1);
  });
});
