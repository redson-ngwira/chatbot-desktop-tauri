// Account catalog fixtures (M7-1/M7-5, D1-1/D1-5, G-64): full-field
// retention, stale-while-revalidate, single-flight, generation guard,
// failure keeps stale list, (accountHash, origin) cache identity.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { OriginInfo } from '../../bridge/shapes/catalog.ts';
import { createAccountCatalog, parseCodingCatalog, windowFactsForModel } from './accountCatalog.ts';

const originA: OriginInfo = { origin: 'https://api.example.test', source: 'env', accountHash: 'hash-a' };
const originB: OriginInfo = { origin: 'https://api.example.test', source: 'env', accountHash: 'hash-b' };

function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void } {
  let resolve!: (v: T) => void; let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('parseCodingCatalog (M7-1 full retention)', () => {
  it('retains whole entries beside codingInputTokens', () => {
    const payload = {
      defaultModelId: 'a',
      models: [{ id: 'a', label: 'A', tools: true, codingInputTokens: 100, contextWindow: 200, inputModalities: ['text', 'image'], futureField: 1 }],
    };
    const cat = parseCodingCatalog(payload);
    assert.equal(cat.defaultModelId, 'a');
    assert.equal(cat.models[0].codingInputTokens, 100);
    assert.equal(cat.models[0].contextWindow, 200);
    assert.deepEqual(cat.models[0].inputModalities, ['text', 'image']);
    assert.equal((cat.models[0] as unknown as Record<string, unknown>).futureField, 1);
  });

  it('bare string ids become unknown-tri-state entries (never invented)', () => {
    const cat = parseCodingCatalog({ models: ['x', 'y'] });
    assert.deepEqual(cat.models.map((m) => m.id), ['x', 'y']);
    assert.equal(cat.models[0].tools, undefined);
  });

  it('entries without string id dropped; session-nested payload accepted', () => {
    const cat = parseCodingCatalog({ session: { models: [{ id: 'ok' }, { nope: 1 }, 'also-ok'], defaultModelId: 'ok' } });
    assert.deepEqual(cat.models.map((m) => m.id), ['ok', 'also-ok']);
    assert.equal(cat.defaultModelId, 'ok');
  });

  it('windowFactsForModel projects the structural WindowFacts input', () => {
    const facts = windowFactsForModel({ id: 'a', codingInputTokens: 10, contextWindow: 20, maxOutputTokens: 5 });
    assert.deepEqual(facts, { codingInputTokens: 10, contextWindow: 20, maxOutputTokens: 5 });
    assert.equal(windowFactsForModel(undefined), undefined);
  });
});

describe('refresh lifecycle (M7-5/G-64)', () => {
  it('loads, then stale list kept while revalidating and on failure', async () => {
    let calls = 0;
    const gate = deferred<unknown>();
    const catalog = createAccountCatalog({
      accountId: 'acct-1',
      fetchOriginInfo: async () => originA,
      fetchCatalog: async () => {
        calls += 1;
        if (calls === 1) return { models: [{ id: 'a', tools: true }], defaultModelId: 'a' };
        if (calls === 2) return gate.promise;
        throw new Error('network down');
      },
    });
    const first = await catalog.refresh();
    assert.equal(first.status, 'ready');
    assert.equal(catalog.getCatalog()?.models[0].id, 'a');
    const refreshing = catalog.refresh();
    assert.equal(catalog.getCatalog()?.models[0].id, 'a'); // stale served meanwhile
    gate.reject(new Error('boom'));
    const second = await refreshing;
    assert.equal(second.status, 'ready'); // failure keeps previous list
    assert.equal(catalog.getCatalog()?.models[0].id, 'a');
    assert.ok(second.notice !== undefined);
    const third = await catalog.refresh(); // throws internally, kept
    assert.equal(catalog.getCatalog()?.models[0].id, 'a');
    assert.equal(third.status, 'ready');
  });

  it('single-flight: concurrent refreshes share one fetch', async () => {
    let calls = 0;
    const gate = deferred<unknown>();
    const catalog = createAccountCatalog({
      accountId: 'acct-2',
      fetchOriginInfo: async () => originA,
      fetchCatalog: async () => { calls += 1; return gate.promise; },
    });
    const p1 = catalog.refresh();
    const p2 = catalog.refresh();
    assert.equal(p1, p2);
    gate.resolve({ models: [{ id: 'only' }] });
    await p1;
    assert.equal(calls, 1);
    assert.equal(catalog.getCatalog()?.models[0].id, 'only');
  });

  it('first-load failure: status failed, no catalog, notice set', async () => {
    const catalog = createAccountCatalog({
      accountId: 'acct-3',
      fetchOriginInfo: async () => originA,
      fetchCatalog: async () => { throw new Error('down'); },
    });
    const state = await catalog.refresh();
    assert.equal(state.status, 'failed');
    assert.equal(state.catalog, null);
    assert.ok(state.notice !== undefined);
  });

  it('generation guard: account switch discards late response and aborts', async () => {
    const gate = deferred<unknown>();
    let sawAbortedSignal = false;
    const catalog = createAccountCatalog({
      accountId: 'acct-old',
      fetchOriginInfo: async (id) => (id === 'acct-old' ? originA : originB),
      fetchCatalog: async (signal) => {
        if (signal.aborted) sawAbortedSignal = true;
        signal.addEventListener('abort', () => { sawAbortedSignal = true; });
        return gate.promise;
      },
    });
    const pending = catalog.refresh();
    // Let the identity await settle so the fetch is in flight.
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    catalog.invalidateForAccount('acct-new');
    assert.equal(sawAbortedSignal, true);
    gate.resolve({ models: [{ id: 'stale-account-model' }] });
    const state = await pending;
    assert.equal(state.catalog, null); // stale catalog never lands after switch
    assert.equal(catalog.getCatalog(), null);
  });

  it('cache identity is (accountHash, origin), re-served after switch-back', async () => {
    let fetches = 0;
    const catalog = createAccountCatalog({
      accountId: 'acct-1',
      fetchOriginInfo: async (id) => (id === 'acct-1' ? originA : originB),
      fetchCatalog: async () => { fetches += 1; return { models: [{ id: `m-${fetches}` }] }; },
    });
    await catalog.refresh();
    assert.equal(catalog.getState().cacheKey, 'hash-a::https://api.example.test');
    assert.equal(catalog.getCatalog()?.models[0].id, 'm-1');
    catalog.invalidateForAccount('acct-2');
    await catalog.refresh();
    assert.equal(catalog.getState().cacheKey, 'hash-b::https://api.example.test');
    assert.equal(catalog.getCatalog()?.models[0].id, 'm-2');
    catalog.invalidateForAccount('acct-1');
    const st = await catalog.ensureCatalog();
    assert.equal(st.cacheKey, 'hash-a::https://api.example.test');
    // identity resolves to acct-1 again (in-memory cache hit during refresh)
    assert.ok(['m-1', 'm-3'].includes(catalog.getCatalog()?.models[0].id ?? ''));
  });

  it('origin info failure does not block the catalog fetch', async () => {
    const catalog = createAccountCatalog({
      accountId: 'acct-9',
      fetchOriginInfo: async () => { throw new Error('no origin seam'); },
      fetchCatalog: async () => ({ models: [{ id: 'a' }] }),
    });
    const state = await catalog.refresh();
    assert.equal(state.status, 'ready');
    assert.equal(state.cacheKey, undefined);
  });
});
