// Bundle fixtures (A-03/A-21/F12-T2, review R-15/R-23a): kinds and
// totals via the single hunk derivation, inexact labelling, and the
// serial per-id apply orchestration (preflight each at click,
// sorted, earlier stay applied on mid-failure, no rollback).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyBundleSerial, bundleCollapsedTitle, deriveBundleFiles, fileRefFromRecord,
  summarizeBundle, type BundleFileRef,
} from './bundleModel.ts';

const assertMatch = (value: string, pattern: RegExp) => assert.ok(pattern.test(value));

function file(partial: Partial<BundleFileRef>): BundleFileRef {
  return { id: 'f1', path: 'src/a.ts', before: 'one\ntwo\n', after: 'one\nTWO\n', ...partial };
}

describe('bundle derivation (X-17 single hunks)', () => {
  it('derives created/edited/deleted kinds from the sides', () => {
    const derived = deriveBundleFiles([
      file({ id: 'c', before: null, after: 'new\n' }),
      file({ id: 'e' }),
      file({ id: 'd', before: 'gone\n', after: null }),
    ]);
    assert.deepEqual(derived.map((d) => d.kindLabel), ['created', 'edited', 'deleted']);
    const summary = summarizeBundle(derived);
    assert.equal(summary.added, 2);
    assert.equal(summary.deleted, 2);
    assert.equal(summary.exact, true);
    assert.equal(bundleCollapsedTitle(derived), 'Diff bundle · 3 files +2 −2');
  });

  it('lists binary and untracked files as named rows with no fake diff', () => {
    const derived = deriveBundleFiles([
      file({ id: 'b', path: 'img.png', before: 'a\0b', after: 'a\0c', byteSize: 2048 }),
      file({ id: 'u', path: 'gen.bin', before: null, after: 'raw', untracked: true, byteSize: 99 }),
    ]);
    assert.equal(derived[0]?.kindLabel, 'binary');
    assert.equal(derived[0]?.isNamedRow, true);
    assert.equal(derived[0]?.added, 0);
    assert.equal(derived[1]?.kindLabel, 'untracked');
    assert.equal(derived[1]?.isNamedRow, true);
  });

  it('labels an inexact bundle inexact and hides trustworthy totals', () => {
    const derived = deriveBundleFiles([file({ exact: false })]);
    const summary = summarizeBundle(derived);
    assert.equal(summary.inexact, true);
    assertMatch(bundleCollapsedTitle(derived), /^Diff bundle inexact/);
    assert.equal(summarizeBundle(deriveBundleFiles([file({})]), false).inexact, true);
  });

  it('converts a bridge RecordView to a bundle file ref', () => {
    const ref = fileRefFromRecord({
      id: 'r1', path: 'src/x.ts', kind: 'edit', phase: 'proposed', revision: 3, before: 'a\n', after: 'b\n',
    });
    assert.equal(ref.id, 'r1');
    assert.equal(ref.revision, 3);
    assert.equal(ref.phase, 'proposed');
    assert.equal(ref.kind, 'edit');
  });
});

describe('serial bundle apply (R-23a)', () => {
  it('applies sorted by path, preflighting each file at click time', async () => {
    const calls: string[] = [];
    const preflights: string[] = [];
    const result = await applyBundleSerial(
      [file({ id: '2', path: 'src/b.ts' }), file({ id: '1', path: 'src/a.ts' })],
      async (f) => { calls.push(f.path); },
      { preflight: (f) => { preflights.push(f.path); } },
    );
    assert.deepEqual(calls, ['src/a.ts', 'src/b.ts']);
    assert.deepEqual(preflights, ['src/a.ts', 'src/b.ts']);
    assert.equal(result.delta.exact, true);
    assert.deepEqual(result.outcomes.map((o) => o.status), ['applied', 'applied']);
  });

  it('mid-bundle failure: earlier stay applied, later still attempted, exact per-file outcomes', async () => {
    const files = [
      file({ id: '1', path: 'a.ts' }),
      file({ id: '2', path: 'b.ts' }),
      file({ id: '3', path: 'c.ts' }),
    ];
    const result = await applyBundleSerial(files, async (f) => {
      if (f.path === 'b.ts') throw new Error('disk refused b.ts');
    });
    assert.deepEqual(
      result.outcomes.map((o) => [o.path, o.status]),
      [['a.ts', 'applied'], ['b.ts', 'failed'], ['c.ts', 'applied']],
    );
    assertMatch(result.outcomes[1]?.message ?? '', /disk refused b\.ts/);
    assert.equal(result.delta.exact, false);
  });

  it('preflight refusal skips only that file', async () => {
    const result = await applyBundleSerial(
      [file({ id: '1', path: 'a.ts' }), file({ id: '2', path: 'b.ts' })],
      async () => {},
      { preflight: (f) => (f.path === 'a.ts' ? 'stale revision for a.ts' : undefined) },
    );
    assert.equal(result.outcomes[0]?.status, 'skipped');
    assert.equal(result.outcomes[0]?.message, 'stale revision for a.ts');
    assert.equal(result.outcomes[1]?.status, 'applied');
    assert.equal(result.delta.exact, false);
  });

  it('skips conflict/already-applied/inexact files with spoken reasons', async () => {
    const applied: string[] = [];
    const result = await applyBundleSerial(
      [
        file({ id: '1', path: 'a.ts', phase: 'conflict' }),
        file({ id: '2', path: 'b.ts', phase: 'applied' }),
        file({ id: '3', path: 'c.ts', exact: false }),
        file({ id: '4', path: 'd.ts', phase: 'proposed' }),
      ],
      async (f) => { applied.push(f.path); },
    );
    assert.deepEqual(applied, ['d.ts']);
    assert.deepEqual(result.outcomes.map((o) => o.status), ['skipped', 'skipped', 'skipped', 'applied']);
    assertMatch(result.outcomes[0]?.message ?? '', /Conflict/);
    assertMatch(result.outcomes[2]?.message ?? '', /Inexact/);
  });
});
