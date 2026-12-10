import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canGoBack, canGoForward, initialHistory, navBack, navForward, navPush,
} from './historyModel.ts';

describe('appbar session history', () => {
  it('starts on the first session with nowhere to go', () => {
    const h = initialHistory('general-chat');
    assert.deepEqual(h, { stack: ['general-chat'], index: 0 });
    assert.equal(canGoBack(h), false);
    assert.equal(canGoForward(h), false);
    assert.equal(navBack(h).id, null);
  });

  it('push truncates forward entries and ignores consecutive duplicates', () => {
    let h = initialHistory('a');
    h = navPush(h, 'b');
    h = navPush(h, 'b');
    assert.deepEqual(h.stack, ['a', 'b']);
    const back = navBack(h);
    assert.equal(back.id, 'a');
    h = navPush(back.history, 'c');
    assert.deepEqual(h.stack, ['a', 'c']);
    assert.equal(h.index, 1);
  });

  it('back/forward walk the stack and stop at the ends', () => {
    let h = navPush(navPush(initialHistory('a'), 'b'), 'c');
    const b1 = navBack(h);
    assert.equal(b1.id, 'b');
    assert.equal(canGoBack(b1.history), true);
    assert.equal(canGoForward(b1.history), true);
    const f1 = navForward(b1.history);
    assert.equal(f1.id, 'c');
    assert.equal(navForward(f1.history).id, null);
    h = f1.history;
    assert.equal(h.index, 2);
  });

  it('empty start stays empty until a push', () => {
    const h = initialHistory(null);
    assert.equal(canGoBack(h), false);
    assert.deepEqual(navPush(h, 'x').stack, ['x']);
  });
});
