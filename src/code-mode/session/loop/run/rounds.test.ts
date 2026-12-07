// Round-loop fixtures (D5/G-51/G-53/G-72, A-09): scripted transports,
// tool call appears next round only, steer at boundary, late completion
// after terminal, abort at enumerated awaits, overflow new-logical
// retry, plan marker, job notices. No live model/network.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CodingModel } from '../../../bridge/shapes/catalog.ts';
import { deriveEffectiveBudgets } from '../../window/limits.ts';
import type { TaskRecord } from '../../record/schema.ts';
import {
  AccountTurnError, type AccountReply,
} from './accountTurn.ts';
import { runRounds, type JobNotice, type RoundDeps } from './rounds.ts';
import { MAX_ROUNDS_CONTINUE, PLAN_MARKER } from '../policy/guidance.ts';
import type { ToolCallOutcome } from '../tools/toolCalls.ts';
const model: CodingModel = { id: 'm1', tools: true, codingInputTokens: 100_000 };
const budgets = deriveEffectiveBudgets({ codingInputTokens: 100_000 }, { sourceBytes: 0, directoryBytes: 0 });
let seq = 0;
function reply(over: Partial<AccountReply> = {}): AccountReply {
  seq += 1;
  return { text: 'ok', calls: [], complete: true, logicalId: `L${seq}`, attemptId: `A${seq}`, diagnostics: { malformedLines: 0, bytes: 10, frames: 1, droppedDeltas: 0, droppedDeltaBytes: 0 }, ...over };
}
function baseTask(turns: TaskRecord['turns'] = [{ role: 'user', content: 'hello', id: 'u1' }]): TaskRecord {
  return { id: 't1', turns };
}
interface Harness {
  deps: RoundDeps;
  persisted: string[];
  executedCalls: string[];
  transports: number;
  controller: AbortController;
}
function harness(over: Partial<RoundDeps> & { replies?: AccountReply[] } = {}): Harness {
  const controller = new AbortController();
  const persisted: string[] = [];
  const executedCalls: string[] = [];
  const replies = [...(over.replies ?? [reply()])];
  let transports = 0;
  const deps: RoundDeps = {
    signal: controller.signal, mode: 'build', model, budgets,
    transport: async () => {
      transports += 1;
      const next = replies.shift() ?? reply();
      if (next instanceof Error) throw next;
      return next;
    },
    executeToolCall: async (call): Promise<ToolCallOutcome> => {
      executedCalls.push(call.id);
      return { content: `ran ${call.name}`, failed: false, skipped: false, trace: { state: 'completed' }, instructionTouch: false };
    },
    persist: async (_t, tier) => { persisted.push(tier); },
    now: () => 1000,
    newId: () => `id-${++seq}`,
    ...over,
  };
  return { deps, persisted, executedCalls, get transports() { return transports; }, controller };
}
describe('loop basics (A-09)', () => {
  it('plain reply: done in one round, exactly one transport', async () => {
    const h = harness({ replies: [reply({ text: 'answer' })] });
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(r.stopReason, 'done');
    assert.equal(r.rounds, 1);
    assert.equal(r.task.turns[r.task.turns.length - 1].content, 'answer');
  });
  it('tool call executes and its result appears only in the NEXT round', async () => {
    const seenSpecs: string[][] = [];
    const h = harness({
      replies: [
        reply({ text: '', calls: [{ id: 'c1', name: 'read_file', arguments: '{"path":"a.txt"}' }] }),
        reply({ text: 'after tool' }),
      ],
    });
    const inner = h.deps.transport;
    h.deps.transport = async (input) => {
      seenSpecs.push(input.spec.turns.map((t) => `${t.role}:${t.content.slice(0, 24)}`));
      return inner(input);
    };
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(r.stopReason, 'done');
    assert.deepEqual(h.executedCalls, ['c1']);
    // round 1 spec has no tool turn; round 2 spec includes the tool result
    assert.ok(!seenSpecs[0].some((s) => s.startsWith('tool:')));
    assert.ok(seenSpecs[1].some((s) => s.startsWith('tool:ran read_file')));
  });
  it('max rounds: 24 then Continue literal', async () => {
    const callReply = () => reply({ text: '', calls: [{ id: `c${seq}`, name: 'list_files', arguments: '{}' }] });
    const h = harness({ replies: Array.from({ length: 30 }, callReply) });
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(r.stopReason, 'max-rounds');
    assert.equal(r.rounds, 24);
    assert.ok(r.task.turns.some((t) => t.content === MAX_ROUNDS_CONTINUE));
    assert.ok(MAX_ROUNDS_CONTINUE.includes('(24 rounds)'));
  });
  it('transport error: failed assistant turn, stopReason error, no retry', async () => {
    const boom = new AccountTurnError('provider down', { code: 'transport', logicalId: 'L', attemptId: 'A', seenChunk: true });
    let calls = 0;
    const h = harness();
    h.deps.transport = async () => { calls += 1; throw boom; };
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(r.stopReason, 'error');
    assert.equal(calls, 1);
    const last = r.task.turns[r.task.turns.length - 1];
    assert.equal(last.failed, true);
    assert.equal(last.content, 'provider down');
  });
});
describe('steering + delivery phase (G-51)', () => {
  it('queued steer drains at step boundary before next sampling', async () => {
    const h = harness({
      replies: [
        reply({ text: '', calls: [{ id: 'c1', name: 'list_files', arguments: '{}' }] }),
        reply({ text: 'second answer' }),
      ],
    });
    // steer lands via persist hook while the tool result settles (once)
    let steered = false;
    h.deps.persist = async (task, tier) => {
      persistedPush(tier);
      if (!steered && task.queuedPrompt === undefined && task.turns.some((t) => t.role === 'tool')) {
        steered = true;
        task.queuedPrompt = { text: 'also check tests', deliveryPhase: 'currentTurn' };
      }
    };
    const persistedPush = (t: string) => h.persisted.push(t);
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(r.stopReason, 'done');
    assert.ok(r.task.turns.some((t) => t.role === 'user' && t.content === 'also check tests'));
    assert.equal(r.task.queuedPrompt, undefined);
  });
  it('late completion after terminal answer flips to nextTurn, not drained', async () => {
    const h = harness();
    h.deps.transport = async () => reply({ text: 'final' });
    h.deps.persist = async (task, tier) => {
      h.persisted.push(tier);
      const last = task.turns[task.turns.length - 1];
      if (last?.role === 'assistant' && task.queuedPrompt === undefined) {
        task.queuedPrompt = { text: 'background done', deliveryPhase: 'currentTurn' };
      }
    };
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(r.stopReason, 'done');
    assert.equal(r.rounds, 1); // not drained into another round
    assert.equal(r.task.queuedPrompt?.deliveryPhase, 'nextTurn');
    assert.ok(!r.task.turns.some((t) => t.content === 'background done'));
  });
});
describe('abort checkpoints (G-53)', () => {
  it('abort during synthesis call: no sampling that round', async () => {
    const controller = new AbortController();
    const turns: TaskRecord['turns'] = [
      { role: 'user', content: 'start', id: 'u0' },
      ...Array.from({ length: 24 }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, content: 'x'.repeat(600), id: `t-${i}` })),
    ];
    let transports = 0;
    const small = deriveEffectiveBudgets({ codingInputTokens: 5000 }, { sourceBytes: 0, directoryBytes: 0 });
    const deps: RoundDeps = {
      signal: controller.signal, mode: 'build', model, budgets: small,
      transport: async () => { transports += 1; return reply(); },
      executeToolCall: async () => ({ content: '', failed: false, skipped: false, trace: {}, instructionTouch: false }),
      persist: async () => undefined,
      synthesize: async () => { controller.abort(); return { text: 'facts', toolCallCount: 0 }; },
      now: () => 1, newId: () => `n-${++seq}`,
    };
    const r = await runRounds(baseTask(turns), deps);
    assert.equal(r.stopReason, 'stopped');
    assert.equal(transports, 0);
  });
  it('abort during tool execute: outcome still settled into a turn before release', async () => {
    const controller = new AbortController();
    const h = harness({
      replies: [reply({ text: '', calls: [{ id: 'c1', name: 'list_files', arguments: '{}' }] }), reply()],
    });
    h.deps.signal = controller.signal;
    h.deps.executeToolCall = async () => {
      controller.abort();
      return { content: 'ran anyway', failed: false, skipped: false, trace: { state: 'completed' }, instructionTouch: false };
    };
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(r.stopReason, 'stopped');
    assert.ok(r.task.turns.some((t) => t.role === 'tool' && t.content === 'ran anyway'));
  });
  it('abort before first round: stopped, no transport', async () => {
    const h = harness();
    h.controller.abort();
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(r.stopReason, 'stopped');
    assert.equal(h.transports, 0);
  });
});
describe('overflow retry (STR-3/G-72)', () => {
  function overflowError(): AccountTurnError {
    return new AccountTurnError('too large', { code: 'overflow', logicalId: 'L', attemptId: 'A', overflow: true, status: 400 });
  }
  it('overflow with advancing generation: exactly one retry as new logical request', async () => {
    const turns: TaskRecord['turns'] = [
      { role: 'user', content: 'start', id: 'u0' },
      ...Array.from({ length: 6 }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, content: 'y'.repeat(800), id: `t-${i}` })),
    ];
    const logicalIds: string[] = [];
    let calls = 0;
    const h = harness();
    h.deps.transport = async ({ spec }) => {
      calls += 1;
      logicalIds.push(spec.model.id);
      if (calls === 1) throw overflowError();
      return reply({ text: 'recovered' });
    };
    const r = await runRounds(baseTask(turns), h.deps);
    assert.equal(calls, 2);
    assert.equal(r.overflowRetried, true);
    assert.equal(r.stopReason, 'done');
    assert.ok(r.task.checkpoint !== undefined); // generation advanced via checkpoint
  });
  it('overflow without generation advance (single group): no retry', async () => {
    let calls = 0;
    const h = harness();
    h.deps.transport = async () => { calls += 1; throw overflowError(); };
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(calls, 1);
    assert.equal(r.stopReason, 'error');
    assert.equal(r.overflowRetried, false);
  });
  it('non-overflow error never retried even with many groups', async () => {
    const turns: TaskRecord['turns'] = [
      { role: 'user', content: 's', id: 'u' },
      ...Array.from({ length: 6 }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, content: 'z'.repeat(800), id: `t-${i}` })),
    ];
    let calls = 0;
    const h = harness();
    h.deps.transport = async () => { calls += 1; throw new AccountTurnError('boom', { code: 'transport', logicalId: 'L', attemptId: 'A' }); };
    const r = await runRounds(baseTask(turns), h.deps);
    assert.equal(calls, 1);
    assert.equal(r.stopReason, 'error');
  });
});
describe('plan marker + jobs (A-09, S2-9..S2-11)', () => {
  it('plan mode: trailing marker strips and stores plan', async () => {
    const h = harness({ replies: [reply({ text: `Step 1...\nStep 2...\n${PLAN_MARKER}` })] });
    h.deps.mode = 'plan';
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(r.stopReason, 'done');
    assert.equal(r.task.plan?.text, 'Step 1...\nStep 2...');
    const last = r.task.turns[r.task.turns.length - 1];
    assert.ok(!last.content.includes(PLAN_MARKER));
  });
  it('build mode: marker inert ordinary text, no plan stored', async () => {
    const h = harness({ replies: [reply({ text: `Done\n${PLAN_MARKER}` })] });
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(r.task.plan, undefined);
    assert.ok(r.task.turns[r.task.turns.length - 1].content.includes(PLAN_MARKER));
  });
  it('job notices drain at round top before sampling (after steer)', async () => {
    const notices: JobNotice[] = [{ jobId: 'job-1', text: '[job job-1 finished] tests passed' }];
    const seenByTransport: string[] = [];
    const h = harness({ replies: [reply({ text: 'noted' })] });
    h.deps.jobSource = {
      drain: () => notices.splice(0),
      stillRunning: () => false,
      waitCycle: async () => undefined,
    };
    const inner = h.deps.transport;
    h.deps.transport = async (input) => {
      seenByTransport.push(...input.spec.turns.map((t) => t.content));
      return inner(input);
    };
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(r.stopReason, 'done');
    assert.ok(seenByTransport.some((c) => c.includes('job-1')));
    assert.ok(r.task.turns.some((t) => t.trace?.jobId === 'job-1'));
  });
  it('jobs still running at close: one bounded wait, timeout returns done (never kills)', async () => {
    let waits = 0;
    const h = harness({ replies: [reply({ text: 'done-ish' })] });
    h.deps.jobSource = {
      drain: () => [],
      stillRunning: () => true,
      waitCycle: async () => { waits += 1; },
    };
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(r.stopReason, 'done');
    assert.equal(waits, 1);
  });
  it('consecutive job wakes capped at 3 without genuine user input', async () => {
    let counter = 0;
    let transports = 0;
    const h = harness();
    h.deps.transport = async () => { transports += 1; return reply({ text: '', calls: [{ id: `jc-${counter}`, name: 'list_files', arguments: '{}' }] }); };
    h.deps.jobSource = {
      drain: () => [{ jobId: `job-${counter++}`, text: `notice ${counter}` }],
      stillRunning: () => false,
      waitCycle: async () => undefined,
    };
    h.deps.executeToolCall = async () => ({ content: 'ran', failed: false, skipped: false, trace: {}, instructionTouch: false });
    const r = await runRounds(baseTask(), h.deps);
    assert.equal(r.stopReason, 'job-wake-budget');
    assert.ok(transports <= 4);
  });
});
