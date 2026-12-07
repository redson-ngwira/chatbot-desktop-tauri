// Draft-survival fixtures (S2-23, conversation C-42): draft text
// (incl. >100k chars) with mentions and attachment refs survives a
// reload, coalesced writes land the latest text, strict flush covers
// task switch, clear-on-send/discards removes it, absent drafts load
// without writing, and blob attachments are refused (never stored).

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createDraftAdapter,
} from './draftAdapter.ts';
import {
  historiesScopeKey,
  type HistoriesBackend,
} from './indexedAdapter.ts';

class FakeBackend implements HistoriesBackend {
  map = new Map<string, unknown>();
  putCount = 0;
  async get(key: string): Promise<unknown> {
    const value = this.map.get(key);
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }
  async put(key: string, value: unknown): Promise<void> {
    this.putCount += 1;
    this.map.set(key, JSON.parse(JSON.stringify(value)));
  }
  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }
}

const ref = { accountId: 'acct-1', root: '/work/app' };

describe('draftAdapter (S2-23)', () => {
  it('draft key rides the histories scope key discipline', () => {
    const adapter = createDraftAdapter(new FakeBackend());
    assert.equal(
      adapter.draftKey(ref, 't1'),
      `${historiesScopeKey(ref.accountId, ref.root)}::draft::t1`,
    );
  });

  it('absent draft loads null with no write on read', async () => {
    const backend = new FakeBackend();
    const adapter = createDraftAdapter(backend);
    assert.equal(await adapter.loadDraft(ref, 'missing'), null);
    assert.equal(backend.putCount, 0);
  });

  it('>100k-char draft with mentions+attachments survives reload intact', async () => {
    const backend = new FakeBackend();
    const writer = createDraftAdapter(backend);
    const draft = {
      text: `dear diary ${'d'.repeat(100_001)}`,
      mentions: [{ id: 'src/a.ts', label: '@a.ts' }],
      attachments: [
        {
          uploadId: 'u1',
          mime: 'image/png',
          manifest: { truncated: true, revision: 2 },
        },
      ],
    };
    await writer.saveDraft(ref, 't1', draft);
    const reader = createDraftAdapter(backend);
    const loaded = await reader.loadDraft(ref, 't1');
    assert.equal(loaded?.text, draft.text);
    assert.deepEqual(loaded?.mentions, draft.mentions);
    assert.deepEqual(loaded?.attachments, draft.attachments);
  });

  it('rapid coalesced saves land the latest text; strict flush pins switch', async () => {
    const backend = new FakeBackend();
    const adapter = createDraftAdapter(backend);
    const p1 = adapter.saveDraft(ref, 't1', { text: 'first' });
    const p2 = adapter.saveDraft(ref, 't1', { text: 'second' });
    await Promise.all([p1, p2]);
    assert.equal((await adapter.loadDraft(ref, 't1'))?.text, 'second');
    await adapter.saveDraft(ref, 't1', { text: 'third' }, { tier: 'strict' });
    assert.equal((await adapter.loadDraft(ref, 't1'))?.text, 'third');
  });

  it('clearDraft removes the draft (successful send / explicit discard)', async () => {
    const backend = new FakeBackend();
    const adapter = createDraftAdapter(backend);
    await adapter.saveDraft(ref, 't1', { text: 'send me' });
    await adapter.clearDraft(ref, 't1');
    assert.equal(await adapter.loadDraft(ref, 't1'), null);
  });

  it('blob-URL attachment is refused, never silently stored', async () => {
    const backend = new FakeBackend();
    const adapter = createDraftAdapter(backend);
    let caught: unknown = null;
    try {
      await adapter.saveDraft(ref, 't1', {
        text: 'x',
        attachments: [{ uploadId: 'blob:http://x/1', mime: 'image/png' }],
      });
    } catch (error) {
      caught = error;
    }
    assert.ok(caught instanceof TypeError);
    assert.equal(await adapter.loadDraft(ref, 't1'), null);
  });
});
