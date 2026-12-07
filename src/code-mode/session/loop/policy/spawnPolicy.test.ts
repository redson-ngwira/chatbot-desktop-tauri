// Read-only spawn + model-call policy fixtures (S2-19, R-13/R-22):
// policy table (cap enforced, billable-without-window refused,
// default deny), read-only filter enforcement, and the spawn seam
// over reserve/preflight with a scripted coordinator (no live call).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ExtendedDelegationCapabilities } from '../../../bridge/shapes/delegation.ts';
import type { TaskRecord } from '../../record/schema.ts';
import type { SendResult } from '../run/send.ts';
import {
  READ_ONLY_TOOLS, commitMessageModelCallPolicy, evaluateModelCallPolicy,
  isReadOnlyTool, preflightReadOnlySpawn, readOnlyDescriptor,
  requireModelCallAllowed, reviewModelCallPolicy, scriptedModelCallPolicy,
  spawnReadOnlySubagent, validateReadOnlyToolFilter,
} from './spawnPolicy.ts';
import { descriptorOf } from '../tools/subagents.ts';

function parent(): TaskRecord {
  return {
    id: 'parent', root: '/work', mode: 'build',
    turns: [
      { role: 'user', content: 'do the thing' },
      { role: 'assistant', content: 'working' },
    ],
  };
}
function caps(overrides: Partial<ExtendedDelegationCapabilities> = {}): ExtendedDelegationCapabilities {
  return {
    enforcement: 'full', backend: 'bwrap', reason: '', checkPrograms: [],
    writableChecks: false, tools: [...READ_ONLY_TOOLS], ...overrides,
  };
}
const LIVE = { explicitUserGesture: true, liveWindow: true };

describe('model-call policy table (S2-19, default deny)', () => {
  it('non-billable scripted leg runs under cap without any flags', () => {
    const verdict = evaluateModelCallPolicy(scriptedModelCallPolicy('m1', 2));
    assert.deepEqual(verdict, {
      allowed: true, billable: false, remainingCalls: 2,
      reason: 'non-billable scripted/keyless leg under cap',
    });
  });

  it('billable leg refuses without gesture, then without window (named)', () => {
    const policy = reviewModelCallPolicy('m1');
    assert.deepEqual(evaluateModelCallPolicy(policy), {
      allowed: false, billable: true, reason: 'billable-model-call-requires-explicit-user-gesture',
    });
    assert.deepEqual(evaluateModelCallPolicy(policy, { explicitUserGesture: true }), {
      allowed: false, billable: true, reason: 'billable-model-call-requires-b-live-window',
    });
    assert.deepEqual(evaluateModelCallPolicy(policy, { liveWindow: true }), {
      allowed: false, billable: true, reason: 'billable-model-call-requires-explicit-user-gesture',
    });
    const allowed = evaluateModelCallPolicy(policy, LIVE);
    assert.equal(allowed.allowed, true);
    if (allowed.allowed) assert.equal(allowed.remainingCalls, 1);
  });

  it('cap is enforced for billable and scripted legs alike', () => {
    const policy = { ...reviewModelCallPolicy('m1'), maxCalls: 3 };
    const atCap = evaluateModelCallPolicy(policy, { ...LIVE, callsSoFar: 3 });
    assert.equal(atCap.allowed, false);
    assert.ok(/cap-exceeded/.test(!atCap.allowed ? atCap.reason : ''));
    const lastAllowed = evaluateModelCallPolicy(policy, { ...LIVE, callsSoFar: 2 });
    assert.equal(lastAllowed.allowed, true);
    if (lastAllowed.allowed) assert.equal(lastAllowed.remainingCalls, 1);
    assert.equal(evaluateModelCallPolicy(scriptedModelCallPolicy('m1', 1), { callsSoFar: 1 }).allowed, false);
  });

  it('invalid policies refuse; require* throws the named reason', () => {
    assert.equal(evaluateModelCallPolicy({ modelId: '', maxCalls: 1, billable: false }).allowed, false);
    assert.equal(evaluateModelCallPolicy({ modelId: 'm', maxCalls: 0, billable: false }).allowed, false);
    assert.equal(evaluateModelCallPolicy({ modelId: 'm', maxCalls: 1.5, billable: false }).allowed, false);
    let thrown = '';
    try { requireModelCallAllowed(reviewModelCallPolicy('m')); } catch (error) { thrown = error instanceof Error ? error.message : String(error); }
    assert.ok(/explicit-user-gesture/.test(thrown));
    assert.equal(requireModelCallAllowed(reviewModelCallPolicy('m'), LIVE).allowed, true);
  });

  it('named policies: review and commit-message are single billable calls', () => {
    assert.deepEqual(reviewModelCallPolicy('m1'), { modelId: 'm1', maxCalls: 1, billable: true, purpose: 'review-pass' });
    assert.deepEqual(commitMessageModelCallPolicy('m1'), { modelId: 'm1', maxCalls: 1, billable: true, purpose: 'commit-message' });
    assert.deepEqual(scriptedModelCallPolicy('m1'), { modelId: 'm1', maxCalls: 1, billable: false, purpose: 'scripted' });
  });
});

