// Subagent seam (S2-12; PLAN F18): preflight table before any
// creation, reserve-before-create rollback + durable parent link,
// QueueOnly/TriggerTurn delivery through the send coordinator
// seam, result-only adoption (diagnostic ≤4096 B, partial never
// success), spawn orchestration with injected persist/coordinator.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  adoptSubagentResult, deliverChildMessage, descriptorOf, makeDescriptorSnapshot,
  preflightSubagentSpawn, queueChildMessage, reserveSubagentSpawn,
  sanitizeDiagnostic, spawnSubagent, subagentResultFromTask,
  type SubagentPreflightInput,
} from './subagents.ts';
import type { TaskRecord } from '../../record/schema.ts';
import type { ExtendedDelegationCapabilities } from '../../../bridge/shapes/delegation.ts';
import type { SendResult } from '../run/send.ts';

function parent(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: 'parent', root: '/work', mode: 'build',
    turns: [
      { role: 'user', content: 'do the thing' },
      { role: 'assistant', content: 'working' },
    ],
    ...overrides,
  };
}
function caps(overrides: Partial<ExtendedDelegationCapabilities> = {}): ExtendedDelegationCapabilities {
  return {
    enforcement: 'full', backend: 'bwrap', reason: '', checkPrograms: [],
    writableChecks: false, tools: ['read_file', 'list_files'], ...overrides,
  };
}
const descriptor = makeDescriptorSnapshot({ model: 'm1', provider: 'p', toolFilter: ['read_file'] });

describe('preflight (S2-12 pattern 1)', () => {
  const base = (): SubagentPreflightInput => ({ parent: parent(), descriptor, capabilities: caps() });

  it('accepts a supported request and computes the depth floor', () => {
    const got = preflightSubagentSpawn(base());
    assert.deepEqual(got, { ok: true, depthFloor: 1, descriptor });
    const deep = preflightSubagentSpawn({ ...base(), parent: parent({ delegationDepth: 2 }) });
    assert.equal(deep.ok && deep.depthFloor, 3);
  });

  it('refuses unsupported descriptor version / non-tool model / unknown tool', () => {
    const version = preflightSubagentSpawn({ ...base(), descriptor: { ...descriptor, version: 9 } });
    assert.equal(version.ok, false);
    assert.ok(/version 9/.test(!version.ok ? version.reason : ''));
    const model = preflightSubagentSpawn({ ...base(), modelTools: false });
    assert.equal(model.ok, false);
    const tool = preflightSubagentSpawn({
      ...base(), descriptor: makeDescriptorSnapshot({ toolFilter: ['stage_document'] }),
    });
    assert.equal(tool.ok, false);
    assert.ok(/stage_document/.test(!tool.ok ? tool.reason : ''));
  });

  it('refuses depth beyond advertised cap and a full registry; absent caps pass', () => {
    const depth = preflightSubagentSpawn({
      ...base(), parent: parent({ delegationDepth: 3 }), capabilities: caps({ maxDepth: 3 }),
    });
    assert.equal(depth.ok, false);
    const full = preflightSubagentSpawn({ ...base(), capabilities: caps({ maxConcurrentRuns: 2 }), activeChildren: 2 });
    assert.equal(full.ok, false);
    const unadvertised = preflightSubagentSpawn({
      ...base(), parent: parent({ delegationDepth: 9 }),
    });
    assert.equal(unadvertised.ok, true);
  });
});

