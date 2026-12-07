// Bundle preflight-all fixtures (R-23b/F19-T3): per-file preflight
// outcomes listed in sorted order, one stale member refuses the
// whole bundle with zero apply calls, a conflict-phase member is
// stale by definition, all-ready applies serially (sorted) with
// exact per-file outcomes and earlier files staying applied on a
// mid-bundle failure. No writes happen without a ready preflight.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { RecordView } from '../bridge/shapes/proposal.ts';
import {
  canApplyAllAfterPreflight, planPreflightAll, runPreflightAllApply,
} from './preflightAllModel.ts';

function rec(partial: Partial<RecordView>): RecordView {
  return {
    id: 'e1', path: 'src/a.ts', kind: 'edit', phase: 'proposed',
    revision: 1, before: 'a\n', after: 'b\n', ...partial,
  };
}

describe('planPreflightAll (R-23b)', () => {
  it('lists every bundle member sorted by path, all ready without a probe', () => {
    const result = planPreflightAll([
      rec({ id: 'z', path: 'z.ts' }),
      rec({ id: 'a', path: 'a.ts' }),
      rec({ id: 'done', path: 'done.ts', phase: 'applied' }),
    ]);
    assert.deepEqual(result.outcomes.map((o) => o.path), ['a.ts', 'z.ts']);
    assert.ok(result.outcomes.every((o) => o.status === 'ready' && o.reason === ''));
    assert.equal(result.ready, true);
    assert.equal(canApplyAllAfterPreflight(result), true);
    assert.deepEqual(result.eligible.map((r) => r.id), ['a', 'z']);
  });

  it('a stale probe marks exactly that file stale with a stated reason', () => {
    const result = planPreflightAll(
      [rec({ id: 'a', path: 'a.ts' }), rec({ id: 'b', path: 'b.ts' })],
      (record) => record.path !== 'b.ts',
    );
    assert.equal(result.ready, false);
    assert.equal(canApplyAllAfterPreflight(result), false);
    const stale = result.outcomes.find((o) => o.path === 'b.ts');
    assert.equal(stale?.status, 'stale');
    assert.ok(/[Ss]tale/.test(stale?.reason ?? ''));
    assert.equal(result.outcomes.find((o) => o.path === 'a.ts')?.status, 'ready');
  });

  it('a conflict-phase member is stale by definition and blocks readiness', () => {
    const result = planPreflightAll([
      rec({ id: 'a', path: 'a.ts' }),
      rec({ id: 'c', path: 'c.ts', phase: 'conflict' }),
    ]);
    assert.equal(result.ready, false);
    const stale = result.outcomes.find((o) => o.path === 'c.ts');
    assert.equal(stale?.status, 'stale');
    assert.ok(/verify/i.test(stale?.reason ?? ''));
  });

  it('no bundle members means not ready (nothing to apply)', () => {
    const result = planPreflightAll([rec({ phase: 'applied' })]);
    assert.deepEqual(result.outcomes, []);
    assert.equal(result.ready, false);
  });
});

describe('runPreflightAllApply guard (R-23b)', () => {
  it('refuses with zero apply calls when any member is stale', async () => {
    const applied: string[] = [];
    const run = await runPreflightAllApply({
      records: [
        rec({ id: 'a', path: 'a.ts' }),
        rec({ id: 'b', path: 'b.ts' }),
      ],
      probe: (record) => record.path !== 'b.ts',
      apply: async (record) => { applied.push(record.id); },
    });
    assert.equal(run.attempted, false);
    assert.deepEqual(applied, [], 'no-apply-without-ready-preflight guard');
    assert.equal(run.preflight.ready, false);
    assert.deepEqual(run.outcomes.map((o) => o.status), ['skipped', 'skipped']);
    assert.ok(/[Ss]tale/.test(run.outcomes[1].message));
    assert.equal(run.delta.exact, false);
  });

  it('applies serially in sorted order with exact outcomes when all ready', async () => {
    const order: string[] = [];
    const run = await runPreflightAllApply({
      records: [rec({ id: 'z', path: 'z.ts' }), rec({ id: 'a', path: 'a.ts' })],
      apply: async (record) => { order.push(record.path); },
    });
    assert.equal(run.attempted, true);
    assert.deepEqual(order, ['a.ts', 'z.ts']);
    assert.deepEqual(run.outcomes.map((o) => o.status), ['applied', 'applied']);
    assert.equal(run.delta.exact, true);
  });

  it('mid-bundle failure: earlier stay applied, later still attempted, bundle inexact', async () => {
    const order: string[] = [];
    const run = await runPreflightAllApply({
      records: [
        rec({ id: 'a', path: 'a.ts' }),
        rec({ id: 'b', path: 'b.ts' }),
        rec({ id: 'c', path: 'c.ts' }),
      ],
      apply: async (record) => {
        order.push(record.path);
        if (record.path === 'b.ts') throw new Error('disk full');
      },
    });
    assert.equal(run.attempted, true);
    assert.deepEqual(order, ['a.ts', 'b.ts', 'c.ts']);
    assert.deepEqual(run.outcomes.map((o) => o.status), ['applied', 'failed', 'applied']);
    assert.ok(/disk full/.test(run.outcomes[1].message));
    assert.equal(run.delta.exact, false);
  });

  it('empty bundle attempts nothing', async () => {
    let calls = 0;
    const run = await runPreflightAllApply({
      records: [],
      apply: async () => { calls += 1; },
    });
    assert.equal(run.attempted, false);
    assert.equal(calls, 0);
    assert.deepEqual(run.outcomes, []);
  });
});
