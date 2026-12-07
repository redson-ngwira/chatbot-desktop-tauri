// C-21 history scope model: This task default, All tasks pooled
// (S2-16 entries), labels by owning task, inline recall stays
// per-task in both scopes.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  historyForScope, nextHistoryScope, pooledEntriesFromSeam,
  pooledLabelsForMatches, recallHistoryForScope, type PooledPromptEntry,
} from './historyScope.ts';

const pooled: PooledPromptEntry[] = [
  { text: 'alpha prompt', taskId: 't1', taskTitle: 'Alpha', submittedAt: 100 },
  { text: 'beta prompt', taskId: 't2', taskTitle: 'Beta', submittedAt: 200 },
  { text: 'alpha again', taskId: 't1', taskTitle: 'Alpha', submittedAt: 300 },
];
const thisTask = ['alpha prompt', 'alpha again'];

describe('historyForScope (C-21)', () => {
  it('default scope is this-task only', () => {
    assert.deepEqual(historyForScope({
      scope: 'this-task', thisTask, pooled, currentTaskId: 't1',
    }), ['alpha prompt', 'alpha again']);
  });

  it('all-tasks reads the pooled index chronologically', () => {
    assert.deepEqual(historyForScope({
      scope: 'all-tasks', thisTask, pooled, currentTaskId: 't1',
    }), ['alpha prompt', 'beta prompt', 'alpha again']);
  });

  it('all-tasks with an absent pooled seam is honestly empty', () => {
    assert.deepEqual(historyForScope({
      scope: 'all-tasks', thisTask, pooled: [], currentTaskId: 't1',
    }), []);
  });

  it('inline recall never crosses the task boundary in either scope', () => {
    for (const scope of ['this-task', 'all-tasks'] as const) {
      assert.deepEqual(recallHistoryForScope({ scope, thisTask }), thisTask);
    }
  });

  it('toggle flips visibly between the two named scopes', () => {
    assert.equal(nextHistoryScope('this-task'), 'all-tasks');
    assert.equal(nextHistoryScope('all-tasks'), 'this-task');
  });
});

describe('pooled seam + labels', () => {
  it('landed PromptIndex object {version, entries} reads directly', () => {
    const index = {
      version: 1,
      entries: pooled.map((e, i) => ({ ...e, turnRef: `${e.taskId}#${i}`, turnIndex: i })),
    };
    assert.equal(pooledEntriesFromSeam(index).length, 3);
    assert.equal(pooledEntriesFromSeam(index)[0].turnIndex, 0);
  });

  it('structural seam: array and {entries} read; junk is empty', () => {
    assert.equal(pooledEntriesFromSeam(pooled).length, 3);
    assert.equal(pooledEntriesFromSeam({ entries: pooled }).length, 3);
    assert.deepEqual(pooledEntriesFromSeam(undefined), []);
    assert.deepEqual(pooledEntriesFromSeam({ nope: 1 }), []);
    assert.deepEqual(pooledEntriesFromSeam([{ text: 1, taskId: 'x' }]), []);
  });

  it('all-tasks matches are labelled with their owning task title', () => {
    const labels = pooledLabelsForMatches(pooled, ['alpha again', 'beta prompt', 'alpha prompt']);
    assert.deepEqual(labels, [
      { text: 'alpha again', label: 'Alpha' },
      { text: 'beta prompt', label: 'Beta' },
      { text: 'alpha prompt', label: 'Alpha' },
    ]);
  });
});
