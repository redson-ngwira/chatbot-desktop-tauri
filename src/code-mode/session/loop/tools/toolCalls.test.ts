// Tool-call fixtures (S2-1/G-52/G-61, RP-G4): waiter lifecycle,
// strict-before-ask durability, recovery re-ask, doom-loop refusal,
// duplicate-id refusal, live-output bounds, media gating (I2-7).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PrepareResult, ToolResult } from '../../../bridge/shapes/run.ts';
import type { ToolCall } from '../../../bridge/shapes/session.ts';
import type { PersistedPendingApproval } from '../../record/schema.ts';
import {
  ARGUMENT_CAP_REFUSAL, boundLiveOutput, createToolCallRunner, DOOM_LOOP_REFUSAL,
  DUPLICATE_ID_REFUSAL, TOOL_SKIPPED, WaiterRegistry, type ToolPorts,
} from './toolCalls.ts';

function call(id: string, name = 'read_file', args: unknown = { path: 'a.txt' }): ToolCall {
  return { id, name, arguments: typeof args === 'string' ? args : JSON.stringify(args) };
}
function prepared(over: Partial<PrepareResult> = {}): PrepareResult {
  return { ticketId: 't-1', callId: 'c1', tool: 'read_file', kind: 'read', requirement: 'automatic', needsApproval: false, grantKey: null, ...over };
}
function result(over: Partial<ToolResult> = {}): ToolResult {
  return { callId: 'c1', tool: 'read_file', ok: true, output: 'file contents', trace: { ticketId: 't-1', kind: 'read', requirement: 'automatic', outcome: 'automatic' }, ...over };
}
interface Harness {
  runner: ReturnType<typeof createToolCallRunner>;
  order: string[];
  persisted: PersistedPendingApproval[];
  executed: { ticketId: string; decision?: string }[];
  prepareCount: () => number;
}
function harness(over: {
  prepare?: (id: string, name: string, args: unknown) => Promise<PrepareResult>;
  execute?: (ticketId: string, decision?: string, reason?: string) => Promise<ToolResult>;
  persistError?: boolean;
} = {}): Harness {
  const order: string[] = [];
  const persisted: PersistedPendingApproval[] = [];
  const executed: { ticketId: string; decision?: string }[] = [];
  let prepares = 0;
  const ports: ToolPorts = {
    prepare: async (id, name, args) => {
      prepares += 1; order.push('prepare');
      return over.prepare ? over.prepare(id, name, args) : prepared({ callId: id, tool: name });
    },
    execute: async (ticketId, decision, declineReason) => {
      order.push('execute');
      executed.push({ ticketId, decision });
      return over.execute ? over.execute(ticketId, decision, declineReason) : result();
    },
  };
  const runner = createToolCallRunner({
    ports, directory: '/work/project',
    persistPending: async (approval) => {
      order.push('persist');
      persisted.push(approval);
      if (over.persistError) throw new Error('storage unavailable');
    },
    clearPersisted: async () => { order.push('clear'); },
  });
  return { runner, order, persisted, executed, prepareCount: () => prepares };
}

/** Poll until a condition holds (crypto.subtle hashing is truly async). */
async function until(cond: () => boolean): Promise<void> {
  for (let i = 0; i < 2000; i += 1) {
    if (cond()) return;
    await new Promise((r) => setTimeout(r, 1));
  }
  assert.ok(cond(), 'condition timed out');
}

describe('WaiterRegistry lifecycle (G-52)', () => {
  it('resolve-once: first decision wins; duplicate ignored', async () => {
    const reg = new WaiterRegistry();
    const pending = reg.register('c1', 'turn-1');
    assert.equal(reg.decide('c1', 'approve-once'), true);
    assert.equal(reg.decide('c1', 'decline-with-reason', 'no'), false);
    const r = await pending;
    assert.equal(r.outcome, 'approve-once');
    assert.equal(reg.has('c1'), false);
  });

  it('drop self-removes with skip; resolved-elsewhere clears', async () => {
    const reg = new WaiterRegistry();
    const p1 = reg.register('c1', 't'); reg.drop('c1');
    assert.equal((await p1).origin, 'dropped');
    const p2 = reg.register('c2', 't'); reg.resolveElsewhere('c2');
    const r2 = await p2;
    assert.equal(r2.outcome, 'resolved-elsewhere');
    assert.equal(reg.size, 0);
  });

  it('stop resolves skip, never approve', async () => {
    const reg = new WaiterRegistry();
    const p = reg.register('c1', 't');
    assert.equal(reg.stopAll(), 1);
    const r = await p;
    assert.equal(r.outcome, 'skip');
    assert.equal(r.origin, 'stop');
  });

  it('abort resolves skip', async () => {
    const reg = new WaiterRegistry();
    const controller = new AbortController();
    const p = reg.register('c1', 't', controller.signal);
    controller.abort();
    const r = await p;
    assert.equal(r.outcome, 'skip');
    assert.equal(r.origin, 'abort');
  });
});