describe('reserve-before-create (pattern 2)', () => {
  it('persists the durable parent link before returning the reservation', async () => {
    const persisted: TaskRecord[] = [];
    let acquired = 0; let released = 0;
    const reserved = await reserveSubagentSpawn({
      parent: parent(), childId: 'kid', through: 2, descriptor, capabilities: caps(),
      persist: async (t) => { persisted.push(t); },
      onAcquire: () => { acquired += 1; }, onRelease: () => { released += 1; },
    });
    assert.equal(reserved.ok, true);
    if (!reserved.ok) return;
    assert.equal(acquired, 1);
    assert.equal(persisted[0].parentTaskId, 'parent');
    assert.equal(persisted[0].id, 'kid');
    assert.equal(persistedDelegationDepthOf(reserved.reservation.child), 1);
    assert.deepEqual(descriptorOf(reserved.reservation.child), descriptor);
    reserved.reservation.release();
    reserved.reservation.release(); // idempotent
    assert.equal(released, 1);
  });

  it('persist failure rolls back: slot released, nothing runnable', async () => {
    let released = 0;
    const reserved = await reserveSubagentSpawn({
      parent: parent(), childId: 'kid', through: 2, descriptor, capabilities: caps(),
      persist: async () => { throw new Error('disk'); },
      onRelease: () => { released += 1; },
    });
    assert.equal(reserved.ok, false);
    assert.equal(released, 1);
  });

  it('preflight refusal persists nothing and acquires nothing', async () => {
    let persisted = 0; let acquired = 0;
    const reserved = await reserveSubagentSpawn({
      parent: parent(), childId: 'kid', through: 2,
      descriptor: makeDescriptorSnapshot({ toolFilter: ['nope'] }), capabilities: caps(),
      persist: async () => { persisted += 1; }, onAcquire: () => { acquired += 1; },
    });
    assert.equal(reserved.ok, false);
    assert.equal(persisted, 0);
    assert.equal(acquired, 0);
  });

  it('commit makes release a no-op (child session exists)', async () => {
    let released = 0;
    const reserved = await reserveSubagentSpawn({
      parent: parent(), childId: 'kid', through: 2, descriptor, capabilities: caps(),
      onRelease: () => { released += 1; },
    });
    assert.equal(reserved.ok, true);
    if (!reserved.ok) return;
    reserved.reservation.commit();
    reserved.reservation.release();
    assert.equal(released, 0);
    assert.equal(reserved.reservation.committed, true);
  });
});

function persistedDelegationDepthOf(task: TaskRecord): number {
  const raw = task.delegationDepth;
  return typeof raw === 'number' ? raw : -1;
}

describe('child inbox delivery (pattern 4)', () => {
  it('QueueOnly parks at nextTurn and never wakes; TriggerTurn stages currentTurn', () => {
    const child = parent({ id: 'kid' });
    const queued = queueChildMessage(child, 'follow up', 'QueueOnly');
    assert.equal(queued.wake, false);
    assert.deepEqual(queued.task.queuedPrompt, { text: 'follow up', deliveryPhase: 'nextTurn' });
    const trigger = queueChildMessage(child, 'wake up', 'TriggerTurn');
    assert.equal(trigger.wake, true);
    assert.deepEqual(trigger.task.queuedPrompt, { text: 'wake up', deliveryPhase: 'currentTurn' });
  });

  it('TriggerTurn wakes an idle child through the coordinator exactly once', async () => {
    const calls: unknown[] = [];
    const coordinator = {
      running: false,
      async send(input: { task: TaskRecord; text: string }): Promise<SendResult> {
        calls.push(input);
        return { task: { ...input.task, turns: [...input.task.turns, { role: 'assistant' as const, content: 'done it' }] }, ok: true, runId: 'r9', stopReason: 'done' };
      },
    };
    const delivered = await deliverChildMessage({
      task: parent({ id: 'kid' }), text: 'go', queue: 'TriggerTurn',
      coordinator, mode: 'build', root: '/work', accountId: 'a1',
    });
    assert.equal(calls.length, 1);
    assert.equal(delivered.triggered, true);
    assert.equal(delivered.task.queuedPrompt, undefined);
    assert.equal(delivered.sendResult?.runId, 'r9');
  });

  it('busy coordinator keeps TriggerTurn queued at currentTurn', async () => {
    let calls = 0;
    const coordinator = {
      running: true,
      async send(): Promise<SendResult> { calls += 1; throw new Error('must not be called'); },
    };
    const delivered = await deliverChildMessage({
      task: parent({ id: 'kid' }), text: 'later', queue: 'TriggerTurn',
      coordinator, mode: 'build', root: '/work', accountId: 'a1',
    });
    assert.equal(calls, 0);
    assert.equal(delivered.triggered, false);
    assert.deepEqual(delivered.task.queuedPrompt, { text: 'later', deliveryPhase: 'currentTurn' });
  });
});

