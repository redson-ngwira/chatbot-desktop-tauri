// Instruction-enable record fixtures (P8-9; files F-17 consumer):
// default-enabled, disable -> refresh skips + digest frozen ->
// re-enable re-digests, candidate filtering, and a persistence
// round-trip through a fake adapter (canonical records untouched by
// derived reads; legacy queue migrates on load in the same envelope).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createHistoriesAdapter, historiesScopeKey, type HistoriesBackend,
} from '../store/indexedAdapter.ts';
import {
  applyInstructionRefresh, enabledInstructionCandidates, enqueueQueuedPrompt,
  instructionEnablesOf, isInstructionEnabled, validateEnvelope,
  withInstructionEnabled,
  type TaskRecord,
} from './schema.ts';

function task(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return { id: 't1', turns: [{ role: 'user', content: 'hello' }], ...overrides };
}
function fakeBackend(): HistoriesBackend & { store: Map<string, unknown> } {
  const store = new Map<string, unknown>();
  return {
    store,
    async get(key) { return store.get(key); },
    async put(key, value) { store.set(key, value); },
    async delete(key) { store.delete(key); },
  };
}

describe('instruction-enable record (P8-9)', () => {
  it('absent entry defaults to enabled; toggle writes {enabled, digest}', () => {
    assert.equal(isInstructionEnabled(task(), 'AGENTS.md'), true);
    const disabled = withInstructionEnabled(task(), 'AGENTS.md', false, 'd1');
    assert.equal(isInstructionEnabled(disabled, 'AGENTS.md'), false);
    assert.deepEqual(instructionEnablesOf(disabled), { 'AGENTS.md': { enabled: false, digest: 'd1' } });
    const reenabled = withInstructionEnabled(disabled, 'AGENTS.md', true);
    assert.deepEqual(instructionEnablesOf(reenabled), { 'AGENTS.md': { enabled: true, digest: 'd1' } });
    // Copy isolation: mutating the snapshot does not touch the record.
    const snap = instructionEnablesOf(reenabled);
    (snap['AGENTS.md'] as { enabled: boolean }).enabled = false;
    assert.equal(isInstructionEnabled(reenabled, 'AGENTS.md'), true);
  });

  it('disable -> refresh skips file and freezes digest -> re-enable re-digests', () => {
    let t = withInstructionEnabled(task(), 'AGENTS.md', false, 'old-digest');
    const skippedRun = applyInstructionRefresh(t, [
      { path: 'AGENTS.md', digest: 'changed-while-disabled' },
      { path: 'OTHER.md', digest: 'd-other' },
    ]);
    assert.deepEqual(skippedRun.skipped, ['AGENTS.md']);
    assert.deepEqual(skippedRun.updated, []);
    assert.equal(instructionEnablesOf(skippedRun.task)['AGENTS.md'].digest, 'old-digest');
    // Implicitly enabled OTHER.md gains no explicit entry.
    assert.equal(instructionEnablesOf(skippedRun.task)['OTHER.md'], undefined);

    t = withInstructionEnabled(skippedRun.task, 'AGENTS.md', true);
    const refreshed = applyInstructionRefresh(t, [{ path: 'AGENTS.md', digest: 'changed-while-disabled' }]);
    assert.deepEqual(refreshed.skipped, []);
    assert.deepEqual(refreshed.updated, ['AGENTS.md']);
    assert.equal(instructionEnablesOf(refreshed.task)['AGENTS.md'].digest, 'changed-while-disabled');
    // Same digest again: no update reported.
    assert.deepEqual(applyInstructionRefresh(refreshed.task, [{ path: 'AGENTS.md', digest: 'changed-while-disabled' }]).updated, []);
  });

  it('refresh set excludes disabled candidates, order preserved', () => {
    const t = withInstructionEnabled(task(), 'b/AGENTS.md', false);
    const candidates = [
      { path: 'AGENTS.md', text: 'root' },
      { path: 'b/AGENTS.md', text: 'nested' },
      { path: 'c/AGENTS.md', text: 'sibling' },
    ];
    assert.deepEqual(
      enabledInstructionCandidates(t, candidates).map((c) => c.text),
      ['root', 'sibling'],
    );
  });

  it('persistence round-trip via fake adapter; queue list rides along', async () => {
    const backend = fakeBackend();
    const adapter = createHistoriesAdapter(backend);
    const ref = { accountId: 'acct-1', root: '/work' };
    let t = withInstructionEnabled(task(), 'AGENTS.md', false, 'd1');
    t = withInstructionEnabled(t, 'sub/AGENTS.md', true, 'd2');
    t = enqueueQueuedPrompt(t, 'parked follow-up', { id: 'q-x', deliveryPhase: 'nextTurn' });
    await adapter.saveScope(ref, { activeId: 't1', tasks: [t], rev: 7 });

    const loaded = await adapter.loadScope(ref);
    assert.equal(loaded.envelope?.rev, 7);
    const loadedTask = loaded.envelope?.tasks[0];
    assert.deepEqual(instructionEnablesOf(loadedTask as TaskRecord), {
      'AGENTS.md': { enabled: false, digest: 'd1' },
      'sub/AGENTS.md': { enabled: true, digest: 'd2' },
    });
    assert.deepEqual(loadedTask?.queuedPrompts, [{ id: 'q-x', text: 'parked follow-up', deliveryPhase: 'nextTurn' }]);
    assert.ok(backend.store.has(historiesScopeKey(ref.accountId, ref.root)));
  });

  it('legacy single queuedPrompt in a stored envelope migrates on load', async () => {
    const backend = fakeBackend();
    const adapter = createHistoriesAdapter(backend);
    const ref = { accountId: 'acct-1', root: '/work' };
    await adapter.saveScope(ref, {
      activeId: 't1', rev: 1,
      tasks: [{ id: 't1', turns: [{ role: 'user', content: 'hi' }], queuedPrompt: { text: 'old slot', deliveryPhase: 'nextTurn' } } as unknown as TaskRecord],
    });
    const loaded = await adapter.loadScope(ref);
    assert.deepEqual(loaded.envelope?.tasks[0].queuedPrompts, [
      { id: 'legacy:t1', text: 'old slot', deliveryPhase: 'nextTurn' },
    ]);
    // Envelope validation alone (no adapter) migrates identically.
    const validated = validateEnvelope({ activeId: null, rev: 0, tasks: [{ id: 'x', turns: [], queuedPrompt: 's' }] });
    assert.equal(validated.envelope?.tasks[0].queuedPrompts?.[0].text, 's');
  });
});