describe('executeToolCall approval flow (G-61)', () => {
  it('automatic: prepare -> execute, no persist, no ask', async () => {
    const h = harness();
    const out = await h.runner.executeToolCall(call('c1'), { originTurnId: 't1' });
    assert.equal(out.content, 'file contents');
    assert.equal(out.failed, false);
    assert.deepEqual(h.order, ['prepare', 'execute', 'clear']);
    assert.equal(h.persisted.length, 0);
  });

  it('needsApproval: strict persist BEFORE ask; approve-once executes with decision once', async () => {
    const h = harness({
      prepare: async (id) => prepared({ callId: id, needsApproval: true, requirement: 'needsApproval' }),
    });
    const running = h.runner.executeToolCall(call('c1'), { originTurnId: 't1' });
    // let prepare + persist land, waiter open
    await until(() => h.runner.waiters.has('c1'));
    assert.deepEqual(h.order, ['prepare', 'persist']);
    assert.deepEqual(h.persisted[0], {
      callId: 'c1', directory: '/work/project', tool: 'read_file', kind: 'read',
      prompt: 'Run read_file?', detail: 'read_file is a read-only tool call.',
    });
    assert.equal(h.runner.decideApproval('c1', 'approve-once'), true);
    const out = await running;
    assert.equal(out.failed, false);
    assert.equal(h.executed[0].decision, 'once');
  });

  it('strict persist failure blocks execute (execute never called)', async () => {
    const h = harness({
      prepare: async (id) => prepared({ callId: id, needsApproval: true, requirement: 'needsApproval' }),
      persistError: true,
    });
    const out = await h.runner.executeToolCall(call('c1'), { originTurnId: 't1' });
    assert.equal(out.failed, true);
    assert.equal(out.content, 'storage unavailable');
    assert.equal(h.executed.length, 0);
  });

  it('decline-with-reason passes decision+reason to execute', async () => {
    const seen: (string | undefined)[] = [];
    const h = harness({
      prepare: async (id) => prepared({ callId: id, needsApproval: true, requirement: 'needsApproval' }),
      execute: async (_t, _d, reason) => { seen.push(reason); return result({ ok: false, error: 'declined' }); },
    });
    const running = h.runner.executeToolCall(call('c1'), { originTurnId: 't1' });
    await until(() => h.runner.waiters.has('c1'));
    h.runner.decideApproval('c1', 'decline-with-reason', 'do not touch');
    const out = await running;
    assert.equal(out.failed, true);
    assert.deepEqual(seen, ['do not touch']);
    assert.equal(h.executed[0].decision, 'decline');
  });

  it('stop during ask resolves skip: no execute, marker cleared', async () => {
    const h = harness({
      prepare: async (id) => prepared({ callId: id, needsApproval: true, requirement: 'needsApproval' }),
    });
    const running = h.runner.executeToolCall(call('c1'), { originTurnId: 't1' });
    await until(() => h.runner.waiters.has('c1'));
    h.runner.stopWaiters();
    const out = await running;
    assert.equal(out.skipped, true);
    assert.equal(out.content, TOOL_SKIPPED);
    assert.equal(h.executed.length, 0);
    assert.ok(h.order.includes('clear'));
  });
});

