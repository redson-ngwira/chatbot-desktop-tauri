// Summary derivation fixtures (ST-10, ST-14): derivedStatus/elapsedMs
// are pure derivations of persisted turn facts (never stored
// booleans), pendingCount defaults/clamps, project taskCount derives
// from tasks, and optional fields are omitted when unknown. Inputs
// are structural only — no session import (F-12). Ambient node:test
// types come from bridge/node-test.d.ts.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  summarizeProject,
  summarizeTask,
  summarizeTasks,
  type TaskSummaryInput,
} from './summaries.ts';

describe('summarizeTask (ST-10)', () => {
  it('no turn facts -> honestly unknown, no elapsed, pending defaults 0', () => {
    const summary = summarizeTask({ id: 't1', title: 'Hello' });
    assert.deepEqual(summary, {
      id: 't1',
      title: 'Hello',
      derivedStatus: 'unknown',
      pendingCount: 0,
    });
  });

  it('last turn unfinished -> running; clean finish -> done', () => {
    const running = summarizeTask({
      id: 't',
      title: 'x',
      turns: [{ startedAtMs: 100, finishedAtMs: 200 }, { startedAtMs: 300 }],
    });
    assert.equal(running.derivedStatus, 'running');
    assert.equal(running.elapsedMs, 100);
    const done = summarizeTask({
      id: 't',
      title: 'x',
      turns: [{ startedAtMs: 0, finishedAtMs: 50 }],
    });
    assert.equal(done.derivedStatus, 'done');
    assert.equal(done.elapsedMs, 50);
  });

  it('failed/interrupted last turn -> failed; elapsed sums complete intervals', () => {
    const failed = summarizeTask({
      id: 't',
      title: 'x',
      turns: [
        { startedAtMs: 0, finishedAtMs: 100 },
        { startedAtMs: 200, finishedAtMs: 350, failed: true },
      ],
    });
    assert.equal(failed.derivedStatus, 'failed');
    assert.equal(failed.elapsedMs, 250);
    const interrupted = summarizeTask({
      id: 't',
      title: 'x',
      turns: [{ startedAtMs: 0, finishedAtMs: 10, traceState: 'interrupted' }],
    });
    assert.equal(interrupted.derivedStatus, 'failed');
  });

  it('passes through project/updatedAt, clamps pendingCount, omits unknowns', () => {
    const input: TaskSummaryInput = {
      id: 't',
      title: 'x',
      projectId: 'p1',
      pendingCount: 3.9,
      updatedAt: 1234,
      turns: [{ startedAtMs: 0, finishedAtMs: 5 }],
    };
    assert.deepEqual(summarizeTask(input), {
      id: 't',
      title: 'x',
      projectId: 'p1',
      derivedStatus: 'done',
      elapsedMs: 5,
      pendingCount: 3,
      updatedAt: 1234,
    });
    assert.equal(summarizeTask({ ...input, pendingCount: -2 }).pendingCount, 0);
    assert.equal(summarizeTask({ ...input, pendingCount: Number.NaN }).pendingCount, 0);
  });

  it('summary carries exactly the ST-10 fields', () => {
    const summary = summarizeTask({
      id: 't',
      title: 'x',
      projectId: 'p',
      pendingCount: 1,
      updatedAt: 7,
      turns: [{ startedAtMs: 0, finishedAtMs: 3 }],
    });
    assert.deepEqual(Object.keys(summary).sort(), [
      'derivedStatus',
      'elapsedMs',
      'id',
      'pendingCount',
      'projectId',
      'title',
      'updatedAt',
    ]);
  });
});

describe('summarizeProject + batch helpers (ST-10)', () => {
  it('taskCount derives from tasks when given, else the counted passthrough', () => {
    const project = summarizeProject({
      id: 'p1',
      root: '/work/app',
      label: 'App',
      tasks: [
        { id: 't1', title: 'a' },
        { id: 't2', title: 'b' },
      ],
    });
    assert.deepEqual(project, { id: 'p1', root: '/work/app', label: 'App', taskCount: 2 });
    assert.deepEqual(summarizeProject({ id: 'p2', root: '/x', taskCount: 5 }), {
      id: 'p2',
      root: '/x',
      taskCount: 5,
    });
    assert.deepEqual(summarizeProject({ id: 'p3', root: '/y' }), {
      id: 'p3',
      root: '/y',
      taskCount: 0,
    });
  });

  it('batch helpers map inputs in order', () => {
    const tasks = summarizeTasks([
      { id: 't1', title: 'a' },
      { id: 't2', title: 'b', turns: [{ startedAtMs: 1 }] },
    ]);
    assert.deepEqual(
      tasks.map((task) => task.derivedStatus),
      ['unknown', 'running'],
    );
  });
});
