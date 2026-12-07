// Latch + banner fixtures (ST-06, ST-15, ST-20; A-04): pending start,
// ready/failed exactly once from pending (repeats are ref-equal
// no-ops), scoped readiness error shape, ST-20 failure table, session
// guards, banner slice push/dismiss/clearScope, type identity with
// the runtime-owned Banner, and the sole-setter surface (no public
// ready-setter export). Ambient node:test types: bridge/node-test.d.ts.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Banner as RuntimeBanner } from '../../runtime/events.ts';
import {
  assertSessionReady,
  bannerReducer,
  canIssueSessionCommand,
  initialReadinessState,
  isReady,
  readinessFailureFor,
  readinessReducer,
  type Banner,
  type ReadinessState,
} from './readiness.ts';
import * as readinessModule from './readiness.ts';
import * as selectionModule from './selection.ts';

// Compile-time identity: the store's Banner IS the runtime type (one
// owner, F14a) — assigning both ways must typecheck, never a copy.
const toRuntime: (banner: Banner) => RuntimeBanner = (banner) => banner;
const toStore: (banner: RuntimeBanner) => Banner = (banner) => banner;
void toRuntime;
void toStore;

function captureError(fn: () => void): Error {
  try {
    fn();
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
  return new Error('no error thrown');
}

describe('readiness latch (ST-06/ST-20, A-04)', () => {
  it('starts pending; ready fires exactly once, repeat is a no-op', () => {
    assert.deepEqual(initialReadinessState, { status: 'pending', error: null });
    const ready = readinessReducer(undefined, { type: 'readiness/ready' });
    assert.equal(ready.status, 'ready');
    assert.equal(ready.error, null);
    assert.equal(readinessReducer(ready, { type: 'readiness/ready' }), ready);
  });

  it('failed carries exactly {code, message, scope:"readiness"} and is terminal', () => {
    const failed = readinessReducer(undefined, {
      type: 'readiness/failed',
      error: { code: 'storage-unavailable', message: 'no db' },
    });
    assert.equal(failed.status, 'failed');
    assert.deepEqual(failed.error, {
      code: 'storage-unavailable',
      message: 'no db',
      scope: 'readiness',
    });
    assert.deepEqual(Object.keys(failed.error as object).sort(), ['code', 'message', 'scope']);
    assert.equal(readinessReducer(failed, { type: 'readiness/ready' }), failed);
    assert.equal(
      readinessReducer(failed, {
        type: 'readiness/failed',
        error: { code: 'x', message: 'y' },
      }),
      failed,
    );
  });

  it('failed after ready is a no-op; reset returns to pending from any state', () => {
    const ready = readinessReducer(undefined, { type: 'readiness/ready' });
    assert.equal(
      readinessReducer(ready, { type: 'readiness/failed', error: { code: 'x', message: 'y' } }),
      ready,
    );
    assert.deepEqual(readinessReducer(ready, { type: 'readiness/reset' }), {
      status: 'pending',
      error: null,
    });
    assert.equal(readinessReducer(undefined, { type: 'readiness/reset' }), initialReadinessState);
  });

  it('ST-20 failure table maps cause classes to scoped codes', () => {
    assert.equal(readinessFailureFor('storage-unavailable').code, 'storage-unavailable');
    assert.equal(readinessFailureFor('account-scope-load').code, 'account-scope-load-failed');
    assert.equal(readinessFailureFor('unknown').code, 'unknown');
    assert.equal(readinessFailureFor('storage-unavailable').scope, 'readiness');
    assert.ok(readinessFailureFor('unknown', 'custom').message === 'custom');
  });

  it('session guard blocks while pending/failed and passes when ready', () => {
    const pending: ReadinessState = { status: 'pending', error: null };
    assert.equal(canIssueSessionCommand(pending), false);
    assert.equal(isReady(pending), false);
    assert.ok(captureError(() => assertSessionReady(pending)).message.includes('pending'));
    const ready = readinessReducer(undefined, { type: 'readiness/ready' });
    assert.equal(canIssueSessionCommand(ready), true);
    assertSessionReady(ready);
  });

  it('no public ready-setter path is exported from the store modules (ST-20)', () => {
    for (const namespace of [readinessModule, selectionModule]) {
      const setterKeys = Object.keys(namespace).filter((key) =>
        /setReady|markReady|setReadiness|becomeReady/i.test(key),
      );
      assert.deepEqual(setterKeys, [], Object.keys(namespace).join(','));
    }
  });
});

describe('banner slices (ST-15)', () => {
  const banner = (id: string, scope: string, message: string): Banner => ({
    id,
    scope,
    message,
    dismissible: true,
  });

  it('push appends, same-id push replaces in place, dismiss/clearScope remove', () => {
    let banners = bannerReducer([], { type: 'banners/push', banner: banner('1', 'global', 'one') });
    banners = bannerReducer(banners, { type: 'banners/push', banner: banner('2', 'task', 'two') });
    assert.equal(banners.length, 2);
    banners = bannerReducer(banners, {
      type: 'banners/push',
      banner: banner('1', 'global', 'one-updated'),
    });
    assert.equal(banners.length, 2);
    assert.equal(banners[0]?.message, 'one-updated');
    banners = bannerReducer(banners, { type: 'banners/dismiss', id: '2' });
    assert.deepEqual(banners.map((entry) => entry.id), ['1']);
    banners = bannerReducer(banners, { type: 'banners/clearScope', scope: 'global' });
    assert.deepEqual(banners, []);
  });

  it('unknown dismiss/clearScope are ref-equal no-ops', () => {
    const banners = bannerReducer([], { type: 'banners/push', banner: banner('1', 'g', 'm') });
    assert.equal(bannerReducer(banners, { type: 'banners/dismiss', id: 'nope' }), banners);
    assert.equal(bannerReducer(banners, { type: 'banners/clearScope', scope: 'nope' }), banners);
  });

  it('banner slices are runtime Banner values (identity fixture)', () => {
    const runtimeBanner: RuntimeBanner = {
      id: 'r1',
      scope: 'readiness',
      message: 'storage down',
      retryAction: { label: 'Retry', actionId: 'session.retry' },
      dismissible: false,
    };
    const stored: Banner = toStore(runtimeBanner);
    const back: RuntimeBanner = toRuntime(stored);
    assert.equal(back, runtimeBanner);
    const banners = bannerReducer([], { type: 'banners/push', banner: stored });
    assert.deepEqual(banners[0]?.retryAction, { label: 'Retry', actionId: 'session.retry' });
  });
});