describe('prepare guards (RP-G4)', () => {
  it('duplicate call id refused with D2a literal, prepare not re-called', async () => {
    const h = harness();
    await h.runner.executeToolCall(call('dup'), { originTurnId: 't' });
    const out = await h.runner.executeToolCall(call('dup'), { originTurnId: 't' });
    assert.equal(out.content, DUPLICATE_ID_REFUSAL);
    assert.equal(out.content, 'Duplicate tool call id rejected (replay protection).');
    assert.equal(h.prepareCount(), 1);
  });

  it('doom-loop: 4th identical prepare refused with Rust literal', async () => {
    const h = harness();
    h.runner.beginRun();
    for (let i = 0; i < 3; i += 1) {
      const out = await h.runner.executeToolCall(call(`c-${i}`), { originTurnId: 't' });
      assert.equal(out.failed, false);
    }
    const out4 = await h.runner.executeToolCall(call('c-3'), { originTurnId: 't' });
    assert.equal(out4.content, DOOM_LOOP_REFUSAL);
    assert.equal(out4.content, 'Repeated identical tool call refused (doom-loop guard). Continue with a different step or stop.');
    assert.equal(h.prepareCount(), 3);
    // different args do not trip the guard
    const ok = await h.runner.executeToolCall(call('c-4', 'read_file', { path: 'other.txt' }), { originTurnId: 't' });
    assert.equal(ok.failed, false);
  });

  it('beginRun resets guards', async () => {
    const h = harness();
    await h.runner.executeToolCall(call('same'), { originTurnId: 't' });
    h.runner.beginRun();
    const out = await h.runner.executeToolCall(call('same'), { originTurnId: 't' });
    assert.equal(out.failed, false);
  });

  it('oversize arguments refused at prepare (32 KiB cap), bridge not called', async () => {
    const h = harness();
    const out = await h.runner.executeToolCall(call('big', 'read_file', 'x'.repeat(40_000)), { originTurnId: 't' });
    assert.equal(out.content, ARGUMENT_CAP_REFUSAL);
    assert.equal(h.prepareCount(), 0);
  });

  it('unparseable arguments refused, bridge not called', async () => {
    const h = harness();
    const out = await h.runner.executeToolCall({ id: 'bad', name: 'read_file', arguments: '{nope' }, { originTurnId: 't' });
    assert.equal(out.failed, true);
    assert.equal(h.prepareCount(), 0);
  });
});

describe('recovery re-ask (never auto-approve)', () => {
  it('clears marker, re-prepares, asks again even though approval was persisted', async () => {
    const h = harness({
      prepare: async (id) => prepared({ callId: id, needsApproval: true, requirement: 'needsApproval' }),
    });
    const running = h.runner.executeRecovered(call('c9'), { originTurnId: 't' });
    await until(() => h.runner.waiters.has('c9'));
    // clear happens BEFORE prepare consumes a fresh ticket in recovered flow order:
    // executeRecovered clears first, then prepare, then persist+ask
    assert.equal(h.order[0], 'clear');
    assert.ok(h.order.includes('persist'));
    assert.equal(h.executed.length, 0); // not auto-approved
    h.runner.decideApproval('c9', 'approve-once');
    const out = await running;
    assert.equal(out.failed, false);
    assert.equal(h.executed.length, 1);
  });
});

describe('output bounds + media gating', () => {
  it('boundLiveOutput keeps 32 KiB tail with omitted count', () => {
    const text = 'a'.repeat(1000) + 'b'.repeat(40_000);
    const bounded = boundLiveOutput(text);
    assert.ok(new TextEncoder().encode(bounded.text).length <= 32 * 1024);
    assert.ok(bounded.omittedBytes > 0);
    assert.ok(bounded.text.endsWith('bbb'));
    assert.equal(boundLiveOutput('short').omittedBytes, 0);
  });

  it('tool image on non-vision route becomes labelled text alternative', async () => {
    const h = harness({
      execute: async () => result({ output: [{ type: 'image', data: 'base64', mimeType: 'image/png' }] }),
    });
    const out = await h.runner.executeToolCall(call('c1'), { originTurnId: 't', visionCapable: false });
    assert.ok(out.content.includes('image returned by tool omitted'));
    assert.equal(out.attachments, undefined);
  });

  it('tool image with upload id on vision route kept as attachment', async () => {
    const h = harness({
      execute: async () => result({ output: [{ type: 'image', uploadId: 'up-9', mimeType: 'image/png' }] }),
    });
    const out = await h.runner.executeToolCall(call('c1'), { originTurnId: 't', visionCapable: true });
    assert.deepEqual(out.attachments, [{ uploadId: 'up-9', mime: 'image/png' }]);
  });

  it('stage_document success flags instruction touch; reads do not', async () => {
    const h = harness();
    const read = await h.runner.executeToolCall(call('r1', 'read_file'), { originTurnId: 't' });
    assert.equal(read.instructionTouch, false);
    const stage = await h.runner.executeToolCall(call('s1', 'stage_document', { path: 'a.txt', after: 'x' }), { originTurnId: 't' });
    assert.equal(stage.instructionTouch, true);
  });
});
