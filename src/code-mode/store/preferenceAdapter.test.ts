// Adapter fixtures (ST-02, ST-04, ST-09, ST-16, ST-22; A-01, A-02,
// A-09, A-11): profile-tagged keys, lazy reads, coalesced-immediate
// writes with exactly-once flush, unknown-field round-trip through a
// real write, keymap record isolation from the frozen layout record,
// and storage denial without throws. Ambient node:test types come from
// bridge/node-test.d.ts.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PreferenceAdapter,
  createPreferenceAdapter,
  type PreferenceStorage,
} from './preferenceAdapter.ts';

class FakeStorage implements PreferenceStorage {
  data = new Map<string, string>();
  writes: string[] = [];

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.writes.push(key);
    this.data.set(key, value);
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  writeCountFor(key: string): number {
    return this.writes.filter((written) => written === key).length;
  }
}

const throwingStorage: PreferenceStorage = {
  getItem: () => {
    throw new Error('storage denied');
  },
  setItem: () => {
    throw new Error('storage denied');
  },
};

const LAYOUT_A = 'redchats:code-layout:v1:acct-a';
const LAYOUT_B = 'redchats:code-layout:v1:acct-b';
const KEYMAP_A = 'redchats:code-keymap:v1:acct-a';

describe('profile isolation + lazy materialization (ST-02/ST-04, A-01/A-02)', () => {
  it('reading a profile creates no key; only a change writes', () => {
    const storage = new FakeStorage();
    const adapter = new PreferenceAdapter(storage);
    const read = adapter.readLayout('acct-a');
    assert.deepEqual(read.layout, { width: 460, inspector: true, tasks: true });
    assert.equal(read.storageDenied, false);
    assert.equal(storage.data.size, 0);
    adapter.readKeymapOverrides('acct-a');
    assert.equal(storage.data.size, 0);
  });

  it('writes land only in the owning profile key', () => {
    const storage = new FakeStorage();
    const adapter = createPreferenceAdapter(storage);
    assert.equal(adapter.writeLayout('acct-a', { width: 700, inspector: false, tasks: true }), true);
    assert.equal(storage.data.has(LAYOUT_A), true);
    assert.equal(storage.data.has(LAYOUT_B), false);
    assert.equal(adapter.readLayout('acct-b').layout.width, 460);
    assert.equal(adapter.readLayout('acct-a').layout.width, 700);
  });

  it('a write for B bases on B fresh record (unknown fields) and leaves A untouched', () => {
    const storage = new FakeStorage();
    storage.data.set(LAYOUT_A, '{"width":500,"inspector":true,"tasks":true}');
    storage.data.set(LAYOUT_B, '{"width":999,"inspector":false,"tasks":true,"percent":42}');
    const adapter = new PreferenceAdapter(storage);
    const beforeA = storage.data.get(LAYOUT_A);
    adapter.writeLayout('acct-b', { width: 512, inspector: true, tasks: false });
    assert.equal(storage.data.get(LAYOUT_A), beforeA);
    assert.deepEqual(JSON.parse(storage.data.get(LAYOUT_B) as string), {
      percent: 42,
      width: 512,
      inspector: true,
      tasks: false,
    });
  });

  it('unknown fields round-trip through an adapter write (A-01)', () => {
    const storage = new FakeStorage();
    storage.data.set(LAYOUT_A, '{"width":460,"inspector":true,"tasks":true,"percent":62}');
    const adapter = new PreferenceAdapter(storage);
    const read = adapter.readLayout('acct-a');
    adapter.writeLayout('acct-a', { width: 640, inspector: true, tasks: true }, read.unknownFields);
    assert.deepEqual(JSON.parse(storage.data.get(LAYOUT_A) as string), {
      percent: 62,
      width: 640,
      inspector: true,
      tasks: true,
    });
  });

  it('malformed stored layout reads as defaults through the adapter', () => {
    const storage = new FakeStorage();
    storage.data.set(LAYOUT_A, '{corrupt');
    const adapter = new PreferenceAdapter(storage);
    assert.deepEqual(adapter.readLayout('acct-a').layout, {
      width: 460,
      inspector: true,
      tasks: true,
    });
  });
});