describe('result-only adoption (pattern 3)', () => {
  it('result is the last non-empty assistant message', () => {
    const kid = parent({
      id: 'kid',
      turns: [
        { role: 'user', content: 'q' },
        { role: 'assistant', content: 'partial words' },
        { role: 'assistant', content: '   ' },
        { role: 'tool', content: 'noise', toolId: 'c1' },
      ],
    });
    assert.deepEqual(subagentResultFromTask(kid, 'aborted'), { output: 'partial words', stopReason: 'aborted', diagnosticTruncated: false, success: false });
  });

  it('completed adopts as success; partial never does', () => {
    const done = adoptSubagentResult({ output: 'finished', stopReason: 'completed' }, 'kid');
    assert.equal(done.success, true);
    assert.ok(/^Subagent result \(kid\): stop reason completed\.\nfinished$/.test(done.turn.content));
    const partial = adoptSubagentResult({ output: 'half', stopReason: 'error', diagnostic: 'boom' }, 'kid');
    assert.equal(partial.success, false);
    assert.ok(/not a success/.test(partial.turn.content));
    assert.equal(partial.turn.role, 'user');
    assert.equal(partial.turn.trace?.state, 'subagent-result');
    assert.equal(partial.turn.trace?.success, false);
  });

  it('diagnostic is capped at 4096 bytes including multibyte text', () => {
    const huge = 'é'.repeat(3000); // 6000 B
    const sanitized = sanitizeDiagnostic(huge);
    assert.ok(sanitized !== undefined);
    assert.ok(new TextEncoder().encode(sanitized).length <= 4096);
    assert.equal(sanitizeDiagnostic('small'), 'small');
    assert.equal(sanitizeDiagnostic(undefined), undefined);
    assert.equal(sanitizeDiagnostic(''), undefined);
  });
});

describe('spawn seam', () => {
  it('reserves, runs through the coordinator, commits, returns the result', async () => {
    const persisted: TaskRecord[] = [];
    const coordinator = {
      running: false,
      async send(input: { task: TaskRecord }): Promise<SendResult> {
        return {
          task: { ...input.task, turns: [...input.task.turns, { role: 'assistant' as const, content: 'child answer' }] },
          ok: true, runId: 'r1', stopReason: 'done',
        };
      },
    };
    const spawned = await spawnSubagent({
      parent: parent(), childId: 'kid', through: 2, descriptor, prompt: 'investigate',
      capabilities: caps(), persist: async (t) => { persisted.push(t); },
      coordinator, mode: 'build', root: '/work', accountId: 'a1',
    });
    assert.equal(spawned.ok, true);
    assert.equal(persisted[0].parentTaskId, 'parent');
    assert.deepEqual(spawned.result, { output: 'child answer', stopReason: 'completed', diagnosticTruncated: false, success: true });
    assert.equal(spawned.reservation?.committed, true);
  });

  it('QueueOnly spawn queues the prompt and runs nothing', async () => {
    const spawned = await spawnSubagent({
      parent: parent(), childId: 'kid', through: 2, descriptor, prompt: 'later',
      capabilities: caps(), queue: 'QueueOnly', mode: 'build', root: '/work', accountId: 'a1',
    });
    assert.equal(spawned.ok, true);
    assert.equal(spawned.result, undefined);
    assert.deepEqual(spawned.childTask.queuedPrompt, { text: 'later', deliveryPhase: 'nextTurn' });
  });

  it('a send refused before begin releases the reservation', async () => {
    let released = 0;
    const coordinator = {
      running: false,
      async send(input: { task: TaskRecord }): Promise<SendResult> {
        return { task: input.task, ok: false, errorMessage: 'not ready' };
      },
    };
    const spawned = await spawnSubagent({
      parent: parent(), childId: 'kid', through: 2, descriptor, prompt: 'go',
      capabilities: caps(), coordinator, mode: 'build', root: '/work', accountId: 'a1',
      onRelease: () => { released += 1; },
    });
    assert.equal(spawned.ok, false);
    assert.equal(spawned.reason, 'not ready');
    assert.equal(released, 1);
  });
});
