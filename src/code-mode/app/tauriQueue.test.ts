// Queue-store tests (fake invoker): optimistic display append,
// host-length return, rollback + rejection propagation (the composer
// surfaces the fault as a note), host-peek refresh replacing the
// cache, refresh-failure cache retention, index removal, and
// drop/move on archive/id-reconcile.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createQueueStore } from './tauriQueue.ts';
import type { TauriInvokeFn } from './tauriEnv.ts';

interface Call { command: string; args?: Record<string, unknown> }
async function flush(): Promise<void> { for (let i = 0; i < 20; i += 1) await Promise.resolve(); }

function makeStore() {
  const calls: Call[] = [];
  const hostQueue: string[] = [];
  const controls = { queueError: undefined as string | undefined, peekError: false };
  const invoke: TauriInvokeFn = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    calls.push({ command, args });
    if (command === 'agent_queue_message') {
      if (controls.queueError) throw new Error(controls.queueError);
      hostQueue.push(String(args?.text ?? ''));
      return hostQueue.length as unknown as T;
    }
    if (command === 'agent_queued_messages') {
      if (controls.peekError) throw new Error('peek unavailable');
      return [...hostQueue] as unknown as T;
    }
    if (command === 'agent_dequeue_queued') {
      const index = Number(args?.index ?? -1);
      if (index < 0 || index >= hostQueue.length) throw new Error(`no queued message at index ${index}`);
      hostQueue.splice(index, 1);
      return [...hostQueue] as unknown as T;
    }
    throw new Error(`unexpected command ${command}`);
  };
  let notified = 0;
  const store = createQueueStore({
    invoke,
    isDropped: () => false,
    notify: () => { notified += 1; },
  });
  return { calls, hostQueue, controls, store, notified: () => notified };
}

const rejectionOf = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
    return '';
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

describe('tauri queue store', () => {
  it('queue forwards {sessionId,text}, returns host length, and caches optimistically then from the peek', async () => {
    const h = makeStore();
    const length = await h.store.queueMessage('s1', '  follow up  ');
    assert.equal(length, 1);
    assert.deepEqual(h.calls[0], { command: 'agent_queue_message', args: { sessionId: 's1', text: 'follow up' } });
    await flush(); // post-success peek refresh settles
    assert.deepEqual(h.store.queuedMessages('s1'), ['follow up']);
    assert.ok(h.calls.some((c) => c.command === 'agent_queued_messages'));
    assert.ok(h.notified() >= 1);
  });

  it('a rejected queue rolls back the optimistic entry and propagates the host error', async () => {
    const h = makeStore();
    await h.store.queueMessage('s1', 'kept');
    await flush();
    h.controls.queueError = 'follow-up queue is full (16 messages max); send or clear queued messages first';
    const message = await rejectionOf(() => h.store.queueMessage('s1', 'refused'));
    assert.equal(message, h.controls.queueError);
    assert.deepEqual(h.store.queuedMessages('s1'), ['kept']); // optimistic 'refused' rolled back
  });

  it('blank text and a missing invoke reject without touching the host', async () => {
    const h = makeStore();
    assert.equal(await rejectionOf(() => h.store.queueMessage('s1', '   ')), 'queued message text must not be empty');
    assert.equal(h.calls.length, 0);
    const bare = createQueueStore({ invoke: undefined, isDropped: () => false, notify: () => undefined });
    assert.equal(await rejectionOf(() => bare.queueMessage('s1', 'x')), 'Queue is only available in the desktop app');
    assert.deepEqual(await bare.refresh('s1'), []);
  });

  it('refresh replaces the cache from the host peek and keeps it on failure', async () => {
    const h = makeStore();
    h.hostQueue.push('drained-in', 'another');
    assert.deepEqual(await h.store.refresh('s1'), ['drained-in', 'another']);
    h.controls.peekError = true;
    h.hostQueue.push('unseen');
    assert.deepEqual(await h.store.refresh('s1'), ['drained-in', 'another']); // stale cache kept
    assert.deepEqual(h.store.queuedMessages('s1'), ['drained-in', 'another']);
  });

  it('remove drops one entry by index host-side; drop/move follow archive and id reconcile', async () => {
    const h = makeStore();
    h.hostQueue.push('a', 'b', 'c');
    await h.store.refresh('s1');
    assert.equal(h.store.removeQueuedMessage('s1', 1), true);
    assert.deepEqual(h.store.queuedMessages('s1'), ['a', 'c']);
    await flush(); // host dequeue settles and replaces the cache
    assert.deepEqual(h.hostQueue, ['a', 'c'], 'removal reached the host queue');
    assert.ok(h.calls.some((c) => c.command === 'agent_dequeue_queued'
      && c.args?.sessionId === 's1' && c.args?.index === 1));
    assert.equal(h.store.removeQueuedMessage('s1', 9), false);
    h.store.move('s1', 'srv-1');
    assert.deepEqual(h.store.queuedMessages('s1'), []);
    assert.deepEqual(h.store.queuedMessages('srv-1'), ['a', 'c']);
    h.store.drop('srv-1');
    assert.deepEqual(h.store.queuedMessages('srv-1'), []);
  });
});
