// Multi-item queue drain fixtures (S2-15): three currentTurn items
// drain in order across rounds at step boundaries; terminal answers
// flip undelivered currentTurn items to nextTurn (parked, not lost);
// parked nextTurn items never drain into the current run.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CodingModel } from '../../../bridge/shapes/catalog.ts';
import { deriveEffectiveBudgets } from '../../window/limits.ts';
import {
  enqueueQueuedPrompt, withQueuedPrompts, type TaskRecord,
} from '../../record/schema.ts';
import type { AccountReply } from './accountTurn.ts';
import { runRounds, type RoundDeps } from './rounds.ts';
import type { ToolCallOutcome } from '../tools/toolCalls.ts';

const model: CodingModel = { id: 'm1', tools: true, codingInputTokens: 100_000 };
const budgets = deriveEffectiveBudgets({ codingInputTokens: 100_000 }, { sourceBytes: 0, directoryBytes: 0 });
let seq = 0;
function reply(over: Partial<AccountReply> = {}): AccountReply {
  seq += 1;
  return {
    text: 'ok', calls: [], complete: true, logicalId: `L${seq}`, attemptId: `A${seq}`,
    diagnostics: { malformedLines: 0, bytes: 10, frames: 1, droppedDeltas: 0, droppedDeltaBytes: 0 },
    ...over,
  };
}
function harness(replies: AccountReply[]): RoundDeps {
  const queue = [...replies];
  const controller = new AbortController();
  return {
    signal: controller.signal, mode: 'build', model, budgets,
    transport: async () => queue.shift() ?? reply(),
    executeToolCall: async (call): Promise<ToolCallOutcome> => ({
      content: `ran ${call.name}`, failed: false, skipped: false,
      trace: { state: 'completed' }, instructionTouch: false,
    }),
    persist: async () => undefined,
    now: () => 1000,
    newId: () => `id-${++seq}`,
  };
}
function toolReply(id: string): AccountReply {
  return reply({ text: '', calls: [{ id, name: 'list_files', arguments: '{}' }] });
}

describe('multi-item drain (S2-15 fixture)', () => {
  it('three queued items drain in order across two-plus rounds', async () => {
    let task: TaskRecord = { id: 't1', turns: [{ role: 'user', content: 'start', id: 'u1' }] };
    for (const [id, text] of [['q1', 'first follow-up'], ['q2', 'second follow-up'], ['q3', 'third follow-up']] as const) {
      task = enqueueQueuedPrompt(task, text, { id, deliveryPhase: 'currentTurn' });
    }
    const deps = harness([toolReply('c1'), toolReply('c2'), reply({ text: 'all done' })]);
    const seenByTransport: string[][] = [];
    const inner = deps.transport;
    deps.transport = async (input) => {
      seenByTransport.push(input.spec.turns.map((t) => t.content));
      return inner(input);
    };
    const r = await runRounds(task, deps);
    assert.equal(r.stopReason, 'done');
    assert.equal(r.rounds, 3);
    const drainedOrder = r.task.turns
      .filter((t) => t.role === 'user' && t.content.includes('follow-up'))
      .map((t) => t.content);
    assert.deepEqual(drainedOrder, ['first follow-up', 'second follow-up', 'third follow-up']);
    // Each item reaches the model at its own boundary, never all at once.
    assert.ok(seenByTransport[0].some((c) => c.includes('first follow-up')) && !seenByTransport[0].some((c) => c.includes('second follow-up')));
    assert.ok(seenByTransport[1].some((c) => c.includes('second follow-up')) && !seenByTransport[1].some((c) => c.includes('third follow-up')));
    assert.ok(seenByTransport[2].some((c) => c.includes('third follow-up')));
    assert.equal(r.task.queuedPrompts, undefined);
    assert.equal(r.task.queuedPrompt, undefined);
  });

  it('terminal answer flips undelivered currentTurn items to parked nextTurn', async () => {
    let task: TaskRecord = { id: 't1', turns: [{ role: 'user', content: 'start', id: 'u1' }] };
    task = enqueueQueuedPrompt(task, 'drained at boundary', { id: 'q1', deliveryPhase: 'currentTurn' });
    task = enqueueQueuedPrompt(task, 'not this turn', { id: 'q2', deliveryPhase: 'currentTurn' });
    task = enqueueQueuedPrompt(task, 'already parked', { id: 'q3', deliveryPhase: 'nextTurn' });
    const r = await runRounds(task, harness([reply({ text: 'final' })]));
    assert.equal(r.stopReason, 'done');
    assert.equal(r.rounds, 1);
    assert.ok(r.task.turns.some((t) => t.content === 'drained at boundary'));
    assert.ok(!r.task.turns.some((t) => t.content === 'not this turn'));
    assert.deepEqual(r.task.queuedPrompts?.map((i) => [i.id, i.deliveryPhase]), [
      ['q2', 'nextTurn'], ['q3', 'nextTurn'],
    ]);
    assert.deepEqual(r.task.queuedPrompt, { text: 'not this turn', deliveryPhase: 'nextTurn' });
  });

  it('parked nextTurn-only queue never drains into the current run', async () => {
    const task: TaskRecord = withQueuedPrompts(
      { id: 't1', turns: [{ role: 'user', content: 'start', id: 'u1' }] },
      [{ id: 'p1', text: 'when you continue', deliveryPhase: 'nextTurn' }],
    );
    const r = await runRounds(task, harness([reply({ text: 'final' })]));
    assert.equal(r.stopReason, 'done');
    assert.equal(r.rounds, 1);
    assert.ok(!r.task.turns.some((t) => t.content === 'when you continue'));
    assert.deepEqual(r.task.queuedPrompts, [{ id: 'p1', text: 'when you continue', deliveryPhase: 'nextTurn' }]);
  });

  it('legacy single queuedPrompt literal still drains (compat)', async () => {
    const task: TaskRecord = {
      id: 't1', turns: [{ role: 'user', content: 'start', id: 'u1' }],
      queuedPrompt: { text: 'legacy steer', deliveryPhase: 'currentTurn' },
    };
    const r = await runRounds(task, harness([reply({ text: 'final' })]));
    assert.equal(r.stopReason, 'done');
    assert.ok(r.task.turns.some((t) => t.role === 'user' && t.content === 'legacy steer'));
    assert.equal(r.task.queuedPrompt, undefined);
    assert.equal(r.task.queuedPrompts, undefined);
  });
});
