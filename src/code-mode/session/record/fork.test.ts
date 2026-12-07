// Fork lineage + summary-origin + depth floor (S2-8/S2-24/S2-12;
// PLAN F18): exclusive-through prefix copy as history, parent
// byte-identical, ephemeral facts dropped, goal/unknown fields
// preserved, summary seeding provenance-labelled with the source
// untouched, monotone depth floor resume can never lower.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  childDelegationDepth, createFork, createTaskFromSummary,
  delegationDepthFloor, persistedDelegationDepth, withDelegationDepth,
} from './fork.ts';
import type { TaskRecord } from './schema.ts';

function throwsRangeError(fn: () => unknown): boolean {
  try { fn(); return false; } catch (e) { return e instanceof RangeError; }
}

function parent(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: 'parent',
    projectId: 'p1', root: '/work', mode: 'build', modelId: 'm1',
    title: 'Original title', favorite: true, archivedAt: 5,
    goal: { text: 'ship it', updatedAt: 7 },
    turns: [
      { role: 'user', content: 'first ask' },
      { role: 'assistant', content: 'first answer', calls: [{ id: 'c1', name: 'read_file', arguments: '{}' }] },
      { role: 'tool', content: 'tool output', toolId: 'c1' },
      { role: 'assistant', content: 'second answer' },
    ],
    queuedPrompt: { text: 'parked', deliveryPhase: 'nextTurn' },
    pendingApproval: { callId: 'c1', directory: '/work' },
    instructionEnables: { 'AGENTS.md': { enabled: false, digest: 'd1' } },
    futureField: { kept: true },
    ...overrides,
  };
}

describe('fork creation (S2-8)', () => {
  it('copies turns[0..through) as history; parent byte-identical', () => {
    const src = parent();
    const before = JSON.stringify(src);
    const child = createFork(src, { id: 'child', through: 2, nowMs: 100 });
    assert.equal(child.id, 'child');
    assert.equal(child.parentTaskId, 'parent');
    assert.equal(child.forkedThrough, 2);
    assert.deepEqual(child.turns.map((t) => t.content), ['first ask', 'first answer']);
    // Same scope/keys inputs preserved.
    assert.equal(child.projectId, 'p1');
    assert.equal(child.root, '/work');
    assert.equal(child.mode, 'build');
    assert.equal(child.modelId, 'm1');
    // Deep copies: mutating the child never touches the parent.
    child.turns[1].content = 'mutated';
    child.turns[1].calls![0].arguments = 'mutated';
    assert.equal(JSON.stringify(src), before);
  });

  it('drops ephemeral run facts; preserves goal and unknown fields', () => {
    const child = createFork(parent(), { id: 'c', through: 4 });
    assert.equal(child.queuedPrompt, undefined);
    assert.equal(child.pendingApproval, undefined);
    assert.equal(child.title, undefined);
    assert.equal(child.archivedAt, undefined);
    assert.equal(child.favorite, undefined);
    assert.deepEqual(child.goal, { text: 'ship it', updatedAt: 7 });
    assert.deepEqual(child.instructionEnables, { 'AGENTS.md': { enabled: false, digest: 'd1' } });
    assert.deepEqual(child.futureField, { kept: true });
    assert.equal(child.summaryOrigin, undefined);
  });

  it('boundaries: 0 and full length copy; invalid through refused', () => {
    assert.equal(createFork(parent(), { id: 'c', through: 0 }).turns.length, 0);
    assert.equal(createFork(parent(), { id: 'c', through: 4 }).turns.length, 4);
    assert.ok(throwsRangeError(() => createFork(parent(), { id: 'c', through: 5 })));
    assert.ok(throwsRangeError(() => createFork(parent(), { id: 'c', through: -1 })));
    assert.ok(throwsRangeError(() => createFork(parent(), { id: 'c', through: 1.5 })));
    assert.ok(throwsRangeError(() => createFork(parent(), { id: '', through: 1 })));
  });

  it('a fork of a fork points at its direct parent only', () => {
    const first = createFork(parent(), { id: 'f1', through: 2 });
    const second = createFork(first, { id: 'f2', through: 1 });
    assert.equal(second.parentTaskId, 'f1');
    assert.equal(second.forkedThrough, 1);
    assert.equal(first.parentTaskId, 'parent');
  });
});

describe('summary-origin creation (S2-24)', () => {
  it('seeds from the compaction summary, provenance-labelled, source untouched', () => {
    const src = parent();
    const before = JSON.stringify(src);
    const created = createTaskFromSummary(src, {
      id: 'from-summary', nowMs: 50,
      summary: { through: 3, text: 'compacted facts', kind: 'checkpoint' },
    });
    assert.deepEqual(created.summaryOrigin, { sourceTaskId: 'parent', through: 3 });
    assert.equal(created.parentTaskId, undefined);
    assert.equal(created.forkedThrough, undefined);
    assert.equal(created.turns.length, 1);
    assert.equal(created.turns[0].role, 'assistant');
    assert.equal(created.turns[0].content, 'compacted facts');
    assert.equal(created.turns[0].trace?.state, 'checkpoint-archive');
    assert.equal(created.turns[0].trace?.sourceTaskId, 'parent');
    assert.equal(created.root, '/work');
    assert.equal(JSON.stringify(src), before);
  });

  it('refuses out-of-range through and empty summary text', () => {
    assert.ok(throwsRangeError(() => createTaskFromSummary(parent(), {
      id: 'x', summary: { through: 9, text: 't', kind: 'synthesis' },
    })));
    assert.ok(throwsRangeError(() => createTaskFromSummary(parent(), {
      id: 'x', summary: { through: 1, text: '   ', kind: 'synthesis' },
    })));
  });
});

describe('depth monotone floor (S2-12)', () => {
  it('reads persisted depth; absent/invalid reads 0', () => {
    assert.equal(persistedDelegationDepth(parent()), 0);
    assert.equal(persistedDelegationDepth(parent({ delegationDepth: 2 })), 2);
    assert.equal(persistedDelegationDepth(parent({ delegationDepth: 2.9 })), 2);
    assert.equal(persistedDelegationDepth(parent({ delegationDepth: -1 })), 0);
    assert.equal(persistedDelegationDepth(parent({ delegationDepth: 'deep' })), 0);
  });

  it('fork keeps parent depth; child depth is parent + 1', () => {
    const deep = parent({ delegationDepth: 2 });
    assert.equal(childDelegationDepth(deep), 3);
    const forked = createFork(deep, { id: 'c', through: 1 });
    assert.equal(persistedDelegationDepth(forked), 2);
  });

  it('resume floor never lowers the persisted depth', () => {
    const task = parent({ delegationDepth: 3 });
    assert.equal(delegationDepthFloor(task, 0), 3);
    assert.equal(delegationDepthFloor(task, 1), 3);
    assert.equal(delegationDepthFloor(task, 5), 5);
    assert.equal(delegationDepthFloor(task), 3);
    assert.equal(persistedDelegationDepth(withDelegationDepth(task, 0)), 3);
    assert.equal(persistedDelegationDepth(withDelegationDepth(task, 4)), 4);
  });

  it('summary-origin task starts at depth 0 (new root)', () => {
    const created = createTaskFromSummary(parent({ delegationDepth: 2 }), {
      id: 's', summary: { through: 2, text: 'facts', kind: 'checkpoint' },
    });
    assert.equal(persistedDelegationDepth(created), 0);
  });
});
