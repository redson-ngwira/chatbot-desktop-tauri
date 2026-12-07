// Pure grouping/action/exactness fixtures (R-02..R-06, R-15,
// R-17..R-19, R-23a): phase groups, empty-net drop, conflict gates,
// serial apply-all plan, monotone exactness, empty-state kinds.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { RecordView } from '../bridge/shapes/proposal.ts';
import {
  actionsForRecord, deriveAppliedPatchDelta, deriveNetViews,
  emptyKindFor, groupRecords, hunkCommentMessage, isBundleInexact,
  isRecordInexact, kindLabelOf, planApplyAll,
} from './proposalModel.ts';

function rec(partial: Partial<RecordView>): RecordView {
  return {
    id: 'e1', path: 'src/a.ts', kind: 'edit', phase: 'proposed',
    revision: 1, before: 'a\n', after: 'b\n', ...partial,
  };
}

describe('grouping (R-02/R-18)', () => {
  it('folds repeat edits per path to earliest-before → latest-after', () => {
    const nets = deriveNetViews([
      rec({ id: 'e1', before: 'a\n', after: 'b\n' }),
      rec({ id: 'e2', before: 'b\n', after: 'c\n' }),
      rec({ id: 'e3', path: 'src/b.ts', before: null, after: 'x\n' }),
    ]);
    assert.deepEqual(nets, [
      { path: 'src/a.ts', before: 'a\n', after: 'c\n' },
      { path: 'src/b.ts', before: null, after: 'x\n' },
    ]);
  });

  it('groups by phase and drops paths whose net diff emptied', () => {
    const groups = groupRecords([
      rec({ id: 'p1', path: 'p.ts' }),
      rec({ id: 'a1', path: 'a.ts', phase: 'applied' }),
      rec({ id: 'c1', path: 'c.ts', phase: 'conflict' }),
      rec({ id: 'f1', path: 'f.ts', phase: 'applying' }),
      rec({ id: 'x1', path: 'gone.ts', before: 'a\n', after: 'b\n' }),
      rec({ id: 'x2', path: 'gone.ts', before: 'b\n', after: 'a\n' }),
    ]);
    assert.deepEqual(groups.proposed.map((r) => r.id), ['p1']);
    assert.deepEqual(groups.applied.map((r) => r.id), ['a1']);
    assert.deepEqual(groups.conflict.map((r) => r.id), ['c1']);
    assert.deepEqual(groups.inFlight.map((r) => r.id), ['f1']);
    assert.deepEqual(groups.droppedEmptyPaths, ['gone.ts']);
  });

  it('labels created/deleted/edited kinds distinctly', () => {
    assert.equal(kindLabelOf(rec({ kind: 'create', before: null, after: 'x' })), 'created');
    assert.equal(kindLabelOf(rec({ kind: 'delete', before: 'x', after: null })), 'deleted');
    assert.equal(kindLabelOf(rec({ kind: null, before: null, after: 'x' })), 'created');
    assert.equal(kindLabelOf(rec({ kind: null, before: 'x', after: null })), 'deleted');
    assert.equal(kindLabelOf(rec({})), 'edited');
  });
});

describe('action gates (R-03/R-04)', () => {
  it('conflicts offer Discard/Forget only — never Apply, wording says verify in workspace', () => {
    const actions = actionsForRecord(rec({ phase: 'conflict' }));
    assert.equal(actions.apply.enabled, false);
    assert.ok(/verify/i.test(actions.apply.reason));
    assert.equal(actions.undo.enabled, false);
    assert.equal(actions.forget.enabled, true);
    assert.equal(actions.forget.label, 'Forget');
  });

  it('proposed offers Apply+Discard; applied offers Undo+Forget; in-flight offers nothing', () => {
    const proposed = actionsForRecord(rec({ phase: 'proposed' }));
    assert.equal(proposed.apply.enabled, true);
    assert.equal(proposed.forget.label, 'Discard');
    assert.equal(proposed.undo.enabled, false);
    const applied = actionsForRecord(rec({ phase: 'applied' }));
    assert.equal(applied.undo.enabled, true);
    assert.equal(applied.apply.enabled, false);
    const flying = actionsForRecord(rec({ phase: 'undoing' }));
    assert.equal(flying.apply.enabled, false);
    assert.equal(flying.forget.enabled, false);
    assert.ok(/in flight/i.test(flying.forget.reason));
  });
});

describe('apply-all plan + exactness (R-15/R-19/R-23a)', () => {
  it('plans eligible proposed files sorted, skipping the rest with reasons', () => {
    const plan = planApplyAll([
      rec({ id: 'z', path: 'z.ts' }),
      rec({ id: 'a', path: 'a.ts' }),
      rec({ id: 'c', path: 'c.ts', phase: 'conflict' }),
      rec({ id: 'd', path: 'd.ts', phase: 'applied' }),
    ]);
    assert.deepEqual(plan.eligible.map((r) => r.path), ['a.ts', 'z.ts']);
    assert.deepEqual(plan.skipped.map((s) => s.record.id), ['c', 'd']);
    assert.ok(plan.skipped.every((s) => s.reason !== ''));
  });

  it('exactness is monotone: any failed/skipped outcome or supplied false flips it', () => {
    const ok = deriveAppliedPatchDelta([
      { id: '1', path: 'a', status: 'applied', message: '' },
    ]);
    assert.equal(ok.exact, true);
    const partial = deriveAppliedPatchDelta([
      { id: '1', path: 'a', status: 'applied', message: '' },
      { id: '2', path: 'b', status: 'failed', message: 'disk full' },
    ]);
    assert.equal(partial.exact, false);
    assert.equal(isBundleInexact(partial, undefined), true);
    assert.equal(isRecordInexact(rec({ id: '2' }), undefined, partial.changes), true);
    assert.equal(isRecordInexact(rec({ id: '1' }), undefined, partial.changes), false);
    assert.equal(deriveAppliedPatchDelta([], false).exact, false);
    assert.equal(isBundleInexact(null, { e1: false }), true);
  });
});

describe('empty states + hunk comments (R-12/R-17)', () => {
  it('distinguishes truly-empty from filtered-empty', () => {
    assert.equal(emptyKindFor(0, 0, ''), 'truly-empty');
    assert.equal(emptyKindFor(3, 0, 'zzz'), 'filtered-empty');
    assert.equal(emptyKindFor(3, 1, 'a'), 'some');
    assert.equal(emptyKindFor(3, 0, ''), 'truly-empty');
  });

  it('builds a follow-up message scoping path, hunk, and line', () => {
    assert.equal(
      hunkCommentMessage('src/a.ts', 0, 12, 'why this rename?'),
      'Feedback on src/a.ts (hunk 1, line 12): why this rename?',
    );
    assert.equal(
      hunkCommentMessage('src/a.ts', 2, null, 'check this block'),
      'Feedback on src/a.ts (hunk 3): check this block',
    );
  });
});