describe('coalesced-immediate writes + exactly-once flush (ST-09/G-48, A-09)', () => {
  it('rapid changes coalesce into one write; flush after lands nothing more', () => {
    const storage = new FakeStorage();
    const adapter = new PreferenceAdapter(storage);
    adapter.scheduleLayout('acct-a', { width: 400, inspector: true, tasks: true });
    adapter.scheduleLayout('acct-a', { width: 500, inspector: true, tasks: true });
    adapter.scheduleLayout('acct-a', { width: 600, inspector: false, tasks: true });
    assert.equal(adapter.hasPending(), true);
    assert.equal(storage.writeCountFor(LAYOUT_A), 0);
    adapter.flush();
    assert.equal(storage.writeCountFor(LAYOUT_A), 1);
    assert.equal(adapter.readLayout('acct-a').layout.width, 600);
    adapter.flush();
    assert.equal(storage.writeCountFor(LAYOUT_A), 1);
    assert.equal(adapter.hasPending(), false);
  });

  it('scheduled write lands by itself on the microtask without flush', async () => {
    const storage = new FakeStorage();
    const adapter = new PreferenceAdapter(storage);
    adapter.scheduleLayout('acct-a', { width: 444, inspector: true, tasks: true });
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(storage.writeCountFor(LAYOUT_A), 1);
    assert.equal(adapter.hasPending(), false);
  });

  it('no pending change -> flush writes nothing (never zero with pending, never two)', () => {
    const storage = new FakeStorage();
    const adapter = new PreferenceAdapter(storage);
    adapter.flush();
    assert.deepEqual(storage.writes, []);
  });
});

describe('keymapOverrides record (ST-22, A-11)', () => {
  it('round-trips under its own key; layout record byte-identical before/after', () => {
    const storage = new FakeStorage();
    const adapter = new PreferenceAdapter(storage);
    adapter.writeLayout('acct-a', { width: 500, inspector: true, tasks: false });
    const layoutBefore = storage.data.get(LAYOUT_A);
    adapter.scheduleKeymapOverrides('acct-a', { 'palette.open': 'ctrl+shift+k' });
    adapter.flush();
    assert.equal(storage.data.get(LAYOUT_A), layoutBefore);
    assert.deepEqual(adapter.readKeymapOverrides('acct-a'), { 'palette.open': 'ctrl+shift+k' });
    assert.deepEqual(adapter.readKeymapOverrides('acct-b'), {});
    assert.equal(storage.writeCountFor(KEYMAP_A), 1);
  });

  it('reserved/malformed override entries are dropped on write and read', () => {
    const storage = new FakeStorage();
    const adapter = new PreferenceAdapter(storage);
    adapter.writeKeymapOverrides('acct-a', {
      good: 'ctrl+k',
      bad: 'Escape',
      worse: 'ctrl+c',
    });
    assert.deepEqual(adapter.readKeymapOverrides('acct-a'), { good: 'ctrl+k' });
  });
});

describe('storage denial (ST-03)', () => {
  it('throwing storage reads defaults and writes false, never throwing', () => {
    const adapter = new PreferenceAdapter(throwingStorage);
    const read = adapter.readLayout('acct-a');
    assert.deepEqual(read.layout, { width: 460, inspector: true, tasks: true });
    assert.equal(read.storageDenied, true);
    assert.equal(adapter.writeLayout('acct-a', { width: 500, inspector: true, tasks: true }), false);
    assert.deepEqual(adapter.readKeymapOverrides('acct-a'), {});
    assert.equal(adapter.writeKeymapOverrides('acct-a', { a: 'ctrl+k' }), false);
    adapter.scheduleLayout('acct-a', { width: 500, inspector: true, tasks: true });
    assert.equal(adapter.flush(), false);
  });

  it('null storage is denial mode from construction', () => {
    const adapter = new PreferenceAdapter(null);
    assert.equal(adapter.readLayout('acct-a').storageDenied, true);
    assert.equal(adapter.writeLayout('acct-a', { width: 500, inspector: true, tasks: true }), false);
  });
});
