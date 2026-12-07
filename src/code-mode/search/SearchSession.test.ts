// Search session guards (SE-05/SE-15): stale generations cannot
// land, Stop clears promptly, scope changes discard labelled-stale,
// host-generation regression is discarded, errors never fall back.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SearchPayload } from '../bridge/shapes/project.ts';
import { SearchSession, type SearchFn } from './SearchSession.ts';

const payload = (generation: number, path = 'a.ts'): SearchPayload => ({
  generation,
  matches: [{ path, line: 1, column: 1, excerpt: 'needle', proposed: false }],
  omittedCount: 0, totalMatches: 1, limited: false, limitReasons: [], partialFiles: [],
});

interface Deferred<T> { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void }
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const scope = { root: '/p', account: 'acct' };
const match = (value: string, re: RegExp): void => assert.ok(re.test(value), `${value} !~ ${re}`);

describe('generation guard (SE-05)', () => {
  it('a late response for an old generation never lands', async () => {
    const calls: Deferred<SearchPayload>[] = [];
    const seen: string[] = [];
    const search: SearchFn = (args) => {
      seen.push(args.query);
      const d = deferred<SearchPayload>();
      calls.push(d);
      return d.promise;
    };
    const session = new SearchSession({ search });
    const first = session.search({ scope, query: 'first' });
    const second = session.search({ scope, query: 'second' });
    calls[1]?.resolve(payload(2, 'second.ts'));
    assert.equal((await second).landed, true);
    calls[0]?.resolve(payload(1, 'first.ts'));
    const late = await first;
    assert.equal(late.landed, false);
    assert.equal(late.reason, 'superseded');
    assert.equal(session.getSnapshot().status, 'done');
    assert.equal(session.getSnapshot().payload?.matches[0]?.path, 'second.ts');
    assert.deepEqual(seen, ['first', 'second']);
  });

  it('Stop clears to cancelled promptly and the late reply is discarded', async () => {
    const d = deferred<SearchPayload>();
    let cancels = 0;
    const session = new SearchSession({
      search: () => d.promise,
      onCancel: () => { cancels += 1; },
    });
    const pending = session.search({ scope, query: 'needle' });
    assert.equal(session.getSnapshot().status, 'searching');
    assert.equal(session.cancel(), true);
    assert.equal(cancels, 1);
    assert.equal(session.getSnapshot().status, 'cancelled');
    assert.equal(session.getSnapshot().payload, null);
    d.resolve(payload(5));
    assert.deepEqual(await pending, { landed: false, reason: 'superseded' });
    assert.equal(session.getSnapshot().status, 'cancelled');
    assert.equal(session.getSnapshot().payload, null);
  });

  it('discards a payload whose host generation regresses', async () => {
    const queue = [deferred<SearchPayload>(), deferred<SearchPayload>()];
    let i = 0;
    const session = new SearchSession({ search: () => queue[i++]!.promise });
    const a = session.search({ scope, query: 'a' });
    queue[0]?.resolve(payload(7, 'a.ts'));
    assert.equal((await a).landed, true);
    const b = session.search({ scope, query: 'b' });
    queue[1]?.resolve(payload(3, 'b.ts'));
    const out = await b;
    assert.equal(out.landed, false);
    assert.equal(out.reason, 'stale-generation');
    assert.equal(session.getSnapshot().status, 'stale');
    assert.equal(session.getSnapshot().payload, null);
  });
});

describe('scope binding (SE-15)', () => {
  it('scope change mid-search discards in-flight under a stale label', async () => {
    const d = deferred<SearchPayload>();
    const session = new SearchSession({ search: () => d.promise });
    const pending = session.search({ scope, query: 'needle' });
    session.setScope({ root: '/other', account: 'acct' });
    assert.equal(session.getSnapshot().status, 'stale');
    assert.equal(session.getSnapshot().payload, null);
    d.resolve(payload(9));
    assert.equal((await pending).landed, false);
    assert.equal(session.getSnapshot().status, 'stale');
    assert.equal(session.getSnapshot().payload, null);
    assert.equal(session.getSnapshot().scope?.root, '/other');
  });

  it('scope change after landing clears results; same scope is a no-op', async () => {
    const session = new SearchSession({ search: async () => payload(1) });
    await session.search({ scope, query: 'needle' });
    assert.equal(session.getSnapshot().status, 'done');
    session.setScope({ root: '/p', account: 'acct' });
    assert.equal(session.getSnapshot().status, 'done', 'unchanged scope keeps results');
    session.setScope({ root: '/p', account: 'other-task' });
    assert.equal(session.getSnapshot().status, 'stale');
    assert.equal(session.getSnapshot().payload, null);
  });

  it('empty-string account is unbound: not forwarded (disk-only, SE-01)', async () => {
    const seen: Array<Record<string, unknown>> = [];
    const session = new SearchSession({
      search: async (args) => { seen.push(args); return payload(1); },
    });
    await session.search({ scope: { root: '/p', account: '' }, query: 'x' });
    assert.equal('account' in (seen[0] ?? {}), false);
    assert.equal(session.getSnapshot().scope?.account, undefined);
    await session.search({ scope, query: 'x', include: ['*.rs'] });
    assert.equal(seen[1]?.account, 'acct');
    assert.deepEqual(seen[1]?.include, ['*.rs']);
    assert.equal(seen[1]?.mode, 'literal');
  });
});

describe('validation + errors (SE-04/SE-10 honesty)', () => {
  it('empty query never reaches the transport', async () => {
    let calls = 0;
    const session = new SearchSession({ search: async () => { calls += 1; return payload(1); } });
    assert.deepEqual(await session.search({ scope, query: '  ' }),
      { landed: false, reason: 'empty-query' });
    assert.equal(calls, 0);
  });

  it('overlong/line-break queries land as named errors without transport', async () => {
    let calls = 0;
    const session = new SearchSession({ search: async () => { calls += 1; return payload(1); } });
    assert.equal((await session.search({ scope, query: 'x'.repeat(513) })).landed, true);
    assert.equal(session.getSnapshot().status, 'error');
    match(session.getSnapshot().error ?? '', /513 > 512/);
    await session.search({ scope, query: 'a\nb' });
    match(session.getSnapshot().error ?? '', /Line breaks/);
    assert.equal(calls, 0);
  });

  it('a host regex-unavailable error lands named, with no literal retry', async () => {
    const modes: string[] = [];
    const session = new SearchSession({
      search: async (args) => {
        modes.push(args.mode ?? 'literal');
        throw new Error('regex search unavailable (literal only)');
      },
    });
    const out = await session.search({ scope, query: '[', mode: 'regex' });
    assert.equal(out.landed, true);
    assert.equal(session.getSnapshot().status, 'error');
    match(session.getSnapshot().error ?? '', /regex search unavailable/);
    assert.deepEqual(modes, ['regex'], 'exactly one call, never a silent literal fallback');
  });

  it('cancel on idle is a no-op and does not fire the host seam', async () => {
    let cancels = 0;
    const session = new SearchSession({
      search: async () => payload(1), onCancel: () => { cancels += 1; },
    });
    assert.equal(session.cancel(), false);
    assert.equal(cancels, 0);
    assert.equal(session.getSnapshot().status, 'idle');
  });
});
