// Files-changed refresh subscription: fake listen/unsubscribe,
// refresh fires once per non-empty {paths} batch and never after
// unsubscribe. The React hook is a thin useEffect wrapper over
// subscribeFilesChangedRefresh (see useFilesChangedRefresh.ts).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FilesChanged } from '../bridge/ports/files.ts';
import {
  subscribeFilesChangedRefresh, type FilesChangedSubscribe,
} from './useFilesChangedRefresh.ts';

function fakeSubscribe(): {
  subscribe: FilesChangedSubscribe;
  emit: (changed: FilesChanged) => void;
  unlistenCalls: () => number;
} {
  let callback: ((changed: FilesChanged) => void) | null = null;
  let unlistens = 0;
  const subscribe: FilesChangedSubscribe = async (cb) => {
    callback = cb;
    return () => { unlistens += 1; };
  };
  return {
    subscribe,
    emit: (changed) => callback?.(changed),
    unlistenCalls: () => unlistens,
  };
}

describe('subscribeFilesChangedRefresh', () => {
  it('refreshes once per non-empty batch and ignores empty batches', async () => {
    const fake = fakeSubscribe();
    let refreshes = 0;
    const stop = await subscribeFilesChangedRefresh(() => { refreshes += 1; }, fake.subscribe);
    fake.emit({ paths: ['src/a.ts'] });
    fake.emit({ paths: [] });
    fake.emit({ paths: ['src/b.ts', 'src/c.ts'] });
    assert.equal(refreshes, 2);
    stop();
  });

  it('unsubscribes the listener and stops delivery', async () => {
    const fake = fakeSubscribe();
    let refreshes = 0;
    const stop = await subscribeFilesChangedRefresh(() => { refreshes += 1; }, fake.subscribe);
    fake.emit({ paths: ['src/a.ts'] });
    stop();
    assert.equal(fake.unlistenCalls(), 1);
    fake.emit({ paths: ['src/a.ts'] });
    assert.equal(refreshes, 1);
  });

  it('propagates a subscribe rejection (hook swallows it)', async () => {
    const failing: FilesChangedSubscribe = async () => {
      throw new Error('listen unavailable');
    };
    let message = '';
    try {
      await subscribeFilesChangedRefresh(() => undefined, failing);
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    assert.equal(message, 'listen unavailable');
  });
});
