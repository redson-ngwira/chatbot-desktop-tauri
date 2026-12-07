// Pooled submitted-prompt index fixtures (S2-16, C-21): 3-task scan,
// recency recall ordering, per-task scope, rebuild identity after
// delete-and-rebuild, corrupt-entry quarantine, derived persistence
// that never writes canonical scope keys.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createHistoriesAdapter, historiesScopeKey, type HistoriesBackend } from '../store/indexedAdapter.ts';
import {
  buildPromptIndex, buildPromptIndexFromSource, loadDerivedPromptIndex,
  parsePromptIndex, promptHistoryForTask, promptIndexStorageKey,
  queryPromptIndex, refreshDerivedPromptIndex, serializePromptIndex,
  type PromptIndex,
} from './promptIndex.ts';
import type { TaskRecord } from './schema.ts';

function threeTasks(): TaskRecord[] {
  return [
    {
      id: 'a', title: 'Alpha task',
      turns: [
        { role: 'user', content: 'fix the Alpha bug', id: 'a1', startedAtMs: 100 },
        { role: 'assistant', content: 'on it', id: 'a2', startedAtMs: 110 },
        { role: 'user', content: 'also check the tests', id: 'a3', startedAtMs: 200 },
      ],
    },
    {
      id: 'b',
      turns: [
        { role: 'user', content: 'write Beta docs', id: 'b1', startedAtMs: 300 },
        { role: 'user', content: '[job b finished] noise', id: 'b2', startedAtMs: 400, trace: { state: 'job-notice', jobId: 'b' } },
        { role: 'user', content: '   ', id: 'b3', startedAtMs: 500 },
      ],
    },
    {
      id: 'c',
      turns: [
        { role: 'user', content: 'fix the Gamma bug' },
        { role: 'user', content: 'ship it', id: 'c2', startedAtMs: 300 },
      ],
    },
  ];
}

describe('build + query (S2-16)', () => {
  it('scans submitted prompts only, carrying taskId/title/turnRef/submittedAt', () => {
    const index = buildPromptIndex(threeTasks());
    assert.deepEqual(index.entries.map((e) => e.text), [
      'fix the Alpha bug', 'also check the tests', 'write Beta docs', 'fix the Gamma bug', 'ship it',
    ]);
    const first = index.entries[0];
    assert.equal(first.taskId, 'a');
    assert.equal(first.taskTitle, 'Alpha task');
    assert.equal(first.turnRef, 'a1');
    assert.equal(first.submittedAt, 100);
    // turn without id: deterministic ref; without timestamps: omitted.
    const gamma = index.entries[3];
    assert.equal(gamma.turnRef, 'c#0');
    assert.equal(gamma.submittedAt, undefined);
    assert.equal(gamma.taskTitle, 'fix the Gamma bug'); // derived title
  });

  it('recall ordering is most-recent-first; ties break by later scan', () => {
    const index = buildPromptIndex(threeTasks());
    assert.deepEqual(queryPromptIndex(index, '').map((e) => e.text), [
      'ship it', 'write Beta docs', 'also check the tests', 'fix the Alpha bug', 'fix the Gamma bug',
    ]);
    assert.deepEqual(queryPromptIndex(index, 'FIX').map((e) => e.text), ['fix the Alpha bug', 'fix the Gamma bug']);
    assert.deepEqual(queryPromptIndex(index, 'fix', { limit: 1 }).map((e) => e.text), ['fix the Alpha bug']);
    assert.deepEqual(queryPromptIndex(index, 'fix', { limit: 0 }), []);
  });

  it('per-task scope is exact; pooled never mixes into it', () => {
    const index = buildPromptIndex(threeTasks());
    assert.deepEqual(promptHistoryForTask(index, 'a').map((e) => e.text), ['also check the tests', 'fix the Alpha bug']);
    assert.deepEqual(promptHistoryForTask(index, 'missing'), []);
    assert.deepEqual(queryPromptIndex(index, 'bug', { taskId: 'c' }).map((e) => e.text), ['fix the Gamma bug']);
  });

  it('rebuild identity: serialize->parse and fresh rebuild are deep-equal', () => {
    const index = buildPromptIndex(threeTasks());
    const roundTripped = parsePromptIndex(serializePromptIndex(index));
    assert.equal(roundTripped.quarantined, 0);
    assert.deepEqual(roundTripped.index, index);
    assert.deepEqual(buildPromptIndex(threeTasks()), index);
    // Querying does not mutate the stored scan order.
    void queryPromptIndex(index, 'fix');
    assert.deepEqual(index, buildPromptIndex(threeTasks()));
  });
});

