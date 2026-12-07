// IndexedDB adapter fixtures (D1, S2-21, S7-6, A-01/A-02): frozen
// scope key, round-trip, lazy materialization (no write on absent
// load), legacy read-through with IDB-wins precedence and cleanup on
// next save (never on read), per-task isolation, bounded content
// query with scanned/omitted counts and no write on query, clear.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { HistoriesEnvelope } from '../record/schema.ts';
import {
  createHistoriesAdapter,
  historiesScopeKey,
  type HistoriesBackend,
  type LegacyStorage,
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

class FakeLegacy implements LegacyStorage {
  map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

const ref = { accountId: 'acct-1', root: '/work/app' };
const key = historiesScopeKey(ref.accountId, ref.root);

function envelope(tasks: HistoriesEnvelope['tasks'], rev = 1): HistoriesEnvelope {
  return { activeId: tasks[0]?.id ?? null, tasks, rev };
}
const taskA = {
  id: 'a',
  turns: [
    { role: 'user' as const, content: 'find the needle here' },
    { role: 'assistant' as const, content: 'done' },
  ],
};
const taskB = {
  id: 'b',
  turns: [{ role: 'user' as const, content: 'another needle mention' }],
};

describe('historiesScopeKey (frozen pin)', () => {
  it('is prefix + JSON[accountId, root] exactly', () => {
    assert.equal(key, 'redchats:code-tasks:v1:["acct-1","/work/app"]');
  });
});

describe('load/save round-trip + lazy materialization', () => {
  it('absent scope loads null and performs no write', async () => {
    const backend = new FakeBackend();
    const adapter = createHistoriesAdapter(backend);
    const loaded = await adapter.loadScope(ref);
    assert.equal(loaded.envelope, null);
    assert.equal(loaded.source, null);
    assert.equal(backend.putCount, 0);
  });

  it('saved envelope round-trips through the fake IDB', async () => {
    const backend = new FakeBackend();
    const adapter = createHistoriesAdapter(backend);
    await adapter.saveScope(ref, envelope([taskA], 5));
    const loaded = await adapter.loadScope(ref);
    assert.equal(loaded.source, 'indexeddb');
    assert.equal(loaded.envelope?.rev, 5);
    assert.deepEqual(loaded.envelope?.tasks, [taskA]);
  });

  it('one malformed task reports by id; siblings load (A-02)', async () => {
    const backend = new FakeBackend();
    const adapter = createHistoriesAdapter(backend);
    await backend.put(key, {
      activeId: 'a',
      rev: 1,
      tasks: [taskA, { id: 'bad-one', turns: 'nope' }, taskB],
    });
    const loaded = await adapter.loadScope(ref);
    assert.equal(loaded.envelope?.tasks.length, 2);
    assert.deepEqual(
      loaded.rejected.map((entry) => entry.id),
      ['bad-one'],
    );
  });
});

describe('legacy read-through (D1/G-61)', () => {
  it('legacy-only scope copies best-effort; legacy removed on next save, not on read', async () => {
    const backend = new FakeBackend();
    const legacy = new FakeLegacy();
    legacy.map.set(key, JSON.stringify(envelope([taskA], 2)));
    const adapter = createHistoriesAdapter(backend, legacy);
    const loaded = await adapter.loadScope(ref);
    assert.equal(loaded.source, 'legacy');
    assert.equal(loaded.envelope?.tasks[0].id, 'a');
    assert.equal(backend.putCount, 1);
    assert.ok(legacy.map.has(key), 'read must not delete the legacy copy');
    await adapter.saveScope(ref, envelope([taskA, taskB], 3));
    assert.equal(legacy.map.has(key), false);
  });

  it('failed legacy copy still serves the legacy record, copy left in place', async () => {
    const backend = new FakeBackend();
    backend.failNextPut = true;
    const legacy = new FakeLegacy();
    legacy.map.set(key, JSON.stringify(envelope([taskB], 1)));
    const adapter = createHistoriesAdapter(backend, legacy);
    const loaded = await adapter.loadScope(ref);
    assert.equal(loaded.envelope?.tasks[0].id, 'b');
    assert.ok(legacy.map.has(key));
  });

  it('IndexedDB wins over a differing legacy copy', async () => {
    const backend = new FakeBackend();
    const legacy = new FakeLegacy();
    await backend.put(key, envelope([taskA], 9));
    legacy.map.set(key, JSON.stringify(envelope([taskB], 1)));
    const adapter = createHistoriesAdapter(backend, legacy);
    const loaded = await adapter.loadScope(ref);
    assert.equal(loaded.source, 'indexeddb');
    assert.equal(loaded.envelope?.tasks[0].id, 'a');
  });
});

describe('content query (S2-21)', () => {
  it('matches turns with scanned/omitted counts and writes nothing', async () => {
    const backend = new FakeBackend();
    const adapter = createHistoriesAdapter(backend);
    await adapter.saveScope(ref, envelope([taskA, taskB, taskA], 1));
    const putsBefore = backend.putCount;
    const result = await adapter.queryTaskContent(ref, 'NEEDLE');
    assert.equal(backend.putCount, putsBefore);
    assert.equal(result.scannedTasks, 3);
    assert.equal(result.omittedTasks, 0);
    assert.equal(result.matches.length, 3);
    assert.deepEqual(
      result.matches.map((m) => [m.taskId, m.turnIndex]),
      [['a', 0], ['b', 0], ['a', 0]],
    );
    const bounded = await adapter.queryTaskContent(ref, 'needle', { maxTasks: 1 });
    assert.equal(bounded.scannedTasks, 1);
    assert.equal(bounded.omittedTasks, 2);
    assert.equal(bounded.matches.length, 1);
  });
});

describe('clear ordering (D1)', () => {
  it('clear deletes IDB + legacy copies', async () => {
    const backend = new FakeBackend();
    const legacy = new FakeLegacy();
    const adapter = createHistoriesAdapter(backend, legacy);
    await adapter.saveScope(ref, envelope([taskA], 1));
    legacy.map.set(key, JSON.stringify(envelope([taskA], 1)));
    await adapter.clearScope(ref);
    assert.equal((await adapter.loadScope(ref)).envelope, null);
    assert.equal(legacy.map.has(key), false);
  });
});