describe('read-only filter + descriptor', () => {
  it('default descriptor carries the full read-only set and policy model', () => {
    const descriptor = readOnlyDescriptor({ modelId: 'm1' });
    assert.deepEqual(descriptor.toolFilter, [...READ_ONLY_TOOLS]);
    assert.equal(descriptor.model, 'm1');
    assert.equal(descriptor.version, 1);
  });

  it('write-capable tools refuse; subsets dedupe; membership is exact', () => {
    assert.equal(isReadOnlyTool('read_file'), true);
    assert.equal(isReadOnlyTool('stage_document'), false);
    assert.equal(isReadOnlyTool('execute_command'), false);
    const bad = validateReadOnlyToolFilter(['read_file', 'stage_document']);
    assert.equal(bad.ok, false);
    assert.ok(/stage_document/.test(!bad.ok ? bad.reason : ''));
    assert.deepEqual(validateReadOnlyToolFilter(['read_file', 'read_file']), { ok: true, tools: ['read_file'] });
    assert.deepEqual(validateReadOnlyToolFilter([]), { ok: true, tools: [] });
  });

  it('preflight combines policy + filter + subagent caps, creating nothing', () => {
    const base = { parent: parent(), policy: scriptedModelCallPolicy('m1') };
    const ok = preflightReadOnlySpawn({ ...base, capabilities: caps() });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.depthFloor, 1);
      assert.deepEqual(ok.descriptor.toolFilter, [...READ_ONLY_TOOLS]);
    }
    const writeTool = preflightReadOnlySpawn({ ...base, capabilities: caps(), toolFilter: ['stage_document'] });
    assert.equal(writeTool.ok, false);
    assert.ok(/not read-only/.test(!writeTool.ok ? writeTool.reason : ''));
    const unadvertised = preflightReadOnlySpawn({
      ...base, capabilities: caps({ tools: ['list_files'] }), toolFilter: ['read_file'],
    });
    assert.equal(unadvertised.ok, false);
    assert.ok(/read_file/.test(!unadvertised.ok ? unadvertised.reason : ''));
    const billableDenied = preflightReadOnlySpawn({
      parent: parent(), capabilities: caps(), policy: reviewModelCallPolicy('m1'),
      authorization: { explicitUserGesture: true },
    });
    assert.equal(billableDenied.ok, false);
    assert.ok(/b-live-window/.test(!billableDenied.ok ? billableDenied.reason : ''));
    assert.equal(billableDenied.policy.allowed, false);
  });
});

describe('spawnReadOnlySubagent (scripted coordinator, no live call)', () => {
  it('runs a read-only child through reserve/preflight and returns result-only', async () => {
    const persisted: TaskRecord[] = [];
    let sendCalls = 0;
    const coordinator = {
      running: false,
      async send(input: { task: TaskRecord }): Promise<SendResult> {
        sendCalls += 1;
        return {
          task: { ...input.task, turns: [...input.task.turns, { role: 'assistant' as const, content: 'review findings: none' }] },
          ok: true, runId: 'r1', stopReason: 'done',
        };
      },
    };
    const spawned = await spawnReadOnlySubagent({
      parent: parent(), childId: 'reviewer', through: 2, prompt: 'review the proposal',
      capabilities: caps(), policy: scriptedModelCallPolicy('m1'),
      persist: async (t) => { persisted.push(t); }, coordinator,
      mode: 'build', root: '/work', accountId: 'a1',
    });
    assert.equal(spawned.ok, true);
    assert.equal(spawned.readOnly, true);
    assert.equal(spawned.policy.allowed, true);
    assert.equal(sendCalls, 1);
    assert.equal(persisted[0].parentTaskId, 'parent');
    assert.deepEqual(descriptorOf(persisted[0])?.toolFilter, [...READ_ONLY_TOOLS]);
    assert.equal(spawned.reservation?.committed, true);
    assert.deepEqual(spawned.result, {
      output: 'review findings: none', stopReason: 'completed', diagnosticTruncated: false, success: true,
    });
  });

  it('billable without B-LIVE window: coordinator never called, nothing persisted', async () => {
    let sendCalls = 0; let persists = 0;
    const coordinator = {
      running: false,
      async send(input: { task: TaskRecord }): Promise<SendResult> {
        sendCalls += 1;
        return { task: input.task, ok: true, runId: 'rx', stopReason: 'done' };
      },
    };
    const spawned = await spawnReadOnlySubagent({
      parent: parent(), childId: 'reviewer', through: 2, prompt: 'review',
      capabilities: caps(), policy: reviewModelCallPolicy('m1'),
      authorization: { explicitUserGesture: true }, // window missing
      persist: async () => { persists += 1; }, coordinator,
      mode: 'build', root: '/work', accountId: 'a1',
    });
    assert.equal(spawned.ok, false);
    assert.equal(spawned.reason, 'billable-model-call-requires-b-live-window');
    assert.equal(spawned.childTask.id, 'parent');
    assert.equal(sendCalls, 0);
    assert.equal(persists, 0);
  });

  it('billable with gesture + window reaches the (scripted) coordinator once', async () => {
    let sendCalls = 0;
    const coordinator = {
      running: false,
      async send(input: { task: TaskRecord }): Promise<SendResult> {
        sendCalls += 1;
        return { task: input.task, ok: true, runId: 'r2', stopReason: 'done' };
      },
    };
    const spawned = await spawnReadOnlySubagent({
      parent: parent(), childId: 'reviewer', through: 2, prompt: 'review',
      capabilities: caps(), policy: reviewModelCallPolicy('m1'), authorization: LIVE,
      coordinator, mode: 'build', root: '/work', accountId: 'a1',
    });
    assert.equal(spawned.ok, true);
    assert.equal(sendCalls, 1);
    assert.equal(spawned.policy.billable, true);
  });
});