describe('corrupt derived state (S2-16 fixture)', () => {
  it('schema mismatch discards the whole index (rebuild from records)', () => {
    for (const raw of [null, 'junk', { version: 99, entries: [] }, { version: 1, entries: 'nope' }, []]) {
      const parsed = parsePromptIndex(raw);
      assert.equal(parsed.index, null);
      assert.ok(parsed.issues.some((i) => i.includes('schema mismatch')));
    }
  });

  it('corrupt entries quarantine individually; valid siblings survive', () => {
    const good = buildPromptIndex(threeTasks()).entries[0];
    const parsed = parsePromptIndex({
      version: 1,
      entries: [
        good,
        { text: '', taskId: 'x', turnRef: 'r1' },
        { taskId: 'x', turnRef: 'r2' },
        { text: 'bad time', taskId: 'x', turnRef: 'r3', submittedAt: 'soon' },
        { ...good }, // duplicate taskId+turnRef
        null,
      ],
    });
    assert.equal(parsed.quarantined, 5);
    assert.deepEqual(parsed.index?.entries, [good]);
  });
});

function fakeBackend(): HistoriesBackend & { store: Map<string, unknown> } {
  const store = new Map<string, unknown>();
  return {
    store,
    async get(key) { return store.get(key); },
    async put(key, value) { store.set(key, value); },
    async delete(key) { store.delete(key); },
  };
}

describe('derived persistence + adapter scan (S2-16)', () => {
  it('builds over the S2-21 adapter scan of persisted records', async () => {
    const backend = fakeBackend();
    const adapter = createHistoriesAdapter(backend);
    const ref = { accountId: 'acct-1', root: '/work' };
    await adapter.saveScope(ref, { activeId: 'a', rev: 3, tasks: threeTasks() });
    const { index, scannedTasks } = await buildPromptIndexFromSource(adapter, ref);
    assert.equal(scannedTasks, 3);
    assert.equal(index.entries.length, 5);
    // Absent scope: empty index, no canonical write performed by reads.
    const empty = await buildPromptIndexFromSource(adapter, { accountId: 'none', root: '/nope' });
    assert.deepEqual(empty.index.entries, []);
    assert.equal(empty.scannedTasks, 0);
  });

  it('derived state round-trips under its own key; canonical key untouched', async () => {
    const backend = fakeBackend();
    const ref = { accountId: 'acct-1', root: '/work' };
    const canonicalKey = historiesScopeKey(ref.accountId, ref.root);
    const derivedKey = promptIndexStorageKey(ref);
    assert.notEqual(derivedKey, canonicalKey);
    const index = await refreshDerivedPromptIndex(backend, ref, threeTasks());
    assert.ok(backend.store.has(derivedKey));
    assert.equal(backend.store.has(canonicalKey), false);
    const loaded = await loadDerivedPromptIndex(backend, ref);
    assert.deepEqual(loaded.index, index);
    // Corrupt the derived copy: records (absent here) are never touched,
    // the index reports quarantine and callers rebuild.
    backend.store.set(derivedKey, { version: 1, entries: [{ text: 'ok', taskId: 'a', turnRef: 'a1' }, 42] });
    const corrupt = await loadDerivedPromptIndex(backend, ref);
    assert.equal(corrupt.quarantined, 1);
    assert.equal(corrupt.index?.entries.length, 1);
    // Missing derived key reads as an empty (rebuildable) index.
    const missing = await loadDerivedPromptIndex(backend, { accountId: 'x', root: '/y' });
    assert.deepEqual(missing.index?.entries, []);
    void (undefined as unknown as PromptIndex);
  });
});
