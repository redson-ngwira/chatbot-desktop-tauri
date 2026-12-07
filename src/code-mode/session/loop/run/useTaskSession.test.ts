// Hook-seam fixtures (ST-06 sole setter, S2-20/S2-21/S2-22): bootstrap
// fires the readiness latch exactly once (ready / failed), pure
// title/archive/favorite + goal write-backs round-trip strict, content
// query delegates to the landed scan. Hook itself is React-wired;
// its pure halves are tested here without rendering.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readinessReducer, initialReadinessState, type ReadinessAction } from '../../../store/readiness.ts';
import { createCoalescingWriter } from '../../store/coalescingWriter.ts';
import { createHistoriesAdapter, type HistoriesBackend } from '../../store/indexedAdapter.ts';
import { deriveTaskTitle, type TaskRecord } from '../../record/schema.ts';
import {
  applyGoal, applyTitleArchiveFavorite, bootstrapTaskSession,
} from './useTaskSession.ts';

function fakeBackend(initial: Record<string, unknown> = {}): HistoriesBackend & { store: Map<string, unknown> } {
  const store = new Map<string, unknown>(Object.entries(initial));
  return {
    store,
    async get(key) { return store.get(key); },
    async put(key, value) { store.set(key, value); },
    async delete(key) { store.delete(key); },
  };
}
function latchRecorder(): { dispatch: (a: ReadinessAction) => void; actions: ReadinessAction[]; state: () => ReturnType<typeof readinessReducer> } {
  const actions: ReadinessAction[] = [];
  let state = initialReadinessState;
  return {
    actions,
    dispatch: (a) => { actions.push(a); state = readinessReducer(state, a); },
    state: () => state,
  };
}
const scope = { accountId: 'acct-1', root: '/work' };

function task(over: Partial<TaskRecord> = {}): TaskRecord {
  return { id: 't1', turns: [{ role: 'user', content: 'make the thing' }], ...over };
}

describe('bootstrapTaskSession: sole latch setter (ST-06)', () => {
  it('absent scope: ready once, no tasks, no write (lazy materialization)', async () => {
    const backend = fakeBackend();
    const writer = createCoalescingWriter(createHistoriesAdapter(backend));
    const latch = latchRecorder();
    const result = await bootstrapTaskSession({ writer, scope, dispatchReadiness: latch.dispatch });
    assert.deepEqual(result.tasks, []);
    assert.deepEqual(latch.actions, [{ type: 'readiness/ready' }]);
    assert.equal(latch.state().status, 'ready');
    assert.equal(backend.store.size, 0);
  });

  it('stored scope: reconciles tasks and fires ready exactly once', async () => {
    const envelope = {
      activeId: 't1', rev: 2,
      tasks: [task({
        turns: [
          { role: 'user', content: 'make the thing' },
          { role: 'assistant', content: '', calls: [{ id: 'c1', name: 'stage_document', arguments: '{"path":"x"}' }] },
        ],
        pendingApproval: { callId: 'c1', directory: '/work' },
      })],
    };
    const key = 'redchats:code-tasks:v1:["acct-1","/work"]';
    const backend = fakeBackend({ [key]: envelope });
    const writer = createCoalescingWriter(createHistoriesAdapter(backend));
    const latch = latchRecorder();
    const result = await bootstrapTaskSession({ writer, scope, dispatchReadiness: latch.dispatch });
    assert.equal(result.tasks.length, 1);
    assert.equal(latch.actions.filter((a) => a.type === 'readiness/ready').length, 1);
    // non-allowlisted staged-edit approval settles as interrupted (D2)
    const settled = result.tasks[0];
    assert.equal(settled.pendingApproval, undefined);
    assert.ok(settled.turns.some((t) => t.role === 'tool' && t.trace?.state === 'interrupted'));
  });

  it('load failure: latch failed with scoped error, exactly once', async () => {
    const backend: HistoriesBackend = {
      async get() { throw new Error('idb unavailable'); },
      async put() { return undefined; },
      async delete() { return undefined; },
    };
    const writer = createCoalescingWriter(createHistoriesAdapter(backend));
    const latch = latchRecorder();
    const result = await bootstrapTaskSession({ writer, scope, dispatchReadiness: latch.dispatch });
    assert.deepEqual(result.tasks, []);
    assert.equal(latch.actions.length, 1);
    assert.equal(latch.actions[0].type, 'readiness/failed');
    assert.equal(latch.state().status, 'failed');
    if (latch.actions[0].type === 'readiness/failed') {
      assert.equal(latch.actions[0].error.code, 'account-scope-load-failed');
    }
  });
});

describe('title/archive/favorite write-back (S2-20)', () => {
  it('pure transform round-trips through strict writer; siblings untouched', async () => {
    const sibling = task({ id: 't2', title: 'sibling' });
    const backend = fakeBackend();
    const writer = createCoalescingWriter(createHistoriesAdapter(backend));
    const before = task();
    const after = applyTitleArchiveFavorite(before, { title: 'My task', favorite: true, archivedAt: 123 });
    assert.equal(after.title, 'My task');
    assert.equal(after.favorite, true);
    assert.equal(after.archivedAt, 123);
    assert.equal(before.title, undefined); // source untouched
    await writer.save(scope, { activeId: 't1', tasks: [after, sibling] }, 'strict');
    const loaded = await writer.load(scope);
    assert.equal(loaded?.tasks[0].title, 'My task');
    assert.equal(loaded?.tasks[0].favorite, true);
    assert.deepEqual(loaded?.tasks[1], sibling);
    // derived title still works when title cleared
    const cleared = applyTitleArchiveFavorite(after, { title: '   ', archivedAt: null });
    assert.equal(cleared.title, undefined);
    assert.equal(cleared.archivedAt, undefined);
    assert.equal(deriveTaskTitle(cleared), 'make the thing');
  });
});

describe('goal record (S2-22)', () => {
  it('set/clear round-trip; absent means no goal, never inferred', async () => {
    const backend = fakeBackend();
    const writer = createCoalescingWriter(createHistoriesAdapter(backend));
    const withGoal = applyGoal(task(), 'ship the feature', 999);
    assert.deepEqual(withGoal.goal, { text: 'ship the feature', updatedAt: 999 });
    await writer.save(scope, { activeId: 't1', tasks: [withGoal] }, 'strict');
    const loaded = await writer.load(scope);
    assert.deepEqual(loaded?.tasks[0].goal, { text: 'ship the feature', updatedAt: 999 });
    const cleared = applyGoal(withGoal, null, 1000);
    assert.equal(cleared.goal, undefined);
    assert.equal(applyGoal(task(), '   ', 1).goal, undefined);
  });
});

describe('content query seam (S2-21)', () => {
  it('delegates to adapter scan with scanned/omitted counts, no write on query', async () => {
    const backend = fakeBackend();
    const adapter = createHistoriesAdapter(backend);
    const writer = createCoalescingWriter(adapter);
    await writer.save(scope, {
      activeId: 't1',
      tasks: [
        task({ id: 't1', turns: [{ role: 'user', content: 'alpha needle beta' }] }),
        task({ id: 't2', turns: [{ role: 'assistant', content: 'contains NEEDLE here' }] }),
      ],
    }, 'strict');
    const writesBefore = backend.store.size;
    const result = await adapter.queryTaskContent(scope, 'needle');
    assert.equal(result.matches.length, 2);
    assert.equal(result.scannedTasks, 2);
    assert.equal(result.matches[0].taskId, 't1');
    assert.equal(backend.store.size, writesBefore);
  });
});
