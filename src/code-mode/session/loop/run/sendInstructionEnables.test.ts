// Send-level P8-9 composition: disabled instruction sources leave
// BOTH the snapshot chain and the project-context text; an enabled
// explicit entry re-digests on send; a disabled digest stays frozen.
// Scripted ports/transport only (body captured at the transport seam).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createAccountCatalog } from '../../catalog/accountCatalog.ts';
import { createCoalescingWriter } from '../../store/coalescingWriter.ts';
import { createHistoriesAdapter, type HistoriesBackend } from '../../store/indexedAdapter.ts';
import { instructionEnablesOf, type TaskRecord } from '../../record/schema.ts';
import { sha256Hex } from '../policy/guidance.ts';
import { createTaskRunCoordinator, type SendDeps, type SendPorts } from './send.ts';

const enc = new TextEncoder();
function fakeBackend(): HistoriesBackend {
  const store = new Map<string, unknown>();
  return {
    async get(key) { return store.get(key); },
    async put(key, value) { store.set(key, value); },
    async delete(key) { store.delete(key); },
  };
}
async function* completeSource(): AsyncGenerator<Uint8Array> {
  yield enc.encode('{"type":"complete","text":"done"}\n');
}

interface RunCapture { task: TaskRecord; bodies: string }
async function runOnce(task: TaskRecord): Promise<RunCapture> {
  const bodies: unknown[] = [];
  const catalog = createAccountCatalog({
    accountId: 'acct-1',
    fetchOriginInfo: async () => ({ origin: 'https://api.example.test', source: 'env', accountHash: 'h1' }),
    fetchCatalog: async () => ({
      models: [{ id: 'm1', label: 'Model 1', tools: true, codingInputTokens: 100_000, contextWindow: 200_000 }],
      defaultModelId: 'm1',
    }),
  });
  const ports: SendPorts = {
    beginRun: async () => ({ runId: 'run-1', root: '/work', mode: 'build', permissions: { stageEdits: true, runChecks: true } }),
    endRun: async () => undefined,
    projectContext: async () => ({
      sources: [
        { path: 'AGENTS.md', text: 'DISABLED ROOT RULES', truncated: false },
        { path: 'sub/AGENTS.md', text: 'enabled sub rules', truncated: false },
      ],
      notices: [],
    }),
    toolPorts: {
      prepare: async (id, name) => ({ ticketId: 't-1', callId: id, tool: name, kind: 'read', requirement: 'automatic', needsApproval: false, grantKey: null }),
      execute: async () => ({ callId: 'c1', tool: 'read_file', ok: true, output: 'contents', trace: { ticketId: 't-1', kind: 'read', requirement: 'automatic', outcome: 'automatic' } }),
    },
  };
  const deps: SendDeps = {
    writer: createCoalescingWriter(createHistoriesAdapter(fakeBackend())),
    scope: { accountId: 'acct-1', root: '/work' }, catalog, ports,
    transport: async (input) => { bodies.push(input.body); return completeSource(); },
    getReadiness: () => ({ status: 'ready', error: null }),
    waitForReady: async () => undefined,
    now: () => 5000, newId: () => 'turn-1',
    synthesiseEnabled: false,
  };
  await catalog.refresh();
  const coordinator = createTaskRunCoordinator(deps);
  const result = await coordinator.send({ task, text: 'hi', mode: 'build', root: '/work', accountId: 'acct-1' });
  assert.equal(result.ok, true, result.errorMessage);
  return { task: result.task, bodies: JSON.stringify(bodies) };
}
function baseTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return { id: 't1', modelId: 'm1', turns: [{ role: 'user', content: 'earlier', id: 'u0' }], ...overrides };
}

describe('P8-9 in the send composition', () => {
  it('disabled source is excluded from instructions and project context', async () => {
    const { task, bodies } = await runOnce(baseTask({
      instructionEnables: { 'AGENTS.md': { enabled: false, digest: 'frozen-digest' } },
    }));
    assert.ok(!bodies.includes('DISABLED ROOT RULES'), 'disabled text must not be sent');
    assert.ok(bodies.includes('enabled sub rules'));
    // Digest frozen while disabled; enable record otherwise untouched.
    assert.deepEqual(instructionEnablesOf(task)['AGENTS.md'], { enabled: false, digest: 'frozen-digest' });
  });

  it('control: without an enable record the source is sent (default enabled)', async () => {
    const { bodies } = await runOnce(baseTask());
    assert.ok(bodies.includes('DISABLED ROOT RULES'));
    assert.ok(bodies.includes('enabled sub rules'));
  });

  it('re-enabled explicit entry re-digests from the sent chain file bytes', async () => {
    const { task, bodies } = await runOnce(baseTask({
      instructionEnables: { 'AGENTS.md': { enabled: true, digest: 'stale' } },
    }));
    assert.ok(bodies.includes('DISABLED ROOT RULES'));
    const expected = await sha256Hex('DISABLED ROOT RULES');
    assert.equal(instructionEnablesOf(task)['AGENTS.md'].digest, expected);
  });
});
