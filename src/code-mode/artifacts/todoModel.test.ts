// Todo fixtures (A-06/A-18): inline/dock formats, non-truncating
// parallel count, zero-omitted dock segments, last-snapshot-wins,
// finished-kept-then-retired lifecycle, nothing without a snapshot.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  dockTodoHeader, inlineTodoSummary, latestTodoSnapshot, normalizeTodoStatus,
  resolveVisibleTodo, todoCounts, type TodoSnapshot,
} from './todoModel.ts';

const assertNotMatch = (value: string, pattern: RegExp) => assert.ok(!pattern.test(value));

const snap = (items: TodoSnapshot['items'], finished?: boolean): TodoSnapshot => ({
  items, ...(finished === true ? { finished: true } : {}),
});

describe('formats (A-06/A-18)', () => {
  it('renders {done}/{total} complete · {first active} +{extra} with a parallel active', () => {
    const s = snap([
      { text: 'Alpha', status: 'done' },
      { text: 'Beta', status: 'done' },
      { text: 'Gamma', status: 'active' },
      { text: 'Delta', status: 'active' },
      { text: 'Epsilon', status: 'pending' },
      { text: 'Zeta', status: 'pending' },
    ]);
    assert.equal(inlineTodoSummary(s), '2/6 complete · Gamma +1');
    const c = todoCounts(s);
    assert.equal(c.done, 2);
    assert.equal(c.total, 6);
    assert.equal(c.active, 2);
    assert.equal(c.pending, 2);
    assert.equal(c.extraActive, 1);
  });

  it('omits +0 when only one item is active, and the active tail when none is', () => {
    assert.equal(inlineTodoSummary(snap([
      { text: 'A', status: 'done' }, { text: 'B', status: 'active' },
    ])), '1/2 complete · B');
    assert.equal(inlineTodoSummary(snap([
      { text: 'A', status: 'done' }, { text: 'B', status: 'pending' },
    ])), '1/2 complete');
  });

  it('dock header prints every segment even at zero', () => {
    const s = snap([{ text: 'A', status: 'done' }, { text: 'B', status: 'pending' }]);
    assert.equal(dockTodoHeader(s), '1 completed · 0 in progress · 1 pending');
    const all = snap([{ text: 'A', status: 'done' }]);
    assert.equal(dockTodoHeader(all), '1 completed · 0 in progress · 0 pending');
  });

  it('contains no percentage anywhere (whole-list replacement caveat)', () => {
    const s = snap([{ text: 'A', status: 'done' }, { text: 'B', status: 'active' }]);
    assertNotMatch(inlineTodoSummary(s) ?? '', /%/);
    assertNotMatch(dockTodoHeader(s) ?? '', /%/);
  });

  it('renders nothing without a snapshot or with an empty one', () => {
    assert.equal(inlineTodoSummary(null), null);
    assert.equal(inlineTodoSummary(undefined), null);
    assert.equal(inlineTodoSummary(snap([])), null);
    assert.equal(dockTodoHeader(snap([])), null);
    assert.equal(resolveVisibleTodo([]), null);
    assert.equal(resolveVisibleTodo([null, undefined]), null);
  });
});

describe('status presentation (glyph + text)', () => {
  it('maps known statuses to glyph and a text label', () => {
    assert.deepEqual(normalizeTodoStatus('done'), { status: 'done', label: 'done', glyph: '✓' });
    assert.equal(normalizeTodoStatus('in_progress').glyph, '▸');
    assert.equal(normalizeTodoStatus('in_progress').label, 'active');
    assert.equal(normalizeTodoStatus('pending').glyph, '○');
  });

  it('preserves an unknown status word as its label', () => {
    const u = normalizeTodoStatus('blocked-on-user');
    assert.equal(u.label, 'blocked-on-user');
    assert.equal(u.status, 'pending');
  });
});

describe('snapshot selection + lifecycle (A-06)', () => {
  it('last snapshot walking turns wins', () => {
    const first = snap([{ text: 'Old', status: 'active' }]);
    const second = snap([{ text: 'New', status: 'done' }]);
    assert.equal(latestTodoSnapshot([first, null, second]), second);
    assert.equal(latestTodoSnapshot([null, undefined]), null);
  });

  it('finished list stays visible at turn end and retires at the next user turn', () => {
    const finished = snap([{ text: 'A', status: 'done' }], true);
    assert.equal(resolveVisibleTodo([finished]), finished);
    assert.equal(resolveVisibleTodo([finished], { nextUserTurnStarted: false }), finished);
    assert.equal(resolveVisibleTodo([finished], { nextUserTurnStarted: true }), null);
  });

  it('a fresh unfinished snapshot is not retired by the next turn', () => {
    const live = snap([{ text: 'A', status: 'active' }]);
    assert.equal(resolveVisibleTodo([live], { nextUserTurnStarted: true }), live);
  });
});
