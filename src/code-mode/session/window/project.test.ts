// Projection fixtures (D3 phase 5, S2-5, C6-3, A-04): in-budget
// byte-identity, group atomicity (a batch never splits), anchor
// clipping (2000 B / 7%), archive as assistant (never user),
// compaction entity emission, and source records intact afterwards
// (compaction = projection, never deletion). Queued follow-ups live
// on the task record and are never consumed by projection.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SessionTurn, TaskCheckpoint, TaskRecord } from '../record/schema.ts';
import { LATEST_STEP_TOO_LARGE } from './limits.ts';
import { turnWireBytes } from './measure.ts';
import { projectWindow } from './project.ts';

function batchFixture(): SessionTurn[] {
  return [
    { role: 'user', content: 'first question' },
    {
      role: 'assistant',
      content: '',
      calls: [
        { id: 'c1', name: 'read_file', arguments: '{"path":"a"}' },
        { id: 'c2', name: 'read_file', arguments: '{"path":"b"}' },
      ],
    },
    { role: 'tool', toolId: 'c1', content: 'result-one' },
    { role: 'tool', toolId: 'c2', content: 'result-two' },
    { role: 'assistant', content: 'the final answer' },
  ];
}

describe('projectWindow', () => {
  it('in-budget history is sent byte-identical (no archive)', () => {
    const turns = batchFixture();
    const result = projectWindow(turns, { wireBudgetBytes: 148_000 });
    assert.deepEqual(result.turns, turns);
    assert.equal(result.archivedThrough, 0);
    assert.equal(result.compaction, null);
    assert.equal(result.anchorTurnIndex, 0);
  });

  it('group atomicity: a batch is wholly in or wholly out, never split', () => {
    const turns = batchFixture();
    // Budget fits anchor (turn 0) + final assistant only.
    const budget =
      turnWireBytes(turns[0]) + turnWireBytes(turns[4]) + 10;
    const result = projectWindow(turns, { wireBudgetBytes: budget });
    const contents = result.turns.map((t) => t.content);
    assert.equal(contents.includes('result-one'), false);
    assert.equal(contents.includes('result-two'), false);
    assert.equal(contents.includes('the final answer'), true);
    assert.equal(
      result.turns.some((t) => t.calls?.some((c) => c.id === 'c1')),
      false,
    );
  });

  it('latest group stays whole even when it busts the budget', () => {
    const turns: SessionTurn[] = [
      {
        role: 'assistant',
        content: '',
        calls: [{ id: 'c1', name: 'read_file', arguments: '{"path":"a"}' }],
      },
      { role: 'tool', toolId: 'c1', content: 'z'.repeat(5_000) },
    ];
    const result = projectWindow(turns, { wireBudgetBytes: 100 });
    assert.equal(result.turns.length, 2);
    assert.equal(result.turns[1].content.length, 5_000);
    assert.ok(result.issues.includes(LATEST_STEP_TOO_LARGE));
  });

  it('anchor is the clipped first user turn (min(2000, 7% of wire))', () => {
    const turns: SessionTurn[] = [
      { role: 'user', content: 'u'.repeat(5_000) },
      { role: 'assistant', content: 'tail answer' },
    ];
    const checkpoint: TaskCheckpoint = {
      through: 1, complete: true, text: 'ARCHIVE-CONTEXT',
    };
    const result = projectWindow(turns, {
      checkpoint,
      wireBudgetBytes: 3_000,
    });
    assert.equal(result.turns[0].role, 'user');
    assert.ok(
      new TextEncoder().encode(result.turns[0].content).length <= 210,
    );
    assert.equal(result.anchored, true);
  });

  it('archive is an assistant turn (never user) + compaction entity emitted', () => {
    const turns = batchFixture();
    const checkpoint: TaskCheckpoint = {
      through: 1, complete: true, text: 'det facts', generation: 7,
    };
    const result = projectWindow(turns, {
      checkpoint,
      wireBudgetBytes: 148_000,
    });
    const archive = result.turns.find((t) => t.content === 'det facts');
    assert.equal(archive?.role, 'assistant');
    assert.deepEqual(result.compaction, {
      through: 1,
      text: 'det facts',
      kind: 'checkpoint',
      generation: 7,
    });
    assert.equal(result.archiveKind, 'checkpoint');
  });

  it('synthesis replaces checkpoint text in projection (precedence)', () => {
    const turns = batchFixture();
    const checkpoint: TaskCheckpoint = {
      through: 1, complete: true, text: 'det facts',
      synthesis: { through: 1, text: 'syn facts' },
    };
    const result = projectWindow(turns, {
      checkpoint,
      wireBudgetBytes: 148_000,
    });
    assert.equal(result.archiveKind, 'synthesis');
    assert.equal(result.compaction?.text, 'syn facts');
    assert.equal(
      result.turns.some((t) => t.content === 'det facts'),
      false,
    );
  });

  it('projection never deletes: source turns and queuedPrompt intact', () => {
    const turns = batchFixture();
    const before = JSON.stringify(turns);
    const task: TaskRecord = {
      id: 't',
      turns,
      queuedPrompt: { text: 'queued follow-up', deliveryPhase: 'currentTurn' },
      checkpoint: { through: 1, complete: true, text: 'arch' },
    };
    const result = projectWindow(task.turns, {
      checkpoint: task.checkpoint,
      wireBudgetBytes: 400,
    });
    assert.equal(JSON.stringify(turns), before);
    assert.equal(task.queuedPrompt?.text, 'queued follow-up');
    assert.equal(result.turns.length < turns.length + 1, true);
  });
});
