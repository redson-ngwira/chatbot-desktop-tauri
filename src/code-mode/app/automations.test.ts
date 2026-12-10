// Automations persistence (pure model, automationsModel.ts): versioned
// blob through a fake storage, corrupt-tolerant reads. The pane
// component itself is GUI-driven by the coordinator; these cases pin
// the storage contract only.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  AUTOMATIONS_STORAGE_KEY,
  AUTOMATIONS_STORAGE_VERSION,
  loadAutomations,
  parseAutomations,
  saveAutomations,
  serializeAutomations,
  type AutomationItem,
  type AutomationsStorage,
} from './automationsModel.ts';

const item: AutomationItem = {
  id: 'automation-1',
  name: 'Morning review',
  prompt: 'Review the workspace',
  enabled: true,
  createdAt: '2026-12-08T09:00:00.000Z',
};

function fakeStorage(initial: Record<string, string> = {}): AutomationsStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => { data[key] = value; },
  };
}

describe('automations storage shape', () => {
  it('round-trips items through the versioned blob', () => {
    assert.deepEqual(parseAutomations(serializeAutomations([item])), [item]);
  });

  it('save/load round-trips through the fake storage key', () => {
    const storage = fakeStorage();
    saveAutomations([item], storage);
    assert.equal(typeof storage.data[AUTOMATIONS_STORAGE_KEY], 'string');
    assert.deepEqual(loadAutomations(storage), [item]);
  });

  it('tolerates corruption: null, non-JSON, wrong shape all yield []', () => {
    assert.deepEqual(parseAutomations(null), []);
    assert.deepEqual(parseAutomations('not json'), []);
    assert.deepEqual(parseAutomations('123'), []);
    assert.deepEqual(parseAutomations('{"items":[]}'), []); // missing version
    assert.deepEqual(
      parseAutomations(JSON.stringify({ version: 999, items: [item] })),
      [],
    ); // unknown version
    assert.deepEqual(
      parseAutomations(JSON.stringify({ version: AUTOMATIONS_STORAGE_VERSION, items: 'nope' })),
      [],
    );
    assert.deepEqual(loadAutomations({ getItem: () => { throw new Error('denied'); }, setItem: () => undefined }), []);
  });

  it('drops malformed entries, keeps well-formed ones', () => {
    const blob = JSON.stringify({
      version: AUTOMATIONS_STORAGE_VERSION,
      items: [item, { id: 3 }, null, { ...item, id: 'b', enabled: 'yes' }],
    });
    assert.deepEqual(parseAutomations(blob), [item]);
  });
});
